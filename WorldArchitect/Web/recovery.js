import { $, btn, icon, esc, modal, closeDialog, report, toast } from './ui.js';
import { kinds } from './store.js';
import { checkpoint, listEntries, getEntry, removeEntry } from './vault.js';

const time = value => new Date(value).toLocaleString('ko-KR',{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',year:'numeric'});
function row(entry) {
  const draft = entry.type==='draft';
  const title = draft ? (kinds[entry.kind] || ({quests:'퀘스트',events:'사건',scenes:'장면'})[entry.kind] || '기록')+' · '+entry.name : entry.name;
  return `<div class="restoreRow">
    ${icon(draft?'NotebookPen':entry.type==='manual'?'Bookmark':'History',18)}
    <div class="lineText"><strong title="${esc(title)}">${esc(title)}</strong>
      <small>${time(entry.time)}${draft?'':' · '+esc(entry.summary)}</small></div>
    <button type="button" class="outline compact" data-open="${entry.id}">${draft?'초안 열기':'사본으로 복원'}</button>
    <button type="button" class="icon danger" data-remove="${entry.id}" title="보관함에서 삭제" aria-label="보관함에서 삭제">${icon('Trash2',16)}</button>
  </div>`;
}

export function recovery(w,restore,draft) {
  const form = modal('복구 보관함',`<div class="vaultIntro"><h3>${esc(w.name)}</h3>
    <p>편집을 시작할 때와 이후 15분 간격의 다음 변경 직전, 기록을 삭제하기 전에 자동으로 보관합니다. 자동 복구 지점은 최근 5개까지 남습니다.</p>
    <div class="row"><button class="primary compact" type="button" id="savePoint">${icon('Bookmark',16)}복구 지점 만들기</button>
    ${btn('export','Download','백업 파일 내보내기','outline compact',w.id)}</div></div>
    <p class="vaultNote">이 PC에만 보관됩니다. 다른 기기에서 열려면 백업 파일을 내보내세요. 복원해도 원본은 유지됩니다.</p>
    <div id="storedEntries">불러오는 중…</div>`,null,'','vaultDialog');
  if (w.readIssue) {
    $('.vaultIntro .row',form).remove();
    $('.vaultIntro p',form).textContent='원본을 보호하기 위해 저장과 삭제를 중지했습니다. 이전 지점을 새 세계관으로 복원하세요.';
  }
  const panel = $('#storedEntries',form);
  const draw = async () => {
    const all=await listEntries(w.id);
    const drafts=w.readIssue?[]:all.filter(e=>e.type==='draft');
    const copies=all.filter(e=>e.type!=='draft');
    panel.innerHTML = (drafts.length ? `<h4>임시 원고 · 새 기록으로 저장</h4>${drafts.map(row).join('')}` : '')+
      `<h4>세계관 복구 지점</h4>${copies.map(row).join('') || '<p class="muted">아직 저장된 복구 지점이 없습니다.</p>'}`;
    if (w.readIssue) for (const button of panel.querySelectorAll('[data-remove]')) button.remove();
  };
  form.onclick = async e=>{
    const button = e.target.closest('#savePoint,[data-open],[data-remove]');
    if (!button || form.inert) return;
    form.inert = true;
    const dialog = form.closest('dialog');
    dialog.setAttribute('data-saving','');
    try {
      if (button.id==='savePoint') {
        await checkpoint(w,'직접 저장',true);
        await draw();
        $('#storedEntries h4:last-of-type',form)?.scrollIntoView({block:'nearest'});
      } else if (button.dataset.remove) {
        if (!confirm('이 보관본만 삭제할까요? 삭제한 보관본은 되돌릴 수 없습니다.')) return;
        await removeEntry(w.id,button.dataset.remove);
        await draw();
      } else {
        const found = await getEntry(w.id,button.dataset.open);
        if (!found?.item) { await draw(); throw new Error('보관본을 찾을 수 없습니다.'); }
        if (found.record.type==='draft') {
          closeDialog(true);
          draft(w,found.record,found.item);
        } else {
          await restore(found.item);
          closeDialog(true);
          toast('새 세계관으로 복원했습니다. 원본은 그대로 남아 있습니다.');
        }
      }
    } catch (error) { report(error); }
    finally { dialog.removeAttribute('data-saving'); form.inert=false; }
  };
  draw().catch(report);
}

export async function offerDrafts(world) {
  try {
    const entries = await listEntries(world.id);
    const n = entries.filter(e=>e.type==='draft').length;
    const target = $('[data-action=vault]');
    if (!target || target.dataset.key!==world.id || !n) return;
    target.classList.add('pending');
    target.title='임시 원고 '+n+'개 · 복구 보관함';
    toast('임시 원고 '+n+'개가 있습니다. 상단의 저장 기록에서 열 수 있습니다.');
  } catch { toast('복구 보관함에 접근할 수 없습니다. 백업 파일을 따로 보관하세요.'); }
}
