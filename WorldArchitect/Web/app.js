import {createArchive,inspectArchive} from './archive.js';
import {downloadFile,writeCopies} from './store.js';
import { printText } from './print.js';
import { finder } from './finder.js';
import { pageEvents } from './pager.js';
import { checkpoint, removeEntry } from './vault.js';
import { recovery, offerDrafts } from './recovery.js';
import { initialShelf } from './startup.js';
import { id, kinds, readLibrary, write, exportWorld, importWorld } from './store.js';
import { $, $$, esc, btn, ib, modal, closeDialog, toast, report, releaseMedia, media, thumbnail } from './ui.js';
import { applyTheme } from './theme.js';
import { themeForm, worldForm, regionForm, categoryForm, recordForm, templateForm } from './forms.js';
import { copyForChange,copyForRecord } from './history.js';
import { PageHistory,remember,lastOpened,forgetWorld } from './journey.js';
import { library, visits, cards, header, explorer, entityList, detail, notebook, noteList, mapBar } from './views.js';
import { mapScene, pinPoint, placePin, onMap, unlink, anchorOf, anchors, attachmentCheck } from './model.js';
import { project, spatialKinds, storeSpatial } from './eras.js';
import { periodBar, periodForm } from './periods.js';
import { sceneForm } from './sceneForm.js';
import { mapForm, eventForm, relationForm, questForm } from './editors.js';
import { workshop, sections } from './workshop.js';
import { Atlas } from './atlas.js';
import { canWarmMap, clearRecentMap, warmMap } from './map-image.js';

const app = $('#app');
const dialog = $('#dialog');
let worlds = [], world, state, atlas;
let shelf = 'all';
let trail;
let grid = false;
try { grid=localStorage.getItem('shelfView')==='grid'; } catch { /* session only */ }
let busy = false;
let assistant;
let undo = [], redo = [];
let preferences;
let style;
try { style = JSON.parse(localStorage.getItem('style')) || {}; } catch { style = {}; }
const current = (kind,key) => world[kind].find(x=>x.id === key);
const baseWorld = () => worlds.find(w=>w.id===world.id);
const activeScene = () => mapScene(world,state.mapId,state.preferWorld ? '' : state.region);
const selected = () => state.mode === 'notes' ? current('notes',state.note) :
  state.kind ? current(state.kind,state.selected) : null;

function closeMap() {
  atlas?.destroy();
  atlas = null;
}
async function transfer(label,operation) {
  if (busy) throw new Error('저장 중입니다. 잠시 후 다시 시도하세요.');
  busy=true;
  app.inert=true;
  app.dataset.transfer=label;
  app.setAttribute('aria-busy','true');
  window.chrome?.webview?.postMessage('saving');
  try { return await operation(); }
  finally {
    busy=false;
    app.inert=false;
    app.removeAttribute('aria-busy');
    delete app.dataset.transfer;
    window.chrome?.webview?.postMessage('saved');
  }
}
function chooseArchive(bundle) {
  const form=modal('서재에서 가져오기',`<p class="muted">${new Date(bundle.created).toLocaleString('ko-KR')}에 만든 백업입니다. 선택한 세계관을 새 사본으로 추가합니다.</p>
    <label class="inline selectAll"><input type="checkbox" id="chooseAll" checked> 전체 선택</label>
    <div class="archiveList">${bundle.items.map((row,i)=>`<label class="inline">
      <input name="index" value="${i}" type="checkbox" checked>
      <span class="lineText"><strong>${esc(row.name)}</strong>
      <small>인물 ${row.people} · 설정 ${row.notes}</small></span></label>`).join('')}</div>
    <p id="importProgress" role="status"></p>`,async(data,form)=>{
    const ids=new FormData(form).getAll('index').map(Number);
    if (!ids.length) throw new Error('최소 1개를 선택하세요.');
    const copies=[];
    const names=new Set(worlds.map(w=>w.name));
    await transfer('백업을 확인하는 중…',async()=>{
      for (const i of ids) {
        $('#importProgress',form).textContent=`이미지와 기록 확인 중 · ${copies.length+1} / ${ids.length}`;
        const copy=await bundle.restore(i);
        const original=copy.name;
        let n=1;
        while (names.has(copy.name)) {
          copy.name=original+' (가져옴'+(n>1?' '+n:'')+')';
          n++;
        }
        names.add(copy.name);
        copy.preview=await thumbnail(copy.cover || copy.map);
        copies.push(copy);
      }
      await writeCopies(copies);
    });
    worlds.push(...copies);
    shelf='all';
    showLibrary();
    setTimeout(()=>toast(`세계관 ${copies.length}개를 새 사본으로 가져왔습니다.`),10);
  },'사본으로 가져오기','archiveDialog');
  const all=$('#chooseAll',form), boxes=$$('[name=index]',form);
  form.onchange=e=>{
    if (e.target===all) boxes.forEach(el=>el.checked=all.checked);
    const n=boxes.filter(el=>el.checked).length;
    all.checked=n===boxes.length;
    all.indeterminate=n>0 && n<boxes.length;
    $('button[type=submit]',form).disabled=!n;
  };
}

function exportShelf() {
  const active=worlds.filter(w=>!w.deleted);
  if (active.some(w=>w.readIssue)) return toast('읽을 수 없는 세계관이 있습니다. 정상 작품은 세계관 관리에서 개별 백업할 수 있습니다.');
  if (!active.length) return toast('백업할 세계관이 없습니다.');
  modal('서재 전체 백업',`<p>세계관 ${active.length}개를 이미지와 작가 메모까지 담은 .walib 파일 하나로 저장합니다.</p>
    <p class="muted">휴지통, 임시 원고와 이전 복구 지점은 제외됩니다. 파일은 암호화되지 않습니다. 다른 기기에서는 서재의 가져오기를 이용하세요.</p>
    <p role="status" id="backupProgress"></p>`,async(_,form)=>{
    await transfer('서재 백업을 만드는 중…',async()=>{
      const source=(await readLibrary()).filter(w=>!w.deleted);
      if (source.some(w=>w.readIssue) || source.length!==active.length || source.some(w=>!active.some(x=>x.id===w.id && x.revision===w.revision)))
        throw new Error('다른 창에서 세계관이 변경되었습니다. 서재를 다시 열고 시도하세요.');
      const file=await createArchive(source,(n,total)=>{
        $('#backupProgress',form).textContent=`백업 파일 준비 중 · ${n} / ${total}`;
      });
      downloadFile(file,'World Architect '+new Date().toLocaleDateString('sv-SE'),'.walib');
    });
  },'백업 파일 만들기','archiveDialog');
}

