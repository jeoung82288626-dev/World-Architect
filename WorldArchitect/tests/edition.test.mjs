import test from 'node:test';
import assert from 'node:assert/strict';
import { createArchive,inspectArchive } from '../Web/archive.js';
import { newWorld,openRecordSafely } from '../Web/store.js';
import { PageHistory } from '../Web/journey.js';
import { copyForRecord,copyForChange } from '../Web/history.js';
import { storeSpatial,snapshot } from '../Web/eras.js';
import { viewport } from '../Web/overview.js';
import { manuscript,selections } from '../Web/manuscript.js';

const demo=()=>{
  const w=newWorld('작은 별',new Blob(['map'],{type:'image/png'}));
  w.people=[{id:'a',name:'가',point:[.2,.4],note:'편지',story:'숨겨진 과거',secret:'작가만 보는 문장',fields:[['나이','23']]},
    {id:'b',name:'나',point:[.3,.6],favorite:true}];
  w.notes=[{id:'n1',name:'마법',category:'cat',note:'첫 문단\n\n마지막 문단',secret:'숨김'}];
  w.categories=[{id:'cat',name:'역사'}];
  w.eras=[{...snapshot(w),id:'era',name:'여름',year:'여름'}];
  return w;
};

test('copy-on-write preserves the original across an era-specific placement and shared biography edit',()=>{
  const w=demo(),before=structuredClone(w);
  const next=copyForRecord(w,'people','a','era');
  storeSpatial(next,'era','people',{...w.people[0],point:[.9,.8],story:'바뀐 과거'});
  assert.deepEqual(w,before);
  assert.deepEqual(next.people[0].point,[.2,.4]);
  assert.deepEqual(next.eras[0].people[0].point,[.9,.8]);
  assert.equal(next.people[0].story,'바뀐 과거');
  assert.equal(next.people[1],w.people[1]);
  assert.equal(next.notes,w.notes);
  assert.equal(next.map,w.map);
});

test('new people are appended to all eras without changing undo state or other records',()=>{
  const w=demo(),next=copyForRecord(w,'people','c','');
  storeSpatial(next,'','people',{id:'c',name:'다'});
  assert.equal(w.people.length,2);
  assert.equal(w.eras[0].people.length,2);
  assert.equal(next.eras[0].people[2].absent,true);
  const editor=copyForChange(next);
  editor.people[0].fields[0][1]='55';
  assert.equal(next.people[0].fields[0][1],'23');
  assert.equal(editor.map,next.map);
});

test('camera overview rectangle clips to the actual image',()=>{
  assert.deepEqual(viewport({ox:0,oy:25,w:100,h:50,width:100,height:100}),[0,0,1,1]);
  assert.deepEqual(viewport({ox:-25,oy:-50,w:100,h:200,width:50,height:100}),[.25,.25,.5,.5]);
});

test('navigation merges identical addresses, discards forward history after branching and bounds memory',()=>{
  const stack=new PageHistory();
  for (let i=0;i<55;i++) stack.capture({mode:'notes',note:i});
  stack.capture({mode:'notes',note:54});
  assert.equal(stack.go(-1).note,53);
  stack.capture({mode:'notes',note:78});
  assert.equal(stack.next,false);
  let count=0;
  while(stack.go(-1)) count++;
  assert.equal(count,47);
});

test('text export uses only approved fields and never copies the author memo',()=>{
  const w=demo();
  const basic=manuscript(w,{scope:'people'}).text;
  assert.match(basic,/편지/);assert.doesNotMatch(basic,/과거|작가만|23/);
  const selected=manuscript(w,{scope:'single',current:w.people[0],story:true,custom:true});
  assert.match(selected.text,/과거/);assert.match(selected.text,/23/);
  assert.doesNotMatch(selected.text,/작가만|image\/png/);
  assert.equal(manuscript(w,{scope:'people',onlyStars:true}).count,1);
  assert.equal(manuscript(w,{scope:'__proto__'}).count,0);
});

test('category export preserves manuscript paragraph breaks and excludes unrelated records',()=>{
  const w=demo();
  assert(selections(w).some(([key])=>key==='category/cat'));
  const {text,count}=manuscript(w,{scope:'category/cat'});
  assert.equal(count,1);assert.match(text,/첫 문단\n\n마지막 문단/);
  assert.doesNotMatch(text,/편지|숨김/);
});

test('archive directory excludes trash and preview, detects corruption, never mutates source',async()=>{
  const w=demo();
  w.preview=new Blob(['unused-preview'],{type:'image/png'});
  const file=await createArchive([w,{...w,deleted:true}]);
  const bundle=await inspectArchive(file);
  assert.deepEqual(bundle.items,[{name:'작은 별',people:2,notes:1}]);
  assert.equal((await file.text()).includes('unused-preview'),false);
  assert.equal(await w.map.text(),'map');
  const bytes=new Uint8Array(await file.arrayBuffer());
  for (const i of [0,9,30,50]) {
    const broken=bytes.slice();broken[i]^=1;
    await assert.rejects(inspectArchive(new Blob([broken])),/손상/);
  }
  await assert.rejects(inspectArchive(file.slice(0,-1)),/손상/);
  bytes[bytes.length-1]^=1;
  await assert.rejects((await inspectArchive(new Blob([bytes]))).restore(0),/손상/);
});

test('malformed project isolation does not silently reset an unreadable world',()=>{
  const w=demo();w.people=null;
  const result=openRecordSafely(w);
  assert.equal(result.readIssue,true);
  assert.equal(result.id,w.id);
  assert.equal(w.people,null);
  assert.equal(openRecordSafely(demo()).readIssue,undefined);
});
