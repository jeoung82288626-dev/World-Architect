import { lastOpened } from './journey.js';
import { directory, pageSize } from './collection.js';
import { paged } from './pager.js';
import { kinds } from './store.js';
import { esc, avatar, icon, btn, ib, empty, media, options } from './ui.js';
import { mapTitle, mapEntries, childMap, anchorOf, pinPoint } from './model.js';

export const mark = '<span class="compass" aria-hidden="true"><i></i></span>';
export const brand = `<div class="brand">${mark}World Architect</div>`;
const glyphs = {regions:'Map',people:'UserRound',places:'MapPin',notes:'FileText'};
const label = (name, value) => value ? `<section class="prose"><h4>${name}</h4><p>${esc(value)}</p></section>` : '';
export const byName = (w,kind,key) => w[kind].find(x => x.id === key)?.name || '';
const count = n => `<span class="count">${n}</span>`;
const searchBox = (placeholder,id) => `<div class="searchBox">${icon('Search',17)}<input type="search" id="${id}" placeholder="${placeholder}" autocomplete="off" aria-label="${placeholder}"></div>`;

export function library() {
  return `<main class="home">
    <header>${brand}<span class="spacer"></span><nav>${btn('theme','Palette','테마')}${ib('help','CircleHelp','사용 안내')}</nav></header>
    <div class="shelfLayout">
      <aside class="shelfRail">
        <nav aria-label="서재">${btn('shelf','LibraryBig','전체 세계관','active','all')}
          ${btn('shelf','Star','즐겨찾기','','stars')}${btn('shelf','Trash2','휴지통','','trash')}</nav>
        <div class="visits scroll"></div>
        <div class="libraryFooter">${btn('exportShelf','FolderDown','서재 전체 백업')}</div>
      </aside>
      <section class="shelf scroll">
        <div class="shelfHead"><h1>나의 세계관</h1>
          <div class="row">${btn('import','FolderOpen','가져오기','outline')}${btn('newWorld','Plus','새 세계관','primary')}
            <input id="importFile" type="file" accept="application/json,.json,.walib" hidden></div></div>
        <div class="shelfBar"><span class="shelfCount"></span><span class="spacer"></span>${searchBox('세계관 검색','worldQuery')}
          <select id="sort" aria-label="세계관 정렬"><option value="time">최근 수정순</option><option value="name">이름순</option></select>
          <span class="divider"></span>${ib('layout','Grid2X2','격자로 보기')}</div>
        <div class="worlds"></div>
      </section>
    </div></main>`;
}

export function visits(worlds) {
  const rows=[];
  for (const [i,r] of lastOpened().entries()) {
    const w=worlds.find(w=>!w.deleted && w.id===r.w);
    const item=w?.[r.kind].find(x=>x.id===r.id);
    if (!item) continue;
    rows.push(`<button data-action="resume" data-key="${i}" title="${esc(w.name)} · ${esc(item.name)}">
      ${icon(glyphs[r.kind],16)}<span class="lineText"><strong>${esc(item.name)}</strong><small>${esc(w.name)}</small></span></button>`);
    if (rows.length===7) break;
  }
  return rows.length?'<h3>최근 열어 본 기록</h3>'+rows.join(''):'';
}

const shelfDate=new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'long',day:'numeric'});

export function cards(list, trash, warming) {
  if (!list.length) return empty('Library',trash ? '휴지통이 비어 있습니다.' : '표시할 세계관이 없습니다.');
  return list.map(w => {
    if (w.readIssue) return `<article class="worldCard damaged">${icon('CircleAlert',22)}
      <div class="lineText"><strong>${esc(w.name)}</strong><small>일부 데이터를 읽을 수 없어 원본을 유지하고 있습니다.</small></div>
      ${btn('vault','History','복구 보관함','outline compact',w.id)}</article>`;
    const date = Number.isFinite(+new Date(w.updated)) ? shelfDate.format(new Date(w.updated)) : '';
    return `<article class="worldCard">
      <button class="worldOpen" data-action="${trash?'restore':'openWorld'}" data-key="${w.id}">
        ${w===warming && !w.preview && !w.cover ?
          '<canvas class="cover" aria-hidden="true"></canvas>' :
          `<img class="cover" loading="lazy" decoding="async" src="${media(w.preview || w.cover || w.map)}" alt="">`}
        <div class="worldInfo">
          <div class="row"><h2>${esc(w.name)}</h2>${w.sample?'<span class="tag">예시</span>':''}</div>
          <p>${esc(w.summary)}</p>
          <div class="stats"><span>${icon('Map',16)}지역 ${w.regions.length}</span>
            <span>${icon('UsersRound',16)}인물 ${w.people.length}</span><span>${icon('BookOpen',16)}설정 ${w.notes.length}</span></div>
        </div></button>
      <div class="cardEnd">${trash ? btn('restore','RotateCcw','복원','',w.id)+ib('purge','Trash2','영구 삭제',w.id,'danger') :
      ib('star','Star',w.favorite?'즐겨찾기 해제':'즐겨찾기에 추가',w.id,w.favorite?'starred':'')+ib('worldMenu','Ellipsis','세계관 관리',w.id)}</div>
      <time>${date}</time></article>`;
  }).join('');
}