function showLibrary() {
  assistant?.disconnect();
  closeMap();
  clearRecentMap();
  world = null;
  state=null;
  preferences=null;
  undo = [];
  redo = [];
  applyTheme(style);
  document.title = '나의 세계관 · World Architect';
  trail=null;
  app.innerHTML = library();
  $('#worldQuery').oninput = drawCards;
  $('#sort').onchange = drawCards;
  $('#importFile').onchange = async event => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    try {
      if (/\.walib$/i.test(file.name)) {
        const bundle=await transfer('서재 목록을 확인하는 중…',()=>inspectArchive(file));
        return chooseArchive(bundle);
      }
      const restored = await transfer('백업 파일을 확인하는 중…',async()=>{
        const copy=await importWorld(file);
        copy.preview=await thumbnail(copy.cover || copy.map);
        return copy;
      });
      const name=restored.name;
      if (worlds.some(w=>w.name===name)) {
        restored.name=name+' (가져옴)';
        let i=2;
        while (worlds.some(w=>w.name===restored.name)) restored.name=name+' (가져옴 '+(i++)+')';
      }
      await saveLibraryItem(restored);
      start(restored);
    } catch (error) { report(error); }
  };
  drawCards();
}
function drawCards() {
  releaseMedia();
  const query = $('#worldQuery').value.toLowerCase();
  const list = worlds.filter(w => (shelf === 'trash' ? w.deleted : !w.deleted) &&
    (shelf !== 'stars' || w.favorite) && w.name.toLowerCase().includes(query));
  list.sort((a,b) => $('#sort').value === 'name' ? a.name.localeCompare(b.name,'ko') : b.updated-a.updated);
  const first=shelf!=='trash' && !query && list.find(w=>!w.readIssue);
  const warming=canWarmMap(first?.map) ? first : null;
  const ready=warmMap(warming?.map);
  $$('[data-action="shelf"]').forEach(el=>el.classList.toggle('active',el.dataset.key === shelf));
  $('.shelfHead h1').textContent=({all:'나의 세계관',stars:'즐겨찾기',trash:'휴지통'})[shelf];
  $('.shelfCount').textContent=(query?'검색 결과 ':'세계관 ')+list.length.toLocaleString('ko-KR')+'개';
  $('.visits').innerHTML=visits(worlds);
  $('.worlds').classList.toggle('grid',grid);
  $('.worlds').innerHTML = cards(list,shelf === 'trash',warming);
  const cover=$('.worlds canvas.cover');
  // Give another clearly targeted card a head start without scanning the whole shelf.
  const gridHost=$('.worlds');
  let timer;
  gridHost.onpointerover=gridHost.onfocusin=e=>{
    const card=e.target.closest('[data-action=openWorld]');
    if (!card || card.contains(e.relatedTarget)) return;
    clearTimeout(timer);
    timer=setTimeout(async()=>{
      if (cover && cover.isConnected) await ready.catch(()=>{});
      if (!card.isConnected || !card.matches(':hover,:focus-visible')) return;
      const map=list.find(w=>w.id===card.dataset.key)?.map;
      if (canWarmMap(map)) warmMap(map);
    },120);
  };
  // A map-only card uses the very same decode as its first atlas view.
  if (cover) ready.then(result=>{
    if (!cover.isConnected || !result) return;
    const source=result.preview || result.image;
    const scale=Math.min(1,720/Math.max(source.width,source.height));
    cover.width=Math.max(1,Math.round(source.width*scale));
    cover.height=Math.max(1,Math.round(source.height*scale));
    cover.getContext('2d').drawImage(source,0,0,cover.width,cover.height);
  }).catch(()=>{
    if (cover.isConnected) cover.outerHTML=`<img class="cover" src="${media(warming.map)}" alt="">`;
  });
  $('[data-action="layout"]').outerHTML = ib('layout',grid?'List':'Grid2X2',grid?'목록으로 보기':'격자로 보기');
}
function start(w, resume) {
  assistant?.disconnect();
  // A recent note or submap can be opened directly, without painting an intermediate atlas.
  if (!resume) warmMap(w.map);
  else if (resume.kind==='notes') warmMap(null);
  world = w;
  trail=new PageHistory();
  state = { recent:lastOpened().filter(r=>r.w===w.id).map(r=>r.id).slice(0,8), mode:'map', region:'', kind:'', selected:'', list:'regions', folded:new Set(), category:'', note:'',
    mapId:'', imageRegion:'', preferWorld:false, era:'', compareEra:'', tool:'relations', toolItem:'', focusPerson:'', toolQuery:'',
    flow:'scenes', route:[], zoom:1, review:'open', severity:'' };
  preferences = { view:{x:.5,y:.5,z:1}, layers:{areas:true,names:true,places:true,people:true} };
  undo = [];
  redo = [];
  app.innerHTML = '<header class="top"></header><main id="workspace"></main>';
  if (resume) {
    trail.capture(state);
    if (resume.era && current('eras',resume.era)) activate(w,resume.era);
    openRecord(resume.kind,resume.id);
  } else render('all');
  offerDrafts(w);
}

function travel(offset) {
  if (!trail || (offset<0?!trail.previous:!trail.next) || !navigateAway()) return;
  const dest=trail.go(offset);
  if (!dest) return;
  const {recent,folded}=state;
  state={...dest,recent,folded};
  activate(baseWorld(),state.era);
  const focus=state.kind && state.kind!=='regions'?'pin':state.region?'region':'all';
  render(focus,true);
}

