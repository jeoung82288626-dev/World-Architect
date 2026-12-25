import { inspectWorld } from './checks.js';

export const labels = {
  regions:'지역',people:'인물',places:'장소',notes:'설정',events:'사건',quests:'퀘스트',
  scenes:'장면',relations:'관계',categories:'카테고리',maps:'지도',eras:'시대'
};
export const spatial=['regions','people','places'];
export const refs=['region','parent','category','from','to','giver','location','event','quest','anchor','era','mapId'];
export const roleNames={region:'소속 지역',parent:'상위 지역',category:'카테고리',from:'시작 인물',to:'상대 인물',
  giver:'의뢰인',location:'발생 장소',event:'관련 사건',quest:'관련 퀘스트',anchor:'상위 위치',era:'시대',
  mapId:'소속 지도',links:'연결 기록',next:'후속 퀘스트',choices:'선택지'};
const textKeys=['name','role','owner','year','birth','death','stage','status','type','note',
  'story','condition','objective','reward','success','failure'];
export const string=(s,max)=>typeof s==='string' && s.length<=max;
// JavaScript string offsets are UTF-16. Keep both halves of a character together.
export const boundary=(s,i)=>i>0 && i<s.length && /[\uDC00-\uDFFF]/.test(s[i]) && /[\uD800-\uDBFF]/.test(s[i-1])?i-1:i;
export const clip=(s,n=140)=>typeof s==='string' ? (s.length>n?s.slice(0,boundary(s,n))+'…':s) : '';
export const validPoint=p=>Array.isArray(p) && p.length===2 && p.every(v=>Number.isFinite(v)&&v>=0&&v<=1);
export const norm=s=>s.normalize('NFC').toLowerCase();
export function check(ok,message='요청 형식이 올바르지 않습니다.') {
  if (!ok) throw new Error(message);
}
export function keys(obj,allowed) {
  check(obj && typeof obj==='object' && !Array.isArray(obj),'객체 형식으로 입력하세요.');
  check(Object.keys(obj).every(k=>allowed.includes(k)),'지원하지 않는 항목입니다. 허용 항목은 '+(allowed.join(', ')||'없음')+'입니다.');
}
export function title({kind,item}) {
  return {kind,id:item.id,name:clip(item.name)};
}
export function brief(row) {
  const {kind,item:x}=row, out=title(row);
  for (const k of ['role','year','stage','status','type','region','parent','category','owner'])
    if (typeof x[k]==='string' && x[k]) out[k]=clip(x[k]);
  if (spatial.includes(kind)) {
    out.mapId=x.mapId || '';
    out.absent=!!x.absent;
    if (validPoint(x.point)) out.point=x.point;
    if (validPoint(x.regionPoint)) out.regionPoint=x.regionPoint;
  }
  return out;
}
export function textFields(x) {
  const out={};
  for (const k of textKeys) if (typeof x[k]==='string' && x[k]) out[k]=x[k];
  return out;
}
export function page(args,items,transform=brief) {
  const offset=args.offset??0, limit=args.limit??20;
  return {total:items.length,offset,nextOffset:offset+limit<items.length?offset+limit:null,
    items:items.slice(offset,offset+limit).map(transform)};
}

