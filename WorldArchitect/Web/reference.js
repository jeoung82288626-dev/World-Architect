import { $, esc, icon } from './ui.js';

const sources={
  people:['인물','UserRound'],places:['장소','MapPin'],regions:['지역','Map'],
  notes:['설정','BookOpen'],events:['사건','CalendarDays'],quests:['퀘스트','ScrollText'],scenes:['장면','Route']
};

// This is a read-only companion to the live form. It never opens a second editor.
export function referenceDesk(form,world,field,current) {
  const dialog=form.closest('dialog');
  const toggle=document.createElement('button');
  toggle.type='button';
  toggle.className='compact';
  toggle.id='showReferences';
  toggle.title='자료 찾기 (F9)';
  toggle.setAttribute('aria-expanded','false');
  toggle.innerHTML=icon('BookMarked',16)+'자료 찾기';
  $('#writeMode',form).before(toggle);
  let desk, pool, input, results, preview, filter, chosen, limit;

  function init() {
    pool=[];
    const areas=new Map(world.regions.map(r=>[r.id,r.name]));
    const categories=new Map(world.categories.map(c=>[c.id,c.name]));
    for (const [kind,[label,symbol]] of Object.entries(sources)) {
      for (const item of world[kind]) {
        if (item.id===current) continue;
        const context=[item.role,areas.get(item.region||item.parent),categories.get(item.category),item.year,item.status].filter(Boolean).join(' · ');
        pool.push({item,kind,label,symbol,context});
      }
    }
    pool.sort((a,b)=>Number(form.linkSet?.has(b.item.id)||false)-Number(form.linkSet?.has(a.item.id)||false) ||
      Number(!!b.item.favorite)-Number(!!a.item.favorite));
    desk=document.createElement('aside');
    desk.className='referenceDesk';
    desk.setAttribute('aria-label','집필 참고 자료');
    desk.innerHTML=`<div class="refBar"><strong>참고 자료</strong>
      <button type="button" class="icon" id="hideRef" aria-label="자료 닫기" title="닫기 (F9)">${icon('X',16)}</button></div>
      <div class="refSearch"><div class="searchBox">${icon('Search',16)}<input id="refQuery" type="search" autocomplete="off"
        aria-label="참고할 기록 검색" placeholder="이름·본문 검색"></div>
      <select id="refKind" aria-label="자료 종류"><option value="">전체</option>${Object.entries(sources).map(([k,[l]])=>`<option value="${k}">${l}</option>`).join('')}</select></div>
      <div class="refHits scroll"></div><article class="refPreview scroll"></article><div class="refTools"></div>`;
    $('.modalBody',form).after(desk);
    input=$('#refQuery',desk);
    filter=$('#refKind',desk);
    results=$('.refHits',desk);
    preview=$('.refPreview',desk);
    $('#hideRef',desk).onclick=()=>toggle.click();
    filter.onchange=input.oninput=()=>draw(true);
    input.onkeydown=e=>{
      if (e.isComposing || !['ArrowUp','ArrowDown','Enter'].includes(e.key)) return;
      e.preventDefault();
      if (e.key==='Enter') return preview.querySelector('h3')?.focus();
      const rows=[...results.querySelectorAll('[data-ref]')];
      if (!rows.length) return;
      const index=rows.findIndex(r=>r.classList.contains('active'));
      const next=rows[(index+rows.length+(e.key==='ArrowDown'?1:-1))%rows.length];
      next.click();
      next.scrollIntoView({block:'nearest'});
    };
    results.onclick=e=>{
      const el=e.target.closest('button');
      if (el?.hasAttribute('data-more')) { limit+=40; draw(false); input.focus({preventScroll:true}); return; }
      if (el?.dataset.ref) choose(pool[Number(el.dataset.ref)]);
    };
    $('.refTools',desk).onclick=e=>{
      const command=e.target.closest('button')?.id;
      if (!chosen || !command) return;
      const item=chosen.item;
      if (command==='refLink') {
        form.toggleLink(item.id);
        tools();
        $('#refLink',desk)?.focus({preventScroll:true});
        return;
      }
      const box=field(),name=item.name;
      box.focus();
      box.setRangeText(name,box.selectionStart,box.selectionEnd,'end');
      box.dispatchEvent(new Event('input',{bubbles:true}));
    };
  }

  function draw(reset) {
    if (reset) { limit=40; results.scrollTop=0; }
    const q=input.value.trim().toLowerCase();
    const hits=[], secondary=[];
    for (const [index,row] of pool.entries()) {
      if (filter.value && row.kind!==filter.value) continue;
      if (!q || row.item.name.toLowerCase().includes(q)) hits.push(index);
      else {
        const x=row.item;
        row.text ??= [row.context,x.note,x.story,x.fields,x.objective,x.condition,x.owner].flat(2).join(' ').toLowerCase();
        if (row.text.includes(q)) secondary.push(index);
      }
    }
    const matches=hits.concat(secondary);
    const page=matches.slice(0,limit);
    results.innerHTML=page.map(i=>{
      const r=pool[i];
      return `<button type="button" data-ref="${i}">${icon(r.symbol,15)}<span>${esc(r.item.name)}</span><small>${r.label}</small></button>`;
    }).join('') + (page.length<matches.length ? `<button type="button" data-more>더 보기 · ${matches.length-page.length}개</button>` : '');
    choose(!reset && chosen ? chosen : pool[page[0]]);
  }

  function tools() {
    const available=form.linkSet && ['regions','places','people','notes'].includes(chosen?.kind);
    const linked=available && form.linkSet.has(chosen.item.id);
    $('.refTools',desk).innerHTML=chosen?`<button type="button" class="outline compact" id="refInsert">${icon('CornerDownRight',15)}이름 삽입</button>
      ${available?`<button type="button" class="compact ${linked?'':'primary'}" id="refLink" aria-pressed="${linked}">${icon(linked?'Check':'Link2',15)}${linked?'연결 해제':'기록 연결'}</button>`:''}`:'';
  }

  function choose(row) {
    chosen=row;
    for (const button of results.querySelectorAll('[data-ref]'))
      button.classList.toggle('active',pool[Number(button.dataset.ref)]===row);
    const section=(title,value)=>value?`<h4>${esc(title)}</h4><p>${esc(value)}</p>`:'';
    const x=row?.item;
    preview.innerHTML=!x?'<p class="muted">참고할 기록이 없습니다.</p>':
      `<small>${esc([row.label,row.context].filter(Boolean).join(' · '))}</small>
      <h3 tabindex="-1">${esc(x.name)}</h3>
      ${x.note?`<p>${esc(x.note)}</p>`:''}
      ${section('배경 이야기',x.story)}${section('지배 세력',x.owner)}
      ${section('선행 조건',x.condition)}${section('목표',x.objective)}${section('보상',x.reward)}
      ${section('성공 결과',x.success)}${section('실패 결과',x.failure)}
      ${(x.fields||[]).map(([k,v])=>section(k,v)).join('')}
      ${x.secret?`<details><summary>작가 메모</summary><p>${esc(x.secret)}</p></details>`:''}`;
    preview.scrollTop=0;
    tools();
  }

  toggle.onclick=()=>{
    const open=dialog.classList.toggle('referencing');
    toggle.setAttribute('aria-expanded',String(open));
    if (open) {
      if (!desk) { init(); draw(true); }
      else tools();
      input.focus();input.select();
    } else field().focus();
  };
  form.addEventListener('keydown',e=>{
    if (e.isComposing) return;
    if (e.key==='F9' || (e.key==='Escape' && dialog.classList.contains('referencing') && desk?.contains(e.target))) {
      e.preventDefault();e.stopImmediatePropagation();
      toggle.click();
    }
  },true);
}
