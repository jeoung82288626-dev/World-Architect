import { id } from './store.js';
import { project, snapshot, mapChanges } from './eras.js';
import { byDate, mapTitle } from './model.js';
import { $, area, btn, esc, ib, icon, input, modal, options, pictureField, pictures, select } from './ui.js';

export const periodOptions = w => [['','기본 시점'],...byDate(w.eras).map(e=>[e.id,e.name+(e.year?' · '+e.year:'')])];

export function periodBar(w) {
  const active = w.currentEra?.id || '';
  const periods = periodOptions(w);
  const at = periods.findIndex(([key])=>key===active);
  const step = (offset,arrow,label) => {
    const next = periods[at+offset];
    return next ? ib('switchEra',arrow,label,next[0]) : `<button class="icon" disabled aria-label="${label}">${icon(arrow,16)}</button>`;
  };
  return `<div class="eraBar row ${active?'inEra':''}">
    ${ib('tool','History','시대별 지도','eras')}
    <select id="currentEra" aria-label="지도 시점">${options(periods,active)}</select>
    ${periods.length>1?step(-1,'ChevronLeft','이전 시점')+step(1,'ChevronRight','다음 시점'):''}
    ${active?ib('editEra','Pencil','이 시대와 배경 지도 편집',active):''}
    ${ib('addEra','Plus','현재 지도를 복사해 시대 추가')}</div>`;
}

export function periodForm(base,state,item,save) {
  const mapId = state.mapId;
  const initial = item?.backgrounds.find(layer=>layer.mapId===mapId)?.image;
  const form = modal(item?'시대 편집':'시대 추가',`
    ${input('name','시대 이름',item?.name,'required autofocus maxlength="90" placeholder="예) 통일 왕국 시대"')}
    <div class="pair">${input('year','시점',item?.year,'placeholder="예) 제국력 230년"')}
      ${input('order','정렬용 연도 · 선택',item?.order,'type="number" step="any" placeholder="자동"')}</div>
    ${!item?select('source','복사할 시점',periodOptions(base),state.era):''}
    <p class="muted">지역의 경계·이름·세력·설명과 핀 배치를 시대별로 편집합니다. 인물과 장소의 설명은 모든 시대에서 공유합니다.</p>
    ${area('note','이 시대의 변화',item?.note,'전쟁이나 재해로 달라진 점을 적어 보세요.',2)}
    ${pictureField('eraImage','배경 교체 · '+esc(mapTitle(base,mapId)))}
    <small>${item?'첨부를 해제하면 기본 시점의 배경을 사용합니다.':'선택하지 않으면 복사한 시점과 같은 배경을 사용합니다.'} 다른 지도의 배경은 해당 지도를 연 뒤 변경하세요.</small>`,
    async ({source,...data})=>{
      const copy = item ? {...item,backgrounds:[...item.backgrounds]} : snapshot(project(base,source));
      const [image] = await files();
      if (item || image) {
        copy.backgrounds = copy.backgrounds.filter(layer=>layer.mapId!==mapId);
        if (image) copy.backgrounds.push({mapId,image});
      }
      if (base.eras.some(e=>e.id!==item?.id && e.name===data.name)) throw new Error('같은 이름의 시대가 있습니다.');
      await save({...copy,...data,id:item?.id || id()});
    },item?'저장':'복사하고 열기','recordEditor');
  const files = pictures(form,'eraImage',[initial]);
}

export function periodPage(base,s) {
  const baseline = project(base,s.compareEra);
  const periods = [{id:'',name:'기본 시점',note:'이 세계관을 처음 만든 지도입니다.'},...byDate(base.eras)];
  return `<div class="scroll"><div class="periodPage">
    <p class="muted">비교할 기준을 선택하면 달라진 지역과 핀을 볼 수 있습니다. 지도를 열고 평소처럼 경계와 위치를 편집하세요.</p>
    ${periods.map(e=>{
      const view = project(base,e.id);
      const differences = mapChanges(view,baseline);
      const images = e.backgrounds || [];
      return `<article class="sheet ${e.id===s.era?'highlight':''}">
        <div class="row"><span class="periodSymbol">${icon(e.id?'History':'Globe',22)}</span>
        <div><small>${esc(e.year || (e.id?'시점 미정':'원본'))}</small><h3>${esc(e.name)}</h3></div>
        <span class="spacer"></span>${e.id?ib('editEra','Pencil','시대 편집',e.id)+ib('deleteTool','Trash2','시대 삭제',e.id,'danger'):''}
        ${btn('switchEra','Map','지도 열기','compact outline',e.id)}</div>
        ${e.note?`<p>${esc(e.note)}</p>`:''}
        ${images.length?`<small>별도 배경 · ${images.map(x=>esc(mapTitle(base,x.mapId))).join(', ')}</small>`:''}
        ${s.compareEra===e.id?'<div class="periodSummary">비교 기준</div>':!differences.length?'<div class="periodSummary">지역과 핀의 변화 없음</div>':
          `<details open><summary>지역과 핀의 변화 ${differences.length}건</summary>${differences.map(({kind,item,fields})=>
            `<button data-action="eraRecord" data-key="${e.id}:${kind}:${item.id}">
              ${icon(kind==='regions'?'Map':kind==='people'?'UserRound':'MapPin',16)}
              <strong>${esc(item.name)}</strong><span>${esc(fields.join(' · '))}</span>${icon('ChevronRight',15)}</button>`).join('')}</details>`}
      </article>`;
    }).join('')}</div></div>`;
}