function render(focus,replacePage=false) {
  compose(focus);
  if (!world) return;
  trail.capture(state,replacePage);
  $('[data-action=earlier]').disabled=!trail.previous;
  $('[data-action=later]').disabled=!trail.next;
}
function compose(focus) {
  if (!world) return drawCards();
  releaseMedia();
  applyTheme(world.style || style);
  document.title = world.name + ' · World Architect';
  if (state.compareEra && !current('eras',state.compareEra)) state.compareEra='';
  if (state.mapId && !current('maps',state.mapId)) resetMap('');
  if (!current('regions',state.region)) state.region = '';
  const active = state.kind && current(state.kind,state.selected);
  if (!active) state.kind = '';
  else if (!onMap(active,state.mapId)) {
    // Undo/redo can move the selected record back to its previous map.
    const kind = state.kind;
    resetMap(active.mapId || '');
    Object.assign(state,{kind,selected:active.id,list:kind,region:active.region || ''});
    focus = 'pin';
  } else if (state.kind!=='regions' && state.region!==(active.region || '')) {
    state.region=active.region || '';
    state.preferWorld=false;
    focus='pin';
  }
  if (state.focusPerson && !current('people',state.focusPerson)) state.focusPerson = '';
  if (state.category && state.category !== 'uncategorized' && !current('categories',state.category)) state.category = '';
  $('.top').innerHTML = header(world,state,undo.length,redo.length);
  assistant?.badge();
  const shortcuts = $('.shortcuts');
  if (shortcuts) {
    $('.active',shortcuts)?.scrollIntoView({block:'nearest',inline:'nearest'});
    $('.sections').onwheel = e => { shortcuts.scrollLeft += e.deltaY; };
  }
  const host = $('#workspace');
  if (state.mode === 'tools') {
    closeMap();
    workshop(host,world,state,(action,key)=>act(action,key).catch(report),baseWorld());
    return;
  }
  if (state.mode === 'notes') {
    closeMap();
    host.className = 'notebook';
    const note = current('notes',state.note);
    const fits = n => !state.category || (n.category || 'uncategorized') === state.category;
    if (!note || !fits(note)) state.note = world.notes.find(fits)?.id || '';
    if (state.docFilter?.scope!==state.category) state.docFilter={scope:state.category,page:0,query:''};
    host.innerHTML = notebook(world,state);
    const draw = page=>{
      state.docFilter.page=page;
      $('#notes').innerHTML=noteList(world,state);
      $('#notes').scrollTop=0;
      markNote();
    };
    $('#noteQuery').value = state.docFilter.query;
    $('#noteQuery').oninput = e => { state.docFilter.query=e.target.value; draw(0); };
    pageEvents($('#notes'),draw);
    markNote();
    for (const el of $$('.notebook .active')) el.scrollIntoView({block:'nearest'});
    return;
  }
  host.className = 'atlas' + (state.kind ? ' expanded':'');
  if (!atlas) {
    host.innerHTML = '<section class="mapStage"></section><aside class="explorer"></aside>';
    atlas = new Atlas($('.mapStage'),{
      open:openRecord,
      pinList:entries=>finder(world,[],entries),
      switchMap,
      allPeople:()=> state.list === 'people',
      area:editArea,
      place:(point,area)=>editItem('places',placePin({},point,area?.id || state.region,state.imageRegion)),
      movePin,
    },preferences);
  }
  const item = selected();
  const scene = activeScene();
  if (state.imageRegion !== scene.imageRegion) {
    state.imageRegion = scene.imageRegion;
    state.oldView = null;
    Object.assign(preferences.view,{x:.5,y:.5,z:1});
    if (!focus && state.region) focus='region';
  }
  const scope=[state.era,state.mapId,state.region,state.list].join(':');
  if (!item && state.filter?.scope!==scope) state.filter={scope,query:'',page:0,scroll:0};
  $('.explorer').innerHTML = `<div class="mapContext">${mapBar(world,state)}${periodBar(world)}</div>` +
    (item ? detail(world,state.kind,item,scene.imageRegion) : explorer(scene,state));
  $('#currentEra').onchange = e => {
    const key = e.target.value;
    e.target.value = state.era;
    switchEra(key);
  };
  $('#currentMap').onchange = e => {
    const key = e.target.value;
    e.target.value = state.mapId;
    switchMap(key);
  };
  if (!item) {
    const list=$('.entityList'), filter=state.filter;
    const draw=page=>{
      filter.page=page;
      list.innerHTML=entityList(scene,state);
      list.scrollTop=filter.scroll=0;
    };
    $('#entityQuery').value=filter.query;
    if (state.list==='people') $('#entityQuery').title='이름 또는 역할로 검색 (Ctrl+F)';
    $('#entityQuery').oninput = e => { filter.query=e.target.value; draw(0); };
    if (filter.scroll) list.scrollTop=filter.scroll;
    list.onscroll=()=>{ if (list.isConnected) filter.scroll=list.scrollTop; };
    pageEvents(list,draw);
    if ($('#listFilter')) {
      const controls=$('.filterRow'), button=$('#listFilter');
      const setFilter=()=>{
        filter.only=$('#showEntities').value;
        filter.sort=$('#sortEntities').value;
        button.classList.toggle('filtered',Boolean(filter.only || filter.sort));
        draw(0);
      };
      button.classList.toggle('filtered',Boolean(filter.only || filter.sort));
      button.onclick=()=>{
        controls.hidden=!controls.hidden;
        filter.open=!controls.hidden;
        button.setAttribute('aria-expanded',String(filter.open));
      };
      controls.onchange=setFilter;
      $('#clearFilter').onclick=()=>{
        $('#showEntities').value=$('#sortEntities').value='';
        setFilter();
      };
    }
    $('.entityList').onmouseover = e => atlas.hover(e.target.closest('.entityRow')?.dataset.key || '');
    $('.entityList').onmouseleave = () => atlas.hover('');
    $('.entityList').ondragstart = e => {
      const entry = e.target.closest('[data-action="people"]');
      if (!entry) return;
      e.dataTransfer.setData('application/worldarchitect-person',entry.dataset.key);
      e.dataTransfer.effectAllowed = 'move';
    };
  }
  atlas.update(scene,current('regions',state.region),item,focus).catch(report);
}
function markNote() {
  $$('#notes .entityRow').forEach(row=>row.classList.toggle('active',row.dataset.key === state.note));
}

function navigateAway() {
  if (atlas?.draft && !confirm('그리던 경계를 취소할까요?')) return false;
  atlas?.cancel();
  return true;
}

function resetMap(key) {
  closeMap();
  Object.assign(state,{mapId:key,region:'',imageRegion:'',preferWorld:false,kind:'',selected:'',list:'regions',oldView:null});
  preferences.view = {x:.5,y:.5,z:1};
}

function switchMap(key) {
  if (!navigateAway()) return;
  resetMap(key);
  state.mode = 'map';
  render('all');
}

function activate(base,key) {
  world = project(base,key);
  state.era = world.currentEra?.id || '';
}
function switchEra(key,kind,recordId) {
  if (!navigateAway()) return;
  activate(baseWorld(),key);
  state.mode = 'map';
  Object.assign(state,{region:'',preferWorld:false,kind:'',selected:'',oldView:null,list:'regions'});
  if (kind==='regions') {
    const item=current(kind,recordId);
    if (!onMap(item,state.mapId)) resetMap(item.mapId || '');
    Object.assign(state,{kind,selected:recordId,region:recordId,list:'people'});
    render('region');
  } else if (kind) openRecord(kind,recordId);
  else render();
}
function editEra(item) {
  if (!navigateAway()) return;
  periodForm(baseWorld(),state,item,record=>put('eras',record,()=>switchEra(record.id)));
}

function openRecord(kind,key) {
  if (!navigateAway()) return;
  const item = current(kind,key);
  if (!item) return;
  remember(world,kind,key,state.era);
  state.recent=[key,...state.recent.filter(x=>x!==key)].slice(0,8);
  if (atlas?.host.classList.contains('fullscreen')) atlas.handle('fullscreen');
  if (kind === 'notes') {
    state.mode = 'notes';
    state.note = key;
    const query = state.docFilter?.query.trim().toLowerCase();
    if (query && ![item.name,item.note].join(' ').toLowerCase().includes(query)) state.docFilter=null;
    if (state.category && state.category !== (item.category || 'uncategorized')) state.category = '';
    return render();
  }
  if (!onMap(item,state.mapId)) resetMap(item.mapId || '');
  state.mode = 'map';
  if (kind === 'regions') {
    Object.assign(state,{region:key,preferWorld:false,list:'people',kind:'',selected:'',oldView:null});
    render('region');
  } else {
    if (item.region!==state.region) state.preferWorld=false;
    if (!state.kind) {
      state.oldView = {...preferences.view};
      state.origin = state.list===kind && $('.entityList') ? {region:state.region,list:state.list,preferWorld:state.preferWorld,mapId:state.mapId} : null;
    }
    Object.assign(state,{kind,selected:key,region:item.region || '',list:kind});
    render('pin');
  }
}
function back() {
  if (state.oldView) Object.assign(preferences.view,state.oldView);
  if (state.kind && state.kind!=='regions' && state.origin?.mapId===state.mapId) Object.assign(state,state.origin);
  Object.assign(state,{kind:'',selected:'',oldView:null,origin:null});
  render();
}
function category(key = '') {
  if (!navigateAway()) return;
  Object.assign(state,{mode:'notes',category:key,note:''});
  render();
}

