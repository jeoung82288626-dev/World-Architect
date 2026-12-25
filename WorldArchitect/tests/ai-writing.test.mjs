import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { newWorld, prepareBackup } from '../Web/store.js';
import { callTool, applyRows, requiredRows, summarizeProposal } from '../Web/ai-world.js';
import { snapshot,project } from '../Web/eras.js';
import { inspectWorld } from '../Web/checks.js';
import { clearIndex, warmSearch, indexFor } from '../Web/ai-index.js';

test('idle preparation is incremental, cancellable and limited to public text',()=>{
  const w=fixture();
  clearIndex();
  let queued,removed=0,work=2;
  const stop=warmSearch(w,fn=>{queued=fn;return 1;},id=>{removed=id;});
  queued({timeRemaining:()=>work-->0?3:0});
  const index=indexFor(w);
  assert.ok(index.groups.regions[0].search);
  assert.equal(index.groups.people[0].search,undefined);
  stop();
  queued({timeRemaining:()=>100});
  assert.equal(removed,1);
  assert.equal(index.groups.people[0].search,undefined);
  warmSearch(w,fn=>{queued=fn;return 2;},()=>{});
  queued({timeRemaining:()=>100});
  assert.doesNotMatch(JSON.stringify(index.groups.people[0].search),/숨은별명991|private-|900년/);
  clearIndex();
  assert.equal(indexFor(w).searchSize,0);
});

const context='session';
const state={mode:'map',selected:'a',region:'r',mapId:''};
const call=(w,name,args={},pending=null)=>callTool(w,state,context,pending,name,{context,...args});
function fixture() {
  const w=newWorld('비의 항구',new Blob(['image']));
  w.regions.push({id:'r',name:'은빛 항구',color:'#112233',shapes:[],image:'private-map'},
    {id:'s',name:'부두',parent:'r',color:'#122334',shapes:[]});
  w.people.push(
    {id:'a',name:'카이 에른스트',role:'왕실 기사',region:'r',point:[.1,.2],regionPoint:[.25,.2],
      fields:[['출생','900년'],['별명','숨은별명991'],['별명','숨은별명9912']],secret:'private-memo',links:['n']},
    {id:'b',name:'엘리아',region:'r',point:[.2,.2],regionPoint:[.9,.8]},
    {id:'c',name:'기록관',region:'s',point:[.3,.4],absent:true});
  w.places.push({id:'p',name:'궁전',region:'r',point:[.7,.2],regionPoint:[.25,.15]});
  w.relations.push({id:'ab',name:'경계',from:'a',to:'b',mutual:false,color:'#223344'},
    {id:'bc',name:'혈연',from:'b',to:'c',mutual:true,color:'#223344'});
  w.categories.push({id:'cat',name:'인장'});
  w.notes.push({id:'n',name:'항해 일지',note:'밤마다 비가 온다.',category:'cat'});
  w.events.push({id:'e',name:'귀환',year:'225년',links:['a','p']});
  w.quests.push({id:'q',name:'항해',type:'메인',status:'완료',location:'p',giver:'a',next:[]});
  w.scenes.push({id:'t',name:'해안',type:'시작',links:['p'],choices:[{target:'u',label:'닻을 내려라',condition:'통행증 보유'}]},
    {id:'u',name:'입항',type:'결말',links:[],choices:[]});
  w.eras.push({...snapshot(w),id:'rain',name:'장마',year:'227년'});
  return w;
}

test('Korean initials, spacing, word order, field filters, and index invalidation',()=>{
  const w=fixture(),ids=a=>call(w,'search_records',a).items.map(x=>x.id);
  assert.deepEqual(ids({query:'카이에른스트'}),['a','q','ab']);
  assert.deepEqual(ids({query:'카이에른스트',kind:'people'}),['a']);
  assert.deepEqual(ids({query:'ㅋㅇㅇㄹㅅㅌ'}),['a']);
  assert.deepEqual(ids({query:'기사 항구',kind:'people'}),['a']);
  assert.deepEqual(ids({categoryId:'cat'}),['n']);
  assert.deepEqual(ids({regionId:'r',kind:'people'}),['a','b']);
  assert.deepEqual(ids({kind:'people',relatedTo:'a'}),['b']);
  assert.deepEqual(ids({query:'통행증'}),['t']);
  assert.deepEqual(ids({query:'숨은별명991'}),[]);
  w.people[0].name='이름 변경'; w.revision++;
  assert.deepEqual(ids({query:'이름변경',kind:'people'}),['a']);
  assert.throws(()=>ids({categoryId:'q'}));
});

