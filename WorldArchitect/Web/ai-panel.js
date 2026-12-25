import { $, $$, esc, icon, modal, closeDialog, toast } from './ui.js';
import { callTool, fields, labels, requiredRows, summarizeProposal, clearIndex } from './ai-world.js';
import { mapTitle } from './model.js';
import { warmSearch } from './ai-index.js';
import { snippet } from './ai-research.js';
import { artStatus } from './ai-art.js';
import { artStudio } from './art-panel.js';
import { imageChannel } from './ai-transfer.js';

const activity = {
  world_overview:'세계관 개요 조회',search_records:'기록 검색',get_map:'지도 조회',
  get_record:'기록 열람',get_timeline:'연표 조회',propose_changes:'수정안 도착',
  get_briefing:'관련 자료 조회',trace_connections:'연결 경로 확인',
  check_consistency:'설정 점검',proposal_status:'검토 결과 확인',
  find_passages:'본문 구절 검색',analyze_impact:'설정 변경 영향 확인',explore_plot:'이야기 분기 조회',
  get_image_brief:'그림 자료 조회',propose_images:'그림 시안 도착'
};
const countLabel = n => n?'수정안 '+n+'건':'연결됨';

function readable(w,batch,key,value) {
  if (value==null || value==='') return '비어 있음';
  if (key==='point') return value.map(n=>(n*100).toFixed(2)+'%').join(' · ');
  if (key==='mutual') return value?'상호 관계 ↔':'한 방향 →';
  const resolve=id=>{
    const added=batch.rows.find(r=>r.recordId===id && !r.id);
    if (added) return (added.index+1)+'번 · '+added.name;
    for (const kind of Object.keys(labels)) {
      const record=w[kind].find(x=>x.id===id);
      if (record) return record.name;
    }
    return '찾을 수 없는 기록';
  };
  if (key==='choices'||key==='addChoices')
    return value.map(c=>c.label+' → '+resolve(c.target)+(c.condition?' ('+c.condition+')':'')).join('\n') || '없음';
  if (['links','region','location','giver','category','quest','event','from','to','next','addNext','addLinks'].includes(key))
    return (Array.isArray(value)?value:[value]).map(resolve).join(', ') || '없음';
  return String(value);
}

function reviewText(key,original,proposed,edits) {
  const highlight=({before,match,after})=>esc(before)+'<mark>'+esc(match)+'</mark>'+esc(after);
  let delta=0;
  const changes=edits.map(({find,replace,start})=>{
    const left=snippet(original,start,find,55),right=snippet(proposed,start+delta,replace,55);
    delta+=replace.length-find.length;
    return `<div class="aiColumns aiPassage"><div><small>현재</small><p>${highlight(left)}</p></div>
      <div><small>제안</small><p>${highlight(right)}</p></div></div>`;
  });
  return `<div class="aiField"><b>${esc(fields[key])} · 부분 수정 ${edits.length}곳</b>${changes.join('')}</div>`;
}