function replace(w) {
  const index = worlds.findIndex(x=>x.id === w.id);
  if (index < 0) worlds.push(w);
  else worlds[index] = w;
  if (world?.id === w.id) activate(w,state.era);
}
const protectedGroups = [...Object.keys(kinds),'categories','maps','eras','events','relations','quests','scenes','templates'];
async function saveLibraryItem(w,remove=false,previous=null,checkpointReason='') {
  if (busy) throw new Error('저장 중입니다. 잠시 후 다시 시도하세요.');
  busy = true;
  app.inert = true;
  window.chrome?.webview?.postMessage('saving');
  try {
    if (previous) {
      const deleting = protectedGroups.some(k=>previous[k].length>w[k].length);
      const mapChanged = w.map!==previous.map ||
        previous.regions.some((r,i)=>r.image && r.image!==w.regions[i]?.image) ||
        previous.maps.some((m,i)=>m.image!==w.maps[i]?.image) ||
        previous.eras.some((e,i)=>e.backgrounds.some((bg,j)=>bg.image!==w.eras[i]?.backgrounds[j]?.image));
      try {
        await checkpoint(previous,checkpointReason || (deleting?'삭제 전':mapChanged?'지도 교체 전':''));
      } catch {
        if (checkpointReason) throw new Error('복구 지점을 만들지 못해 수정안을 반영하지 않았습니다. 디스크 공간을 확인하세요.');
        if (!confirm('복구 지점을 만들지 못했습니다. 이번 변경을 복구 지점 없이 저장할까요?'))
          throw new Error('저장을 취소했습니다. 백업 파일을 내보내거나 디스크 여유 공간을 확인하세요.');
      }
    }
    await write(w,remove);
    if (remove) {
      worlds = worlds.filter(x=>x.id !== w.id);
      forgetWorld(w.id);
      try { await removeEntry(w.id); }
      catch { alert('세계관은 삭제했지만 로컬 복구 보관함을 정리하지 못했습니다.'); }
    } else replace(w);
  } finally {
    busy = false;
    app.inert = false;
    window.chrome?.webview?.postMessage('saved');
  }
}
async function change(update, after, direction, record, checkpointReason='') {
  if (busy && checkpointReason) throw new Error('다른 작업을 저장하고 있습니다. 잠시 후 다시 시도하세요.');
  if (busy) return;
  const history = direction === 'undo' ? undo : redo;
  if (direction && !history.length) return;
  const previous = baseWorld();
  const era = state.era;
  const source = direction ? history.at(-1).source : previous;
  const next=direction ? {...source} : record ?
    copyForRecord(source,record.kind,record.id,era) : copyForChange(source);
  next.revision = previous.revision;
  if (update) update(next);
  next.updated = Date.now();
  const status = $('.saved');
  status.setAttribute('aria-busy','true');
  status.title='저장 중';
  if ($('span',status)) $('span',status).textContent='저장 중';
  try {
    await saveLibraryItem(next,false,previous,checkpointReason);
  } catch (error) {
    status.removeAttribute('aria-busy');
    status.title='저장 실패 · 복구 보관함 열기';
    status.classList.add('saveError');
    if ($('span',status)) $('span',status).textContent='저장 실패';
    throw error;
  }
  if (direction) activate(next,history.pop().era);
  else redo = [];
  const destination = direction === 'undo' ? redo : undo;
  destination.push({source:previous,era});
  // Bound the number of cloned records kept alive by the undo stack on large projects.
  const rows = protectedGroups.reduce((n,k)=>n+next[k].length,0) +
    next.eras.reduce((n,e)=>n+e.people.length+e.regions.length+e.places.length,0);
  const limit = Math.max(5,Math.min(40,Math.floor(24000/Math.max(rows,1))));
  if (destination.length > limit) destination.splice(0,destination.length-limit);
  if (after) after();
  else render();
}
function put(kind,item,after) {
  return change(next => {
    if (spatialKinds.includes(kind)) {
      storeSpatial(next,state.era,kind,item);
      return;
    }
    if (kind==='maps' && item.anchor && [next,...next.eras].some(view=>!attachmentCheck({...view,maps:next.maps},item.id)(item.anchor))) {
      throw new Error('다른 시점에 지도가 순환 연결됩니다. 연결할 위치를 변경해 주세요.');
    }
    const index = next[kind].findIndex(e=>e.id===item.id);
    if (index < 0) next[kind].push(item);
    else next[kind][index] = item;
  },after,null,{kind,id:item.id});
}

function editArea(region,shapes,color) {
  regionForm(mapScene(world,state.mapId),{mapId:state.mapId,parent:state.region,...region,shapes,color},item =>
    put('regions',item,()=>{
      atlas.cancel();
      if (region && state.kind === 'regions') {
        if (region.image!==item.image) {
          state.preferWorld=false;
          state.oldView=null;
          render('region');
        } else render();
      }
      else openRecord('regions',item.id);
    }));
}
function editItem(kind,item,restoredKey) {
  if (kind!=='notes') item = {mapId:state.mapId,...item};
  recordForm(world,kind,item,next=>put(kind,next,()=>{
    if (kind === 'notes') {
      state.mode = 'notes';
      state.category = next.category || (state.category?'uncategorized':'');
      state.note = next.id;
      state.docFilter = null;
      render();
    } else {
      openRecord(kind,next.id);
      if (!pinPoint(next,state.imageRegion) && (!item.id || !onMap(item,state.mapId))) atlas.position(next,kind);
    }
  }),restoredKey);
}
async function movePin(kind,item,point,region) {
  try {
    const next = placePin(item,point,region?.id || state.region || item.region || '',state.imageRegion);
    await put(kind,next,()=>{
      if (state.kind === kind || state.region) state.region = next.region;
      preferences.layers[kind] = true;
      $(`.layers input[value="${kind}"]`).checked = true;
      render();
      toast(item.name + ' 배치 완료');
    });
  } catch(error) { report(error); }
}
function confirmChange(title,message,handler,ok='삭제') {
  modal(title,`<p class="message">${esc(message)}</p>`,handler,ok,'smallModal');
}
function deleteRecord() {
  const item = selected();
  const kind = state.mode === 'notes' ? 'notes' : state.kind;
  const linked=world.quests.filter(x=>x.giver===item.id || x.location===item.id).length +
    [...world.events,...world.scenes,...world.notes,...world.people,...world.places,...world.regions]
      .filter(x=>x.id!==item.id && x.links?.includes(item.id)).length;
  const note = (linked ? ' 다른 기록 '+linked+'곳에서 이 항목과의 연결이 해제됩니다.' : '') +
    (kind === 'regions' ? ' 소속 인물과 장소는 상위 지역으로 옮겨집니다.' : '') +
    (world.maps.some(m=>m.anchor===item.id)?' 연결된 하위 지도는 독립 지도로 남습니다.':'') +
    (world.relations.some(r=>r.from===item.id || r.to===item.id)?' 이 인물의 관계도 함께 삭제됩니다.':'');
  const scope = world.eras.length && kind!=='notes' ? '모든 시대에서 ' : '';
  confirmChange(kinds[kind]+' 삭제',`${scope}‘${item.name}’ 기록을 삭제할까요?${note}`,()=>change(next=>{
    const parent = next.regions.find(r=>r.id===item.id)?.parent || '';
    next[kind] = next[kind].filter(x=>x.id !== item.id);
    unlink(next,item.id);
    for (const group of Object.keys(kinds)) for (const x of next[group]) {
      if (x.links) x.links = x.links.filter(key=>key !== item.id);
      if (x.region === item.id) {
        x.region = parent;
        delete x.regionPoint;
      }
      if (x.parent === item.id) x.parent = parent;
    }
  },()=>{
    if (kind === 'regions') Object.assign(state,{region:item.parent || '',list:'regions'});
    back();
  }));
}
function editWorld(w) {
  worldForm(w,async next=>{
    if (world) {
      await change(x=>Object.assign(x,next),()=>{
        closeMap();
        render('all');
      });
    } else {
      next.updated = Date.now();
      await saveLibraryItem(next,false,w);
      if (!w) start(next);
      else drawCards();
    }
  });
}
function openVault(w) {
  if (world && !navigateAway()) return;
  recovery(w,async snapshot=>{
    const name = snapshot.name+' (복구본)';
    let label = name, suffix = 2;
    while (worlds.some(x=>x.name===label)) label = name+' '+suffix++;
    const copy = {...snapshot,id:id(),revision:0,name:label,deleted:false,sample:false,updated:Date.now()};
    await saveLibraryItem(copy);
    start(copy);
  },(source,entry,item)=>{
    if (source.readIssue) return toast('이 세계관의 복구 지점을 먼저 사본으로 복원해 주세요.');
    if (!world) start(source);
    const kind = entry.kind;
    if (['scenes','events','quests'].includes(kind)) {
      const draft={...item,name:((item.name || '제목 없음').slice(0,83)+' (복구)')};
      if (kind==='scenes') return writeScene(draft,current('scenes',draft.origin),entry.id);
      return editTool(kind,draft,entry.id);
    }
    const mapId = current('maps',item.mapId)?.id || '';
    if (kind!=='notes' && mapId!==state.mapId) resetMap(mapId);
    const region = current('regions',item.region);
    const restored = {...item,name:((item.name || '제목 없음').slice(0,83)+' (복구)'),mapId,
      region:region && onMap(region,mapId) ? region.id : ''};
    if (kind==='notes') {
      delete restored.mapId;
      delete restored.region;
    }
    editItem(kind,restored,entry.id);
  });
}
function worldMenu(w) {
  modal(w.name,`<nav class="menu">
    ${btn('editWorld','Pencil','세계관 및 지도 편집','',w.id)}
    ${world?btn('tool','MapPinned','지도 관리','','maps'):''}
    ${world?btn('assistant','Link2','AI 연결 및 수정안'):''}
    ${world?btn('artGallery','ImagePlus','AI 그림 보관함 · 작품 화풍'):''}
    ${btn('printText','FileText','원고 내보내기','',w.id)}
    ${btn('vault','History','복구 보관함','',w.id)}
    ${btn('export','Download','백업 파일 내보내기','',w.id)}
    ${world ? btn('help','CircleHelp','사용 안내')+btn('home','LibraryBig','나의 세계관') :
      btn('discard','Trash2','휴지통으로 이동','danger',w.id)}</nav>`,null,'','smallModal');
}
function catMenu(item) {
  modal(item.name,`<nav class="menu">
    ${btn('editCategory','Pencil','카테고리 편집','',item.id)}
    ${btn('upCategory','ArrowUp','위로 이동','',item.id)}
    ${btn('downCategory','ArrowDown','아래로 이동','',item.id)}
    ${btn('deleteCategory','Trash2','카테고리 삭제','danger',item.id)}</nav>`,null,'','smallModal');
}

