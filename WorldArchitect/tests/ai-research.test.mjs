import test from 'node:test';
import assert from 'node:assert/strict';
import {newWorld,prepareBackup} from '../Web/store.js';
import {project,snapshot} from '../Web/eras.js';
import {callTool,applyRows} from '../Web/ai-world.js';
import {indexFor,clearIndex} from '../Web/ai-index.js';

const ctx='test',selection={mode:'map',selected:'a',mapId:''};
const call=(w,name,args={},s=selection)=>callTool(w,s,ctx,null,name,{context:ctx,...args});
const edit=(w,values,id='n',kind='notes')=>call(w,'propose_changes',{changes:[{kind,id,values}]});
function fixture() {
  const w=newWorld('푸른 강',new Blob(['not-shared']));
  w.regions.push({id:'r',name:'강변',color:'#334466',note:'다리 건너',shapes:[]});
  w.people.push({id:'a',name:'유리',importance:5,region:'r',role:'의사',stage:'확정',secret:'갈매기77',fields:[['이름','갈매기77']]},
    {id:'b',name:'리안',importance:2,region:'r',links:['a']});
  w.notes.push({id:'n',name:'왕실 의무실',note:'🌊유리와 유리. 푸른 강.',stage:'수정 필요',links:[]},
    {id:'s',name:'강 건너',note:'파도뿐이다.',secret:'유리와 갈매기77',fields:[['통칭','유리']]});
  w.quests.push({id:'q',name:'구출',status:'진행 중',type:'메인',giver:'a',objective:'의사를 찾아라.',next:['q2']},
    {id:'q2',name:'귀환',status:'미시작',type:'서브',next:[]});
  w.scenes.push({id:'start',type:'시작',name:'출발',links:[],choices:[
    {label:'의무실로',condition:'통행증 보유',target:'left'},{label:'나루로',target:'right'}]},
    {id:'left',type:'장면',name:'의무실',links:[],choices:[{label:'귀환',target:'end'}]},
    {id:'right',type:'장면',name:'나루',links:[],choices:[{label:'귀환',target:'end'},{label:'정박',target:'unfinished'}]},
    {id:'end',type:'결말',name:'집',links:[],choices:[]},
    {id:'unfinished',type:'장면',name:'구름',links:[],choices:[]});
  return w;
}

test('literal passages give reusable UTF-16 offsets, preserve Unicode and exclude private fields',()=>{
  const w=fixture(),search=args=>call(w,'find_passages',args);
  const first=search({query:'유리',limit:1});
  assert.equal(first.items[0].start,2);
  assert.equal(first.items[0].before,'🌊');
  const second=search({query:'유리',offset:first.nextOffset});
  assert.equal(second.items[0].start,6);
  assert.equal(second.nextOffset,null);
  assert.equal(search({query:'유리',kind:'people'}).items.length,0);
  assert.equal(search({query:'갈매기77'}).items.length,0);
  const choice=search({query:'통행증',recordId:'start'}).items[0];
  assert.equal(choice.field,'choices.condition');
  assert.equal(choice.choiceIndex,0);
  assert.deepEqual(search({query:'.'}).items.map(x=>x.id),['n','n','s','q']);
  for (const bad of [{},{query:' '},{query:'\ud800'},{query:'x',recordId:'missing'},{query:'x',context:'old'},{query:'x',kind:'secret'}])
    assert.throws(()=>search(bad));
});

test('impact separates evidence from direct links and never inspects private aliases',()=>{
  const w=fixture(),results=call(w,'analyze_impact',{aliases:['의사']});
  const n=results.items.find(row=>row.id==='n');
  assert.equal(n.linked,false);
  assert.equal(n.mention.match,'유리');
  assert.ok(results.items.find(x=>x.id==='q').via.some(v=>v.field==='giver'));
  assert.ok(!results.items.some(x=>x.id==='s'||x.id==='a'));
  assert.deepEqual(call(w,'analyze_impact',{recordId:'a',unlinkedOnly:true}).items.map(x=>x.id),['n']);
  assert.throws(()=>call(w,'analyze_impact',{aliases:['','','']}));
  assert.throws(()=>call(w,'analyze_impact',{aliases:['a','b','c','d','e']}));
});

test('plot follows all directed routes without treating joins as loops and handles stops and cycles',()=>{
  const w=fixture(),run=view=>call(w,'explore_plot',{view},{mode:'tools',toolItem:'start'});
  const result=run('endpoints');
  assert.equal(result.endings,1);
  assert.equal(result.unfinishedScenes,1);
  assert.equal(result.reachableIncludingStart,5);
  assert.equal(result.loopEdges,0);
  assert.deepEqual(result.items[0].pathSuffix,['start','left','end']);
  assert.equal(run('steps').items[0].condition,'통행증 보유');
  assert.equal(call(w,'explore_plot',{recordId:'end',view:'endpoints'}).items[0].depth,0);
  assert.equal(call(w,'explore_plot',{recordId:'q'}).finalQuests,1);
  w.scenes[1].choices.push({label:'회상',target:'start'},{label:'머무름',target:'left'});
  w.quests[1].next.push('q'); w.revision++;
  assert.equal(run('loops').total,2);
  assert.ok(run('loops').items.every(x=>x.loopEdge));
  assert.equal(call(w,'explore_plot',{recordId:'q',view:'loops'}).total,1);
  assert.throws(()=>call(w,'explore_plot',{recordId:'n'}));
  assert.throws(()=>run('unknown'));
});

