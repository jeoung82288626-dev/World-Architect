import { id, newWorld, colors, stages, kinds } from './store.js';
import { $, $$, esc, icon, input, select, options, area, modal, pictureField, pictures, thumbnail, markDirty } from './ui.js';
import { mapScene, mapTitle, mapEntries, canMoveTo, templateKinds } from './model.js';
import { paged, pageEvents } from './pager.js';
import { writer } from './writer.js';
import { appearance, applyTheme, sizes, themes, typefaces } from './theme.js';

const titleAttrs = 'required maxlength="90" autofocus';
const stageField = item => select('stage','작성 상태',stages.map(x => [x,x]),item.stage || '작성 중');

export function themeForm(config, save) {
  const prefs = appearance(config);
  const form = modal('화면 테마', `<div class="themeGrid">${Object.entries(themes).map(([key,[name,bg,accent]]) =>
    `<label class="themeChoice"><input type="radio" name="theme" value="${key}" ${prefs.theme === key ? 'checked' : ''}>
    <span style="background:${bg};color:${accent}">가</span>${name}</label>`).join('')}</div>
    <div class="pair" id="customStyle">
      ${input('base','배경색',prefs.base,'type="color"')}
      ${input('accent','강조색',prefs.accent,'type="color"')}</div>
    <div class="pair fontSettings">${select('font','글꼴',typefaces,prefs.font)}
      ${select('size','글자 크기',sizes.map(n=>[n,n+' px']),prefs.size)}</div>
    <div class="themePreview" aria-label="글꼴 미리보기">
      <h3>루멘 왕도</h3><p>두 강이 만나는 언덕에 오래된 성이 서 있다.</p>
    </div>`, save, '적용','themeEditor');
  const preview = $('.themePreview',form);
  const update = () => {
    const values = Object.fromEntries(new FormData(form));
    $('#customStyle',form).hidden = values.theme !== 'custom';
    applyTheme(values,preview);
    form.elements.font.options[0].textContent = values.theme==='book' ? '기본 · 명조체' : '기본 · 프리텐다드';
  };
  form.oninput = update;
  update();
}

export function worldForm(current, save) {
  const form = modal(current ? '세계관 편집' : '새 세계관', `
    ${input('name','세계관 이름',current?.name,titleAttrs+' placeholder="세계관의 이름을 입력하세요"')}
    ${area('summary','소개',current?.summary,'세계관을 한두 문장으로 소개해 보세요.',2)}
    ${current ? input('mapName','기본 지도 이름',mapTitle(current,''),'required maxlength="90"') : ''}
    ${pictureField('map','기본 지도 이미지 · 필수')}
    ${current ? '<small>지도 교체 시 경계와 핀은 기존 상대 위치에 유지됩니다.</small>' : '<small>PNG, JPG, WebP, GIF, BMP 파일을 사용할 수 있습니다.</small>'}
    ${pictureField('cover','대표 이미지 · 선택')}`,
  async data => {
    const [map] = await getMap();
    if (!map) throw new Error('사용할 지도 이미지를 선택해 주세요.');
    const [cover] = await getCover();
    const world = current ? {...current} : newWorld(data.name,map);
    if (current) world.mapName = data.mapName || '세계 지도';
    Object.assign(world,{ name:data.name, summary:data.summary, map, cover, preview:await thumbnail(cover || map) });
    await save(world);
  },current ? '저장' : '세계관 만들기');
  const getMap = pictures(form,'map',[current?.map]);
  const getCover = pictures(form,'cover',[current?.cover]);
}

function regionOptions(world, exclude) {
  const list = [];
  function visit(parent, depth) {
    for (const area of world.regions) {
      if ((area.parent || '') === parent && area.id !== exclude) {
        list.push([area.id, '　'.repeat(depth)+area.name]);
        visit(area.id,depth+1);
      }
    }
  }
  visit('',0);
  return [['','지정 안 함'],...list];
}