function help() {
  const form = modal('사용 안내',`<div class="help">
    <p class="muted">World Architect 0.12.0 · Windows x64</p>
    <h3>AI 그림 보관함</h3><p>세계관 관리에서 작품 화풍과 색감을 지정하세요. AI를 연결한 뒤 Codex에 “선택한 인물의 초상화를 그려서 보내 줘”라고 요청하면 시안을 검토할 수 있습니다. 선택한 그림만 반영되고 교체 전 원본은 보관함에 남습니다. 생성 설명과 외형 정보는 다음 그림을 위해 AI와 공유합니다.</p>
    <h3>AI 연결과 검토</h3><p>작품을 열고 오른쪽 위 세계관 관리에서 ‘AI 연결 및 수정안’을 선택하세요. AI가 검색한 기록은 사용하는 서비스에 전달될 수 있습니다. 작가 메모와 이미지, 직접 만든 추가 항목은 제외합니다. 상단 AI 버튼에서 수정안을 비교하고 원하는 기록만 반영하세요. 연결을 끊거나 서재로 돌아가면 남은 제안은 지워집니다.</p>
    <h3>자료 찾기와 탐색</h3><p>글을 쓰다가 F9를 누르면 같은 세계관의 기록을 오른쪽에서 검색할 수 있습니다. ‘이름 삽입’은 커서 위치에 이름을 넣고, ‘기록 연결’은 연결 목록에 추가합니다. 상단 화살표나 Alt+←, Alt+→로 열어 본 화면을 오가세요. 서재의 최근 기록에서 다음에 바로 이어서 작업할 수 있습니다.</p>
    <h3>백업과 원고</h3><p>서재 전체 백업은 휴지통을 제외한 작품과 이미지를 .walib 파일에 담습니다. 가져오기를 선택하면 원하는 작품만 새 사본으로 복원할 수 있습니다. Ctrl+P로 텍스트 원고를 내보내면 작가 메모와 이미지는 제외됩니다. 공개 전에 본문에도 비밀 설정이 없는지 미리보기로 확인하세요.</p>
    <h3>미니맵</h3><p>지도 왼쪽 아래의 지도 아이콘으로 미니맵을 켜거나 끄세요. 미니맵의 흰 테두리가 현재 보이는 영역입니다. 클릭하거나 끌어서 원하는 위치로 이동할 수 있습니다.</p>
    <h3>집필과 복구</h3><p>인물, 장소, 설정, 사건, 장면, 퀘스트를 편집할 때 F8로 긴 글에 집중하고 Ctrl+S로 기록 전체를 저장하세요. 입력이 잠시 멈추거나 약 10초 동안 계속 입력하면 이 PC에 초안을 남깁니다. 편집을 취소하면 초안도 삭제됩니다. 예기치 않게 종료되면 상단 저장 기록에서 초안을 새 기록으로 열 수 있습니다.</p>
    <h3>저장 기록과 백업</h3><p>저장 기록에서 복구 지점을 만들고 세계관 사본으로 복원할 수 있습니다. 자동 복구 지점은 최근 5개, 직접 만든 지점은 지울 때까지 보관됩니다. 영구 삭제 시 해당 세계관의 보관본도 삭제됩니다. PC 고장에 대비해 Ctrl+Shift+S로 별도 드라이브에 백업하세요. 백업에는 이미지와 작가 메모도 포함됩니다.</p>
    <h3>새 세계관 만들기</h3><p>이름과 지도를 선택해 세계관을 만드세요. 이미지는 이 PC에 함께 저장됩니다. 예시 세계관도 자유롭게 편집할 수 있습니다.</p>
    <h3>구역 그리기</h3><p>지도에서 다각형을 선택하고 경계선을 따라 점을 찍은 뒤 완료를 누르세요. 브러시로 칠하거나 지우개로 지울 수도 있습니다. 기존 경계는 지역 상세에서 수정합니다.</p>
    <h3>지역 이미지</h3><p>새 지역을 만들거나 지역 상세에서 편집을 누른 뒤 이미지를 선택하세요. 해당 지역을 열면 왼쪽에 이미지가 펼쳐집니다. 이미지가 없는 지역은 지도에서 확대됩니다. ‘지도에서 보기’와 ‘지역 이미지’로 화면을 전환할 수 있습니다.</p>
    <h3>지역과 등장인물</h3><p>인물을 목록에서 왼쪽 화면으로 끌어 놓거나 장소 도구로 핀을 추가하세요. 지도와 지역 이미지의 핀 위치는 따로 저장됩니다. 지역 이미지는 모든 시대가 공유하며, 배치는 시대별로 바꿀 수 있습니다.</p>
    <h3>인물과 장소 편집</h3><p>배경 이야기와 작가 메모는 기본 항목입니다. 아래쪽의 항목 추가를 눌러 퀘스트나 소속 등을 기록하세요. 화살표로 순서를 바꾸고 휴지통으로 항목을 지운 뒤 저장하세요.</p>
    <h3>지도 관리</h3><p>지역이나 장소 상세에서 하위 지도를 추가하세요. 연결된 장소의 핀을 두 번 누르면 하위 지도로 들어갑니다. 탐색기 위쪽 지도 이름 옆의 위쪽 화살표로 상위 지도에 돌아갑니다. 지도 관리에서 연결을 바꾸거나 독립 지도로 만들 수 있습니다.</p>
    <h3>관계도와 연표</h3><p>창작 도구에서 관계를 추가해 인물과 방향, 색을 정하세요. 인물 이름을 누르면 해당 기록이 열립니다. 연표에는 사건과 시점을 입력한 설정이 함께 표시됩니다. 서로 다른 연호를 쓴다면 정렬용 연도를 기준으로 맞춰 보세요.</p>
    <h3>시대별 지도</h3><p>탐색기에서 기본 시점 옆의 +를 누르세요. 현재 배치를 복사한 후 경계, 지배 세력, 위치, 표시 여부를 바꿔 보세요. 시대 이름 옆의 연필로 이 지도의 배경을 바꿀 수 있습니다. 다른 시점에만 존재하는 인물과 장소는 목록에 지도 숨김으로 표시됩니다. 기록 삭제는 모든 시대에 적용됩니다.</p>
    <h3>스토리 분기</h3><p>시작 장면을 만들고 다음 장면 추가로 이어 쓰세요. 이미 있는 장면으로 연결하려면 장면 편집에서 선택지를 추가하세요. 분기 지도의 빈 곳을 끌어 이동하고, 오른쪽에서 선택지를 따라가세요. 조건은 작가가 참고할 수 있도록 표시됩니다.</p>
    <h3>충돌 검사</h3><p>인물과 사건에 같은 달력을 사용하면 출생 전이나 사망 후에 연결한 사건을 찾을 수 있습니다. 사건이나 장면의 이름을 눌러 해당 기록을 확인하세요. 의도한 설정은 확인 완료로 분류할 수 있습니다. 검사는 기록을 바꾸지 않습니다.</p>
    <h3>퀘스트와 템플릿</h3><p>퀘스트로 복사를 누르면 원문은 그대로 두고 첫 줄을 제목으로 가져옵니다. 퀘스트에서 진행 상태와 후속 퀘스트를 관리할 수 있습니다. 템플릿은 세계관마다 따로 저장됩니다. 상세 화면에서 항목 이름만 복사하거나 창작 도구에서 기본값까지 지정하세요.</p>
    <h3>기록 탐색</h3><p>세계관 설정에서 문서와 카테고리를 만들고 핀을 눌러 상단에 고정하세요. 목록에서 정렬 및 필터로 즐겨찾기나 미배치 인물을 찾을 수 있습니다. 지도에서 숫자로 표시된 핀을 누르면 그 지점의 기록을 골라 열 수 있습니다. 상세 화면의 연결 추가로 연관된 사건과 장면을 만드세요.</p>
    <h3>단축키</h3><p>Ctrl + K　전체 검색 · ↑ ↓ 선택 · Enter 열기<br>Ctrl + F　현재 목록 검색<br>Ctrl + E　현재 기록 편집<br>Ctrl + N　인물 또는 설정 추가<br>F8　집중 집필 전환<br>F9　자료 찾기 전환<br>Alt + ← / →　이전 화면 / 다음 화면<br>Ctrl + P　원고 내보내기<br>Ctrl + S　편집 내용 저장 · 편집 창 밖에서는 복구 지점 만들기<br>Ctrl + Shift + S　세계관 백업<br>Ctrl + Z / Y　실행 취소 / 다시 실행<br>Esc　닫기 또는 이전 화면<br>마우스 휠　확대 · 축소<br>가운데 버튼 드래그　지도 이동</p>
    <details><summary>오픈소스 및 외부 구성 요소 라이선스</summary><div class="licenses"></div></details></div>`);
  const licenses = $('.licenses',form);
  licenses.parentElement.addEventListener('toggle', async () => {
    for (const name of ['Pretendard','lucide','DotNet','WindowsDesktop','WebView2','WebView2-Notices','DotNet-Notices']) {
      const notice = document.createElement('pre');
      if (!licenses.isConnected) return;
      const title=document.createElement('h4');
      title.textContent=name;
      licenses.append(title,notice);
      try {
        const response = await fetch(`assets/${name}-LICENSE.txt`);
        if (!response.ok) throw new Error();
        notice.textContent = await response.text();
      } catch {
        notice.textContent = name+' 라이선스를 열 수 없습니다.';
      }
    }
  },{once:true});
}