function reviewRow(w,batch,row,i,disabled) {
  const current=row.id && w[row.kind].find(x=>x.id===row.id);
  const format=(k,v)=>esc(readable(w,batch,k,v));
  const location=['people','places','regions'].includes(row.kind)?mapTitle(w,row.mapId):'';
  const details=Object.entries(row.updates).filter(([key])=>current || key!=='name').map(([key,value])=>{
    const edits=row.edits?.filter(e=>e.field===key);
    if (edits?.length) return disabled?`<div class="aiField">${esc(fields[key])} · 이전 원문의 부분 수정 ${edits.length}곳</div>`:
      reviewText(key,current[key],value,edits);
    const append=['addLinks','addNext','addChoices'].includes(key);
    if (!current || append) return `<div class="aiAddition"><b>${esc(fields[key])}</b><p>${format(key,value)}</p></div>`;
    return `<div class="aiField"><b>${esc(fields[key])}</b>
      <div class="aiColumns"><div><small>현재</small><p>${format(key,current[key])}</p></div>
      <div><small>제안</small><p>${format(key,value)}</p></div></div></div>`;
  }).join('');
  const needs=row.requires.map(n=>(n+1)+'번 '+batch.rows[n].name).join(', ');
  return `<section class="aiRow"><label class="inline"><input type="checkbox" name="review" value="${i}" ${disabled?'disabled':''}>
    <span>${i+1} · ${current?'수정':'추가'} · ${labels[row.kind]}</span><strong>${esc(row.name)}</strong>
    ${location?`<small>${esc(location)}</small>`:''}</label>
    ${needs?`<div class="aiNeeds">${icon('Link2',15)}함께 필요한 기록　${esc(needs)}</div>`:''}
    ${details}</section>`;
}
function warnings(proposal) {
  if (!proposal.warningCount) return '';
  return `<details class="aiWarnings" open><summary>전체 제안 반영 시 확인할 사항 ${proposal.warningCount}건</summary>
    ${proposal.warnings.map(x=>`<p><b>${esc(x.rule)}</b>　${esc(x.description)}</p>`).join('')}
    ${proposal.warningCount>proposal.warnings.length?'<small>처음 8건만 표시합니다.</small>':''}</details>`;
}
function configureSelection(form,proposal) {
  const submit=$('button[type=submit]',form);
  if (!submit) return;
  const boxes=$$('[name=review]',form);
  const footer=$('footer',form);
  footer.insertAdjacentHTML('afterbegin',`<label class="inline aiSelectAll"><input type="checkbox" id="aiAll">전체 선택</label>
    <button type="button" class="outline compact" id="aiInclude" hidden></button>`);
  const all=$('#aiAll',form), include=$('#aiInclude',form);
  let missing=[];
  all.onchange=()=>{ for (const box of boxes) box.checked=all.checked; };
  form.onchange=()=>{
    const indices=boxes.filter(b=>b.checked).map(b=>Number(b.value));
    missing=requiredRows(proposal,indices);
    all.checked=indices.length===boxes.length;
    all.indeterminate=indices.length>0 && !all.checked;
    include.hidden=!missing.length;
    include.textContent='필요한 '+missing.length+'건 함께 선택';
    include.title=missing.map(i=>(i+1)+'번 '+proposal.rows[i].name).join(', ');
    boxes.forEach((box,i)=>box.closest('.aiRow').classList.toggle('aiMissing',missing.includes(i)));
    submit.disabled=!indices.length||!!missing.length;
    submit.textContent=indices.length?indices.length+'건 반영':'선택한 기록 반영';
  };
  include.onclick=()=>{
    for (const i of missing) boxes[i].checked=true;
    form.onchange();
  };
  form.onchange();
}

