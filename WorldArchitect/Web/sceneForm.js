import { $, $$, area, input, options, select, icon, esc, markDirty, modal } from './ui.js';
import { linksField, setupLinks } from './forms.js';
import { id } from './store.js';
import { writer } from './writer.js';
import { sceneTypes } from './model.js';

export function sceneForm(w,item,from,save,restoredKey) {
  const targets = w.scenes.filter(s=>s.id!==item.id);
  const pairs = list=>[['','선택 안 함'],...list.map(x=>[x.id,x.name])];
  const command = (action,symbol,title)=>`<button type="button" class="icon" data-choice="${action}" aria-label="${title}" title="${title}">${icon(symbol,16)}</button>`;
  const choice = (c={})=>`<div class="choiceRow">
    <div class="row"><input aria-label="선택지 이름" placeholder="선택지 이름" value="${esc(c.label)}" required maxlength="90">
      ${command('up','ArrowUp','위로 이동')}${command('down','ArrowDown','아래로 이동')}${command('remove','Trash2','선택지 삭제')}</div>
    <div class="pair"><input aria-label="선택 조건" placeholder="조건 · 선택" value="${esc(c.condition)}">
      <select aria-label="이어질 장면" required>${options([['','이어질 장면'],...targets.map(s=>[s.id,s.name])],c.target)}</select></div>
    </div>`;
  const form = modal(item.id?'장면 편집':from?'다음 장면 추가':'새 장면',`
    ${from?`<div class="incoming"><b>${esc(from.name)}에서 이어지는 선택지</b>
      <div class="pair">${input('incoming','선택지 이름',item.incoming ?? '다음으로','required maxlength="90"')}
      ${input('when','조건 · 선택',item.when)}</div></div>`:''}
    <div class="pair">${input('name','장면 제목',item.name,'required maxlength="90" autofocus')}
    ${select('type','유형',sceneTypes.map(t=>[t,t]),item.type || (w.scenes.length?'장면':'시작'))}</div>
    ${area('note','장면 내용',item.note,'장소, 대사, 독자가 마주할 사건을 적어 보세요.',4)}
    <div><div class="row between"><b>이 장면의 선택지</b><button type="button" class="outline compact" id="addChoice">${icon('Plus',16)} 선택지 추가</button></div>
    <div class="choiceList">${(item.choices || []).map(choice).join('')}</div>
    <small>기존 장면을 연결하거나, 저장 후 ‘다음 장면 추가’로 새 장면을 이어 쓰세요.</small></div>
    <div class="pair">${select('event','관련 사건',pairs(w.events),item.event)}
    ${select('quest','관련 퀘스트',pairs(w.quests),item.quest)}</div>${linksField(w,item)}`,
    ({incoming,when,...data},form)=>{
      const choices = $$('.choiceRow',form).map(row=>{
        const [label,condition] = $$('input',row);
        return {label:label.value.trim(),condition:condition.value.trim(),target:$('select',row).value};
      });
      if ((from && !incoming) || choices.some(c=>!c.label || !c.target)) throw new Error('선택지 이름과 이어질 장면을 확인해 주세요.');
      if (data.type==='결말' && choices.length) throw new Error('결말로 지정하려면 이 장면의 선택지를 먼저 삭제해 주세요.');
      const record = {...data,id:item.id || id(),links:new FormData(form).getAll('links'),choices};
      return save(record,from && {label:incoming,condition:when,target:record.id});
    },'저장','recordEditor');
  setupLinks(form,w,item);
  writer(form,w,'scenes',()=>{
    const data=new FormData(form);
    const choices=$$('.choiceRow',form).map(row=>{
      const [label,condition]=$$('input',row);
      return {label:label.value,condition:condition.value,target:$('select',row).value};
    });
    return {...Object.fromEntries(data),links:data.getAll('links'),choices,origin:from?.id};
  },restoredKey,item.id);
  const list = $('.choiceList',form);
  const add = $('#addChoice',form);
  function update() {
    add.disabled = !targets.length || form.elements.type.value==='결말';
    for (const row of list.children) {
      $('[data-choice=up]',row).disabled = row===list.firstElementChild;
      $('[data-choice=down]',row).disabled = row===list.lastElementChild;
    }
  }
  add.onclick = ()=>{
    list.insertAdjacentHTML('beforeend',choice());
    update();
    $('input',list.lastElementChild).focus();
    markDirty();
  };
  list.onclick = e=>{
    const button = e.target.closest('[data-choice]');
    if (!button || button.disabled) return;
    const row = button.closest('.choiceRow');
    if (button.dataset.choice==='remove') row.remove();
    else if (button.dataset.choice==='up') row.previousElementSibling.before(row);
    else row.nextElementSibling.after(row);
    update();
    markDirty();
  };
  form.elements.type.onchange = update;
  update();
}