function openTool(tool, item = '', focus = '') {
  if (!navigateAway()) return;
  Object.assign(state,{mode:'tools',tool,toolItem:item,focusPerson:focus,toolQuery:'',questType:'',questStatus:''});
  if (tool==='scenes') Object.assign(state,{flow:'scenes',route:[]});
  render();
}

function addLinked() {
  const kind=state.mode==='notes'?'notes':state.kind;
  const item=selected();
  if (!item) return;
  const choices=['events','scenes'];
  if (kind!=='notes') choices.push('quests');
  if (kind==='people' && world.people.length>1) choices.push('relations');
  modal('관련 기록 추가',`<p>‘${esc(item.name)}’에 연결할 기록을 선택하세요.</p>
    <nav class="menu">${choices.map(key=>btn('linkedTool',sections[key][0],sections[key][2]+' 만들기','',key)).join('')}
    ${btn('linkedNote','FileText','세계관 설정 만들기')}</nav>`,null,'','smallModal');
}
function writeScene(item={},from,restoredKey) {
  sceneForm(world,item,from,(record,connection)=>change(next=>{
    const at = next.scenes.findIndex(s=>s.id===record.id);
    if (at<0) next.scenes.push(record);
    else next.scenes[at]=record;
    if (connection) next.scenes.find(s=>s.id===from.id).choices.push(connection);
  },()=>openTool('scenes',record.id)),restoredKey);
}

function editTool(group, item = {},restoredKey) {
  const save = record => put(group,record,()=>{
    if (group === 'maps' && !item.id) return switchMap(record.id);
    if (group === 'relations' && state.mode === 'tools') {
      if (![record.from,record.to].includes(state.focusPerson)) state.focusPerson = '';
      return render();
    }
    openTool(group,record.id);
  });
  switch (group) {
    case 'scenes': return writeScene(item);
    case 'maps': return mapForm(world,item,save);
    case 'templates': return templateForm(item,save);
    case 'events': return eventForm(world,item,save,restoredKey);
    case 'quests': return questForm(world,item,save,restoredKey);
    case 'relations':
      if (world.people.length < 2) return toast('인물을 두 명 이상 등록해 주세요.');
      return relationForm(world,{from:state.focusPerson,...item},save);
  }
}

function removeTool(key) {
  const group = state.tool;
  const label = sections[group][2];
  const item = current(group,key);
  if (!item) return;
  if (group === 'maps' && [baseWorld(),...world.eras].some(view=>[...anchors(view),...view.people].some(x=>onMap(x,key)))) {
    return toast('다른 시점을 포함해 지역, 인물 또는 장소가 남아 있는 지도는 삭제할 수 없습니다.');
  }
  const message = group==='eras' ? '이 시대의 경계, 배경과 배치를 삭제합니다. 공유 기록은 유지됩니다.' :
    group==='templates'?'템플릿을 삭제할까요? 이미 만든 기록은 유지됩니다.':
    group==='scenes'?'장면과 이 장면에 연결된 선택지를 삭제할까요?':'기록을 삭제할까요?';
  confirmChange(label+' 삭제',`‘${item.name}’ ${message}`,()=>change(next=>{
    next[group] = next[group].filter(x=>x.id !== key);
    unlink(next,key);
  }));
}