export function header(w,s,canUndo,canRedo) {
  const fixed = w.categories.filter(c=>c.pinned).map(c => btn('category','',c.name,
    s.mode === 'notes' && s.category === c.id ? 'active' : '',c.id)).join('');
  return `<nav class="trail" aria-label="화면 이동">${ib('earlier','ChevronLeft','이전 화면 (Alt+←)')}${ib('later','ChevronRight','다음 화면 (Alt+→)')}</nav>
    <button class="worldHome" data-action="home" title="나의 세계관으로">${mark}<strong>${esc(w.name)}</strong></button>
    <span class="divider"></span><nav class="sections">
      ${btn('map','Map','지도',s.mode === 'map'?'active':'')}
      ${btn('notes','BookOpen','세계관 설정',s.mode === 'notes' && !s.category?'active':'')}
      ${btn('tool','Compass','창작 도구',s.mode === 'tools'?'active':'')}
      ${fixed ? `<span class="divider"></span><div class="shortcuts" role="group" aria-label="고정한 카테고리">${fixed}</div>` : ''}</nav>
    <nav class="utilities">
      <button class="saved" data-action="vault" data-key="${w.id}" title="복구 보관함" aria-label="복구 보관함">${icon('History',16)}<span>저장 기록</span></button>
      <button type="button" class="icon" title="실행 취소 (Ctrl+Z)" data-action="undo" ${canUndo?'':'disabled'}>${icon('Undo2')}</button>
      <button type="button" class="icon" title="다시 실행 (Ctrl+Y)" data-action="redo" ${canRedo?'':'disabled'}>${icon('Redo2')}</button>
      <span class="divider"></span>${ib('search','Search','전체 검색 (Ctrl+K)')}
      ${ib('printText','FileText','원고 내보내기 (Ctrl+P)',w.id)+ib('theme','Palette','테마')+ib('worldMenu','Ellipsis','세계관 관리',w.id)}</nav>`;
}

function recordLine(item,kind,w,depth=0,children=false,s=null,n=0) {
  let thumbnail = icon(glyphs[kind]);
  let sub = '';
  if (kind === 'regions') {
    thumbnail = item.image ? `<img class="regionThumb" loading="lazy" decoding="async" src="${media(item.image)}" alt="지역 이미지">` :
      `<span class="regionIcon" style="--swatch:${item.color}">${icon('Folder',20)}</span>`;
    sub = `<span class="faint">${icon('UsersRound',14)}${n}</span>`;
  }
  if (kind === 'people') {
    thumbnail = avatar(item);
    sub = pinPoint(item,w.imageRegion) ? icon('MapPin',15) : '<small>미배치</small>';
  }
  if (kind==='places' && !pinPoint(item,w.imageRegion)) sub='<small>미배치</small>';
  if (kind === 'notes') sub = `<small>${esc(item.stage)}</small>`;
  if (item.absent) sub = '<small>지도 숨김</small>';
  const info = kind === 'people' ? item.role : kind === 'notes' ? byName(w,'categories',item.category) || '미분류' : '';
  const expand = children ? ib('expand',s.folded.has(item.id)?'ChevronRight':'ChevronDown','하위 지역 접기/펼치기',item.id) : '';
  return `<div class="entityRow" data-key="${item.id}" style="--depth:${depth}">
    ${expand}<button data-action="${kind}" data-key="${item.id}" ${kind === 'people'?'draggable="true"':''}>
      ${thumbnail}<div class="lineText"><strong title="${esc(item.name)}">${esc(item.name)}</strong>${info?`<small>${esc(info)}</small>`:''}</div>
      ${item.favorite?`<span class="starred subtle">${icon('Star',14)}</span>`:''}${sub}${icon('ChevronRight',16)}</button>
    ${kind === 'people' || kind==='places'?ib(kind==='people'?'position':'movePlace','Crosshair',w.imageRegion?'지역 이미지에 배치':'지도에 배치',item.id):''}
    ${childMap(w,item.id)?ib('switchMap','MapPinned','하위 지도 열기',childMap(w,item.id).id):''}</div>`;
}