// A single view is active. Invalidate all indexes on revision/era changes or disconnection.
// Creating the lookup is deferred until a tool actually needs it.
let cached;
export function clearIndex() { cached=undefined; }
// Prepare public search strings only after the author connects. Work in short idle
// slices, so a large library doesn't delay opening the map or editing a record.
export function warmSearch(w,schedule,cancel) {
  let stopped=false,request,iterator;
  function run(deadline) {
    if (stopped) return;
    const ix=indexFor(w);
    iterator??=ix.byId.values();
    const until=performance.now()+4;
    while (deadline.timeRemaining()>1 && performance.now()<until) {
      const next=iterator.next();
      if (next.done || ix.searchSize>=8_000_000) return;
      const row=next.value;
      if ((row.item.note?.length||0)+(row.item.story?.length||0)<50000) searchText(ix,row);
    }
    request=schedule(run);
  }
  request=schedule(run);
  return ()=>{stopped=true;cancel(request);};
}
export function indexFor(w) {
  if (cached?.world===w && cached.revision===w.revision && cached.era===w.currentEra?.id) return cached;
  const byId=new Map(), groups={};
  for (const kind of Object.keys(labels)) {
    groups[kind]=w[kind].map(item=>{
      const row={kind,item,position:byId.size};
      byId.set(item.id,row);
      return row;
    });
  }
  cached={world:w,revision:w.revision,era:w.currentEra?.id,byId,groups,searchSize:0,results:new Map()};
  return cached;
}
export function find(w,id,kinds) {
  check(string(id,128) && id,'기록 ID가 필요합니다.');
  const row=indexFor(w).byId.get(id);
  check(row && (!kinds || kinds.includes(row.kind)),'대상 기록의 ID와 종류를 확인하세요.'+
    (kinds?' 필요한 종류는 '+kinds.map(k=>labels[k]).join(', ')+'입니다.':''));
  return row;
}
function buildGraph(ix) {
  const adj=new Map();
  function add(id,edge) {
    if (!adj.has(id)) adj.set(id,[]);
    adj.get(id).push(edge);
  }
  function connect(from,to,key,label,extra) {
    if (!to || !ix.byId.has(to) || from===to) return;
    const edge={from,to,key,label:label||roleNames[key],...extra};
    add(from,edge);
    add(to,edge);
  }
  for (const {kind,item:x} of ix.byId.values()) {
    for (const k of refs) if (x[k]) connect(x.id,x[k],k);
    for (const id of x.links || []) connect(x.id,id,'links');
    if (kind==='quests') for (const id of x.next) connect(x.id,id,'next');
    if (kind==='scenes') for (const c of x.choices) connect(x.id,c.target,'choices',clip(c.label),{condition:clip(c.condition,250)});
    if (kind==='relations' && ix.byId.has(x.from))
      connect(x.from,x.to,'relation',clip(x.name),{relationId:x.id,mutual:x.mutual});
  }
  // A named relationship is stronger evidence than a generic biography backlink.
  for (const edges of adj.values()) if (edges.some(x=>x.key==='relation'))
    edges.sort((l,r)=>Number(r.key==='relation')-Number(l.key==='relation'));
  return adj;
}
export function edges(ix,id) {
  ix.graph??=buildGraph(ix);
  return ix.graph.get(id)||[];
}
export const other=(edge,id)=>edge.from===id?edge.to:edge.from;
export function neighbours(ix,id) {
  const list=new Map();
  for (const edge of edges(ix,id)) {
    const target=other(edge,id);
    if (!list.has(target)) list.set(target,{...brief(ix.byId.get(target)),incoming:false,outgoing:false,via:[]});
    const row=list.get(target);
    if (edge.to===id || edge.mutual) row.incoming=true;
    if (edge.from===id || edge.mutual) row.outgoing=true;
    if (row.via.length<6) row.via.push({field:edge.key,label:edge.label,sourceId:edge.from,relationId:edge.relationId});
  }
  return [...list.values()];
}

// The editor's private review also reads custom fields. Construct a separate projection
// before inspection so neither private values nor matches derived from them can escape.
export function publicChecks(w) {
  const view={dismissed:w.dismissed||[]};
  for (const kind of ['regions','people','places','notes','events','quests','scenes']) {
    view[kind]=w[kind].map(x=>({
      id:x.id,name:x.name,mapId:x.mapId,category:x.category,links:x.links,birth:x.birth,death:x.death,
      year:x.year,order:x.order,next:x.next,type:x.type,choices:x.choices
    }));
  }
  return inspectWorld(view).filter(r=>!r.dismissed);
}

const initialLetters='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const compact=s=>norm(s).replace(/\s+/g,'');
const initials=s=>s.replace(/[가-힣]/g,c=>initialLetters[Math.floor((c.charCodeAt(0)-44032)/588)]);
function searchText(ix,row) {
  if (row.search) return row.search;
  const x=row.item, name=compact(x.name);
  let metadata=labels[row.kind];
  for (const k of ['role','owner','year','birth','death','stage','status','type'])
    if (x[k] && typeof x[k]==='string') metadata+='\0'+x[k];
  for (const k of refs) if (x[k]) metadata+='\0'+(ix.byId.get(x[k])?.item.name||'');
  const meta=compact(metadata);
  const body=[];
  let cost=name.length*2+meta.length;
  const add=source=>{
    if (typeof source!=='string'||!source) return;
    const text=compact(source);
    body.push({source,text});
    cost+=text.length;
  };
  add(x.note); add(x.story); add(x.objective); add(x.condition); add(x.reward); add(x.success); add(x.failure);
  if (row.kind==='scenes') for (const c of x.choices) { add(c.label); add(c.condition); }
  const result={name,meta,body};
  if (ix.searchSize+cost<=8_000_000) { ix.searchSize+=cost; row.search=result; }
  return result;
}
function excerpt({source},q) {
  const needle=q.trim().split(/\s+/)[0];
  const at=Math.max(0,norm(source).indexOf(needle));
  return clip(source.slice(boundary(source,Math.max(0,at-40))),190);
}