async function act(action,key) {
  if (busy) return;
  if (action === 'dismiss') {
    closeDialog();
    return;
  }
  if (dialog.open && !closeDialog()) return;
  const w = worlds.find(x=>x.id === key);
  const cat = world && current('categories',key);
  switch (action) {
    case 'home':
      if (assistant?.hasProposal() && !confirm('미반영 AI 수정안을 버리고 서재로 돌아갈까요?')) break;
      if (navigateAway()) {
        worlds = await transfer('세계관 목록을 여는 중…',readLibrary);
        shelf = 'all';
        showLibrary();
      }
      break;
    case 'shelf': shelf = key; drawCards(); break;
    case 'layout':
      grid = !grid;
      try { localStorage.setItem('shelfView',grid?'grid':'list'); } catch { /* session only */ }
      drawCards();
      break;
    case 'newWorld': editWorld(null); break;
    case 'editWorld': editWorld(w); break;
    case 'openWorld': start(w); break;
    case 'resume': {
      const r=lastOpened()[Number(key)];
      const source=r && worlds.find(x=>x.id===r.w && !x.deleted);
      if (!source || !source[r.kind].some(x=>x.id===r.id)) return drawCards();
      start(source,r);
      break;
    }
    case 'earlier': travel(-1); break;
    case 'later': travel(1); break;
    case 'worldMenu': worldMenu(w); break;
    case 'artGallery':
    case 'assistant': {
      if (!world || atlas?.draft) return toast('그리던 경계를 먼저 완료하세요.');
      if (!assistant) {
        const {createAssistant}=await import('./ai-panel.js');
        const {applyRows}=await import('./ai-world.js');
        assistant??=createAssistant(()=>({world,state,busy}),(proposal,context,indices)=>
          change(next=>applyRows(next,state.era,proposal,context,indices),null,null,null,'AI 수정안 반영 전'),
          (update,reason,target)=>change(update,()=>{
            if (target?.kind==='regions' && state.region===target.recordId) {
              state.preferWorld=false; state.oldView=null; render('region');
            } else render();
          },null,null,reason));
      }
      if (world) action==='artGallery'?assistant.gallery(key):assistant.show();
      break;
    }
    case 'star': case 'restore':
      await saveLibraryItem(action === 'star'?{...w,favorite:!w.favorite}:{...w,deleted:false});
      if (action === 'restore') shelf = 'all';
      drawCards();
      break;
    case 'discard': case 'purge': {
      const purge = action === 'purge';
      confirmChange(purge?'영구 삭제':'휴지통으로 이동',
        purge?`‘${w.name}’의 지도와 기록, 임시 원고와 복구 지점이 모두 영구 삭제됩니다.`:`‘${w.name}’을 휴지통으로 옮길까요?`,
        async ()=> {
          await saveLibraryItem({...w,deleted:true},purge);
          drawCards();
        },purge?'영구 삭제':'이동');
      break;
    }
    case 'printText': {
      if (atlas?.draft) return toast('그리던 경계를 먼저 완료하세요.');
      const current=world && state.mode!=='tools' ? selected() : null;
      printText(world || w,current,state?.mode==='notes'?state.category:'');
      break;
    }
    case 'exportShelf': exportShelf(); break;
    case 'import': $('#importFile').click(); break;
    case 'vault': openVault(w); break;
    case 'checkpoint':
      if (atlas?.draft) return toast('그리던 경계를 먼저 완료하세요.');
      await transfer('복구 지점을 만드는 중…',()=>checkpoint(baseWorld(),'직접 저장',true));
      toast('저장 기록에 복구 지점을 만들었습니다.');
      break;
    case 'export': await transfer('백업 파일을 만드는 중…',()=>exportWorld(w)); break;
    case 'theme':
      themeForm(world?.style || style, async config=>{
        if (world) await change(next=>next.style = config);
        else {
          localStorage.setItem('style',JSON.stringify(config));
          style = config;
          applyTheme(style);
        }
      });
      break;
    case 'help': help(); break;
    case 'switchMap': switchMap(key); break;
    case 'switchEra': switchEra(key); break;
    case 'eraRecord': switchEra(...key.split(':')); break;
    case 'addEra': editEra(); break;
    case 'editEra': editEra(current('eras',key)); break;
    case 'visibility':
      if (navigateAway()) await put(state.kind,{...selected(),absent:!selected().absent});
      break;
    case 'addMap':
      if (navigateAway()) editTool('maps',{anchor:key});
      break;
    case 'tool':
      if (key) openTool(key);
      else if (state.mode !== 'tools' && navigateAway()) {
        state.mode='tools';
        render();
      }
      break;
    case 'personGraph': openTool('relations','',key); break;
    case 'nameLink': {
      const [from,to] = key.split(':');
      editTool('relations',{from,to});
      break;
    }
    case 'relatedNew': if (navigateAway()) addLinked(); break;
    case 'linkedNote': editItem('notes',{links:[selected().id]}); break;
    case 'linkedTool': {
      const source=selected();
      const initial=key==='quests'? (state.kind==='people'?{giver:source.id,location:source.region}:{location:source.id}) :
        key==='relations'?{from:source.id}:{links:[source.id]};
      editTool(key,initial);
      break;
    }
    case 'addTool': editTool(state.tool); break;
    case 'editTool': editTool(state.tool,current(state.tool,key)); break;
    case 'deleteTool': removeTool(key); break;
    case 'showScene': openTool('scenes',key); break;
    case 'nextScene': writeScene({},current('scenes',key)); break;
    case 'questFlow':
      Object.assign(state,{tool:'scenes',flow:'quests',toolItem:key,route:[]});
      render();
      break;
    case 'switchFlow':
      Object.assign(state,{flow:key,toolItem:'',route:[]});
      render();
      break;
    case 'selectScene':
      Object.assign(state,{toolItem:key,route:[]});
      render();
      break;
    case 'followStep':
      state.route.push(state.toolItem);
      state.toolItem=key;
      render();
      break;
    case 'stepBack':
      state.toolItem=state.route.pop();
      render();
      break;
    case 'flowZoom':
      state.zoom = key==='reset'?1:Math.max(.45,Math.min(1.75,Math.round((state.zoom+(key==='out'?-.15:.15))*100)/100));
      render();
      break;
    case 'dismissIssue':
      await change(next=>{
        if (next.dismissed.includes(key)) next.dismissed=next.dismissed.filter(k=>k!==key);
        else next.dismissed.push(key);
      });
      break;
    case 'sortEvents': state.descending = !state.descending; render(); break;
    case 'showEvent': openTool('events',key); break;
    case 'showTemplate': openTool('templates',key); break;
    case 'showRelation': openTool('relations',key,current('relations',key).from); break;
    case 'showQuest': openTool('quests',key); break;
    case 'selectQuest': state.toolItem = key; render(); break;
    case 'progress':
      state.toolItem = key;
      await put('quests',{...current('quests',key),status:$('#questProgress').value});
      break;
    case 'fromField': {
      if (!navigateAway()) break;
      const item = selected();
      const text = item.fields[Number(key)][1].trim();
      const [title,...lines] = text.split(/\r?\n/);
      const fromPerson = state.kind==='people';
      editTool('quests',{name:title.slice(0,90),objective:title.length>90?text:lines.join('\n') || text,
        giver:fromPerson?item.id:'',location:fromPerson?item.region:item.id});
      break;
    }
    case 'saveTemplate': {
      if (!navigateAway()) break;
      const item = selected();
      editTool('templates',{kind:state.mode==='notes'?'notes':state.kind,
        name:(item.name+' 양식').slice(0,90),fields:(item.fields || []).map(([k])=>[k,''])});
      break;
    }
    case 'copyTemplate': {
      const t = current('templates',key);
      editTool('templates',{...t,id:'',name:(t.name+' 복사본').slice(0,90)});
      break;
    }
    case 'useTemplate': {
      const {kind,fields,note,story,secret} = current('templates',key);
      const where = kind==='notes' ? {category:state.category==='uncategorized'?'':state.category} : {region:state.region};
      editItem(kind,{...where,fields,note,story,secret});
      break;
    }
    case 'map':
      if (state.mode !== 'map') {
        state.mode = 'map';
        render();
      }
      break;
    case 'notes':
      if (key) openRecord('notes',key);
      else category();
      break;
    case 'category': category(key); break;
    case 'addNote': editItem('notes',{category:state.category === 'uncategorized'?'':state.category}); break;
    case 'addCategory': case 'editCategory':
      categoryForm(cat || {},item=>{
        if (world.categories.some(c=>c.name === item.name && c.id !== item.id)) throw new Error('같은 이름의 카테고리가 있습니다.');
        return put('categories',item,()=>category(item.id));
      });
      break;
    case 'catMenu': catMenu(cat); break;
    case 'pinCategory': await put('categories',{...cat,pinned:!cat.pinned}); break;
    case 'upCategory': case 'downCategory': {
      const index = world.categories.indexOf(cat);
      const target = index + (action === 'upCategory'?-1:1);
      if (target < 0 || target >= world.categories.length) break;
      await change(next=>next.categories.splice(target,0,next.categories.splice(index,1)[0]));
      break;
    }
    case 'deleteCategory':
      confirmChange('카테고리 삭제',`‘${cat.name}’의 문서는 미분류로 옮겨집니다.`,()=>change(next=>{
        next.categories = next.categories.filter(c=>c.id!==key);
        next.notes.forEach(n=>{ if (n.category===key) n.category=''; });
      },()=>category('uncategorized')));
      break;
    case 'editRecord': {
      const item = selected();
      if (state.mode === 'notes') editItem('notes',item);
      else if (state.kind === 'regions') editArea(item,item.shapes,item.color);
      else editItem(state.kind,item);
      break;
    }
    case 'deleteRecord': deleteRecord(); break;
    case 'starRecord':
      await put(state.mode === 'notes'?'notes':state.kind,{...selected(),favorite:!selected().favorite});
      break;
    case 'regionDetail':
      Object.assign(state,{selected:key,kind:'regions',oldView:{...preferences.view}});
      render();
      break;
    case 'regions': case 'places': case 'people': openRecord(action,key); break;
    case 'allRegions':
      if (!navigateAway()) break;
      Object.assign(state,{region:'',preferWorld:false,list:'regions',kind:'',selected:''});
      render('all');
      break;
    case 'switchSurface':
      if (!navigateAway()) break;
      state.preferWorld = Boolean(state.imageRegion);
      render('region');
      break;
    case 'expand':
      if (state.folded.has(key)) state.folded.delete(key);
      else state.folded.add(key);
      $('.entityList').innerHTML = entityList(activeScene(),state);
      break;
    case 'list': state.list=key; render(); break;
    case 'back': if (navigateAway()) back(); break;
    case 'boundary': {
      const item = selected();
      if (item.locked) return toast('편집에서 경계 잠금을 해제해 주세요.');
      state.preferWorld=true;
      back();
      atlas.begin('poly',item);
      break;
    }
    case 'addRegion':
      if (state.imageRegion) {
        state.preferWorld=true;
        render('region');
      }
      atlas.begin('poly');
      break;
    case 'addPerson': if (navigateAway()) editItem('people',{region:state.region}); break;
    case 'addPlace': if (navigateAway()) atlas.handle('place'); break;
    case 'position':
      if (navigateAway()) atlas.position(current('people',key));
      break;
    case 'movePlace':
      if (navigateAway()) atlas.position(current('places',key),'places');
      break;
    case 'enlarge': {
      const image = key ? selected().images[Number(key)] : selected().image;
      modal(selected().name,`<img class="zoomImage" src="${media(image)}" alt="첨부 이미지">`,null,'','viewer');
      break;
    }
    case 'search': finder(world,state.recent); break;
    case 'undo': case 'redo':
      if (atlas?.draft) {
        if (action === 'undo') atlas.undoStroke();
      } else {
        atlas?.cancel();
        await change(null,null,action);
      }
      break;
  }
}

