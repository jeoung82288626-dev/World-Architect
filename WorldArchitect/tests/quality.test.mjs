import test from 'node:test';
import assert from 'node:assert/strict';
import { groupPins, directory, getPage } from '../Web/collection.js';
import { retention } from '../Web/vault.js';
import { contrast, applyTheme } from '../Web/theme.js';
import { newWorld, importWorld } from '../Web/store.js';

test('automatic checkpoints keep five versions without touching drafts or manual copies',()=>{
  const entries=Array.from({length:5},(_,i)=>({type:'auto',id:i,revision:i+1,time:1000+i}));
  entries.push({type:'manual',time:0,id:8},{type:'draft',time:0,id:9});
  const point={type:'auto',revision:6,time:7000};
  assert.equal(retention(entries,point,false),null);
  assert.equal(retention(entries,{...point,revision:5},true),null);
  assert.deepEqual(retention(entries,point,true),[0]);
  assert.deepEqual(retention(entries,{...point,time:901004},false),[0]);
  assert.deepEqual(retention(entries,{...point,type:'draft'},false),[]);
  assert.deepEqual(retention(entries,{...point,type:'manual'},true),[]);
});

test('the last page remains accessible when the list shrinks',()=>{
  const items=Array.from({length:3003},(_,i)=>i);
  assert.equal(getPage(items,80).index,46);
  assert.equal(getPage(items,46).rows.at(-1),3002);
  assert.deepEqual(getPage([],5).rows,[]);
  assert.equal(getPage(items.slice(0,5),46).index,0);
});

test('dense markers conserve all visible IDs, preserve selected points and cull outliers',()=>{
  const pins=Array.from({length:3000},(_,i)=>({item:{id:String(i)},point:[.49,.51]}));
  const view={ox:-100,oy:0,w:1000,h:600,width:900,height:600};
  const grouped=groupPins([...pins,{item:{id:'out'},point:[0,0]}],view,'1','23');
  assert.equal(grouped.length,3);
  assert.equal(grouped[0],pins[1]);
  assert.equal(grouped[1],pins[23]);
  assert.equal(grouped[2].entries.length,2998);
  assert.equal(new Set(grouped.flatMap(g=>(g.entries||[g]).map(p=>p.item.id))).size,pins.length);
  assert.deepEqual(pins[17].point,[.49,.51]);
});

test('world and region placement filters stay separate, ordering does not mutate records',()=>{
  const people=[
    {name:'기사 10',region:'r',point:[.5,.2],favorite:true,importance:1},
    {name:'기사 2',region:'r',regionPoint:[.1,.2],importance:5},
    {name:'기사 3',region:'r',absent:true},{name:'기사 4',region:'a'}
  ];
  const names=(only,sort,imageRegion='')=>directory({people,imageRegion},'people','r',new Set(),'기사',{only,sort}).map(x=>x.item.name);
  assert.deepEqual(names('unplaced'),['기사 2']);
  assert.deepEqual(names('unplaced','','r'),['기사 10']);
  assert.deepEqual(names('stars'),['기사 10']);
  assert.deepEqual(names('absent'),['기사 3']);
  assert.deepEqual(names('','name'),['기사 2','기사 3','기사 10']);
  assert.deepEqual(names('','importance'),['기사 2','기사 10','기사 3']);
  assert.equal(people[0].name,'기사 10');
});

test('search reaches children of collapsed regions and counts their people',()=>{
  const w={regions:[{id:'a',name:'나라'},{id:'b',parent:'a',name:'도시'}],people:[{region:'b'}]};
  const folded=new Set(['a']);
  assert.equal(directory(w,'regions','',folded,'').length,1);
  const [hit]=directory(w,'regions','',folded,'도시');
  assert.equal(hit.item.id,'b');
  assert.equal(hit.count,1);
});

test('nearly invisible custom accents get readable text without modifying user colors',()=>{
  for (const color of ['#ffffff','#111111','#737475','#82abc4','#ff2083','#183b7a']) {
    const vars={};
    const config={theme:'custom',base:color,accent:color};
    applyTheme(config,{dataset:{},style:{setProperty:(k,v)=>{vars[k]=v;}}});
    assert(contrast(vars['--base'],vars['--accent'])>=4.5);
    assert(contrast(vars['--on'],vars['--accent'])>=4.5);
    assert.equal(config.accent,color);
  }
});

test('reject malformed or newer backups before attempting an import',async()=>{
  const world=newWorld('자료','data:image/png;base64,FAKE');
  const read=(overrides,version=3)=>importWorld(new Blob([JSON.stringify({
    format:'WorldArchitect',version,world:{...world,...overrides}
  })]));
  for (const bad of [
    {people:[null]},{people:[{name:'인물',id:'a',role:5}]},
    {map:'data:text/html;base64,AA=='},{people:[{id:'x',name:'x',importance:30}]},
    {regions:[{id:'a',name:'A',parent:'a',shapes:[],color:'#222222'}]},
    {people:[{id:'x',name:'A'},{id:'x',name:'B'}]}
  ]) await assert.rejects(read(bad),/올바른 World Architect/);
  await assert.rejects(read({},4),/올바른 World Architect/);
  await assert.rejects(importWorld(new Blob(['{'])),/읽을 수 없습니다/);
});