test('very long plots use bounded result pages without recursion',()=>{
  const w=fixture();
  w.quests=Array.from({length:12000},(_,i)=>({id:'a'+i,name:'임무'+i,next:i===11999?[]:['a'+(i+1)]}));
  const ends=call(w,'explore_plot',{recordId:'a0',view:'endpoints'});
  assert.equal(ends.items[0].depth,11999);
  assert.equal(ends.items[0].pathSuffix.length,12);
  assert.ok(ends.items[0].pathTruncated);
  assert.equal(call(w,'explore_plot',{recordId:'a0',offset:11998}).items.length,1);
});

test('long manuscript edits are exact, non-cascading, literal and review-only',()=>{
  const w=fixture(),x=w.notes[0],prefix='가'.repeat(11994)+'🌊'+'가'.repeat(4300);
  x.note=prefix+'유리와 푸른 강의 유리.';
  const original=x.note;
  const textEdits=[
    {field:'note',find:'유리',start:original.lastIndexOf('유리'),replace:'$&와 거울'},
    {field:'note',find:'푸른 강',replace:'푸른 바다'},
    {field:'note',find:'유리',start:original.indexOf('유리'),replace:'푸른 강가'}
  ];
  const batch=edit(w,{textEdits});
  assert.equal(x.note,original);
  const preview=call(w,'propose_changes',{preview:true,changes:[{kind:'notes',id:'n',values:{textEdits}}]});
  assert.equal(preview.rows[0].textEdits.length,3);
  assert.ok(JSON.stringify(preview).length<1000);
  assert.throws(()=>applyRows(w,'',batch,'changed',[0]));
  assert.equal(x.note,original);
  applyRows(w,'',batch,ctx,[0]);
  assert.equal(x.note,prefix+'푸른 강가와 푸른 바다의 $&와 거울.');
  assert.equal(w.people[0].secret,'갈매기77');
  prepareBackup(w);
});

test('ambiguous replacements, overlap, erasure, arbitrary fields and stale edits fail closed',()=>{
  const w=fixture(),before=JSON.stringify(w);
  const e={field:'note',find:'유리',replace:'수정',start:2};
  for (const values of [
    {textEdits:[]},{textEdits:[{...e,start:5}]},{textEdits:[{...e,start:null}]},
    {textEdits:[{field:'note',find:'유리',replace:'이름'}]},{textEdits:[e,e]},
    {textEdits:[{...e,field:'secret'}]},{textEdits:[{...e,replace:' '}]},{textEdits:[{...e,replace:'\u202e'}]},
    {textEdits:[e],note:'같이 수정'},{textEdits:[{...e,all:true}]},{textEdits:[{...e,field:'__proto__'}]}
  ]) assert.throws(()=>edit(w,values));
  assert.throws(()=>call(w,'propose_changes',{changes:[{kind:'notes',values:{name:'신규',textEdits:[e]}}]}));
  assert.equal(JSON.stringify(w),before);
  w.notes[0].note='하'.repeat(13000);
  assert.throws(()=>edit(w,{note:'짧은 대체 내용'}));
});

test('per-era region passages update only the selected layer',()=>{
  const w=fixture();
  w.eras.push({...snapshot(w),name:'겨울',id:'snow'});
  w.eras[0].regions[0].note='얼어붙은 강';
  const edits=edit(project(w,'snow'),{textEdits:[{field:'note',find:'얼어붙은',replace:'눈 덮인'}]},'r','regions');
  applyRows(w,'snow',edits,ctx,[0]);
  assert.equal(w.regions[0].note,'다리 건너');
  assert.equal(w.eras[0].regions[0].note,'눈 덮인 강');
});

test('compact search, focus filters and result reuse stay bounded and scoped to the current revision',()=>{
  const w=fixture(),query=args=>call(w,'search_records',args);
  assert.deepEqual(query({minImportance:4,stage:'확정',compact:true}).items,[{kind:'people',id:'a',name:'유리'}]);
  assert.equal(query({status:'진행 중'}).items[0].id,'q');
  assert.equal(query({stage:'수정 필요'}).items[0].id,'n');
  for (const bad of [{stage:'다름'},{minImportance:0},{compact:'true'},{status:'진행'}]) assert.throws(()=>query(bad));
  w.notes.push(...Array.from({length:100},(_,i)=>({id:'extra'+i,name:'바다'+i})));
  w.revision++;
  assert.deepEqual(query({kind:'people',relatedTo:'a'}).items.map(x=>x.id),['b']);
  const first=query({query:'바다',limit:1});
  const entries=indexFor(w).results.size;
  const next=query({query:'바다',offset:first.nextOffset,limit:1,compact:true});
  assert.equal(next.items[0].id,'extra1');
  assert.equal(indexFor(w).results.size,entries);
  for (let i=0;i<20;i++) query({query:'바다'+i});
  assert.equal(indexFor(w).results.size,12);
  w.notes.at(-1).name='산'; w.revision++;
  assert.equal(query({query:'바다99'}).total,0);
  clearIndex();
  assert.equal(indexFor(w).results.size,0);
});