document.addEventListener('click',event=>{
  const target = event.target.closest('[data-action]');
  if (target) act(target.dataset.action,target.dataset.key || '').catch(report);
});
document.addEventListener('keydown',event=>{
  if (dialog.open || !world || event.isComposing || busy) return;
  if (event.altKey && ['ArrowLeft','ArrowRight'].includes(event.key)) {
    event.preventDefault();
    travel(event.key==='ArrowLeft'?-1:1);
    return;
  }
  if (event.key === 'Escape') {
    if (atlas?.host.classList.contains('fullscreen')) atlas.handle('fullscreen');
    else if (atlas?.draft || (atlas && atlas.tool !== 'pan')) atlas.cancel();
    else if (state.mode === 'map' && state.kind) back();
    else if (state.mode === 'map' && state.region) act('allRegions','').catch(report);
    else if (state.mode === 'map' && state.mapId) {
      const parent = anchorOf(world,current('maps',state.mapId));
      if (parent) switchMap(parent.mapId || '');
    } else if (state.mode === 'tools') act('map','').catch(report);
    return;
  }
  if (!event.ctrlKey) return;
  if (event.key.toLowerCase()==='f') {
    const target=$('#entityQuery,#noteQuery,#toolQuery');
    event.preventDefault();
    if (target) { target.focus(); target.select(); }
    else finder(world,state.recent);
    return;
  }
  if (event.target.matches('input,textarea,[contenteditable]') && !['p','k'].includes(event.key.toLowerCase())) return;
  const key = event.key.toLowerCase();
  const command = {z:event.shiftKey?'redo':'undo',y:'redo',k:'search',
    p:'printText',
    e:state.mode!=='tools' && selected()?'editRecord':null,
    n:state.mode==='notes'?'addNote':state.mode==='map'?'addPerson':null,
    s:event.shiftKey?'export':'checkpoint'}[key];
  if (command) {
    event.preventDefault();
    act(command,command==='export'?world.id:'').catch(report);
  }
});
window.chrome?.webview?.addEventListener('message',e=>{
  if (typeof e.data === 'string') toast(e.data);
});
async function boot() {
  try {
    worlds = await initialShelf();
    showLibrary();
  } catch (error) {
    app.innerHTML = `<main class="empty"><h2>저장소를 열 수 없습니다</h2><p>${esc(error.message)}</p>${btn('retry','RotateCcw','다시 시도','primary')}</main>`;
    $('button',app).onclick = boot;
    console.error(error);
  }
}
boot();
