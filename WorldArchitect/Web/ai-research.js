import { boundary, check, clip, find, indexFor, neighbours, page, string, title } from './ai-index.js';

// Exact matches stay in the original field, so the author can verify a quotation
// and a later proposal can address it even when the same sentence occurs twice.
const prose=['note','story','objective','condition','reward','success','failure'];
const extra=['name','role','owner'];
function *sections(row,includeTitles=false) {
  const x=row.item;
  if (includeTitles) for (const field of extra) {
    if (typeof x[field]==='string' && x[field]) yield {field,text:x[field]};
  }
  for (const field of prose) {
    if (typeof x[field]==='string' && x[field]) yield {field,text:x[field]};
  }
  if (row.kind==='scenes') for (const [choiceIndex,c] of x.choices.entries()) {
    if (c.label) yield {field:'choices.label',text:c.label,choiceIndex};
    if (c.condition) yield {field:'choices.condition',text:c.condition,choiceIndex};
  }
}
export function snippet(text,start,match,size=80) {
  const end=start+match.length, left=boundary(text,Math.max(start-size,0)), right=boundary(text,Math.min(end+size,text.length));
  return {start,before:(left?'…':'')+text.slice(left,start),match,after:text.slice(end,right)+(right<text.length?'…':'')};
}
function validatePhrase(s) {
  check(string(s,160) && s.trim() && !/[\uD800-\uDFFF]/u.test(s),'검색할 원문을 1~160자로 입력하세요.');
}

export function passages(w,a) {
  validatePhrase(a.query);
  const ix=indexFor(w),offset=a.offset??0,limit=a.limit??8,items=[];
  const source=a.recordId?[find(w,a.recordId)]:a.kind?ix.groups[a.kind]:ix.byId.values();
  let count=0;
  // Look one hit ahead, rather than allocating an unbounded array of all matches.
  for (const row of source) {
    if (a.kind && row.kind!==a.kind) continue;
    for (const {field,text,choiceIndex} of sections(row)) {
      let pos=0;
      while ((pos=text.indexOf(a.query,pos))!==-1) {
        if (count++>=offset) {
          if (items.length===limit) return {offset,nextOffset:offset+limit,items};
          items.push({...title(row),field,choiceIndex,...snippet(text,pos,a.query)});
        }
        pos+=a.query.length;
      }
    }
  }
  return {offset,nextOffset:null,items};
}

function focus(w,state,a,kinds) {
  const selected=state.mode==='notes'?state.note:state.mode==='tools'?state.toolItem:state.selected||state.region;
  return find(w,a.recordId??selected,kinds);
}

// A shared word is a lead only. It must never become a canonical link by inference.
export function impact(w,state,a) {
  const ix=indexFor(w),source=focus(w,state,a);
  const aliases=a.aliases??[];
  check(Array.isArray(aliases) && aliases.length<=4 && a.aliases!==null);
  for (const alias of aliases) validatePhrase(alias);
  const terms=[...new Set([source.item.name,...aliases].filter(x=>x && x.length<=160))];
  check(terms.length,'긴 이름은 aliases에 160자 이하의 검색어를 넣어 주세요.');
  const direct=new Map(neighbours(ix,source.item.id).map(r=>[r.id,r]));
  const unlinked=[],linked=[];
  let mentions=0;
  for (const row of ix.byId.values()) {
    const id=row.item.id;
    if (id===source.item.id) continue;
    const link=direct.get(id);
    if (a.unlinkedOnly && link) continue;
    let mention;
    for (const part of sections(row,true)) {
      for (const term of terms) {
        const start=part.text.indexOf(term);
        if (start>=0) {
          mention={field:part.field,choiceIndex:part.choiceIndex,...snippet(part.text,start,term,50)};
          break;
        }
      }
      if (mention) break;
    }
    if (mention) mentions++;
    if (mention || link) (link?linked:unlinked).push({row,mention,link});
  }
  return {source:title(source),terms,directCount:direct.size,unlinkedCount:unlinked.length,
    matchedInResults:mentions,scope:'이름이나 별칭의 문자 일치는 검토 후보입니다. 같은 인물이나 장소라고 단정하지 마세요. 각 기록의 첫 근거만 표시합니다.',
    ...page({limit:10,...a},unlinked.concat(linked),({row,mention,link})=>({
      ...title(row),mention,linked:!!link,via:link?.via
    }))};
}

