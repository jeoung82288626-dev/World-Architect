import test from 'node:test';
import assert from 'node:assert/strict';
import { mapScene, attachmentCheck, canMoveTo, chronology, unlink, validateTools } from '../Web/model.js';
import { importWorld } from '../Web/store.js';

function fixture() {
  return {
    name:'왕국', map:'main', categories:[], templates:[],
    maps:[{id:'town',name:'도시',image:'town',anchor:'gate'},
      {id:'tower',name:'탑 내부',image:'tower',anchor:'door'}],
    regions:[{id:'valley',name:'계곡',color:'#336699',shapes:[]}],
    places:[{id:'gate',name:'성문',region:'valley'}, {id:'door',name:'문',mapId:'town'},
      {id:'top',name:'옥상',mapId:'tower'}],
    people:[{id:'a',name:'경비병',mapId:'town'}, {id:'b',name:'사서'}],
    notes:[{id:'treaty',name:'조약',year:'건국 3년'}],
    events:[{id:'fire',name:'화재',year:'건국 12년',links:['a','treaty','door']}],
    quests:[{id:'request',name:'전령',type:'메인',status:'완료',giver:'a',location:'door',next:['rescue']},
      {id:'rescue',name:'구출',type:'서브',status:'미시작',next:[]}],
    relations:[{id:'r',name:'친구',from:'a',to:'b',mutual:true,color:'#be8350'}]
  };
}

test('each map projects only its own locations and cast, including legacy records',()=>{
  const world = fixture();
  const root = mapScene(world,'');
  const town = mapScene(world,'town');
  assert.equal(root.map,'main');
  assert.deepEqual(root.people.map(p=>p.id),['b']);
  assert.equal(town.map,'town');
  assert.deepEqual(town.places.map(p=>p.id),['door']);
  assert.deepEqual(town.people.map(p=>p.id),['a']);
  assert.equal(town.regions.length,0);
  assert.equal(world.people.length,2);
});

test('reject circular map links and prevent moving an entrance into a descendant',()=>{
  const w = fixture();
  const check = attachmentCheck(w,'town');
  assert(check('gate'));
  assert(check(''));
  assert(!check('missing'));
  assert(!check('door'));
  assert(!check('top'));
  assert(!attachmentCheck(w)('gate'));
  assert(!canMoveTo(w,w.places[0],'tower'));
  assert(canMoveTo(w,w.places[1],''));
});

test('dated notes and events follow numeric years, months and custom calendar order',()=>{
  const w = fixture();
  w.events.push({id:'old',year:'기원전 33년'}, {id:'same',year:'건국 3년 10월'},
    {id:'early',year:'건국 3년 2월'}, {id:'custom',year:'신들의 시대',order:'-50'});
  assert.deepEqual(chronology(w).map(e=>e.id),['custom','old','treaty','early','same','fire']);
  assert.equal(w.notes[0].document,undefined);
});

test('unlinking preserves submap data and removes only affected references',()=>{
  const w = fixture();
  for (const id of ['door','a','rescue']) unlink(w,id);
  assert.equal(w.maps[1].image,'tower');
  assert.equal(w.maps[1].anchor,'');
  assert.equal(w.maps[0].anchor,'gate');
  assert.equal(w.quests[0].giver,'');
  assert.equal(w.quests[0].location,'');
  assert.deepEqual(w.quests[0].next,[]);
  assert.deepEqual(w.events[0].links,['treaty']);
  assert.equal(w.relations.length,0);
});

test('malformed backups are rejected before any image is loaded',async()=>{
  validateTools(fixture(),ok=>assert(ok));
  for (const damage of [
    w=>w.maps[0].anchor='top', w=>w.maps[1].anchor='gate', w=>w.people[0].region='valley',
    w=>w.events[0].links=['missing'], w=>w.quests[0].next=['request'],
    w=>w.relations[0].color='invalid', w=>w.relations[0].to='a',
    w=>w.templates=[{id:'x',name:'오류',kind:'people',fields:[['빈 항목']]}]
  ]) {
    const world = fixture();
    // A missing structural check would reach the browser-only image decoder in Node.
    world.map = 'data:image/png;base64,WA==';
    for (const map of world.maps) map.image = world.map;
    damage(world);
    const file = new Blob([JSON.stringify({format:'WorldArchitect',version:2,world})]);
    await assert.rejects(importWorld(file),/올바른 World Architect/);
  }
});
