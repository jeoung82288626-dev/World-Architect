import { getPage } from './collection.js';
import { icon } from './ui.js';

export function paged(items,page,draw) {
  const {index,offset,total,pages,rows} = getPage(items,page);
  const step=(to,glyph,title)=>`<button type="button" class="icon" data-page="${to}" aria-label="${title}" title="${title}" ${to<0||to>=pages?'disabled':''}>${icon(glyph,16)}</button>`;
  const bar = pages>1?`<div class="pager">
    <small>${offset+1}–${offset+rows.length} / ${total.toLocaleString('ko-KR')}</small>
    <span class="spacer"></span>${step(index-1,'ChevronLeft','이전 페이지')}
    <select aria-label="목록 페이지" data-index-picker>${Array.from({length:pages},(_,i)=>
      `<option value="${i}" ${i===index?'selected':''}>${i+1}</option>`).join('')}</select>
    ${step(index+1,'ChevronRight','다음 페이지')}</div>`:'';
  return bar+rows.map(draw).join('');
}

export function pageEvents(root,select) {
  const go = index=>{ select(Number(index)); root.scrollTop=0; };
  root.addEventListener('click',e=>{
    const button=e.target.closest('[data-page]');
    if (button) go(button.dataset.page);
  });
  root.addEventListener('change',e=>{
    if (e.target.matches('[data-index-picker]')) go(e.target.value);
  });
}
