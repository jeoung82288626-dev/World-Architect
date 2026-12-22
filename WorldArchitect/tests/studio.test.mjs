import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld, importWorld } from '../Web/store.js';
import { mapScene, unlink } from '../Web/model.js';
import { mapChanges, project, snapshot, storeSpatial } from '../Web/eras.js';
import { inspectWorld } from '../Web/checks.js';
import { planFlow } from '../Web/flow.js';

function sample() {
  const w=newWorld('왕국','data:image/png;base64,WA==');
  w.regions.push({id:'r',name:'수도',owner:'왕실',color:'#334455',shapes:[{type:'poly',points:[[0,0],[1,0],[1,1]]}]});
  w.people.push({id:'p',name:'기사',birth:'제국력 12년',region:'r',point:[.1,.5]});
  w.eras.push({id:'era',name:'겨울',year:'제국력 30년',...snapshot(w)});
  return w;
}

test('era geometry and positions are independent, but descriptions are shared',()=>{
  const w=sample();
  const era=w.eras[0];
  era.regions[0].shapes[0].points[0][0]=.15;
  era.backgrounds.push({mapId:'',image:'winter'});
  const person={...w.people[0],point:[.4,.2],story:'공유 원고'};
  storeSpatial(w,'era','people',person);
  const view=project(w,'era');
  assert.equal(w.regions[0].shapes[0].points[0][0],0);
  assert.deepEqual(w.people[0].point,[.1,.5]);
  assert.equal(w.people[0].story,person.story);
  assert.deepEqual(view.people[0].point,person.point);
  assert.equal(mapScene(view,'').map,'winter');
  assert.deepEqual(mapChanges(view,w).map(c=>c.fields),[['경계'],['위치']]);
});

test('new items are hidden in other eras, deleting regions clears memberships',()=>{
  const w=sample();
  storeSpatial(w,'era','places',{id:'door',name:'문',region:'r',point:[.2,.2]});
  assert(w.places[0].absent);
  assert(!project(w,'era').places[0].absent);
  unlink(w,'r');
  assert.equal(w.eras[0].regions.length,0);
  assert.equal(w.eras[0].places[0].region,'');
  assert.equal(w.eras[0].people[0].region,'');
});

test('review distinguishes incompatible years from partial dates and different calendars',()=>{
  const w=sample();
  w.events.push({id:'a',name:'사건',links:['p'],year:'제국력 12년 1월'});
  assert.equal(inspectWorld(w).length,0);
  w.events[0].year='왕국력 1년';
  assert.equal(inspectWorld(w).length,0);
  w.events[0].year='제국력 1년';
  const [issue]=inspectWorld(w);
  assert.equal(issue.rule,'출생 전 사건에 연결됨');
  w.dismissed.push(issue.key);
  assert(inspectWorld(w)[0].dismissed);
  w.events[0].year='제국력 2년';
  assert(!inspectWorld(w)[0].dismissed);
  w.people[0].death='제국력 11년';
  assert.equal(inspectWorld(w)[0].level,'충돌');
});

test('branch joins, loops, multiple choices and unreachable scenes remain editable',()=>{
  const w=sample();
  const node=(id,type,...edges)=>({id,type,name:id,links:[],choices:edges.map((target,i)=>({target,label:String(i)}))});
  w.scenes=[node('start','시작','left','right'),node('left','장면','end','end'),
    node('right','장면','start','end'),node('end','결말'),node('lost','장면','end')];
  const {positions,edges}=planFlow(w.scenes);
  assert.equal(positions.size,5);
  assert(edges.some(e=>e.from==='right' && e.to==='start' && e.lane));
  assert.equal(edges.filter(e=>e.from==='left').length,1);
  assert.deepEqual(inspectWorld(w).map(x=>x.rule),['도달할 수 없는 장면']);
  w.scenes[0].choices.push({target:'lost',label:'샛길'});
  assert.deepEqual(inspectWorld(w),[]);
  unlink(w,'end');
  assert.equal(w.scenes[1].choices.length,0);
});

test('invalid era snapshots and dangling story links fail before image decoding',async()=>{
  for (const damage of [
    w=>w.eras[0].people.pop(),
    w=>w.eras[0].people[0].point=[0,2],
    w=>w.eras[0].regions[0].parent='r',
    w=>w.eras[0].backgrounds.push({mapId:'other',image:'bad'}),
    w=>w.scenes.push({id:'s',name:'장면',type:'시작',links:[],choices:[{target:'missing',label:'문'}]})
  ]) {
    const world=sample();
    damage(world);
    const file=new Blob([JSON.stringify({format:'WorldArchitect',version:3,world})]);
    await assert.rejects(importWorld(file),/올바른 World Architect/);
  }
});
