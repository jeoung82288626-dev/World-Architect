import { check, clip, edges, find, indexFor, other, page, publicChecks, title } from './ai-index.js';

const structural=new Set(['region','parent','category','anchor','mapId','era']);
function evidence(edge,from) {
  const result={field:edge.key,label:edge.label,from:edge.from,to:edge.to};
  if (edge.relationId) Object.assign(result,{relationId:edge.relationId,mutual:edge.mutual});
  if (edge.condition) result.condition=edge.condition;
  if (edge.from!==from && !edge.mutual) result.reversed=true;
  return result;
}
function summary(ix,row,size) {
  const x=row.item, out=title(row);
  for (const k of ['role','year','type','status','stage','owner','birth','death']) {
    if (typeof x[k]==='string' && x[k]) out[k]=clip(x[k],100);
  }
  if (x.absent) out.absent=true;
  for (const k of ['region','category','giver','location','from','to','event','quest']) {
    const other=ix.byId.get(x[k]);
    if (other) out[k]={id:x[k],name:clip(other.item.name)};
  }
  const body=[x.note,x.story,x.objective,x.condition,x.reward].filter(v=>typeof v==='string' && v).join('\n');
  if (body) out.excerpt=clip(body,size);
  return out;
}

// Give the selected sources first and page the supporting evidence separately.
// Include direct events/quests for a region's inhabitants without a second model call.
export function briefing(w,state,a) {
  const ix=indexFor(w);
  const focus=state.mode==='notes'?state.note:state.mode==='tools'?state.toolItem:state.selected||state.region;
  const ids='recordIds' in a?a.recordIds:(focus?[focus]:[]);
  check(Array.isArray(ids) && ids.length>0 && ids.length<=8 && new Set(ids).size===ids.length,
    '기준 기록 ID를 1~8개 입력하거나 앱에서 기록을 선택하세요.');
  const sources=ids.map(id=>find(w,id));
  const seen=new Set(ids), list=[], local=[];
  const add=(id,edge,distance)=>{
    const to=other(edge,id);
    if (seen.has(to)) return;
    seen.add(to);
    const row=ix.byId.get(to);
    list.push({row,via:evidence(edge,id),distance});
    if (distance===1 && edge.key==='region') local.push(to);
  };
  for (const id of ids) for (const e of edges(ix,id)) add(id,e,1);
  for (const id of local) for (const e of edges(ix,id)) {
    if (['events','scenes','quests','relations'].includes(ix.byId.get(other(e,id)).kind)) add(id,e,2);
  }
  const priority=['relations','events','quests','scenes','notes','people','places','regions','maps','categories','eras'];
  // Round-robin by type, so a long list of residents cannot crowd out the story.
  const buckets=new Map(priority.map(k=>[k,[]]));
  for (const entry of list) buckets.get(entry.row.kind)?.push(entry);
  const groups=[...buckets.values()], ordered=[];
  const depth=Math.max(...groups.map(group=>group.length));
  for (let i=0;i<depth;i++) for (const group of groups) if (group[i]) ordered.push(group[i]);
  return {sources:sources.map(r=>summary(ix,r,750)),counts:Object.fromEntries(groups.filter(g=>g.length).map(g=>[g[0].row.kind,g.length])),
    related:page({limit:10,...a},ordered,({row,via,distance})=>({...summary(ix,row,200),via,distance}))};
}

// Direction is mandatory for plot progression. General paths also allow a reverse
// traversal and retain the recorded direction and supporting relationship ID.
export function trace(w,a) {
  const ix=indexFor(w),mode=a.mode??'story',max=a.maxSteps??6;
  check(['story','people','progression'].includes(mode) && Number.isInteger(max) && max>=1 && max<=10);
  const kinds=mode==='people'?['people']:mode==='progression'?['quests','scenes']:undefined;
  const source=find(w,a.fromId,kinds), target=find(w,a.toId,kinds);
  check(source!==target,'서로 다른 두 기록을 지정해 주세요.');
  const start=source.item.id,end=target.item.id;
  const queue=[{id:start,depth:0}], visited=new Map([[start,null]]);
  for (let i=0;i<queue.length && !visited.has(end);i++) {
    const {id,depth}=queue[i];
    if (depth>=max) continue;
    const links=edges(ix,id);
    for (const edge of links) {
      if (mode==='people' && edge.key!=='relation') continue;
      if (mode==='progression' && (edge.from!==id || !['choices','next'].includes(edge.key))) continue;
      if (!a.includeLocations && structural.has(edge.key)) continue;
      const next=other(edge,id);
      if (visited.has(next)) continue;
      visited.set(next,{id,edge});
      queue.push({id:next,depth:depth+1});
    }
  }
  const result={from:title(source),to:title(target),mode,maxSteps:max,found:visited.has(end),steps:[]};
  if (result.found) {
    for (let next=end;next!==start;) {
      const {id,edge}=visited.get(next);
      result.steps.unshift({record:title(ix.byId.get(next)),via:evidence(edge,id)});
      next=id;
    }
  }
  return result;
}

export function consistency(w,a) {
  const ix=indexFor(w);
  if (a.recordId) find(w,a.recordId);
  check(a.level===undefined || ['확인','충돌'].includes(a.level));
  ix.issues??=publicChecks(w);
  const issues=ix.issues.filter(issue=>(!a.level || a.level===issue.level) &&
    (!a.recordId || issue.refs.some(r=>r.id===a.recordId)));
  const conflicts=issues.filter(r=>r.level==='충돌').length;
  return {conflicts,review:issues.length-conflicts,
    scope:'현재 시점의 이름, 연결, 생몰 시점과 사건 날짜, 퀘스트 순환, 장면 경로 검사입니다. 확인이 끝난 항목과 비공개 항목은 제외됩니다. 서술의 모순을 전부 검출하지 않으며 확인은 오류 판정이 아닙니다.',
    ...page(a,issues,issue=>({level:issue.level,rule:issue.rule,description:clip(issue.description,500),
      records:issue.refs.slice(0,12).map(x=>title(ix.byId.get(x.id))),recordCount:issue.refs.length}))};
}
