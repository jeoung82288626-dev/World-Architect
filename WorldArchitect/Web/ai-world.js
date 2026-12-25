import { chronology, mapTitle, questStates } from './model.js';
import { stages } from './store.js';
import { passages, impact, plot } from './ai-research.js';
import { imageBrief, prepareArt, artStatus } from './ai-art.js';
import { briefing, consistency, trace } from './ai-context.js';
import { labels, refs, brief, title, check, keys, clip, string, spatial, textFields, validPoint,
  boundary, page, indexFor, find, neighbours, search } from './ai-index.js';
import { fields, prepareProposal, summarizeProposal } from './ai-changes.js';
export { applyRows, fields, requiredRows, summarizeProposal } from './ai-changes.js';
export { labels, clearIndex } from './ai-index.js';

const tools={
  world_overview:[], search_records:['query','kind','regionId','categoryId','relatedTo','stage','status','minImportance','compact'],
  find_passages:['query','kind','recordId'],analyze_impact:['recordId','aliases','unlinkedOnly'],
  explore_plot:['recordId','view'],
  get_record:['id','textOffset'], get_map:['mapId','regionId','kind','nearId','surface','includeChildren'],
  get_timeline:['recordId'],get_briefing:['recordIds'],
  trace_connections:['fromId','toId','mode','maxSteps','includeLocations'],
  check_consistency:['recordId','level'],propose_changes:['reason','changes','preview'],
  proposal_status:['proposalId'],get_image_brief:['kind','recordId'],propose_images:['kind','recordId','variants']
};

function overview(w,state,context,pending) {
  const titles=kind=>w[kind].slice(0,24).map(item=>title({kind,item}));
  return {context,name:clip(w.name),summary:clip(w.summary,1600),revision:w.revision,
    era:w.currentEra?.name || '기본 시점',eraId:w.currentEra?.id || '',mapId:state.mapId,
    regionId:state.mode==='map'?state.region||'':'',
    selectedId:(state.mode==='notes'?state.note:state.mode==='tools'?state.toolItem:state.selected)||'',
    maps:[{id:'',name:mapTitle(w,'')},...titles('maps')],categories:titles('categories'),eras:titles('eras'),
    counts:Object.fromEntries(Object.keys(labels).map(k=>[k,w[k].length])),
    proposalPending:!!pending,moreTitles:Object.keys(labels).filter(k=>['maps','categories','eras'].includes(k) && w[k].length>24),
    scope:'현재 시점의 저장된 기록만 조회할 수 있습니다. 작가 메모, 직접 만든 추가 항목과 이미지는 제외됩니다.'};
}

function details(w,a) {
  const row=find(w,a.id),x=row.item,ix=indexFor(w);
  const item=brief(row);
  for (const k of refs) if (typeof x[k]==='string' && x[k]) item[k]=clip(x[k]);
  if (Number.isInteger(x.importance)) item.importance=x.importance;
  if (typeof x.mutual==='boolean') item.mutual=x.mutual;
  if (row.kind==='scenes') {
    item.choiceCount=x.choices.length;
    item.choices=x.choices.slice(0,40).map(c=>({target:clip(c.target),label:clip(c.label),condition:clip(c.condition,500)}));
  }
  const text=Object.entries(textFields(x)).map(([k,v])=>(fields[k]||k)+'\n'+v).join('\n\n');
  const start=boundary(text,a.textOffset||0),end=boundary(text,start+12000);
  row.connections??=neighbours(ix,x.id);
  return {item,text:text.slice(start,end),nextTextOffset:text.length>end?end:null,
    connected:page(a,row.connections,x=>x)};
}

function mapRow(row) {
  const rec=brief(row);
  if (row.kind==='regions') {
    rec.hasRegionImage=!!row.item.image;
    let left=1,top=1,right=0,bottom=0;
    for (const shape of row.item.shapes) {
      if (shape.type==='erase') continue;
      for (const [x,y] of shape.points) {
        left=Math.min(x,left); right=Math.max(x,right); top=Math.min(y,top); bottom=Math.max(y,bottom);
      }
    }
    if (left<=right) rec.outlineBounds=[left,top,right,bottom];
  }
  return rec;
}
function mapData(w,state,a) {
  const ix=indexFor(w);
  const near=a.nearId?find(w,a.nearId,['people','places']).item:null;
  const local=a.surface==='region';
  check(!('surface' in a) || (near && ['map','region'].includes(a.surface)),'surface는 nearId와 함께 사용하세요.');
  const key=a.regionId||(local?near?.region:'');
  const region=key?find(w,key,['regions']).item:null;
  const mapId=a.mapId??(region?(region.mapId||''):near?(near.mapId||''):state.mapId);
  check(!mapId || ix.byId.get(mapId)?.kind==='maps','지도를 찾지 못했습니다.');
  check(!region || (region.mapId||'')===mapId,'지역과 지도가 일치하지 않습니다.');
  check(!local || (region?.image && near.region===key && !a.includeChildren),'같은 지역 이미지에 놓인 핀만 비교할 수 있습니다.');
  check(!near || (a.kind!=='regions' && !near.absent && (near.mapId||'')===mapId),
    '현재 지도에 표시된 인물 또는 장소를 기준으로 선택하세요.');
  const coord=local?'regionPoint':'point';
  if (near) check(validPoint(near[coord]),'기준 기록에 이 화면의 위치 정보가 없습니다.');
  const allowed=new Set([key]);
  if (key && a.includeChildren) {
    const children=new Map();
    for (const r of w.regions) {
      if (!children.has(r.parent)) children.set(r.parent,[]);
      children.get(r.parent).push(r.id);
    }
    for (const parent of allowed) for (const child of children.get(parent)||[]) allowed.add(child);
  }
  const rows=[];
  for (const kind of a.kind?[a.kind]:near?['people','places']:spatial) {
    for (const row of ix.groups[kind]) {
      const x=row.item;
      if ((x.mapId||'')!==mapId || (region && !allowed.has(kind==='regions'?x.parent:x.region))) continue;
      if (!near) rows.push(row);
      else if (x.id!==near.id && !x.absent && validPoint(x[coord])) {
        const dx=x[coord][0]-near[coord][0],dy=x[coord][1]-near[coord][1];
        rows.push({row,distance:Math.hypot(dx,dy)});
      }
    }
  }
  if (near) rows.sort((a,b)=>a.distance-b.distance);
  return {mapId,name:mapTitle(w,mapId),region:region?mapRow({kind:'regions',item:region}):null,
    ...(near?{origin:title(ix.byId.get(near.id)),surface:local?'region':'map',
      distanceUnit:'가로와 세로를 각각 1로 둔 좌표상의 직선거리입니다. 실제 거리나 이동 시간을 나타내지 않습니다.'}:{}),
    coordinates:'좌측 상단 [0,0], 우측 하단 [1,1]. point는 지도, regionPoint는 별도 지역 이미지 좌표. absent는 이 시점에 표시되지 않는 기록입니다.',
    ...page(a,rows,near?entry=>({...mapRow(entry.row),distance:+entry.distance.toFixed(6)}):mapRow)};
}