export function mapBar(w,s) {
  const active = w.maps.find(m=>m.id===s.mapId);
  const parent = anchorOf(w,active);
  return `<div class="mapBar row">
    ${parent?ib('switchMap','ArrowUp','상위 지도 · '+mapTitle(w,parent.mapId),parent.mapId || ''):icon('Map',17)}
    <select id="currentMap" aria-label="현재 지도">${options(mapEntries(w).map(m=>[m.id,m.name]),s.mapId)}</select>
    ${ib('addMap','MapPlus','지도 추가')}${ib('tool','Layers','지도 관리','maps')}</div>`;
}

export function entityList(w,s) {
  const {list:kind,region,folded,filter} = s;
  const entries = directory(w,kind,region,folded,filter.query,filter);
  return paged(entries,filter.page,({item,depth,children,count})=>recordLine(item,kind,w,depth,children,s,count)) ||
    empty(glyphs[kind],filter.query || filter.only?'일치하는 결과가 없습니다.':kind==='regions'?'다각형이나 브러시로 지도에 지역을 그려 보세요.':
      kind==='places'?'장소 추가를 누르고 지도에서 위치를 선택하세요.':'이곳에 등록된 인물이 없습니다.');
}

export function explorer(w,s) {
  const region = w.regions.find(r=>r.id === s.region);
  const parents = [];
  for (let r=region;r;r=w.regions.find(p=>p.id === r.parent)) parents.unshift(r);
  const tabs = region ? ['people','places','regions'] : ['regions','people','places'];
  const n = kind => w[kind].filter(x=>!region || (kind === 'regions'?x.parent:x.region) === s.region).length;
  const add = s.list === 'people' ? btn('addPerson','UserRoundPlus','인물 추가','primary compact') :
    s.list === 'places' ? btn('addPlace','MapPinPlus','장소 추가','primary compact') :
    btn('addRegion','Plus','지역 추가','primary compact');
  const filter = s.filter;
  const sort = [['','등록순'],['name','이름순']];
  if (s.list==='people') sort.push(['importance','중요도순']);
  const canFilter=s.list!=='regions';
  const filterControls=canFilter ? `<div class="filterRow" ${filter.open?'':'hidden'}>
      <select id="showEntities" aria-label="목록 필터">${options([['','전체 보기'],['unplaced','미배치'],['stars','즐겨찾기'],['absent','지도 숨김']],filter.only)}</select>
      <select id="sortEntities" aria-label="목록 정렬">${options(sort,filter.sort)}</select>
      <button type="button" id="clearFilter" class="compact">초기화</button></div>` : '';
  return `<div class="panelHead">
      ${region ? `<div class="crumbs">${btn('allRegions','ArrowLeft','전체 지역')}
        ${parents.slice(0,-1).map(r=>icon('ChevronRight',13)+btn('regions','',r.name,'',r.id)).join('')}</div>` : ''}
      <div class="row between"><h2>${region ? `<i class="swatch" style="--swatch:${region.color}"></i><span title="${esc(region.name)}">${esc(region.name)}</span>` : '지역 탐색기'}</h2>
      ${region ? btn('regionDetail','FileText','지역 상세','outline compact',region.id) : ''}</div>
      ${region?.owner?`<small title="${esc(region.owner)}">지배 세력 · ${esc(region.owner)}</small>`:''}
      ${region && region.note ? `<p class="snippet">${esc(region.note)}</p>`:''}</div>
      <nav class="tabs" aria-label="기록 종류">${tabs.map(kind =>
        `<button data-action="list" aria-pressed="${s.list===kind}" class="${s.list===kind?'active':''}" data-key="${kind}">${kind==='regions'&&region?'하위 지역':kind==='people'?'등장인물':kinds[kind]} ${count(n(kind))}</button>`).join('')}</nav>
      <div class="listTools">${searchBox(s.list==='people'?'인물 검색':kinds[s.list]+' 검색','entityQuery')}
        ${canFilter?`<button type="button" id="listFilter" class="icon outline" title="정렬 및 필터" aria-label="정렬 및 필터" aria-expanded="${!!filter.open}">${icon('SlidersHorizontal',17)}</button>`:''}${add}</div>
      ${filterControls}
      <div class="scroll entityList">${entityList(w,s)}</div>
      ${s.list === 'people' && n('people') ? `<div class="footnote">${icon('Info',15)}${w.imageRegion?'인물을 이미지에 끌어 놓으세요. 세계 지도 위치는 유지됩니다.':'인물을 지도로 끌어 놓아 위치를 지정하세요.'}</div>` : ''}`;
}

