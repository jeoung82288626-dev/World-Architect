import { $, icon, options, report } from './ui.js';
import { referenceDesk } from './reference.js';
import { saveDraft, removeEntry } from './vault.js';

// The writing view uses the original textareas, preserving selection, undo and Korean IME state.
export function writer(form,world,kind,read,restoredKey,current) {
  const worldId=world.id;
  const dialog = form.closest('dialog');
  const choices = ({
    notes:[['note','본문']],scenes:[['note','장면 내용']],events:[['note','사건 내용']],
    quests:[['objective','목표'],['condition','선행 조건'],['reward','보상'],['success','성공 결과'],['failure','실패 결과']]
  })[kind] || [['note','설명'],['story','배경 이야기'],['secret','작가 메모']];
  const head = $('.modalHead',form);
  $('h2',head).insertAdjacentHTML('afterend',`
    <button type="button" class="compact outline" id="writeMode" title="집중 집필 (F8)">${icon('Maximize',16)}집중 집필</button>`);
  head.insertAdjacentHTML('afterend',`<div class="writingTools">
    <select aria-label="집필 항목" id="writeField">${options(choices,choices[0][0])}</select>
    <span id="letterCount"></span><span class="spacer"></span><span id="draftStatus" role="status"></span>
  </div>`);
  const toggle = $('#writeMode',form);
  const pick = $('#writeField',form);
  const status = $('#draftStatus',form);
  const count = $('#letterCount',form);
  const field = () => form.elements[pick.value];
  referenceDesk(form,world,field,current);
  const updateCount = () => {
    // Count Unicode code points without allocating an array for a long manuscript.
    const text = field().value;
    let length = 0;
    for (const char of text) length++;
    count.textContent = length.toLocaleString('ko-KR')+'자';
  };
  function position(focus) {
    for (const old of form.querySelectorAll('.writingPath')) old.classList.remove('writingPath');
    const area = field();
    if (focus) {
      for (let node=area.parentElement;node && !node.classList.contains('modalBody');node=node.parentElement)
        node.classList.add('writingPath');
    }
    area.focus({preventScroll:true});
    if (!focus) area.scrollIntoView({block:'nearest'});
    updateCount();
  }
  toggle.onclick = () => {
    const focus = dialog.classList.toggle('writing');
    toggle.innerHTML = focus ? icon('Minimize',16)+'기본 편집' : icon('Maximize',16)+'집중 집필';
    toggle.setAttribute('aria-pressed',String(focus));
    toggle.title = focus ? '기본 편집 (F8)' : '집중 집필 (F8)';
    position(focus);
  };
  form.addEventListener('keydown',e=>{
    if (e.isComposing) return;
    if (e.key==='F8' || (e.key==='Escape' && dialog.classList.contains('writing'))) {
      e.preventDefault();
      toggle.click();
    }
  });
  form.addEventListener('focusin',e=>{
    if (choices.some(([key])=>key===e.target.name)) { pick.value=e.target.name; updateCount(); }
  });
  form.addEventListener('invalid',()=>{ if (dialog.classList.contains('writing')) toggle.click(); },true);
  pick.onchange = () => position(dialog.classList.contains('writing'));
  updateCount();

  // One draft per editor session, including independent windows editing the same record.
  const key = crypto.randomUUID();
  let timer,limit,sequence=0,closed=false,written=false;
  let pending = Promise.resolve();
  status.textContent = restoredKey?'복구한 초안 · 새 기록으로 저장':'Ctrl+S로 저장';
  function flush() {
    clearTimeout(timer);
    clearTimeout(limit);
    limit=null;
    const version=sequence;
    pending=pending.then(async()=>{
      if (closed) return;
      const item=await read();
      if (closed) return;
      await saveDraft(worldId,key,kind,item);
      written=true;
      if (sequence===version) status.textContent='임시 저장됨';
    }).catch(()=> { status.textContent='임시 저장 실패 · Ctrl+S로 저장하세요'; });
  }
  form.onDraft = () => {
    sequence++;
    clearTimeout(timer);
    updateCount();
    status.textContent = '작성 중';
    timer=setTimeout(flush,750);
    limit ??= setTimeout(flush,10000);
  };
  form.onDispose = saved=>{
    clearTimeout(timer);
    clearTimeout(limit);
    closed=true;
    pending.then(async()=>{
      if (written) await removeEntry(worldId,key);
      if (saved && restoredKey) await removeEntry(worldId,restoredKey);
    }).catch(report);
  };
}
