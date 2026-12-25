import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { callTool, applyRows } from '../Web/ai-world.js';
import { prepareBackup, newWorld } from '../Web/store.js';
import { project, snapshot } from '../Web/eras.js';

const w=newWorld('별의 나라',new Blob(['unshared-image']));
w.revision=3;
w.regions.push({id:'port',name:'동쪽 항구',color:'#112233',shapes:[{type:'poly',points:[[.1,.1],[.5,.7],[.1,.7]]}],image:'unshared-image'});
w.people.push({id:'kim',name:'나리',note:'뱃사람',point:[.1,.2],regionPoint:[.7,.8],region:'port',
  secret:'unshared-memo',fields:[['비밀','unshared-field']],images:['unshared-image'],links:['bell']});
w.notes.push({id:'bell',name:'종',year:'왕국력 5년',note:'항구의 아침을 알리는 종'});
w.events.push({id:'wake',name:'각성',year:'왕국력 10년',links:['bell','kim']});
w.scenes.push({id:'last',type:'결말',name:'끝',choices:[],links:[],secret:'unshared'});
w.eras.push({...snapshot(w),id:'winter',year:'왕국력 11년',name:'겨울'});
w.eras[0].people[0].point=[.7,.2];
w.eras[0].regions[0].name='얼어붙은 항구';
const ctx='current';
const call=(name,args={},world=w,pending=null)=>callTool(world,{mapId:''},ctx,pending,name,name==='world_overview'?{}:{context:ctx,...args});
const proposal=(...changes)=>call('propose_changes',{changes});

test('each advertised read tool uses only approved saved fields and never exposes a private match',async()=>{
  const tools=JSON.parse(await readFile(new URL('../Web/ai-tools.json',import.meta.url),'utf8'));
  assert.equal(tools.length,15);
  assert.equal(new Set(tools.map(t=>t.name)).size,15);
  const examples={get_record:{id:'kim'},get_briefing:{recordIds:['kim','bell']},trace_connections:{fromId:'kim',toId:'bell'},
    find_passages:{query:'unshared'},analyze_impact:{recordId:'kim'},explore_plot:{recordId:'last'},get_image_brief:{recordId:'kim'}};
  for (const t of tools) {
    if (['propose_images','propose_changes'].includes(t.name)) continue;
    assert.equal(t.annotations.readOnlyHint,true);
    const result=call(t.name,examples[t.name]||{});
    assert.doesNotMatch(JSON.stringify(result),/unshared|secret|images/);
  }
  assert.equal(call('search_records',{query:'unshared'}).total,0);
  assert.equal(call('search_records',{query:'뱃사람'}).items[0].id,'kim');
  assert.deepEqual(call('get_record',{id:'kim'}).connected.items.map(r=>r.id).sort(),['bell','port','wake']);
  assert.equal(call('get_timeline',{recordId:'kim'}).items[0].id,'wake');
  assert.deepEqual(call('get_timeline').items.map(x=>x.id),['bell','wake']);
});

test('map and region illustration positions remain separate and follow the current era',()=>{
  const r=call('get_map',{regionId:'port'},project(w,'winter'));
  assert.equal(r.region.name,'얼어붙은 항구');
  assert.deepEqual(r.region.outlineBounds,[.1,.1,.5,.7]);
  assert.deepEqual(r.items[0].point,[.7,.2]);
  assert.deepEqual(r.items[0].regionPoint,[.7,.8]);
  assert.throws(()=>call('get_map',{mapId:'missing'}));
});