function linked(w,item) {
  const linksFromHere=new Set(item.links);
  const related=Object.keys(kinds).flatMap(kind=>w[kind]
    .filter(e=>linksFromHere.has(e.id) || e.links?.includes(item.id))
    .map(e=>({kind,id:e.id,name:e.name})));
  const relations = w.relations.filter(r=>r.from===item.id || r.to===item.id);
  const quests = w.quests.filter(q=>q.giver===item.id || q.location===item.id);
  const events = w.events.filter(e=>e.links.includes(item.id));
  const scenes = w.scenes.filter(e=>e.links.includes(item.id));
  const links = related.map(e=>btn(e.kind,glyphs[e.kind],e.name,'outline compact',e.id))
    .concat(relations.map(r=>btn('showRelation','UsersRound',r.name+' · '+byName(w,'people',r.from===item.id?r.to:r.from),'outline compact',r.id)),
      events.map(e=>btn('showEvent','CalendarDays',e.name,'outline compact',e.id)),
      scenes.map(e=>btn('showScene','Route',e.name,'outline compact',e.id)),
      quests.map(q=>btn('showQuest','ScrollText',q.name,'outline compact',q.id))).join('');
  return `<section class="prose"><h4>관련 기록</h4><div class="linkList">${links}
    ${btn('relatedNew','Plus','연결 추가','subtle compact',item.id)}</div></section>`;
}