export function regionForm(world, item, save) {
  const color = item.color || colors[0];
  const form = modal(item.id ? '지역 편집' : '새 지역', `
    ${input('name','지역 이름',item.name,titleAttrs+' autocomplete="off" spellcheck="false"')}
    <div class="pair">${select('parent','상위 지역',regionOptions(world,item.id),item.parent)}
    ${input('owner','지배 세력',item.owner,'maxlength="100" placeholder="예) 북부 연합"')}</div>
    <section class="regionPicture">
      ${pictureField('image','지역 이미지')}
      <small>지역을 선택하면 이 이미지가 지도 자리에 열립니다.</small>
    </section>
    <div class="regionColors"><b>영역 색상</b><div class="colors">${colors.map(c =>
      `<button type="button" style="background:${c}" data-color="${c}" aria-label="색상 ${c}"></button>`).join('')}
      <input type="color" name="color" value="${color}" aria-label="직접 색상 선택"></div>
      <label class="inline"><input type="checkbox" name="locked" ${item.locked ? 'checked' : ''}> 경계 잠금</label></div>
    ${area('note','지역 설명',item.note,'지형, 역사, 주요 사건 등',3)}`,
    async data => {
      const [image] = await getImage();
      await save({ ...item, ...data, image, id:item.id || id(), locked:Boolean(data.locked) });
    },'저장','regionEditor');
  form.autocomplete = 'off';
  const getImage = pictures(form,'image',[item.image]);
  const swatches = $$('[data-color]',form);
  const update = () => swatches.forEach(b => b.classList.toggle('chosen',b.dataset.color === form.elements.color.value));
  swatches.forEach(b => b.onclick = () => {
    form.elements.color.value = b.dataset.color;
    markDirty();
    update();
  });
  form.elements.color.oninput = update;
  update();
}

export function categoryForm(item, save) {
  modal(item.id ? '카테고리 편집' : '카테고리 추가', `
    ${input('name','카테고리 이름',item.name,titleAttrs)}
    <label class="inline"><input type="checkbox" name="pinned" ${item.pinned ? 'checked' : ''}> 상단바에 고정</label>`,
    data => save({...item,id:item.id || id(),name:data.name,pinned:Boolean(data.pinned)}));
}

export function allItems(world) {
  return Object.keys(kinds).flatMap(kind => world[kind].map(item => ({...item,kind})));
}

export function linksField(world,current) {
  if (!Object.keys(kinds).some(kind=>world[kind].some(e=>e.id!==current.id))) return '';
  return `<details class="connections"><summary>관련 기록 연결 <span></span></summary>
    <input id="filterLinks" type="search" aria-label="연결할 기록 검색" placeholder="지역, 인물, 장소, 설정 검색">
    <div class="linkOptions"></div><div hidden class="chosenLinks"></div></details>`;
}

export function setupLinks(form,world,current) {
  const group=$('.connections',form);
  if (!group) return;
  const input=$('#filterLinks',group), host=$('.linkOptions',group);
  const valid=new Set(Object.keys(kinds).flatMap(kind=>world[kind].map(x=>x.id)));
  const selected=new Set((current.links || []).filter(key=>key!==current.id && valid.has(key)));
  let list;
  const sync=()=>{
    $('.chosenLinks',group).innerHTML=[...selected].map(key=>`<input type="hidden" name="links" value="${esc(key)}">`).join('');
    $('summary span',group).textContent=selected.size ? `· ${selected.size}개` : '';
  };
  const draw=page=>{
    list ??= allItems(world).filter(x=>x.id!==current.id).map(entry=>({
      ...entry,info:kinds[entry.kind]+(entry.kind!=='notes' && world.maps.length ? ' · '+mapTitle(world,entry.mapId):'')
    })).sort((a,b)=>Number(selected.has(b.id))-Number(selected.has(a.id)));
    const q=input.value.trim().toLowerCase();
    const entries=q ? list.filter(x=>(x.name+' '+x.info).toLowerCase().includes(q)) : list;
    host.innerHTML=paged(entries,page,x=>
      `<label class="inline"><input type="checkbox" value="${esc(x.id)}" ${selected.has(x.id)?'checked':''}>
        ${esc(x.name)} <small>${esc(x.info)}</small></label>`) || '<small>일치하는 결과가 없습니다.</small>';
    host.scrollTop=0;
  };
  form.linkSet=selected;
  form.toggleLink=key=>{
    if (!valid.has(key)) return;
    if (selected.has(key)) selected.delete(key);
    else selected.add(key);
    sync();
    if (list) draw(0);
    markDirty();
  };
  group.ontoggle=()=>{ if (group.open && !list) draw(0); };
  input.oninput=()=>draw(0);
  host.onchange=e=>{
    if (e.target.type!=='checkbox') return;
    if (e.target.checked) selected.add(e.target.value);
    else selected.delete(e.target.value);
    sync();
  };
  pageEvents(host,draw);
  sync();
}

function extraField([name, value] = []) {
  return `<div class="customField" role="group">
    <div class="fieldHead">
      <input aria-label="항목 이름" placeholder="항목 이름 (예: 퀘스트)" list="fieldNames"
        value="${esc(name)}" maxlength="60" autocomplete="off">
      <button type="button" class="icon" data-field="up" title="위로 이동" aria-label="위로 이동">${icon('ArrowUp',16)}</button>
      <button type="button" class="icon" data-field="down" title="아래로 이동" aria-label="아래로 이동">${icon('ArrowDown',16)}</button>
      <button type="button" class="icon danger" data-field="remove" title="항목 삭제" aria-label="항목 삭제">${icon('Trash2',16)}</button>
    </div>
    <textarea aria-label="항목 내용" rows="2" placeholder="내용을 입력하세요.">
${esc(value)}</textarea>
  </div>`;
}