test('scoped query, page and text limits reject unsafe or stale input',()=>{
  for (const args of [{context:'old'},{kind:'__proto__'},{kind:'secret'},{query:{}},{offset:-1},{limit:500},{path:'C:/'}])
    assert.throws(()=>call('search_records',args));
  assert.throws(()=>call('approve_changes'));
  const view={...w,notes:[{...w.notes[0],note:'길'.repeat(16500)+'끝'}]};
  const first=call('get_record',{id:'bell'},view);
  assert.equal(first.nextTextOffset,12000);
  assert.ok(call('get_record',{id:'bell',textOffset:first.nextTextOffset},view).text.endsWith('끝'));
  const large={...w,people:Array.from({length:10000},(_,i)=>({id:'p'+i,name:'사람 '+i}))};
  const page=call('search_records',{kind:'people',offset:9980,limit:20},large);
  assert.equal(page.total,10000);
  assert.equal(page.items[19].id,'p9999');
  assert.equal(page.nextOffset,null);
});

test('proposals cannot apply changes, delete, overwrite private fields or impersonate an approval',()=>{
  const saved=JSON.stringify(w);
  const edit={kind:'people',id:'kim',values:{role:'선장'}};
  const suggestion=proposal(edit,{kind:'notes',values:{name:'기록',note:'새 문서'}});
  assert.equal(JSON.stringify(w),saved);
  for (const x of [{...edit,approved:true},{...edit,kind:'events'},{kind:'regions',values:{name:'강'}},
    {kind:'events',values:{name:'불'}},{kind:'notes',values:{name:'일기',links:['missing']}},
    {kind:'people',values:{name:'다른 사람',region:'wake'}},{kind:'people',id:'kim',values:{point:[1.1,0]}},
    ...[{secret:'x'},{id:'other'},{fields:[]},{image:'x'},{links:[]},{importance:7},{name:''},{note:'\u202e'}].map(values=>({...edit,values})),
    JSON.parse('{"kind":"people","id":"kim","values":{"__proto__":{"owned":true}}}')])
    assert.throws(()=>proposal(x));
  assert.throws(()=>proposal(edit,edit));
  assert.throws(()=>call('propose_changes',{changes:[edit]},w,suggestion));
  assert.throws(()=>applyRows(w,'',suggestion,'stale',[0]));
  assert.throws(()=>applyRows(w,'',suggestion,ctx,[]));
  assert.equal(JSON.stringify(w),saved);
  const draft=structuredClone(w);
  applyRows(draft,'',suggestion,ctx,[0]);
  assert.equal(draft.notes.length,w.notes.length);
  assert.equal(draft.people[0].role,'선장');
  assert.equal(draft.people[0].secret,w.people[0].secret);
  prepareBackup(draft);
});

test('edits honor shared biographies, per-era pins, and backup validation for every new kind',()=>{
  const draft=structuredClone(w);
  const p=call('propose_changes',{changes:[
    {kind:'people',id:'kim',values:{story:'선장이 되었다.',point:[.5,.3]}},
    {kind:'regions',id:'port',values:{name:'북항'}},
    {kind:'people',values:{name:'세나',region:'port',links:['kim']}},
    {kind:'places',values:{name:'등대',region:'port'}},
    {kind:'notes',values:{name:'항해 일지',year:'왕국력 11년'}},
    {kind:'events',values:{name:'긴 밤',year:'왕국력 11년',links:['kim']}},
    {kind:'quests',values:{name:'다시 만난 날',giver:'kim',location:'port'}},
    {kind:'scenes',values:{name:'재회',links:['port']}}
  ]},project(w,'winter'));
  applyRows(draft,'winter',p,ctx,p.rows.map((_,i)=>i));
  prepareBackup(draft);
  const future=project(draft,'winter');
  assert.equal(draft.people[0].story,'선장이 되었다.');
  assert.deepEqual(draft.people[0].point,[.1,.2]);
  assert.deepEqual(future.people[0].point,[.5,.3]);
  assert.equal(future.regions[0].name,'북항');
  assert.equal(draft.regions[0].name,'동쪽 항구');
  assert.equal(draft.people[1].absent,true);
  assert.equal(future.people[1].absent,false);
  assert.equal(draft.events[1].era,'winter');
});