export function detail(w,kind,item,imageRegion='') {
  const region = kind === 'regions', person = kind === 'people', note = kind === 'notes';
  const child = childMap(w,item.id);
  const sub = note ? byName(w,'categories',item.category) || '미분류'
    : byName(w,'regions',region?item.parent:item.region);
  return `<div class="detailBar">${note ? '<h3>설정 상세</h3>' : btn('back','ArrowLeft','목록')}
    <span class="spacer"></span>${ib('starRecord','Star','즐겨찾기',item.id,item.favorite?'starred':'')}
    ${region?'':ib('saveTemplate','SquareStack','항목 이름을 템플릿으로 저장',item.id)}
    ${btn('editRecord','Pencil','편집','outline compact',item.id,'편집 (Ctrl+E)')}
    ${ib('deleteRecord','Trash2','삭제',item.id,'danger')}</div>
    <article class="scroll detail">
      <div class="detailTitle">${person ? avatar(item) : ''}
        <div><div class="eyebrow" title="${esc(sub || kinds[kind])}">${esc(sub || kinds[kind])}${item.stage ? ' · '+esc(item.stage):''}</div>
          <h2>${esc(item.name)}</h2>${person ? `<div class="role">${esc(item.role)} <span class="rating">${'★'.repeat(Math.min(5,Math.max(0,Number(item.importance)||0)))}</span></div>` : ''}</div>
      </div>
      ${item.image && !person && !region ? `<button class="fullImage" data-action="enlarge"><img src="${media(item.image)}" alt="${esc(item.name)}"></button>`:''}
      ${!note?`<div class="linkList recordActions">
      ${w.eras.length || item.absent?btn('visibility',item.absent?'Eye':'EyeOff',item.absent?'이 시점에 표시':'이 시점에서 숨기기','outline compact',item.id):''}
      ${region ? btn('boundary',item.locked?'Lock':'Pentagon',item.locked?'경계 잠김':'경계 수정','outline compact',item.id)+
        btn('addPerson','UserRoundPlus','인물 추가','outline compact'):''}
      ${region?'':btn(person?'position':'movePlace','Crosshair',pinPoint(item,imageRegion)?'위치 변경':imageRegion?'지역 이미지에 배치':'지도에 배치','outline compact',item.id)}
      ${person ? btn('personGraph','UsersRound','관계도','outline compact',item.id):
        child ? btn('switchMap','MapPinned',child.name+' 열기','primary compact',child.id)
          : btn('addMap','MapPlus','하위 지도 추가','outline compact',item.id)}
      </div>`:''}
      ${person && (item.birth || item.death) ? label('생몰 시점',(item.birth || '출생 미상')+' ~ '+(item.death || '')):''}
      ${region ? label('지배 세력',item.owner):''}
      ${item.year ? `<p class="faint">${icon('CalendarDays',16)} ${esc(item.year)}</p>`:''}
      ${note ? `<p class="document">${esc(item.note)}</p>` : label('설명',item.note)}
      ${label('배경 이야기',item.story)}
      ${item.fields?.length ? `<dl>${item.fields.map(([name,value],i) =>
        `<dt>${esc(name || '이름 없는 항목')}</dt><dd>${esc(value)}${!note && name==='퀘스트' && value.trim() ?
          btn('fromField','ScrollText','퀘스트로 복사','subtle compact',String(i)):''}</dd>`).join('')}</dl>` : ''}
      ${item.images?.length ? `<div class="gallery">${item.images.map((file,i)=>`<button data-action="enlarge" data-key="${i}"><img decoding="async" loading="lazy" src="${media(file)}" alt="첨부 이미지 ${i+1}"></button>`).join('')}</div>`:''}
      ${linked(w,item)}
      ${item.secret ? `<details class="prose"><summary>${icon('Lock',15)} 작가 메모</summary><p>${esc(item.secret)}</p></details>`:''}
    </article>`;
}

export function noteList(w,s,reveal=false) {
  const query = s.docFilter.query.trim();
  const notes = w.notes.filter(n=>(!s.category || (n.category || 'uncategorized') === s.category) &&
    (!query || [n.name,n.note].join(' ').toLowerCase().includes(query.toLowerCase())));
  const selected = notes.findIndex(n=>n.id===s.note);
  if (reveal && selected>=0) s.docFilter.page=Math.floor(selected/pageSize);
  return paged(notes,s.docFilter.page,n=>recordLine(n,'notes',w)) ||
    empty('BookOpen',query?'일치하는 결과가 없습니다.':'표시할 설정이 없습니다.');
}

export function notebook(w,s) {
  const catRow = (key,name,item) => `<div class="catRow ${s.category === key?'active':''}">
    ${btn('category',key ? 'Folder' : 'BookOpen',name,'',key)}
    ${item ? ib('pinCategory','Pin',item.pinned?'상단 고정 해제':'상단바에 고정',key,item.pinned?'starred':'')+
      ib('catMenu','Ellipsis','카테고리 관리',key):''}</div>`;
  const note = w.notes.find(n => n.id === s.note);
  return `<aside class="categories"><div class="row between"><h3>카테고리</h3>${ib('addCategory','FolderPlus','카테고리 추가')}</div>
    <div class="scroll categoryItems">${catRow('','전체 설정')}${w.categories.map(c=>catRow(c.id,c.name,c)).join('')}${catRow('uncategorized','미분류')}</div></aside>
    <section class="noteList"><div class="row between"><h3>설정 목록</h3>${btn('addNote','Plus','새 설정','primary compact')}</div>
    ${searchBox('제목 또는 본문 검색','noteQuery')}<div id="notes" class="scroll">${noteList(w,s,true)}</div></section>
    <section class="notePage">${note ? detail(w,'notes',note) :
      '<div class="detailBar"><h3>설정 상세</h3></div>'+empty('BookOpen','새로운 설정을 기록해 보세요.',btn('addNote','FilePlus','새 설정','primary'))}</section>`;
}

export { glyphs };
export { searchBox };
