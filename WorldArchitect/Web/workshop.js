import { $, esc, icon, ib, btn, options, empty, media, artStrip } from './ui.js';
import { kinds } from './store.js';
import { allItems } from './forms.js';
import { searchBox } from './views.js';
import { chronology, mapTitle, mapEntries, anchorOf, onMap, questTypes, questStates } from './model.js';
import { relationships } from './relations.js';
import { periodOptions, periodPage } from './periods.js';
import { flowControls, storyView, setupFlow } from './story.js';
import { reviewControls, reviewPage } from './review.js';

export const sections = {
  relations:['UsersRound','관계도','관계'],
  events:['CalendarDays','연표','사건'],
  eras:['History','시대별 지도','시대'],
  quests:['ScrollText','퀘스트','퀘스트'],
  scenes:['Route','스토리 분기','장면'],
  review:['CircleCheck','충돌 검사','검사'],
  templates:['SquareStack','템플릿','템플릿'],
  maps:['MapPinned','지도 관리','지도']
};

const glyph = {people:'UserRound',regions:'Map',places:'MapPin',notes:'BookOpen'};
const editButtons = (key,label) => ib('editTool','Pencil',label+' 편집',key)+ib('deleteTool','Trash2',label+' 삭제',key,'danger');
const link = item => item ? btn(item.kind,glyph[item.kind],item.name,'compact outline',item.id) : '';
const related = (records,keys) => (keys || []).map(id=>link(records.get(id))).join('');
const recordsOf = w => new Map(allItems(w).map(x=>[x.id,x]));
const filter = (id,title,choices,selection) => `<select id="${id}" aria-label="${title}">${options([['',title],...choices.map(s=>[s,s])],selection)}</select>`;
const matches = (s,...values) => !s.toolQuery || values.flat(3).join(' ').toLowerCase().includes(s.toolQuery.trim().toLowerCase());
const noResult = () => empty('Search','일치하는 기록이 없습니다.');

function timeline(w,s) {
  const records = recordsOf(w);
  const entries = chronology(w);
  const shown = entries.filter(e=>matches(s,e.name,e.year,e.note,e.links?.map(k=>records.get(k)?.name)));
  if (!entries.length) return empty('CalendarDays','첫 사건을 등록해 보세요. 시점이 있는 설정도 연표에 함께 표시됩니다.');
  if (!shown.length) return noResult();
  if (s.descending) shown.reverse();
  return `<div class="scroll"><div class="timeline">
    ${shown.map(e=>`<div class="eventRow" data-entry="${e.id}">
      <time>${esc(e.year)}</time><span class="eventDot">${icon(e.document?'BookOpen':'Milestone',17)}</span>
      <article class="sheet ${e.id===s.toolItem?'highlight':''}"><div class="row">
        <h3>${esc(e.name)}</h3><span class="spacer"></span>
        ${e.document?btn('notes','BookOpen','설정 열기','compact subtle',e.id):editButtons(e.id,'사건')}</div>
        ${e.document?'':artStrip(w,'events',e.id)}
        ${e.note?`<p>${esc(e.note)}</p>`:''}<div class="linkList">${related(records,e.links)}
        ${e.era?btn('switchEra','Map',w.eras.find(era=>era.id===e.era)?.name,'compact outline',e.era):''}</div>
      </article></div>`).join('')}
    </div></div>`;
}

const questLink = q => btn('showQuest','ScrollText',q.name,'outline compact',q.id);
function questPage(w,s) {
  const records = recordsOf(w);
  const filtered = w.quests.filter(q=>(!s.questType || q.type===s.questType) && (!s.questStatus || q.status===s.questStatus) &&
    matches(s,q.name,q.objective,q.reward,q.condition,q.success,q.failure,records.get(q.giver)?.name,records.get(q.location)?.name));
  if (!w.quests.length) return empty('ScrollText','퀘스트를 추가하세요. 인물이나 장소에 쓴 퀘스트 항목에서도 가져올 수 있습니다.');
  if (!filtered.length) return noResult();
  const item = filtered.find(q=>q.id===s.toolItem) || filtered[0];
  const previous = w.quests.filter(q=>q.next.includes(item.id));
  const next = w.quests.filter(q=>item.next.includes(q.id));
  const links = related(records,[item.giver,item.location]);
  const fields = [['선행 조건','condition'],['목표','objective'],['보상','reward'],['성공 결과','success'],['실패 결과','failure']];
  const chain = (title,items) => !items.length?'':`<section class="prose"><h4>${title}</h4><div class="linkList">${items.map(questLink).join('')}</div></section>`;
  return `<div class="splitView questsView">
    <aside class="questList scroll">${filtered.map(q=>`<button data-action="selectQuest" data-key="${q.id}" class="${item.id===q.id?'selected':''}">
      ${icon(q.type==='메인'?'Crown':'Flag',19)}<span class="lineText"><strong>${esc(q.name)}</strong>
      <small>${q.type} · ${esc(records.get(q.giver)?.name || '의뢰인 미정')}</small></span><span class="stateBadge" data-status="${q.status}">${q.status}</span>
    </button>`).join('')}</aside>
    <article class="questPage scroll"><div class="questContent">
      <div class="row"><span class="eyebrow">${icon(item.type==='메인'?'Crown':'Flag')} ${item.type} 퀘스트</span>
        <span class="spacer"></span><select aria-label="진행 상태" id="questProgress" data-key="${item.id}">
        ${options(questStates.map(s=>[s,s]),item.status)}</select>${editButtons(item.id,'퀘스트')}</div>
      <h2>${esc(item.name)}</h2>${links?`<div class="linkList">${links}</div>`:''}
      ${artStrip(w,'quests',item.id)}
      ${chain('이전 퀘스트',previous)}
      ${fields.map(([title,key])=>item[key]?`<section class="prose"><h4>${title}</h4><p>${esc(item[key])}</p></section>`:'').join('')}
      ${chain('후속 퀘스트',next)}
      <div class="linkList">${btn('questFlow','Route','퀘스트 흐름 보기','outline compact',item.id)}
      ${w.scenes.filter(x=>x.quest===item.id).map(x=>btn('showScene','FileText',x.name,'outline compact',x.id)).join('')}</div>
    </div></article></div>`;
}