test('a focused briefing combines evidence with a bounded, diverse page',()=>{
  const w=fixture();
  const single=call(w,'get_briefing');
  assert.equal(single.sources[0].id,'a');
  assert.ok(single.related.items.some(r=>r.id==='q'&&r.via.field==='giver'));
  const area=call(w,'get_briefing',{recordIds:['r']});
  assert.ok(area.related.items.some(r=>r.id==='e' && r.distance===2));
  assert.ok(area.related.items.some(r=>r.id==='q' && r.giver.name===w.people[0].name));
  const many=call(w,'get_briefing',{recordIds:['r','a','b'],limit:2});
  assert.equal(many.related.items.length,2);
  assert.equal(many.related.nextOffset,2);
  assert.doesNotMatch(JSON.stringify(many),/숨은별명991|private-|900년/);
  assert.throws(()=>call(w,'get_briefing',{recordIds:['a','a']}));
});

test('paths preserve evidence, relation direction and one-way choices',()=>{
  const w=fixture(),path=(fromId,toId,mode,extra={})=>call(w,'trace_connections',{fromId,toId,mode,...extra});
  const route=path('c','a','people');
  assert.deepEqual(route.steps.map(x=>x.via.relationId),['bc','ab']);
  assert.equal(route.steps[0].via.mutual,true);
  assert.equal(route.steps[1].via.reversed,true);
  assert.equal(route.steps[1].via.from,'a');
  assert.equal(path('c','a','people',{maxSteps:1}).found,false);
  assert.equal(path('t','u','progression').steps[0].via.condition,'통행증 보유');
  assert.equal(path('u','t','progression').found,false);
  assert.equal(path('s','r','story').found,false);
  assert.equal(path('s','r','story',{includeLocations:true}).found,true);
  assert.throws(()=>path('t','u','people'));
});

test('nearby pins use exactly one map, optional nested regions and distinct illustration coordinates',()=>{
  const w=fixture();
  const nearby=(args={})=>call(w,'get_map',{nearId:'a',...args});
  assert.deepEqual(nearby().items.map(x=>x.id),['b','p']);
  assert.deepEqual(nearby({surface:'region'}).items.map(x=>x.id),['p','b']);
  assert.equal(nearby({surface:'region'}).items[0].distance,.05);
  assert.throws(()=>nearby({regionId:'s',surface:'region'}));
  assert.throws(()=>nearby({nearId:'c'}));
  assert.equal(call(w,'get_map',{regionId:'r',includeChildren:true,kind:'people'}).total,3);
});

test('diagnostics exclude even findings derived from private fields and report only open public evidence',()=>{
  const w=fixture();
  assert.ok(inspectWorld(w).some(x=>x.description.includes('900년')));
  assert.equal(call(w,'check_consistency').total,0);
  w.people[0].birth='300년'; w.revision++;
  const issue=call(w,'check_consistency',{recordId:'e'});
  assert.equal(issue.total,1);
  assert.deepEqual(issue.items[0].records.map(r=>r.id),['a','e']);
  assert.doesNotMatch(JSON.stringify(issue),/숨은별명991|private-|900년/);
  w.dismissed.push(...inspectWorld(w).map(x=>x.key)); w.revision++;
  assert.equal(call(w,'check_consistency').total,0);
});

const plan=[
  {kind:'quests',ref:'@errand',values:{name:'겨울 항해',giver:'@captain',location:'@pier',next:['q']}},
  {kind:'people',ref:'@captain',values:{name:'선장',region:'r',links:['@log']}},
  {kind:'places',ref:'@pier',values:{name:'외항',region:'r'}},
  {kind:'notes',ref:'@log',values:{name:'운항 규칙',category:'@laws'}},
  {kind:'categories',ref:'@laws',values:{name:'항구 법령'}},
  {kind:'relations',values:{name:'견제',from:'a',to:'@captain',mutual:false}},
  {kind:'scenes',ref:'@sea',values:{name:'별밤',quest:'@errand',choices:[{target:'u',label:'귀항'}]}},
  {kind:'scenes',id:'t',values:{addChoices:[{target:'@sea',label:'돛을 올린다'}]}},
  {kind:'events',id:'e',values:{addLinks:['@captain']}}
];

