import { $, btn, ib, empty, icon, esc, options, artStrip } from './ui.js';
import { allItems } from './forms.js';
import { planFlow } from './flow.js';

const isQuest = s=>s.flow==='quests';
const outline = (text,kind,key)=>btn(kind,'Link2',text,'compact outline',key);
const shapes = {'시작':'Flag','장면':'FileText','결말':'Crown','메인':'Crown','서브':'Flag'};
function flowNodes(w,s) {
  return isQuest(s) ? w.quests.map(q=>({...q,note:q.objective,choices:q.next.map(target=>({target,label:'후속 퀘스트'}))})) : w.scenes;
}

export function flowControls(w,s) {
  const list = flowNodes(w,s);
  return `<div class="switchFlow">${btn('switchFlow','Route','장면',!isQuest(s)?'active':'','scenes')}
    ${btn('switchFlow','ScrollText','퀘스트',isQuest(s)?'active':'','quests')}</div>
    ${list.length?`<select aria-label="장면 또는 퀘스트 이동" id="sceneJump">
    ${options([['','바로 이동'],...list.map(n=>[n.id,n.name])],s.toolItem)}</select>`:''}
    ${isQuest(s)?btn('tool','ScrollText','퀘스트 관리','outline compact','quests'):btn('addTool','Plus','장면 추가','primary compact')}`;
}

function diagram(nodes,selected,zoom) {
  const {positions,edges,width,height}=planFlow(nodes);
  const labels = [];
  const lines = edges.map(e=>{
    const p=positions.get(e.from), q=positions.get(e.to);
    const x=p.x+188, y=p.y+47+e.offset, tx=q.x-8, ty=q.y+47;
    let cx=(x+tx)/2, cy=(y+ty)/2, path;
    if (e.lane) {
      cy=24+38*(e.lane-1);
      path=`M ${x} ${y} H ${x+19} V ${cy} H ${tx-14} V ${ty} H ${tx}`;
    } else {
      path=`M ${x} ${y} C ${x+67} ${y}, ${tx-67} ${ty}, ${tx} ${ty}`;
    }
    const hot = e.from===selected || e.to===selected;
    labels.push(`<button data-action="selectScene" data-key="${e.to}" title="${esc([e.label,e.condition].filter(Boolean).join(' · '))}"
      class="flowLabel ${hot?'hot':''}" style="left:${cx}px;top:${cy}px">${esc(e.label)}</button>`);
    return `<g stroke="var(${hot?'--accent':'--dim'})" opacity="${hot?1:.66}">
      <path d="${path}" fill="none" stroke-width="${hot?2:1.4}" stroke-linejoin="round" ${e.lane?'stroke-dasharray="5 4"':''}/>
      <path d="M${tx},${ty-4} l6,4 -6,4 Z" fill="var(${hot?'--accent':'--dim'})"/></g>`;
  }).join('');
  return `<div class="flowCanvas"><div class="scroll graphPort"><div class="graphPaper" style="width:${width}px;height:${height}px;zoom:${zoom}">
    <svg width="${width}" height="${height}" aria-hidden="true">${lines}</svg>${labels.join('')}
    ${nodes.map(n=>{
      const {x,y}=positions.get(n.id);
      return `<button class="sceneNode ${selected===n.id?'current':''}" data-type="${esc(n.type)}" data-action="selectScene"
        data-key="${n.id}" style="left:${x}px;top:${y}px" title="${esc(n.name)}">
        <small>${icon(shapes[n.type],14)} ${esc(n.type)}<span>${esc(n.status || (n.type==='결말'?'':n.choices.length+'개 선택지'))}</span></small>
        <strong>${esc(n.name)}</strong></button>`;
    }).join('')}</div></div>
    <div class="graphZoom">${ib('flowZoom','Minus','축소','out')}
      ${btn('flowZoom','',Math.round(zoom*100)+'%','compact','reset','원래 크기')}
      ${ib('flowZoom','Plus','확대','in')}</div></div>`;
}