// Keep a small set of ordered references, not serialized tool replies. Paging or
// asking for a different verbosity must not search all biographies a second time.
export function search(w,a) {
  const ix=indexFor(w),q=norm((a.query||'').trim());
  const key=JSON.stringify([q,a.kind,a.regionId,a.categoryId,a.relatedTo,a.stage,a.status,a.minImportance]);
  const compactRow=({row})=>title(row);
  const render=({row,part})=>({...brief(row),
    regionName:clip(ix.byId.get(row.item.region)?.item.name)||undefined,
    excerpt:part?excerpt(part,q):undefined});
  if (!q && !a.regionId && !a.categoryId && !a.relatedTo && !a.stage && !a.status && !a.minImportance && a.kind)
    return page(a,ix.groups[a.kind],row=>a.compact?title(row):render({row}));
  let matches=ix.results.get(key);
  if (matches) ix.results.delete(key);
  else matches=rank(w,ix,q,a);
  if (matches.length<=2000) {
    if (ix.results.size>=12) ix.results.delete(ix.results.keys().next().value);
    ix.results.set(key,matches);
  }
  return page(a,matches,a.compact?compactRow:render);
}

function rank(w,ix,q,a) {
  const phrase=compact(q);
  const tokens=q.split(/\s+/).filter(Boolean).sort((a,b)=>b.length-a.length);
  const matchInitials=/^[ㄱ-ㅎ]+$/.test(phrase);
  const scores=Array.from({length:6},()=>[]);
  const region=a.regionId && find(w,a.regionId,['regions']).item;
  const category=a.categoryId && find(w,a.categoryId,['categories']).item;
  const peer=a.relatedTo && find(w,a.relatedTo).item;
  const related=peer && new Set(edges(ix,peer.id).map(e=>other(e,peer.id)));
  const sparse=related && related.size<ix.byId.size/8;
  const candidates=sparse?Array.from(related,id=>ix.byId.get(id)).sort((a,b)=>a.position-b.position):
    a.kind?ix.groups[a.kind]:ix.byId.values();
  candidate: for (const row of candidates) {
    const x=row.item;
    if (sparse && a.kind && a.kind!==row.kind) continue;
    if (!sparse && related && !related.has(x.id)) continue;
    if (region && x.id!==region.id && x.region!==region.id && x.parent!==region.id) continue;
    if (category && x.category!==category.id) continue;
    if (a.stage && x.stage!==a.stage) continue;
    if (a.status && x.status!==a.status) continue;
    if (a.minImportance && !(row.kind==='people' && x.importance>=a.minImportance)) continue;
    if (!q) { scores[0].push({row}); continue; }
    const t=searchText(ix,row);
    let score=0,part;
    if (t.name===phrase) score=0;
    else if (t.name.startsWith(phrase)) score=1;
    else if (t.name.includes(phrase) || (matchInitials && (t.initials??=initials(t.name)).includes(phrase))) score=2;
    else if (t.meta.includes(phrase)) score=3;
    else if ((part=matchingPart(t.body,phrase))) score=4;
    else {
      if (tokens.length<2) continue;
      for (const v of tokens)
        if (!t.name.includes(v) && !t.meta.includes(v) && !matchingPart(t.body,v)) continue candidate;
      part=t.body.find(b=>tokens.some(v=>b.text.includes(v)));
      score=5;
    }
    scores[score].push({row,part:part?{source:part.source}:undefined});
  }
  return [].concat(...scores);
}

function matchingPart(parts,phrase) {
  for (const part of parts) if (part.text.includes(phrase)) return part;
}
