import { $, $$, modal, icon, esc, empty } from './ui.js';
import { kinds } from './store.js';
import { mapEntries, mapTitle } from './model.js';
import { searchBox, glyphs } from './views.js';
import { paged, pageEvents } from './pager.js';

function searchIndex(w,pins) {
  const areas = new Map(w.regions.map(r=>[r.id,r.name]));
  const categories = new Map(w.categories.map(c=>[c.id,c.name]));
  const row = (item,kind) => ({
    item,kind,action:kind,symbol:glyphs[kind],label:kinds[kind],
    context:kind==='notes'?categories.get(item.category) || '미분류':
      [areas.get(item.region || item.parent),item.role,w.maps.length?mapTitle(w,item.mapId):''].filter(Boolean).join(' · ')
  });
  if (pins) return pins.map(p=>row(p.item,p.kind));
  const result=Object.keys(kinds).flatMap(k=>w[k].map(item=>row(item,k)));
  for (const [list,action,symbol,label] of [
    [mapEntries(w),'switchMap','Map','지도'],[w.events,'showEvent','CalendarDays','사건'],
    [w.eras,'switchEra','History','시대'],[w.scenes,'showScene','Route','장면'],
    [w.quests,'showQuest','ScrollText','퀘스트'],[w.templates,'showTemplate','SquareStack','템플릿'],
    [w.relations,'showRelation','UsersRound','관계']
  ]) for (const item of list) result.push({item,kind:'tools',action,symbol,label,context:item.year || item.status || ''});
  return result;
}

export function finder(world,recents,pins) {
  const rows=searchIndex(world,pins);
  const groups=pins?['people','places']:[...Object.keys(kinds),'tools'];
  const form=modal(pins?'겹친 핀 '+pins.length+'개':'전체 검색',`
    ${searchBox(pins?'이름 또는 역할 검색':'이름, 본문, 작가 메모 검색','query')}
    <div class="findFilters">
      <select aria-label="검색 범위" id="kindFilter"><option value="">전체 종류</option>
        ${groups.map(k=>`<option value="${k}">${kinds[k] || '창작 도구'}</option>`).join('')}</select>
      <label class="inline"><input type="checkbox" id="onlyStars"> 즐겨찾기만</label>
      <span id="found" aria-live="polite"></span>
    </div>
    <div class="results"></div>
    <div class="findHint"><kbd>↑</kbd> <kbd>↓</kbd> 선택 <kbd>Enter</kbd> 열기 <kbd>Esc</kbd> 닫기</div>`,null,'','finder');
  const input=$('#query',form), results=$('.results',form);
  let hits=[],active=0;
  function draw(page) {
    active=0;
    results.innerHTML=paged(hits,page,({item:x,action,symbol,label,context})=>
      `<button type="button" data-action="${action}" data-key="${esc(x.id)}" title="${esc(x.name)}">
        ${icon(symbol)}<span class="lineText"><strong>${esc(x.name)}</strong>${context?`<small>${esc(context)}</small>`:''}</span>
        ${x.favorite?icon('Star',15):''}<small>${label}</small></button>`) ||
      empty('Search','일치하는 기록이 없습니다.');
    results.scrollTop=0;
    $('[data-action]',results)?.classList.add('current');
  }
  function filter() {
    const q=input.value.trim().toLowerCase();
    const scope=$('#kindFilter',form).value;
    const stars=$('#onlyStars',form).checked;
    let recentCount=0;
    const buckets=[[],[],[],[]];
    for (const r of rows) {
      const x=r.item;
      if ((scope && r.kind!==scope) || (stars && !x.favorite)) continue;
      if (!q) {
        const at=recents.indexOf(x.id);
        if (!pins && at>=0) { buckets[0][at]=r; recentCount++; }
        else buckets[x.favorite?1:2].push(r);
        continue;
      }
      const name=x.name.toLowerCase();
      if (name===q) buckets[0].push(r);
      else if (name.startsWith(q)) buckets[1].push(r);
      else if (name.includes(q)) buckets[2].push(r);
      else {
        r.body ??= [r.context,x.note,x.story,x.secret,x.year,x.fields,x.stage,x.birth,x.death,x.owner,
          x.condition,x.objective,x.reward,x.success,x.failure,x.status,x.choices?.map(c=>[c.label,c.condition])].flat(2).join(' ').toLowerCase();
        if (r.body.includes(q)) buckets[3].push(r);
      }
    }
    hits=buckets.flat();
    $('#found',form).textContent=(recentCount?'최근 열람순 · ':'')+hits.length.toLocaleString('ko-KR')+'개';
    draw(0);
  }
  input.oninput=filter;
  $('#kindFilter',form).onchange=filter;
  $('#onlyStars',form).onchange=filter;
  pageEvents(results,draw);
  input.onkeydown=e=>{
    if (e.isComposing || !['ArrowUp','ArrowDown','Enter'].includes(e.key)) return;
    e.preventDefault();
    const buttons=$$('[data-action]',results);
    if (!buttons.length) return;
    if (e.key==='Enter') return buttons[active].click();
    buttons[active].classList.remove('current');
    active=(active+(e.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length;
    buttons[active].classList.add('current');
    buttons[active].scrollIntoView({block:'nearest'});
  };
  filter();
  input.focus();
}
