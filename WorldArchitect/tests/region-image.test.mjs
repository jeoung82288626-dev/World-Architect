import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld, importWorld } from '../Web/store.js';
import { mapScene, pinPoint, placePin, unlink } from '../Web/model.js';
import { snapshot, project, storeSpatial, mapChanges } from '../Web/eras.js';

function fixture() {
  const w = newWorld('세계','기본 지도');
  w.regions.push({id:'town',name:'도시',color:'#476589',shapes:[],image:'도시 풍경'},
    {id:'woods',name:'숲',color:'#336622',shapes:[]});
  w.people.push({id:'p',name:'경비대장',region:'town',point:[.15,.2]});
  w.places.push({id:'a',name:'성문',region:'town',point:[.21,.33]});
  const era = {id:'e',name:'과거',year:'201년',...snapshot(w)};
  era.backgrounds.push({mapId:'',image:'과거 지도'});
  w.eras.push(era);
  return w;
}

test('only a selected region with its own image replaces the current map',()=>{
  const w=fixture(), past=project(w,'e');
  assert.equal(mapScene(w,'').map,w.map);
  assert.equal(mapScene(w,'','woods').map,w.map);
  assert.equal(mapScene(past,'','woods').map,'과거 지도');
  assert.equal(mapScene(past,'','town').map,'도시 풍경');
  w.maps.push({id:'sub',name:'성',image:'성의 지도'});
  assert.equal(mapScene(w,'sub','town').map,'성의 지도');
  delete w.regions[0].image;
  assert.equal(mapScene(w,'','town').map,w.map);
});

test('placing people and places on an illustration preserves the original pin',()=>{
  const w=fixture();
  for (const item of [w.people[0],w.places[0]]) {
    assert(!pinPoint(item,'town'));
    const local=placePin(item,[.3,.8],'','town');
    assert.deepEqual(pinPoint(local,''),item.point);
    assert.deepEqual(pinPoint(local,'town'),[.3,.8]);
    assert(!pinPoint(local,'woods'));
    assert.throws(()=>placePin(item,[.3,.4],'','woods'));
    const onMap=placePin(local,[.9,.9],'town','');
    assert.deepEqual(onMap.regionPoint,local.regionPoint);
    assert(!placePin(onMap,[.1,.5],'woods','').regionPoint);
  }
});

test('illustration pins are independent per era and cleared on region removal',()=>{
  const w=fixture();
  const person=placePin(w.people[0],[.4,.5],'','town');
  storeSpatial(w,'e','people',person);
  const past=project(w,'e');
  assert(!pinPoint(w.people[0],'town'));
  assert.deepEqual(pinPoint(past.people[0],'town'),[.4,.5]);
  assert.deepEqual(mapChanges(past,w).map(c=>c.fields),[['지역 이미지 위치']]);
  unlink(w,'town');
  assert(!w.eras[0].people[0].regionPoint);
});

test('out-of-bounds illustration pins are rejected before decoding backup images',async()=>{
  for (const period of [false,true]) {
    const world=fixture();
    world.map=world.regions[0].image=world.eras[0].backgrounds[0].image='data:image/png;base64,WA==';
    (period?world.eras[0]:world).people[0].regionPoint=[.2,1.1];
    const file=new Blob([JSON.stringify({format:'WorldArchitect',version:3,world})]);
    await assert.rejects(importWorld(file),/올바른 World Architect/);
  }
});
