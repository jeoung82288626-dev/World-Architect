import { check, keys, string, clip, find, indexFor } from './ai-index.js';
import { mapTitle } from './model.js';

export const artKinds={people:'인물 초상화',places:'장소 그림',regions:'지역 이미지',notes:'설정 삽화',
  scenes:'장면 삽화',events:'사건 삽화',quests:'퀘스트 삽화',map:'기본 지도',maps:'하위 지도',cover:'세계관 표지'};
const illustrated=['scenes','events','quests'];
const invalid=/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u202A-\u202E\u2066-\u2069]/;
const plain=(s,max)=>string(s,max) && !invalid.test(s);
export function artTarget(w,kind,recordId) {
  check(typeof kind==='string' && Object.hasOwn(artKinds,kind),'그림을 넣을 대상 종류를 확인하세요.');
  const whole=kind==='map'||kind==='cover';
  if (whole) check(!recordId,'기본 지도와 표지에는 기록 ID가 필요하지 않습니다.');
  const item=whole?w:find(w,recordId,[kind]).item;
  const name=whole?(kind==='map'?mapTitle(w,''):w.name):item.name;
  return {kind,recordId:whole?'':recordId,name:clip(name),slot:artKinds[kind],
    mode:kind==='notes'||illustrated.includes(kind)?'append':'replace'};
}
const same=(a,b)=>a.kind===b.kind && a.recordId===b.recordId;
export function currentPicture(w,target) {
  const {kind,recordId}=target;
  if (kind==='map'||kind==='cover') return w[kind];
  const item=w[kind].find(x=>x.id===recordId);
  if (kind==='notes') return item?.images?.at(-1);
  if (illustrated.includes(kind)) return w.artwork?.find(e=>same(e,target) && e.shown)?.image;
  return item?.image;
}
export function imageBrief(w,state,a,request) {
  const focus=state.mode==='notes'?state.note:state.mode==='tools'?state.toolItem:state.selected||state.region;
  const recordId=a.recordId??(a.kind?undefined:request?.recordId??focus);
  const kind=a.kind??(recordId?find(w,recordId).kind:request?.kind);
  const target=artTarget(w,kind,recordId);
  const item=recordId?find(w,recordId).item:w;
  const picture=currentPicture(w,target);
  const previous=w.artwork?.find(x=>same(x,target) && x.image===picture && x.source==='ai');
  const revision=request && same(request,target)?request:undefined;
  const ix=indexFor(w);
  const links=[item.region,item.giver,item.location,...(item.links||[])].filter(Boolean);
  const details=[...new Set(links)].slice(0,10).map(id=>ix.byId.get(id)).filter(Boolean).map(({kind,item})=>({
    kind,id:item.id,name:clip(item.name),appearance:clip(w.artwork?.find(x=>x.recordId===item.id && x.shown && x.source==='ai')?.appearance,300)
  }));
  return {target,world:clip(w.name),summary:clip(w.summary,500),era:clip(w.currentEra?.name)||'기본 시점',
    description:clip([item.role,item.note,item.story,item.objective,item.owner].filter(x=>typeof x==='string' && x).join('\n'),2000),
    related:details,style:clip(w.artStyle?.style,600),palette:clip(w.artStyle?.palette,300),
    appearance:clip(revision?.appearance||previous?.appearance,600),previousPrompt:clip(revision?.prompt||previous?.prompt,1200),
    revisionRequest:clip(revision?.instruction,600),hasPicture:!!picture,
    ...(revision?.reference?{referenceOutput:revision.reference}:{}),
    composition:kind==='people'?'정사각형, 원형으로 잘라도 얼굴이 보이도록 중앙에 배치':
      ['map','maps','regions'].includes(kind)?'지도 위의 핀과 경계는 기존 상대 좌표에 유지됩니다.':'삽화의 주요 피사체를 화면 안에 담아 주세요.',
    delivery:'Codex에서 새 그림을 생성한 뒤 생성 폴더 아래의 출력 경로만 그림 제안 도구로 보내세요. 저장은 작가가 결정합니다.'};
}
export function prepareArt(w,context,a) {
  const target=artTarget(w,a.kind,a.recordId);
  check(Array.isArray(a.variants) && a.variants.length>=1 && a.variants.length<=4,'한 대상에 시안 1~4개를 보내세요.');
  const variants=a.variants.map((v,i)=>{
    keys(v,['path','label','prompt','appearance']);
    check(plain(v.path,1000) && v.path.trim() && !/[\r\n]/.test(v.path) &&
      /\.(png|jpe?g|webp)$/i.test(v.path),'Codex가 생성한 PNG, JPEG, WebP 파일을 지정하세요.');
    check(plain(v.prompt,1600) && v.prompt.trim() && (!('label' in v)||plain(v.label,80)) &&
      (!('appearance' in v)||plain(v.appearance,600)),'시안의 제목, 생성 설명과 외형을 확인하세요.');
    // Paths stay in the native request. Never include them in the pending or saved artwork.
    return {label:v.label?.trim()||'시안 '+(i+1),prompt:v.prompt.trim(),appearance:v.appearance?.trim()||''};
  });
  return {type:'art',proposalId:crypto.randomUUID(),context,target,variants};
}
export function artStatus(batch,status='awaiting_author_review') {
  return {proposalId:batch.proposalId,status,saved:false,type:'images',target:batch.target,count:batch.variants.length,
    variants:batch.variants.map((v,i)=>({number:i+1,label:v.label,width:v.width,height:v.height}))};
}

// Only the review dialog calls this on a detached world. The gallery keeps the
// replaced file even after its automatic recovery point ages out.
export function applyPicture(base,batch,context,index,keepOthers=false,preview) {
  check(context && batch.context===context,'원본이 변경되었습니다. 시안을 다시 요청하세요.');
  const {kind,recordId}=batch.target, target=artTarget(base,kind,recordId);
  const selected=batch.variants[index];
  check(Number.isInteger(index) && selected?.image instanceof Blob,'반영할 그림을 선택하세요.');
  const gallery=base.artwork??=[];
  const old=currentPicture(base,target);
  const item=recordId?base[kind].find(x=>x.id===recordId):base;
  const now=Date.now();
  const add=(v,shown,source='ai')=>({
    id:crypto.randomUUID(),kind,recordId,name:target.name,created:now,source,shown,
    label:v.label,image:v.image,prompt:v.prompt||'',appearance:v.appearance||''
  });
  if (target.mode==='replace') {
    if (old && !gallery.some(x=>same(x,target) && x.image===old))
      gallery.unshift(add({image:old,label:'교체 전 원본'},false,'original'));
    for (const x of gallery) if (same(x,target)) x.shown=false;
    if (kind==='map'||kind==='cover') {
      base[kind]=selected.image;
      if (kind==='cover'||!base.cover) {
        if (preview) base.preview=preview;
        else delete base.preview;
      }
    } else item.image=selected.image;
  } else if (kind==='notes') {
    item.images??=[];
    if (!item.images.includes(selected.image)) item.images.push(selected.image);
  }
  if (keepOthers) for (const v of batch.variants) if (v!==selected) gallery.unshift(add(v,false));
  const existing=selected.galleryId && gallery.find(e=>e.id===selected.galleryId && same(e,target));
  if (existing) {
    gallery.splice(gallery.indexOf(existing),1);
    existing.shown=true;
    gallery.unshift(existing);
  } else gallery.unshift(add(selected,true));
}