function recordDetails(current, note = false) {
  return `<div class="narrative" ${note?'hidden':''}>${area('story','배경 이야기',current.story,'',3)}
    ${area('secret','작가 메모',current.secret,'상세 화면에서는 접어서 표시됩니다.',2)}</div>
    <datalist id="fieldNames">
      <option value="퀘스트"><option value="소속"><option value="성격"><option value="특이사항"><option value="주요 사건">
    </datalist>
    <section class="customSection">
      <b>사용자 지정 항목</b>
      <div class="extraFields">${(current.fields || []).map(extraField).join('')}</div>
    </section>`;
}

function fieldValues(form) {
  return $$('.customField',form)
    .map(row => [$('input',row).value.trim(), $('textarea',row).value])
    .filter(([name, value]) => name || value.trim());
}

function setupFields(form, templates = []) {
  const list = $('.extraFields', form);
  $('footer', form).insertAdjacentHTML('afterbegin',
    `<button type="button" class="outline" id="addField">${icon('Plus')} 항목 추가</button>`);
  const add = $('#addField', form);

  function updateControls() {
    for (const row of list.children) {
      $('[data-field="up"]', row).disabled = row === list.firstElementChild;
      $('[data-field="down"]', row).disabled = row === list.lastElementChild;
    }
  }

  add.onclick = () => {
    list.insertAdjacentHTML('beforeend', extraField());
    updateControls();
    const row = list.lastElementChild;
    row.scrollIntoView({ block:'nearest' });
    $('input', row).focus({ preventScroll:true });
    markDirty();
  };

  list.onclick = event => {
    const button = event.target.closest('[data-field]');
    if (!button || button.disabled) return;
    const row = button.closest('.customField');
    const action = button.dataset.field;
    if (action === 'remove') {
      if ($('textarea',row).value.trim() && !confirm('이 항목과 입력한 내용을 지울까요?')) return;
      const neighbor = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      (neighbor ? $('input', neighbor) : add).focus();
    } else {
      if (action === 'up') row.previousElementSibling.before(row);
      else row.nextElementSibling.after(row);
      row.scrollIntoView({ block:'nearest' });
      $('input', row).focus({ preventScroll:true });
    }
    updateControls();
    markDirty();
  };
  const apply = $('#applyTemplate',form);
  if (apply) {
    const pick = $('#templateChoice',form);
    pick.onchange = () => apply.disabled = !pick.value;
    apply.onclick = () => {
      const t = templates.find(x=>x.id === pick.value);
      if (!t) return;
      for (const key of ['note','story','secret']) {
        const box = form.elements[key];
        if (!box.value && t[key]) box.value = t[key];
      }
      const existing = [...list.children];
      for (const pair of t.fields) {
        const at = existing.findIndex(row=>$('input',row).value.trim() === pair[0]);
        if (at < 0) list.insertAdjacentHTML('beforeend', extraField(pair));
        else {
          const box = $('textarea',existing.splice(at,1)[0]);
          if (!box.value) box.value = pair[1];
        }
      }
      updateControls();
      markDirty();
      $('#templateStatus',form).textContent = '적용했습니다. 작성 중이던 내용은 유지됩니다.';
      pick.value = '';
      apply.disabled = true;
    };
  }
  updateControls();
}

export function templateForm(item, save) {
  const form = modal(item.id?'템플릿 편집':'새 템플릿',`
    <div class="pair">${input('name','템플릿 이름',item.name,titleAttrs)}
      ${select('kind','사용할 기록',templateKinds.map(k=>[k,kinds[k]]),item.kind)}</div>
    <p class="muted">반복해서 쓸 항목을 추가하세요. 내용을 입력하면 새 기록의 기본값으로 채워집니다.</p>
    ${area('note','설명 또는 본문',item.note,'',3)}
    ${recordDetails(item,item.kind==='notes')}`,
    data => {
      const fields = fieldValues(form);
      if (fields.some(([name])=>!name)) throw new Error('항목 이름을 입력해 주세요.');
      if (data.kind==='notes') data.story = data.secret = '';
      if (!fields.length && !data.note && !data.story && !data.secret) throw new Error('내용을 입력하거나 항목을 하나 이상 추가해 주세요.');
      return save({...data,id:item.id || id(),fields});
    },'저장','recordEditor');
  form.elements.kind.onchange = () => $('.narrative',form).hidden = form.elements.kind.value==='notes';
  setupFields(form);
}