test('preview and pending changes never mutate the world, dependencies are transitive and accepted data restores',()=>{
  const w=fixture(),old=JSON.stringify(w),view=project(w,'rain');
  const preview=call(view,'propose_changes',{changes:plan,preview:true});
  assert.equal(preview.status,'preview');
  assert.equal(preview.saved,false);
  assert.deepEqual(preview.rows[0].requires,[2,3]);
  const batch=call(view,'propose_changes',{changes:plan});
  assert.equal(JSON.stringify(w),old);
  assert.equal(call(view,'proposal_status',{},batch).status,'awaiting_author_review');
  assert.equal(call(view,'proposal_status',{proposalId:'wrong'},batch).status,'unknown');
  assert.deepEqual(requiredRows(batch,[0]),[1,2,3,4]);
  assert.throws(()=>applyRows(w,'rain',batch,context,[0,1,2]));
  assert.equal(JSON.stringify(w),old);
  applyRows(w,'rain',batch,context,plan.map((_,i)=>i));
  prepareBackup(w);
  const after=project(w,'rain');
  const captain=after.people.at(-1);
  assert.equal(captain.absent,false);
  assert.equal(w.people.at(-1).absent,true);
  assert.equal(w.quests[1].giver,captain.id);
  assert.equal(w.quests[1].location,w.places[1].id);
  assert.equal(w.relations.at(-1).to,captain.id);
  assert.equal(w.notes[1].category,w.categories[1].id);
  assert.deepEqual(w.events[0].links,['a','p',captain.id]);
  assert.equal(w.scenes[0].choices.length,2);
  assert.equal(w.scenes[0].choices[1].target,w.scenes[2].id);
  assert.equal(w.scenes[2].quest,w.quests[1].id);
  assert.equal(w.people[0].secret,'private-memo');
  assert.doesNotMatch(JSON.stringify(w),/@captain|@sea/);
});

test('proposal analysis surfaces new contradictions and permits valid scene cycles without recursion',()=>{
  const w=fixture();
  const p=call(w,'propose_changes',{changes:[{kind:'people',id:'a',values:{birth:'300년'}}]});
  assert.equal(p.warningCount,1);
  assert.match(p.warnings[0].description,/300년/);
  const cycle=call(w,'propose_changes',{changes:[
    {kind:'scenes',ref:'@one',values:{name:'굽이',choices:[{target:'@two',label:'다음'}]}},
    {kind:'scenes',ref:'@two',values:{name:'매듭',choices:[{target:'@one',label:'이전'}]}}
  ]});
  assert.deepEqual(requiredRows(cycle,[0]),[1]);
  assert.equal(summarizeProposal(cycle,'preview').warningCount,2);
  applyRows(w,'',cycle,context,[0,1]);
  prepareBackup(w);
});

test('ill-typed links, forged approvals and unknown inputs leave data untouched',()=>{
  const w=fixture(),before=JSON.stringify(w);
  for(const changes of [
    [{kind:'relations',values:{name:'자기',from:'a',to:'a'}}],
    [{kind:'people',id:'a',ref:'@new',values:{name:'적'}}],
    [{kind:'quests',values:{name:'여행',giver:'@missing'}}],
    [{kind:'quests',values:{name:'여행',giver:'@pier'}},plan[2]],
    [plan[2],plan[2]],
    [{kind:'notes',id:'n',values:{addLinks:['private-field']}}],
    [{kind:'quests',id:'q',values:{addNext:['q']}}],
    [{kind:'scenes',id:'t',values:{choices:[]}}],
    [{kind:'events',id:'e',values:{addLinks:['a']}}],
    [{kind:'scenes',id:'t',values:{addChoices:[{target:'a',label:'잘못된 선택'}]}}],
    [{kind:'people',values:{name:'무명',secret:'숨김'}}]
  ]) assert.throws(()=>call(w,'propose_changes',{changes}));
  assert.throws(()=>call(w,'propose_changes',{changes:plan,preview:'true'}));
  assert.throws(()=>call(w,'proposal_status',{approve:true}));
  assert.equal(JSON.stringify(w),before);
});

test('only text and image proposals can queue a request',async()=>{
  const tools=JSON.parse(await readFile(new URL('../Web/ai-tools.json',import.meta.url),'utf8'));
  assert.deepEqual(tools.filter(t=>!t.annotations.readOnlyHint).map(t=>t.name),['propose_images','propose_changes']);
  assert.ok(tools.every(t=>t.inputSchema.additionalProperties===false));
  assert.ok(tools.every(t=>!t.annotations.destructiveHint));
});