export function createAssistant(getView,save,commitArt) {
  const bridge=window.chrome?.webview;
  const channel=imageChannel(bridge);
  let artRequest=null,outputs=new WeakMap();
  let decision=null,stopWarm=null,indexedWorld=null;
  let sharedId='',connecting=false,active=false,pending=null,context='',snapshot='',path='',last='';
  const studio=artStudio(getView,commitArt,()=>{
    const {world,state}=getView();
    return {active,pending,show,context:active?token(world,state):'',outputFor:blob=>outputs.get(blob),request:(data,replace)=>{
      if (!active || (pending && (!replace||pending.type!=='art'))) throw new Error('연결과 대기 중인 제안을 확인하세요.');
      if (replace && pending) {
        decision={proposalId:pending.proposalId,status:'discarded',revision:world.revision,accepted:[]};
        pending=null;
      }
      artRequest=data;
      last='다시 그리기 요청 준비됨';
      badge();
    }};
  });
  function token(w,s) {
    const key=JSON.stringify([w.id,w.revision,s.era,s.mapId]);
    if (snapshot!==key) {
      snapshot=key;
      context=crypto.randomUUID();
    }
    return context;
  }

  function badge() {
    if (active && window.requestIdleCallback) {
      const {world}=getView();
      if (world && world!==indexedWorld) {
        stopWarm?.();
        indexedWorld=world;
        stopWarm=warmSearch(world,fn=>window.requestIdleCallback(fn),id=>window.cancelIdleCallback(id));
      }
    }
    const nav=$('.top .utilities');
    if (!nav) return;
    let btn=$('#aiBadge',nav);
    if (!active) { btn?.remove(); return; }
    if (!btn) {
      btn=document.createElement('button');
      btn.id='aiBadge';
      btn.type='button';
      btn.dataset.action='assistant';
      nav.prepend(btn);
    }
    const art=pending?.type==='art',count=(art?pending.variants:pending?.rows)?.length||0;
    const label=art?'그림 시안 '+count+'장':countLabel(count);
    btn.classList.toggle('hasDraft',!!count);
    btn.innerHTML=`<i></i>AI <span>${label}</span>${count?`<b>${count}</b>`:''}`;
    btn.title='AI '+label+(last?' · '+last:'');
    btn.setAttribute('aria-label',btn.title);
    if ($('#aiActivity')) $('#aiActivity').textContent=last || '아직 조회한 기록이 없습니다.';
  }

  function disconnect() {
    if (sharedId) bridge?.postMessage('ai:stop');
    channel.stop();
    artRequest=null;
    outputs=new WeakMap();
    sharedId=context=snapshot=last='';
    connecting=active=false;
    pending=null;
    decision=null;
    stopWarm?.();
    stopWarm=indexedWorld=null;
    clearIndex();
    badge();
  }

  function fillSetup() {
    const el=$('#aiSetup');
    if (!el || !path) return;
    el.value="codex mcp add world-architect -- '"+path.replaceAll("'","''")+"' --mcp";
  }
  function setup() {
    const {world:w}=getView();
    const form=modal('AI 연결',`<p><strong>${esc(w.name)}</strong>의 저장된 기록을 이 PC의 AI 도구와 공유합니다.</p>
      <div class="aiScope"><div>${icon('BookOpen')}<div><b>조회 허용</b><p>현재 시점의 지도 좌표, 인물과 장소, 배경 이야기, 설정, 사건, 퀘스트와 장면</p></div></div>
      <div>${icon('Lock')}<div><b>공유 제외</b><p>작가 메모, 직접 만든 추가 항목, 원본 이미지, 임시 원고와 다른 세계관</p></div></div></div>
      <p>Codex에서 생성한 그림과 글은 검토 후 선택한 것만 반영됩니다. 작품 화풍과 그림에 저장한 생성 설명, 외형, 다시 그리기 요청은 AI와 공유합니다. 서재로 돌아가거나 앱을 닫으면 미반영 제안이 사라집니다.</p>
      <p class="muted">연결 중에는 같은 Windows 계정의 로컬 프로그램이 조회할 수 있습니다. 사용하는 AI 서비스로 기록 내용이 전송될 수 있으니 본문의 비공개 정보도 확인하세요.</p>
      <details><summary>처음 연결할 때</summary>
        <p>Codex에 이미 등록했다면 이 단계는 건너뛰세요. 다른 PC에서는 아래 명령을 PowerShell에서 한 번 실행한 뒤 새 대화를 시작하세요.</p>
        <textarea id="aiSetup" rows="3" readonly aria-label="Codex 등록 명령"></textarea>
        <p>다른 MCP 클라이언트에서는 이 실행 파일과 인수 <code>--mcp</code>를 사용하세요.</p>
      </details>`,()=>{
        if (!bridge) throw new Error('Windows용 World Architect에서 연결할 수 있습니다.');
        sharedId=w.id;
        connecting=true;
        bridge.postMessage('ai:start');
      },'이 세계관 연결','aiPanel');
    if (form) { fillSetup(); bridge?.postMessage('ai:info'); }
  }

  function show() {
    if (!active) {
      if (connecting) return toast('AI 연결을 준비하고 있습니다.');
      return setup();
    }
    const {world:w,state:s}=getView();
    const proposal=pending;
    const stale=proposal && token(w,s)!==proposal.context;
    const status=`<div class="aiStatus"><div><strong>${esc(w.name)} · ${esc(w.currentEra?.name||'기본 시점')}</strong>
       <small id="aiActivity">${esc(last || '아직 조회한 기록이 없습니다.')}</small></div>
       <button type="button" class="outline compact" id="aiStop">연결 끊기</button></div>`;
    const stop=()=>{
      if (pending && !confirm('미반영 제안을 버리고 연결을 끊을까요?')) return;
      disconnect(); closeDialog(true); toast('AI 연결을 끊었습니다.');
    };
    if (proposal?.type==='art') {
      const discard=()=>{
        if (!confirm('이번 그림 시안을 모두 버릴까요? 원본은 유지됩니다.')) return;
        decision={proposalId:proposal.proposalId,status:'discarded',revision:w.revision,accepted:[]};
        pending=null; badge(); closeDialog(true); toast('시안을 버렸습니다.');
      };
      return studio.review(proposal,stale,status,stop,discard,(index,kept)=>{
        decision={proposalId:proposal.proposalId,revision:getView().world.revision,status:'applied',
          accepted:[{kind:proposal.target.kind,id:proposal.target.recordId,number:index+1}],keptAlternatives:kept};
        pending=null;
        last='그림 반영 완료';
        badge();
        setTimeout(()=>toast('그림을 반영했습니다. Ctrl+Z로 되돌릴 수 있습니다.'),0);
      });
    }
    const content=!proposal?`<div class="aiWaiting"><h3>검토할 수정안이 없습니다</h3>
        <button type="button" class="outline" data-action="artGallery">${icon('ImagePlus')} AI 그림 보관함 · 작품 화풍</button>
        ${artRequest?`<p>‘${esc(artRequest.name)}’ 다시 그리기 요청이 준비됐습니다. Codex에 “준비한 그림 요청을 확인하고 시안을 보내 줘”라고 입력하세요.</p><button type="button" class="compact" id="cancelArt">요청 취소</button>`:''}
        <p>연결한 AI에서 아래와 같이 요청해 보세요. 제안이 도착하면 변경 전후를 비교할 수 있습니다.</p>
        <ul class="aiExamples"><li>이 인물의 초상화 시안 두 가지를 그려서 검토함으로 보내 줘.</li>
        <li>이 인물이 본문에만 등장하고 연결되지 않은 기록을 찾아 줘.</li>
        <li>이 장면에서 가능한 결말과 도중에 끊기는 분기를 정리해 줘.</li>
        <li>‘북쪽 성문’이 나오는 문장을 찾아서 그 표현만 ‘서쪽 성문’으로 바꾸는 수정안을 보내 줘.</li></ul></div>`:
      `${proposal.reason?`<p class="aiReason">${esc(proposal.reason)}</p>`:''}
       <div class="aiReviewInfo"><p class="${stale?'danger':'muted'}">${stale?'제안 이후 원본이나 지도, 시점이 바뀌었습니다. 이 제안을 버리고 다시 요청하세요.':
       '반영할 기록을 선택하세요. 선택하지 않은 제안은 제외됩니다. 저장하기 전에 복구 지점을 만듭니다.'}</p>
       <button type="button" class="outline compact" id="aiDiscard">모두 버리기</button></div>
       ${stale?'':warnings(proposal)}${proposal.rows.map((r,i)=>reviewRow(w,proposal,r,i,stale)).join('')}`;
    const form=modal(proposal?'AI 수정안 검토':'AI 연결 중',status+content,!proposal||stale?null:async(_,form)=>{
      if (!active || proposal!==pending) throw new Error('다시 연결해 주세요.');
      const indices=new FormData(form).getAll('review').map(Number);
      if (!indices.length) throw new Error('반영할 기록을 선택하세요.');
      const view=getView();
      await save(proposal,token(view.world,view.state),indices);
      decision={proposalId:proposal.proposalId,revision:getView().world.revision,
        status:indices.length===proposal.rows.length?'applied':'partially_applied',
        accepted:indices.map(i=>({number:i+1,id:proposal.rows[i].recordId,kind:proposal.rows[i].kind,ref:proposal.rows[i].ref})),
        excluded:proposal.rows.filter(r=>!indices.includes(r.index)).map(r=>r.index+1)};
      pending=null;
      last='수정안 '+indices.length+'건 반영';
      badge();
      setTimeout(()=>toast('수정안 '+indices.length+'건을 반영했습니다. Ctrl+Z로 되돌릴 수 있습니다.'),0);
    },'선택한 기록 반영','aiPanel'+(proposal?' aiReview':''));
    if (!form) return;
    $('#aiStop',form).onclick=stop;
    const cancel=$('#cancelArt',form);
    if (cancel) cancel.onclick=()=>{artRequest=null;last='요청 취소됨';show();};
    const discard=$('#aiDiscard',form);
    if (discard) discard.onclick=()=>{
      if (!confirm('이 수정안을 모두 버릴까요? 원본은 그대로 유지됩니다.')) return;
      decision={proposalId:proposal.proposalId,status:'discarded',revision:w.revision,accepted:[]};
      pending=null; badge(); closeDialog(true); toast('수정안을 버렸습니다.');
    };
    if (proposal) configureSelection(form,proposal);
  }

  bridge?.addEventListener('message',async e=>{
    const msg=e.data;
    if (!msg || typeof msg!=='object') return;
    if (msg.type==='wa-info') { path=msg.path; fillSetup(); return; }
    if (msg.type==='wa-art-error') return channel.failed(msg.id);
    const {world:w,state:s,busy}=getView();
    if (msg.type==='wa-link') {
      if (!msg.active) {
        disconnect();
        if ($('#dialog.aiPanel[open]')) closeDialog(true);
        return toast(msg.error||'AI 연결이 종료되었습니다.');
      }
      if (!connecting || !w || w.id!==sharedId) return disconnect();
      active=true;
      connecting=false;
      badge();
      toast('AI 연결됨 · 상단 AI 버튼에서 수정안을 검토하세요.');
      return;
    }
    if (msg.type!=='wa-call' || !active || !w || sharedId!==w.id) return;
    const reply=payload=>bridge.postMessage('ai:reply:'+msg.id+':'+JSON.stringify(payload));
    try {
      if (busy) throw new Error('저장 중입니다. 잠시 후 다시 시도하세요.');
      const {name,arguments:args}=msg.call || {};
      const data=callTool(w,s,token(w,s),pending,name,args,decision,artRequest);
      if (name==='propose_images') {
        await channel.receive(msg.id,data);
        const view=getView();
        if (!active || view.world!==w || view.busy || pending || token(view.world,view.state)!==data.context)
          throw new Error('작품이나 시점이 변경되었습니다. 새로 확인하세요.');
        // Only paths already supplied by Codex during this connection can be
        // returned with an explicit redraw opt-in. Never persist paths or use imported metadata.
        data.variants.forEach((v,i)=>outputs.set(v.image,args.variants[i].path));
      }
      last=new Date().toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})+' · '+(name==='propose_changes'&&args.preview?'제안 사전 점검':activity[name]);
      if ((name==='propose_changes' && !args.preview) || name==='propose_images') {
        pending=data;
        const art=data.type==='art';
        if (art && artRequest?.kind===data.target.kind && artRequest.recordId===data.target.recordId) artRequest=null;
        reply({data:art?artStatus(data):summarizeProposal(data,'awaiting_author_review')});
        if ($('#dialog.aiPanel[open]')) { closeDialog(true); show(); }
        else if (!$('#dialog').open) toast(art?'AI 그림 시안이 도착했습니다. 상단에서 검토하세요.':'AI 수정안이 도착했습니다. 상단에서 검토하세요.');
      } else reply({data});
      badge();
    } catch (error) { reply({error:error.message}); }
  });
  return {show,badge,disconnect,gallery:studio.gallery,hasProposal:()=>!!pending};
}
