import { $, modal, options, icon, toast } from './ui.js';
import { downloadFile } from './store.js';
import { manuscript,selections } from './manuscript.js';

export function printText(w,current,category) {
  const choices=selections(w,current);
  if (!choices.length) return toast('먼저 내보낼 기록을 추가해 주세요.');
  const scope=current?'single':category?'category/'+category:choices[0][0];
  let preview;
  const form=modal('원고 내보내기',`<div class="printOptions">
      <label>내보낼 범위<select id="printScope">${options(choices,scope)}</select></label>
      <label class="inline"><input type="checkbox" id="printStars"> 즐겨찾기만</label>
      <label class="inline"><input type="checkbox" id="printStory"> 배경 이야기·분기 결과 포함</label>
      <label class="inline"><input type="checkbox" id="printExtra"> 사용자 지정 항목 포함</label>
      <p>${icon('EyeOff',16)} 작가 메모, 이미지, 연결 정보는 제외됩니다.</p>
      <p>본문에 쓴 비공개 내용은 남습니다. 저장 전에 오른쪽 원고를 확인하세요.</p>
    </div><article class="printPreview"><div class="row between"><b>미리보기</b><small id="printCount"></small></div>
      <pre class="scroll" id="printCopy"></pre></article>`,()=>{
      if (!preview.count) throw new Error('내보낼 기록을 선택하세요.');
      const single=$('#printScope',form).value==='single';
      const text=preview.text.replace(/\r?\n/g,'\r\n');
      downloadFile(new Blob(['\ufeff',text],{type:'text/plain;charset=utf-8'}),single?current.name:w.name+' 원고','.txt');
    },'텍스트 파일로 저장','printDialog');
  const refresh=()=>{
    const scope=$('#printScope',form).value;
    const stars=$('#printStars',form);
    const hide=scope==='single'||['events','scenes','quests'].includes(scope);
    stars.parentElement.hidden=hide;
    preview=manuscript(w,{scope,current,onlyStars:!hide && stars.checked,
      story:$('#printStory',form).checked,custom:$('#printExtra',form).checked});
    $('#printCopy',form).textContent=preview.text || '조건에 맞는 기록이 없습니다.';
    $('#printCopy',form).scrollTop=0;
    $('#printCount',form).textContent=preview.count.toLocaleString('ko-KR')+'건 · UTF-8';
    $('button[type=submit]',form).disabled=!preview.count;
  };
  form.onchange=refresh;
  refresh();
}
