import { $, $$, esc, media, icon, modal, closeDialog, toast, thumbnail, area } from './ui.js';
import { artKinds, artTarget, applyPicture, currentPicture } from './ai-art.js';
import { check } from './ai-index.js';

const button=(id,title,symbol='',cls='outline compact')=>`<button type="button" id="${id}" class="${cls}">${symbol?icon(symbol,16):''}${title}</button>`;
const img=(image,alt)=>`<img src="${media(image)}" decoding="async" alt="${esc(alt)}">`;
const limits='그림을 저장하기 전에 복구 지점을 만듭니다. Ctrl+Z로 되돌릴 수 있습니다.';
const isMap=t=>['regions','map','maps'].includes(t.kind);
const recordName=(w,e)=>e.recordId?w[e.kind]?.find(x=>x.id===e.recordId)?.name:e.kind==='map'?(w.mapName||'세계 지도'):w.name;

export function artStudio(getView,commit,connection) {
  function style() {
    const {world:w}=getView();
    const form=modal('작품 화풍',`<p class="muted">${esc(w.name)}에서 생성하는 그림의 공통 기준입니다. AI를 연결하면 이 설명과 색감을 공유합니다.</p>
      ${area('style','그림체와 표현',w.artStyle?.style,'예) 붓 자국이 보이는 과슈화, 사실적인 비례와 부드러운 역광',4)}
      ${area('palette','색감',w.artStyle?.palette,'예) 짙은 남색과 황동색을 중심으로, 그림자에는 청록색',2)}`,
      async data=>{
        check(!connection().pending,'받은 제안을 먼저 검토하세요.');
        check(w===getView().world,'원본을 다시 확인하세요.');
        await commit(next=>{ next.artStyle={style:data.style.trim(),palette:data.palette.trim()}; },'화풍 변경 전');
        setTimeout(()=>toast('이 세계관의 화풍을 저장했습니다.'),0);
      },'화풍 저장','artStyle');
    if (form) {form.elements.style.maxLength=600;form.elements.palette.maxLength=300;}
  }
  function request(target,entry,isPending=false) {
    const original=connection().outputFor(entry.image);
    const form=modal('다시 그리기 요청',`<div class="artRequest">${img(entry.image,entry.label)}
      <div><b>${esc(target.name)}</b><p>${esc(entry.appearance||entry.label)}</p></div></div>
      ${area('instruction','바꿀 부분과 유지할 부분','','예) 머리색과 흉터는 유지하고 저녁의 부두를 배경으로 그려 줘.',4)}
      ${original?`<label class="inline"><input type="checkbox" name="useOutput">이번 연결에서 Codex가 생성한 그림을 참고하도록 원래 생성 경로 공유</label>`:''}
      <p class="muted">기본적으로 생성 설명과 외형을 참고합니다. 작품 속 이미지 파일은 전송되지 않습니다. 요청을 준비한 뒤 Codex에 “준비한 그림 요청을 확인하고 새 시안을 보내 줘”라고 입력하세요.${isPending?' 현재 시안은 검토함에서 사라집니다.':''}</p>`,
      data=>{
        check(data.instruction.trim(),'원하는 변경 사항을 적어 주세요.');
        const reference=data.useOutput && original===connection().outputFor(entry.image)?original:undefined;
        connection().request({...target,prompt:entry.prompt,appearance:entry.appearance,instruction:data.instruction.trim(),reference},isPending);
        setTimeout(()=>toast('Codex에 “준비한 그림 요청을 확인하고 새 시안을 보내 줘”라고 입력하세요.'),0);
      },'요청 준비','artStyle');
    if (form) {form.elements.instruction.required=true;form.elements.instruction.maxLength=600;}
  }
  async function attach(w,batch,index,keep,local=false) {
    const selected=batch.variants[index];
    const preview=batch.target.kind==='cover'||(batch.target.kind==='map'&&!w.cover)?await thumbnail(selected.image):null;
    const now=connection();
    check(w===getView().world && !getView().busy && (local?!now.pending:now.pending===batch && now.active && now.context===batch.context),
      '작품 또는 검토 중인 시안이 바뀌었습니다. 다시 확인하세요.');
    await commit(next=>applyPicture(next,batch,batch.context,index,keep,preview),'AI 그림 반영 전',batch.target);
  }
  function review(batch,stale,status,stop,discard,applied) {
    const {world:w}=getView(),{target,variants}=batch;
    const old=currentPicture(w,target),many=variants.length>1,replace=target.mode==='replace' && old;
    const hint=replace?'교체 전 그림도 보관함에 남습니다.':target.mode==='append'?'기존 삽화 뒤에 새 그림을 추가합니다.':'선택한 그림을 이 기록에 넣습니다.';
    const form=modal('AI 그림 검토',status+`
      <div class="artHeading"><div><small>${target.slot}</small><h3>${esc(target.name)}</h3></div>
        ${button('aiDiscard','시안 버리기','Trash2')}</div>
      ${stale?'<p class="danger">작품이나 시점이 바뀌었습니다. 이전 시안을 버리고 다시 요청하세요.</p>':''}
      <div class="artCompare ${replace?'paired':''}">
        ${replace?`<figure><figcaption>현재</figcaption>${img(old,'현재 그림')}</figure>`:''}
        <figure class="artPreview"><figcaption></figcaption><img alt="선택한 시안"></figure>
      </div>
      ${many?`<div class="artVariants" role="radiogroup" aria-label="반영할 그림">
        ${variants.map((v,i)=>`<label><input type="radio" name="variant" value="${i}" ${i?'':'checked'}>
          ${img(v.image,v.label)}<span>${esc(v.label)}</span></label>`).join('')}</div>`:''}
      <details class="artPrompt"><summary>생성 설명과 외형</summary><p></p></details>
      ${stale?'':`<div class="artHints"><p>${hint} ${limits}</p>
      ${isMap(target)?'<p>지도 경계와 핀의 상대 위치는 유지됩니다. 별도 시대 배경은 바뀌지 않습니다.</p>':''}
      ${many?'<label class="inline"><input type="checkbox" name="keep">선택하지 않은 시안도 보관함에 저장</label>':''}</div>`}`,
      stale?null:async data=>{
        const i=Number(data.variant||0);
        await attach(w,batch,i,!!data.keep);
        applied(i,!!data.keep);
      },target.mode==='append'?'선택한 그림 첨부':'선택한 그림 반영','aiPanel artPanel aiReview');
    if (!form) return;
    const redraw=()=>{
      const i=Number($('input[name=variant]:checked',form)?.value||0),v=variants[i];
      $('.artPreview img',form).src=media(v.image);
      $('.artPreview figcaption',form).textContent=v.label+' · '+v.width+' × '+v.height;
      $('.artPrompt p',form).textContent=[v.prompt,v.appearance].filter(Boolean).join('\n');
    };
    form.onchange=redraw;
    redraw();
    $('#aiStop',form).onclick=stop;
    $('#aiDiscard',form).onclick=discard;
    if (!stale) {
      $('footer',form).insertAdjacentHTML('afterbegin',button('redraw','다시 그리기','RotateCcw','compact'));
      $('#redraw',form).onclick=()=>request(target,variants[Number($('input[name=variant]:checked',form)?.value||0)],true);
    }
  }
  function gallery(key='') {
    const {world:w}=getView(),items=w.artwork||[],session=connection();
    const entry=items.find(e=>e.id===key);
    if (entry) return detail(w,entry);
    const form=modal('AI 그림 보관함',`<div class="artHeading"><div><h3>${esc(w.name)}</h3><small>${items.length}장 · ${esc(w.artStyle?.style||'작품 화풍 미지정')}</small></div>
      ${button('artStyle','작품 화풍','Palette')}</div>
      ${items.length?`<div class="artFilter"><input type="search" placeholder="기록 이름 또는 그림 제목 검색" aria-label="그림 검색">
        <select aria-label="그림 종류"><option value="">모든 종류</option>${[...new Set(items.map(e=>e.kind))].map(k=>`<option value="${k}">${artKinds[k]}</option>`).join('')}</select></div>
        <div class="artGrid"></div><div class="artPages">${button('artPrev','이전')}<span></span>${button('artNext','다음')}</div>`:
        `<div class="artEmpty">${icon('ImagePlus',35)}<h3>반영한 그림이 여기에 모입니다</h3>
        <p>작품 화풍을 정한 뒤 AI를 연결하고 Codex에 그림을 요청하세요.</p>
        <p>“선택한 인물의 초상화를 두 가지로 그려서 World Architect에 보내 줘.”</p></div>`}
      <div class="artBottom">${button('galleryLink',session.active?'AI 연결 및 검토':'AI 연결하기','Link2')}</div>`,null,'','artPanel');
    if (!form) return;
    $('#galleryLink',form).onclick=()=>session.show();
    $('#artStyle',form).onclick=()=>{
      if (connection().pending) return toast('검토 중인 제안을 먼저 확인하세요.');
      style();
    };
    if (!items.length) return;
    const byId=new Map();
    for (const kind of new Set(items.map(e=>e.kind))) if (Array.isArray(w[kind]))
      for (const x of w[kind]) byId.set(x.id,x.name);
    const title=e=>byId.get(e.recordId)||e.name;
    const query=$('input',form),filter=$('select',form),grid=$('.artGrid',form);
    let offset=0;
    const paint=()=>{
      const q=query.value.trim().toLowerCase();
      const matches=items.filter(e=>(!filter.value||e.kind===filter.value) && (!q||[title(e),e.label].join(' ').toLowerCase().includes(q)));
      grid.innerHTML=matches.slice(offset,offset+12).map(e=>`<button type="button" data-art="${esc(e.id)}">
        ${img(e.image,e.label)}<b>${esc(title(e))}</b><small>${artKinds[e.kind]} · ${esc(e.label)}</small></button>`).join('')||'<p>일치하는 그림이 없습니다.</p>';
      $('#artPrev',form).disabled=!offset;
      $('#artNext',form).disabled=offset+12>=matches.length;
      $('.artPages span',form).textContent=matches.length?Math.floor(offset/12)+1+' / '+Math.ceil(matches.length/12):'0장';
    };
    query.oninput=filter.onchange=()=>{offset=0;paint();};
    $('#artPrev',form).onclick=()=>{offset-=12;paint();};
    $('#artNext',form).onclick=()=>{offset+=12;paint();};
    grid.onclick=e=>{const el=e.target.closest('[data-art]');if(el) gallery(el.dataset.art);};
    paint();
  }
  function detail(w,entry) {
    const title=recordName(w,entry),session=connection();
    const target=title?artTarget(w,entry.kind,entry.recordId):null;
    const present=target && (entry.kind==='notes'?w.notes.find(r=>r.id===entry.recordId).images?.includes(entry.image):
      target.mode==='append'?entry.shown:currentPicture(w,target)===entry.image);
    const form=modal(entry.label,`<div class="artHeading"><b>${esc(title||entry.name)} · ${artKinds[entry.kind]}</b>
      ${button('backArt','보관함으로','ArrowLeft')}</div>
      <div class="artLarge">${img(entry.image,entry.label)}</div>
      <p class="muted">${esc([entry.prompt,entry.appearance].filter(Boolean).join('\n'))}</p>
      <div class="artBottom">${button('forgetArt','보관함에서 삭제','Trash2','danger compact')}
      ${!target?'원래 기록이 삭제되었습니다.':`${button('artAgain','다시 그리기','RotateCcw')}
        ${present?'<span>현재 사용 중</span>':button('artRestore','이 그림 사용','Check','primary')}`}</div>`,null,'','artPanel');
    if (!form) return;
    $('#backArt',form).onclick=()=>gallery();
    const run=async fn=>{
      if (connection().pending) return toast('검토 중인 제안을 먼저 확인하세요.');
      if (getView().world!==w) return toast('보관함을 다시 열어 주세요.');
      form.inert=true;
      try {if (await fn()) {closeDialog(true);toast('저장했습니다. Ctrl+Z로 되돌릴 수 있습니다.');}}
      catch (e) {toast(e.message);}
      finally {form.inert=false;}
    };
    const again=$('#artAgain',form);
    if (again) again.onclick=()=>{
      if (!session.active || !connection().active) return toast('보관함에서 AI를 연결한 뒤 다시 선택하세요.');
      if (connection().pending) return toast('검토 중인 제안을 먼저 확인하세요.');
      request(target,entry);
    };
    const restore=$('#artRestore',form);
    if (restore) restore.onclick=()=>run(async()=>{
      if (!confirm('‘'+title+'’에 이 그림을 반영할까요? '+limits)) return false;
      await attach(w,{context:'local',target,variants:[{...entry,galleryId:entry.id}]},0,false,true);
      return true;
    });
    $('#forgetArt',form).onclick=()=>run(async()=>{
      const note=present && ['scenes','events','quests'].includes(entry.kind)?'기록의 삽화도 함께 제거합니다.':'기록에 이미 첨부된 그림은 유지됩니다.';
      if (!confirm('보관함에서 이 그림을 삭제할까요? '+note)) return false;
      await commit(next=>{next.artwork=next.artwork.filter(e=>e.id!==entry.id);},'그림 삭제 전');
      return true;
    });
  }
  return {review,gallery};
}
