import { btn,empty,esc,icon,options } from './ui.js';
import { inspectWorld } from './checks.js';

export function reviewControls(s) {
  return `<select id="review" aria-label="검토 상태">${options([['open','검토 필요'],['done','확인한 항목']],s.review)}</select>
    <select id="severity" aria-label="유형">${options([['','전체 유형'],['충돌','충돌'],['확인','확인']],s.severity)}</select>`;
}

export function reviewPage(w,s) {
  const issues = inspectWorld(w);
  const open = issues.filter(x=>!x.dismissed);
  const conflicts = open.filter(x=>x.level==='충돌').length;
  const archived = s.review==='done';
  const list = issues.filter(x=>x.dismissed===archived && (!s.severity || x.level===s.severity) &&
    [x.rule,x.description,...x.refs.map(r=>r.name)].join(' ').toLowerCase().includes(s.toolQuery.trim().toLowerCase()));
  return `<div class="scroll"><div class="reviewPage">
    <div class="reviewSummary"><div class="row">
      <strong>${icon('CircleAlert')} 충돌 ${conflicts}건</strong><strong>${icon('Eye')} 확인 ${open.length-conflicts}건</strong>
      <span>${icon('CheckCheck')} 확인한 항목 ${issues.length-open.length}건</span></div>
      <p class="muted">${esc(w.currentEra?.name || '기본 시점')} 기준 · 이름, 사용자 항목, 생몰 시점과 사건, 기록 연결, 퀘스트 순환과 장면 경로를 검사합니다. 서술문 속 모순은 검사하지 않습니다.</p>
    </div>
    ${list.map(x=>`<article class="sheet">
      <div class="row"><span class="checkTag ${x.level==='충돌'?'error':''}">${x.level}</span><h3>${esc(x.rule)}</h3>
      <span class="spacer"></span>${btn('dismissIssue',archived?'RotateCcw':'Check',archived?'다시 검토':'확인 완료','outline compact',x.key)}</div>
      <p>${esc(x.description)}</p><div class="linkList">${x.refs.map(r=>btn(r.action,'ArrowRight',r.kind+' · '+r.name,'compact',r.id)).join('')}</div>
    </article>`).join('') || empty('CircleCheck',s.toolQuery || s.severity ? '일치하는 항목이 없습니다.' : archived?'확인한 항목이 없습니다.':'현재 검사 기준에서 검토할 항목이 없습니다.')}
  </div></div>`;
}