export function recordForm(world, kind, current, save, restoredKey) {
  const person = kind === 'people';
  const note = kind === 'notes';
  const categoryOptions = [['','미분류'],...world.categories.map(c=>[c.id,c.name])];
  const name = input('name',note ? '제목' : kinds[kind]+' 이름',current.name,titleAttrs);
  const location = select('region','소속 지역',regionOptions(mapScene(world,current.mapId || '')),current.region);
  const image = pictureField('image',person ? '프로필 이미지' : '장소 이미지');
  const movable = !note && world.maps.length && (current.id || !(current.point || current.regionPoint));
  const destination = movable ? select('mapId','소속 지도',mapEntries(world)
    .filter(m=>canMoveTo(world,current,m.id)).map(m=>[m.id,m.name]),current.mapId || '') : '';
  let fields;
  if (person) {
    fields = `<div class="pair">${name}${input('role','직업 · 역할',current.role,'maxlength="100"')}</div>
      <div class="pair">${location}${select('importance','중요도',[5,4,3,2,1].map(n => [String(n),'★'.repeat(n)]),String(current.importance || 3))}</div>
      ${image}${area('note','인물 설명',current.note,'외모, 성격, 소속 등',3)}
      <div class="pair">${input('birth','출생 시점 · 선택',current.birth,'placeholder="예) 제국력 198년"')}
        ${input('death','사망 시점 · 선택',current.death,'placeholder="예) 제국력 254년"')}</div>
      <small>시점을 적으면 연표의 관련 사건과 생몰 시점을 비교합니다.</small>
      ${recordDetails(current)}
      ${stageField(current)}`;
  } else if (note) {
    fields = `${name}<div class="pair">${select('category','카테고리',categoryOptions,current.category)}
      ${stageField(current)}</div>${area('note','본문',current.note,'세계관의 설정을 기록하세요.',9)}
      ${pictureField('images','첨부 이미지',true)}${input('year','시점 · 연도',current.year,'placeholder="예: 제국력 225년"')}
      ${recordDetails(current,true)}`;
  } else {
    fields = `<div class="pair">${name}${location}</div>${image}
      ${area('note','장소 설명',current.note,'',3)}
      ${recordDetails(current)}`;
  }
  const templates = world.templates.filter(t=>t.kind === kind);
  const choose = templates.length ? `<div class="templatePicker"><div class="row">
    ${icon('SquareStack')}<select id="templateChoice" aria-label="템플릿 선택">
    ${options([['','템플릿 선택'],...templates.map(t=>[t.id,t.name])],'')}</select>
    <button id="applyTemplate" class="outline compact" type="button" disabled>적용</button></div>
    <small id="templateStatus" role="status"></small></div>` : '';
  const scope = world.eras.length && !note ? `<p class="muted">지도 위치와 소속 지역은 ‘${esc(world.currentEra?.name || '기본 시점')}’에만 적용됩니다. 다른 내용은 모든 시대가 공유합니다.</p>` : '';
  const form = modal(kinds[kind] + (current.id ? ' 편집' : ' 추가'), scope + choose + destination + fields + linksField(world,current), async data => {
    const item = { ...current,...data, id:current.id || id(), fields:fieldValues(form), links:new FormData(form).getAll('links') };
    const photos = await getImages();
    if (note) {
      item.images = photos;
      delete item.story;
      delete item.secret;
    } else {
      item.image = photos[0];
      if (current.region !== item.region) delete item.regionPoint;
      if ((current.mapId || '') !== (item.mapId || '')) {
        if (!canMoveTo(world,item,item.mapId)) throw new Error('하위 지도로 이동할 수 없습니다.');
        delete item.point;
      }
    }
    if (person) {
      item.importance = Number(data.importance);
      if (current.region !== item.region) delete item.point;
    }
    await save(item);
  },'저장','recordEditor');
  const getImages = note ? pictures(form,'images',current.images) : pictures(form,'image',[current.image]);
  setupFields(form,templates);
  setupLinks(form,world,current);
  writer(form,world,kind,async()=>{
    const data = new FormData(form);
    const media = await getImages();
    return {...Object.fromEntries(data), mapId:data.get('mapId') ?? current.mapId ?? '',
      fields:fieldValues(form),links:data.getAll('links'), ...(note?{images:media}:{image:media[0]})};
  },restoredKey,current.id);
  if (movable) {
    const selectMap = form.elements.mapId;
    selectMap.insertAdjacentHTML('afterend','<small hidden>저장한 후 새 지도에서 위치를 찍어 주세요.</small>');
    selectMap.onchange = () => {
      const same = selectMap.value === (current.mapId || '');
      selectMap.nextElementSibling.hidden = same || !current.id;
      form.elements.region.innerHTML = options(regionOptions(mapScene(world,selectMap.value)),same?current.region:'');
    };
  }
}
