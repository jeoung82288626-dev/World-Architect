import { id, kinds } from './store.js';
import { $, input, area, select, modal, pictureField, pictures, esc } from './ui.js';
import { writer } from './writer.js';
import { linksField, setupLinks } from './forms.js';
import { attachmentCheck, mapTitle, questTypes, questStates } from './model.js';

const required = 'required maxlength="90" autofocus';
const optional = [['','지정 안 함']];
const pairs = strings => strings.map(s=>[s,s]);
function recordChoices(w,groups) {
  return groups.flatMap(group=>w[group].map(x=>[x.id,
    [x.name,groups.length>1?kinds[group]:'',w.maps.length?mapTitle(w,x.mapId):''].filter(Boolean).join(' · ')]));
}

export function mapForm(w, item, save) {
  const allowed = attachmentCheck(w,item.id);
  const choices = recordChoices(w,['regions','places']).filter(([key])=>allowed(key));
  const form = modal(item.id?'지도 편집':item.anchor?'하위 지도 추가':'새 지도',`
    ${input('name','지도 이름',item.name,required)}
    ${select('anchor','연결할 지역 또는 장소',[['','독립 지도'],...choices],item.anchor)}
    <small>연결한 지역이나 장소에서 이 지도를 바로 열 수 있습니다.</small>
    ${pictureField('image','지도 이미지 · 필수')}
    ${item.id?'<small>이미지를 바꿔도 경계와 핀의 상대 위치는 유지됩니다.</small>':''}`,
    async data=>{
      const [image] = await files();
      if (!image) throw new Error('지도 이미지를 선택해 주세요.');
      if (!allowed(data.anchor)) throw new Error('다른 지역 또는 장소를 선택해 주세요.');
      await save({...data,id:item.id || id(),image});
    });
  const files = pictures(form,'image',[item.image]);
}

export function relationForm(w,item,save) {
  const people = recordChoices(w,['people']);
  const from = item.from || people[0][0];
  const to = item.to || people.find(([key])=>key!==from)[0];
  modal(item.id?'관계 편집':'새 관계',`
    <div class="pair">${select('from','시작 인물',people,from)}${select('to','상대 인물',people,to)}</div>
    ${input('name','관계 이름',item.name,'required maxlength="50" list="relations" autofocus placeholder="예) 사제, 동료, 짝사랑"')}
    <datalist id="relations"><option value="가족"><option value="친구"><option value="연인"><option value="사제"><option value="적대"><option value="동맹"><option value="경쟁"></datalist>
    <div class="pair">${select('direction','방향',[['both','서로 ↔'],['one','시작 → 상대']],item.mutual===false?'one':'both')}
      ${input('color','연결선 색상',item.color || '#c78a46','type="color"')}</div>
    ${area('note','관계 설명',item.note,'두 인물이 만난 계기나 관계가 달라진 이유를 기록하세요.')}`,
    ({direction,...data})=>{
      if (data.from === data.to) throw new Error('서로 다른 인물을 선택해 주세요.');
      return save({...data, id:item.id || id(), mutual:direction==='both'});
    });
}

export function eventForm(w,item,save,restoredKey) {
  const form = modal(item.id?'사건 편집':'새 사건',`
    ${input('name','사건 이름',item.name,required)}
    <div class="pair">${input('year','시점',item.year,'required placeholder="제국력 225년 12월"')}
      ${input('order','정렬용 연도 · 선택',item.order,'type="number" step="any" placeholder="자동"')}</div>
    <small>연도와 월, 일 순으로 정렬합니다. 다른 달력이나 시대명에는 정렬용 연도를 지정하세요.</small>
    ${w.eras.length?select('era','연결할 시대 지도',optional.concat(w.eras.map(e=>[e.id,e.name])),item.era):''}
    ${area('note','사건 내용',item.note,'',5)}${linksField(w,item)}`,
    (data,form)=>{
      if (!data.year) throw new Error('시점을 입력해 주세요.');
      return save({...data,id:item.id || id(),links:new FormData(form).getAll('links')});
    },'저장','recordEditor');
  setupLinks(form,w,item);
  writer(form,w,'events',()=>{
    const data=new FormData(form);
    return {...Object.fromEntries(data),links:data.getAll('links')};
  },restoredKey,item.id);
}

export function questForm(w,item,save,restoredKey) {
  const other = w.quests.filter(q=>q.id!==item.id);
  const form=modal(item.id?'퀘스트 편집':'새 퀘스트',`
    ${input('name','퀘스트 이름',item.name,required)}
    <div class="pair">${select('type','유형',pairs(questTypes),item.type)}
      ${select('status','진행 상태',pairs(questStates),item.status)}</div>
    <div class="pair">${select('giver','의뢰인',optional.concat(recordChoices(w,['people'])),item.giver)}
      ${select('location','발생 장소',optional.concat(recordChoices(w,['regions','places'])),item.location)}</div>
    ${area('condition','선행 조건',item.condition,'',2)}
    ${area('objective','목표',item.objective,'주요 목표와 세부 단계를 적어 보세요.',3)}
    ${area('reward','보상',item.reward,'',2)}
    <div class="pair">${area('success','성공 결과',item.success,'',3)}${area('failure','실패 결과',item.failure,'',3)}</div>
    <div><b>후속 퀘스트</b><div class="linkOptions">${other.map(q=>
      `<label class="inline"><input type="checkbox" name="next" value="${q.id}" ${item.next?.includes(q.id)?'checked':''}>${esc(q.name)}</label>`
    ).join('') || '<small>다른 퀘스트를 만든 뒤 연결할 수 있습니다.</small>'}</div></div>`,
    (data,form)=>save({...data,id:item.id || id(),next:new FormData(form).getAll('next')}),'저장','recordEditor');
  writer(form,w,'quests',()=>{
    const data=new FormData(form);
    return {...Object.fromEntries(data),next:data.getAll('next')};
  },restoredKey,item.id);
}