function inspector(w,s,nodes,item) {
  const quest = isQuest(s), related=[];
  const find=key=>nodes.find(n=>n.id===key);
  const q=w.quests.find(q=>q.id===item.quest);
  const event=w.events.find(e=>e.id===item.event);
  if (q) related.push(outline(q.name,'showQuest',q.id));
  if (event) related.push(outline(event.name,'showEvent',event.id));
  for (const r of allItems(w)) {
    if (item.links?.includes(r.id) || r.id===item.giver || r.id===item.location) related.push(outline(r.name,r.kind,r.id));
  }
  const history=s.route.map(find).filter(Boolean);
  return `<aside class="flowInfo scroll">
    <div class="row"><span class="eyebrow">${icon(shapes[item.type])} ${esc(item.type)}</span><span class="spacer"></span>
      ${quest?btn('showQuest','ScrollText','퀘스트 열기','compact outline',item.id):
        ib('editTool','Pencil','장면 편집',item.id)+ib('deleteTool','Trash2','장면 삭제',item.id,'danger')}</div>
    <h2>${esc(item.name)}</h2>${artStrip(w,quest?'quests':'scenes',item.id)}${item.note?`<p>${esc(item.note)}</p>`:''}
    ${related.length?`<div class="linkList">${related.join('')}</div>`:''}
    <section class="routeBox"><h4>${quest?'후속 퀘스트':item.type==='결말'?'이야기의 끝':'선택지'}</h4>
    ${item.choices.map(c=>`<button class="pathOption" data-action="followStep" data-key="${c.target}">
      <span><strong>${esc(quest?find(c.target)?.name:c.label)}</strong>
       ${c.condition?`<small>조건 · ${esc(c.condition)}</small>`:''}
       ${!quest?`<small>${esc(find(c.target)?.name)}</small>`:''}</span>${icon('ArrowRight',17)}</button>`).join('')}
    ${!quest && item.type!=='결말'?btn('nextScene','Plus','다음 장면 추가','compact outline',item.id):''}
    ${quest && !item.choices.length?'<small>연결된 후속 퀘스트가 없습니다.</small>':''}</section>
    ${history.length?`<section class="routeBox"><h4>따라온 경로</h4><p class="muted">${esc([...history,item].map(x=>x.name).join('  ›  '))}</p>
      <div class="row">${btn('stepBack','ArrowLeft','이전','compact')+btn('selectScene','RotateCcw','처음으로','compact',history[0].id)}</div></section>`:''}
  </aside>`;
}

export function storyView(w,s) {
  const nodes=flowNodes(w,s);
  const selected=nodes.find(n=>n.id===s.toolItem) || nodes.find(n=>n.type==='시작') || nodes[0];
  if (!selected) return isQuest(s)?empty('ScrollText','퀘스트를 만들고 후속 퀘스트를 연결해 보세요.',btn('tool','ScrollText','퀘스트 관리','outline','quests')):
    empty('Route','첫 장면을 만든 뒤 선택지를 이어서 이야기를 펼쳐 보세요.',btn('addTool','Plus','시작 장면 만들기','primary'));
  s.toolItem=selected.id;
  return `<div class="splitView storyView">${diagram(nodes,selected.id,s.zoom)}${inspector(w,s,nodes,selected)}</div>`;
}

export function setupFlow(host,s,dispatch) {
  const jump = $('#sceneJump',host);
  if (!jump) return;
  jump.value=s.toolItem;
  jump.onchange=()=>{if (jump.value) dispatch('selectScene',jump.value);};
  const port=$('.graphPort',host);
  $('.sceneNode.current',port).scrollIntoView({block:'center',inline:'center'});
  let drag;
  port.onpointerdown=e=>{
    if (e.target.closest('button') || e.button!==0) return;
    port.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,left:port.scrollLeft,top:port.scrollTop};
  };
  port.onpointermove=e=>{
    if (!drag) return;
    port.scrollLeft=drag.left+drag.x-e.clientX;
    port.scrollTop=drag.top+drag.y-e.clientY;
  };
  port.onlostpointercapture=()=>drag=null;
}