function templates(w,s) {
  const list = w.templates.filter(t=>matches(s,t.name,kinds[t.kind],t.note,t.story,t.fields));
  if (!w.templates.length) return empty('SquareStack','인물, 장소, 설정에서 자주 쓰는 항목을 템플릿으로 만들어 보세요.');
  if (!list.length) return noResult();
  return `<div class="scroll"><div class="collectionGrid">${list.map(t=>`
    <article class="sheet templateSheet ${t.id===s.toolItem?'highlight':''}" data-entry="${t.id}">
      <div class="row"><span class="eyebrow">${icon(glyph[t.kind])} ${kinds[t.kind]}</span><span class="spacer"></span>
      ${ib('copyTemplate','Copy','템플릿 복제',t.id)}${editButtons(t.id,'템플릿')}</div>
      <h3>${esc(t.name)}</h3><div class="linkList">
        ${[...(t.kind==='notes'?['본문']:['설명','배경 이야기','작가 메모']),...t.fields.map(pair=>pair[0])]
          .map(text=>`<span class="fieldChip">${esc(text)}</span>`).join('')}</div>
      ${btn('useTemplate','Plus',kinds[t.kind]+' 만들기','outline compact',t.id)}
    </article>`).join('')}</div></div>`;
}

function mapCards(w,s) {
  const cards = mapEntries(w).map(map=>{
    const anchor = anchorOf(w,map);
    const count = kind=>w[kind].filter(x=>onMap(x,map.id)).length;
    const route = !map.id?'기본 지도':anchor?mapTitle(w,anchor.mapId)+'  ›  '+anchor.name:'독립 지도';
    if (!matches(s,map.name,route)) return '';
    return `<article class="sheet mapSheet ${map.id===s.mapId?'highlight':''}" data-entry="${map.id}">
      <button data-action="switchMap" data-key="${map.id}" title="${esc(map.name)} 열기">
        <img src="${media(map.image)}" alt=""><div class="lineText">
          <small>${esc(route)}</small><strong>${esc(map.name)}</strong></div></button>
      <div class="row"><small>지역 ${count('regions')} · 인물 ${count('people')} · 장소 ${count('places')}</small>
        <span class="spacer"></span>${map.id?editButtons(map.id,'지도'):ib('editWorld','Pencil','기본 지도 편집',w.id)}</div></article>`;
  }).join('');
  return cards ? `<div class="scroll"><div class="collectionGrid">${cards}</div></div>` : noResult();
}

const pages = { relations:relationships, events:timeline, quests:questPage, templates, maps:mapCards, scenes:storyView, review:reviewPage };
export function workshop(host,w,s,dispatch,base) {
  const tool = s.tool;
  const [,title,label] = sections[tool];
  const controls = tool==='scenes'?flowControls(w,s):tool==='review'?reviewControls(s):
    tool==='eras'?`<label class="inline">비교 기준<select id="compareEra">${options(periodOptions(w),s.compareEra)}</select></label>`:
    tool==='events'?btn('sortEvents','ArrowUpDown',s.descending?'최신순':'과거순','outline compact'):
    tool==='quests'?filter('questType','전체 유형',questTypes,s.questType)+filter('questStatus','전체 상태',questStates,s.questStatus):'';
  host.className = 'workshop';
  host.innerHTML = `<nav class="toolTabs">${Object.entries(sections).map(([key,[icon,text]])=>
    btn('tool',icon,text,key===tool?'active':'',key)).join('')}</nav>
    <div class="toolHeading"><h2>${title}</h2><span class="spacer"></span>${controls}
    ${['relations','eras','scenes'].includes(tool)?'':searchBox(title+' 검색','toolQuery')}
    ${['scenes','review'].includes(tool)?'':btn(tool==='eras'?'addEra':'addTool','Plus',label+' 추가','primary compact')}</div><section class="toolBody"></section>`;
  $('.toolTabs .active',host).scrollIntoView({inline:'nearest',block:'nearest'});
  const body = $('.toolBody',host);
  const draw = ()=>{
    body.innerHTML = tool==='eras'?periodPage(base,s):pages[tool](w,s);
    if (tool==='scenes') setupFlow(host,s,dispatch);
    const focus = $('#focusPerson',body);
    if (focus) focus.onchange = ()=>{s.focusPerson=focus.value;draw();};
    const progress = $('#questProgress',body);
    if (progress) progress.onchange = ()=>dispatch('progress',progress.dataset.key);
    const active = $('.highlight,.selected',body);
    if (active) active.scrollIntoView({block:'nearest'});
  };
  for (const key of ['toolQuery','questType','questStatus','compareEra','review','severity']) {
    const control = $('#'+key,host);
    if (!control) continue;
    control.value = s[key] || '';
    control.oninput = ()=>{s[key]=control.value;draw();};
  }
  draw();
}
