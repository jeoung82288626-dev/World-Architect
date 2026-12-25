import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {artKinds, applyPicture, currentPicture} from '../Web/ai-art.js';
import {dimensions} from '../Web/ai-transfer.js';
import {copyForChange} from '../Web/history.js';
import {callTool} from '../Web/ai-world.js';
import {newWorld,prepareBackup,imageSlots,restoreArt,openRecordSafely} from '../Web/store.js';
import {snapshot,project} from '../Web/eras.js';

const token='session',state={mode:'map',selected:'kai',mapId:''};
const png=s=>new Blob([s],{type:'image/png'});
const call=(w,name,args={},pending=null)=>callTool(w,state,token,pending,name,{context:token,...args});
const picture={path:'sample/pic.png',prompt:'붉은 노을',appearance:'빛나는 눈',label:'노을'};
function fixture(){
  const w=newWorld('겨울',png('old map'));
  w.regions.push({id:'r',name:'북쪽',shapes:[],color:'#113355',image:png('old place')});
  w.places.push({id:'p',name:'남문',region:'r'});
  w.people.push({id:'kai',name:'카이',role:'기사단장',region:'r',point:[.4,.3],regionPoint:[.6,.2],
    image:png('old portrait'),secret:'비공개987',fields:[['눈','비공개987']]});
  w.notes.push({id:'n',name:'설정',images:[png('old illustration')]});
  w.maps.push({id:'sub',name:'도시',image:png('sub')});
  w.scenes.push({id:'s',name:'귀환',type:'시작',links:['kai'],choices:[]});
  w.events.push({id:'e',name:'동틀 녘',year:'42년',links:[]});
  w.quests.push({id:'q',name:'구조',type:'메인',status:'진행 중',next:[]});
  w.artStyle={style:'과슈',palette:'군청색'};
  return w;
}
function pending(w,kind='people',recordId='kai') {
  const batch=call(w,'propose_images',{kind,...(recordId?{recordId}:{}),variants:[picture,{...picture,path:'alt.png'}]});
  batch.variants[0].image=png('A');
  batch.variants[1].image=png('B');
  return batch;
}
test('image brief is limited to text and keeps author-provided art direction',()=>{
  const w=fixture(),brief=call(w,'get_image_brief');
  assert.equal(brief.target.kind,'people');
  assert.equal(brief.palette,'군청색');
  assert.equal(brief.hasPicture,true);
  assert.doesNotMatch(JSON.stringify(brief),/비공개987|data:image|old portrait|sample\/pic/);
  assert.equal(call(w,'get_image_brief',{kind:'map'}).target.recordId,'');
  assert.throws(()=>call(w,'get_image_brief',{recordId:'kai',kind:'regions'}));
  assert.throws(()=>call(w,'get_image_brief',{context:'older'}));
  assert.throws(()=>call(w,'get_image_brief',{kind:'map',recordId:'kai'}));
});
test('one selected file is applied and the replaced original can be restored without extra copies',async()=>{
  const w=fixture(),b=pending(w);
  assert.ok(!w.artwork);
  const status=call(w,'proposal_status',{},b);
  assert.equal(status.saved,false);
  assert.equal(status.count,2);
  assert.doesNotMatch(JSON.stringify(status),/png|sample\/pic|appearance|prompt|image":/);
  assert.throws(()=>call(w,'propose_images',{kind:'cover',variants:[picture]},b));
  assert.throws(()=>applyPicture(w,b,'stale',0));
  assert.throws(()=>applyPicture(w,b,token,9));
  const next=copyForChange(w);
  applyPicture(next,b,token,1);
  assert.equal(next.artwork.length,2);
  assert.equal(await next.people[0].image.text(),'B');
  assert.equal(await w.people[0].image.text(),'old portrait');
  assert.deepEqual(next.people[0].point,[.4,.3]);
  assert.equal(call(next,'get_image_brief').appearance,picture.appearance);
  const saved=structuredClone(next),slots=imageSlots(saved,true);
  assert.equal(typeof saved.artwork[0].imageSlot,'number');
  assert.equal(await saved.artwork[1].image.text(),'old portrait');
  restoreArt(saved,slots);
  assert.equal(saved.artwork[0].image,saved.people[0].image);
  assert.ok(!JSON.stringify(saved).includes(picture.path));
  assert.equal(next.artwork[0].image,next.people[0].image);
  const restore=copyForChange(next),previous=next.artwork[1];
  applyPicture(restore,{...b,variants:[{...previous,galleryId:previous.id}]},token,0);
  assert.equal(restore.artwork.length,2);
  assert.equal(await restore.people[0].image.text(),'old portrait');
  assert.equal(call(restore,'get_image_brief').appearance,'');
  assert.ok(!openRecordSafely(restore).readIssue);
});
test('every advertised target survives backup validation and era-specific geometry stays unchanged',async()=>{
  const w=fixture(),targets={people:'kai',places:'p',regions:'r',notes:'n',maps:'sub',scenes:'s',quests:'q',events:'e',map:'',cover:''};
  w.eras.push({...snapshot(w),id:'ice',name:'빙하기',year:'4년',backgrounds:[{mapId:'',image:png('ice')}]});
  const coords=structuredClone(w.eras[0].people[0]);
  for (const kind of Object.keys(artKinds)) {
    const batch=pending(w,kind,targets[kind]);
    applyPicture(w,batch,token,0,true);
    assert.equal(await currentPicture(w,batch.target).text(),'A');
    assert.ok(w.artwork.some(e=>e.kind===kind && !e.shown && e.source==='ai'));
  }
  assert.equal(w.notes[0].images.length,2);
  assert.equal(await w.notes[0].images[0].text(),'old illustration');
  assert.equal(await project(w,'ice').regions[0].image.text(),'A');
  assert.equal(await w.eras[0].backgrounds[0].image.text(),'ice');
  assert.deepEqual(w.eras[0].people[0],coords);
  prepareBackup(w);
});
test('malformed and forged approvals never create a picture',()=>{
  const w=fixture();
  for (const bad of [{kind:'__proto__'},{kind:'notes',recordId:'p'},{approved:true},{variants:[]},
    {variants:Array(5).fill(picture)},{variants:[{...picture,path:'a.svg'}]},
    {variants:[{...picture,prompt:''}]},{variants:[{...picture,data:'fake'}]},{context:'stale'}])
    assert.throws(()=>call(w,'propose_images',{kind:'people',recordId:'kai',variants:[picture],...bad}));
  assert.ok(!w.artwork);
  w.artwork=[{imageSlot:-1}];
  assert.throws(()=>prepareBackup(w));
  assert.ok(openRecordSafely(w).readIssue);
});
test('image preflight recognises Codex PNG dimensions and rejects invalid data',async()=>{
  const data=await readFile(new URL('../docs/kai-sample.png',import.meta.url));
  const buffer=data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
  const [width,height]=dimensions(buffer,'image/png');
  assert.equal(width,height);
  assert.ok(width>=1024);
  assert.throws(()=>dimensions(buffer,'image/webp'));
  assert.throws(()=>dimensions(buffer.slice(0,19),'image/png'));
});