function destination(row,steps) {
  if (row.kind==='scenes' && row.item.type==='결말') return 'ending';
  if (!steps.length) return row.kind==='quests'?'finalQuest':'unfinishedScene';
}

// Iterative BFS for shortest distances followed by a three-colour DFS. A branch
// that merely rejoins another branch is not a cycle. Self choices are valid.
function plotGraph(ix,root) {
  const nodes=new Map(),steps=[],queue=[];
  function add(row,depth,parent) {
    const node={row,depth,parent,steps:[],color:0};
    nodes.set(row.item.id,node); queue.push(node);
    return node;
  }
  add(root,0);
  for (const node of queue) {
    const {item,kind}=node.row;
    const next=kind==='quests'?item.next:item.choices;
    for (const choice of next) {
      const id=kind==='quests'?choice:choice.target, target=ix.byId.get(id);
      if (target?.kind!==kind) continue;
      const to=nodes.get(id) || add(target,node.depth+1,node);
      const step={from:node,to};
      if (kind==='scenes') Object.assign(step,{label:clip(choice.label),condition:clip(choice.condition,240)});
      node.steps.push(step); steps.push(step);
    }
    node.endpoint=destination(node.row,node.steps);
  }
  const stack=[{node:queue[0],index:0}];
  queue[0].color=1;
  while (stack.length) {
    const frame=stack.at(-1),edge=frame.node.steps[frame.index++];
    if (!edge) { frame.node.color=2; stack.pop(); continue; }
    if (edge.to.color===1) edge.loop=true;
    else if (edge.to.color===0) {
      edge.to.color=1;
      stack.push({node:edge.to,index:0});
    }
  }
  return {root,steps,ends:queue.filter(n=>n.endpoint),loops:steps.filter(s=>s.loop),count:queue.length};
}
function plotRecord({row,depth,endpoint}) {
  const x=row.item;
  return {...title(row),depth,endpoint,type:x.type,status:x.status,quest:x.quest||undefined,
    ...(row.kind==='quests'?{condition:clip(x.condition,180),objective:clip(x.objective,180)}:{})};
}
export function plot(w,state,a) {
  const ix=indexFor(w),source=focus(w,state,a,['scenes','quests']);
  const view=a.view===undefined?'steps':a.view;
  check(['steps','endpoints','loops'].includes(view));
  if (ix.plot?.root!==source) ix.plot=plotGraph(ix,source);
  const {count,steps,ends,loops}=ix.plot;
  const records=view==='endpoints'?ends:view==='loops'?loops:steps;
  return {source:title(source),view,reachableIncludingStart:count,stepCount:steps.length,
    endings:ends.filter(x=>x.endpoint==='ending').length,finalQuests:ends.filter(x=>x.endpoint==='finalQuest').length,
    unfinishedScenes:ends.filter(x=>x.endpoint==='unfinishedScene').length,loopEdges:loops.length,
    scope:'저장된 선택지와 후속 퀘스트 기준입니다. 조건의 충족 여부는 판단하지 않습니다. 반복 경로는 순환을 확인한 연결만 표시합니다.',
    ...page({limit:10,...a},records,item=>{
      if (view!=='endpoints') return {from:title(item.from.row),to:plotRecord(item.to),label:item.label,condition:item.condition,
        loopEdge:!!item.loop};
      const ids=[];
      for (let n=item;n && ids.length<12;n=n.parent) ids.unshift(n.row.item.id);
      return {...plotRecord(item),pathSuffix:ids,pathTruncated:item.depth+1>ids.length};
    })};
}