export function callTool(w,state,context,pending,name,a,decision=null,artRequest=null) {
  check(Object.hasOwn(tools,name),'지원하지 않는 도구입니다.');
  const paged=!['world_overview','propose_changes','trace_connections','proposal_status','get_image_brief','propose_images'].includes(name);
  keys(a,[...tools[name],...(name==='world_overview'?[]:['context']),...(paged?['offset','limit']:[])]);
  if (name==='world_overview') return {...overview(w,state,context,pending),
    ...(artRequest?{imageRequest:{kind:artRequest.kind,recordId:artRequest.recordId,action:'get_image_brief'}}:{})};
  check(a.context===context && !!context,'세계관이나 시점이 변경되었습니다. world_overview로 새로 확인하세요.');
  for (const k of ['offset','textOffset']) if (k in a) check(Number.isSafeInteger(a[k]) && a[k]>=0);
  if ('limit' in a) check(Number.isInteger(a.limit) && a.limit>0 && a.limit<=40);
  if ('query' in a) check(string(a.query,160));
  for (const k of ['regionId','mapId','recordId','nearId','categoryId','relatedTo','proposalId'])
    if (k in a) check(string(a[k],128) && (k==='mapId' || a[k]));
  for (const k of ['preview','includeChildren','includeLocations','unlinkedOnly','compact']) if (k in a) check(typeof a[k]==='boolean');
  if ('stage' in a) check(stages.includes(a.stage));
  if ('status' in a) check(questStates.includes(a.status));
  if ('minImportance' in a) check(Number.isInteger(a.minImportance) && a.minImportance>=1 && a.minImportance<=5);
  if ('kind' in a && !['get_image_brief','propose_images'].includes(name))
    check(typeof a.kind==='string' && (name==='get_map'?spatial.includes(a.kind):Object.hasOwn(labels,a.kind)));
  switch(name) {
    case 'search_records': return search(w,a);
    case 'find_passages': return passages(w,a);
    case 'analyze_impact': return impact(w,state,a);
    case 'explore_plot': return plot(w,state,a);
    case 'get_record': return details(w,a);
    case 'get_map': return mapData(w,state,a);
    case 'get_image_brief': return imageBrief(w,state,a,artRequest);
    case 'propose_images':
      check(!pending,'이미 검토 중인 제안이 있습니다. 작가가 검토를 마칠 때까지 기다리세요.');
      return prepareArt(w,context,a);
    case 'get_briefing': return briefing(w,state,a);
    case 'trace_connections': return trace(w,a);
    case 'check_consistency': return consistency(w,a);
    case 'get_timeline': {
      if (a.recordId) find(w,a.recordId);
      const ix=indexFor(w);
      ix.timeline??=chronology(w);
      const timeline=a.recordId?ix.timeline.filter(x=>x.id===a.recordId || x.links?.includes(a.recordId)):ix.timeline;
      return page(a,timeline,x=>({...brief({kind:x.document?'notes':'events',item:x}),excerpt:clip(x.note,300),era:x.era}));
    }
    case 'proposal_status':
      if (pending && (!a.proposalId || pending.proposalId===a.proposalId)) {
        const status=pending.context===context?'awaiting_author_review':'stale';
        return pending.type==='art'?artStatus(pending,status):summarizeProposal(pending,status);
      }
      if (decision && (!a.proposalId || decision.proposalId===a.proposalId))
        return {...decision,worldChangedSince:w.revision!==decision.revision};
      return {status:'unknown',message:'현재 연결에서 확인 가능한 수정안이 없습니다. 반영 여부를 추측하지 마세요.'};
    case 'propose_changes': {
      check(!pending || a.preview,'이미 검토 중인 수정안이 있습니다. 작가가 검토를 마칠 때까지 기다리세요.');
      const batch=prepareProposal(w,state,context,a);
      return a.preview?summarizeProposal(batch,'preview'):batch;
    }
  }
}
