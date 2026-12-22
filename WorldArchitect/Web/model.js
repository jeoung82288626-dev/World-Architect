import { removeSpatial } from './eras.js';
export const collections = ['maps', 'relations', 'events', 'quests', 'templates','eras','scenes'];
export const sceneTypes = ['시작','장면','결말'];
export const templateKinds = ['people', 'places', 'notes'];
export const questTypes = ['메인', '서브'];
export const questStates = ['미시작', '진행 중', '완료', '실패', '보류'];
export const onMap = (record, key) => (record.mapId || '') === key;
export const mapTitle = (w, key) => key ? w.maps.find(m=>m.id===key)?.name : w.mapName || '세계 지도';
export const mapEntries = w => [{id:'', name:mapTitle(w,''), image:w.map}, ...w.maps];
export const anchors = w => [...w.regions, ...w.places];
export const anchorOf = (w,map) => map?.anchor && anchors(w).find(x=>x.id === map.anchor);
export const childMap = (w,key) => key && w.maps.find(m=>m.anchor===key);

export function mapScene(w, key, regionId='') {
  const regions = w.regions.filter(x=>onMap(x,key));
  const local = regionId && regions.find(r=>r.id===regionId && r.image);
  const image = local?.image || w.currentEra?.backgrounds.find(layer=>layer.mapId===key)?.image || w.maps.find(m=>m.id===key)?.image || w.map;
  return {...w, map:image, imageRegion:local?.id || '', regions,
    people:w.people.filter(x=>onMap(x,key)), places:w.places.filter(x=>onMap(x,key))};
}

// A region illustration can have a completely different layout from the world map.
export function pinPoint(item, imageRegion) {
  if (!imageRegion) return item.point;
  return item.region===imageRegion ? item.regionPoint : null;
}

export function placePin(item,point,region,imageRegion) {
  if (imageRegion) {
    if (item.region && item.region!==imageRegion) throw new Error('이 지역에 속한 기록만 배치할 수 있습니다.');
    return {...item,region:imageRegion,regionPoint:point,absent:false};
  }
  const next = {...item,region,point,absent:false};
  if (item.region!==region) delete next.regionPoint;
  return next;
}

// An anchor belongs to exactly one map, so its map is also the child's parent.
export function attachmentCheck(w, id) {
  const occupied = new Set(w.maps.filter(m=>m.id!==id && m.anchor).map(m=>m.anchor));
  const owners = new Map(anchors(w).map(x=>[x.id,x.mapId || '']));
  const parents = new Map(w.maps.map(m=>[m.id,m.anchor]));
  return anchor=>{
    if (occupied.has(anchor)) return false;
    const seen = new Set([id]);
    while (anchor) {
      if (!owners.has(anchor)) return false;
      const owner = owners.get(anchor);
      if (seen.has(owner)) return false;
      seen.add(owner);
      anchor = parents.get(owner);
    }
    return true;
  };
}

export function canMoveTo(w,item,mapId) {
  const child = childMap(w,item.id);
  if (!child) return true;
  // Reparenting a place also moves its child map and the maps below it.
  const places = w.places.map(p=>p.id===item.id ? {...p,mapId} : p);
  return attachmentCheck({...w,places},child.id)(item.id);
}

export function unlink(w, id) {
  removeSpatial(w,id);
  for (const scene of w.scenes || []) {
    scene.links = scene.links.filter(key=>key!==id);
    scene.choices = scene.choices.filter(c=>c.target!==id);
    if (scene.quest===id) scene.quest='';
    if (scene.event===id) scene.event='';
  }
  for (const event of w.events) if (event.era===id) event.era='';
  for (const m of w.maps) if (m.anchor === id) m.anchor = '';
  w.relations = w.relations.filter(r=>r.from !== id && r.to !== id);
  for (const e of w.events) e.links = e.links.filter(key=>key!==id);
  for (const q of w.quests) {
    if (q.giver === id) q.giver = '';
    if (q.location === id) q.location = '';
    q.next = q.next.filter(key=>key!==id);
  }
}

// Numeric components make year 9 precede year 10, even with fictional calendar names.
// An explicit sort year allows different calendars to share one chronology.
export function chronology(w) {
  const entries = [...w.events.map(e=>({...e,document:false})), ...w.notes.filter(n=>n.year).map(n=>({...n, document:true}))];
  return byDate(entries);
}

export function byDate(entries) {
  const parts = x => {
    const values = (String(x.year).match(/\d+/g) || []).map(Number);
    if (values.length && /기원전|BC\b|^\s*-/i.test(x.year)) values[0] *= -1;
    if (x.order != null && x.order !== '') values[0] = Number(x.order);
    return values;
  };
  return entries.map(item=>({item, date:parts(item)})).sort((a,b)=>{
    if (!a.date.length || !b.date.length) return b.date.length - a.date.length;
    for (let i=0; i<Math.max(a.date.length,b.date.length); i++) {
      const d = (a.date[i] || 0) - (b.date[i] || 0);
      if (d) return d;
    }
    return 0;
  }).map(x=>x.item);
}

export function validateLocations(w,check) {
  const maps = new Set(w.maps.map(m=>m.id));
  const regions = new Map(w.regions.map(x=>[x.id,x.mapId || '']));
  for (const m of w.maps) check(m.image && (m.anchor==null || typeof m.anchor==='string') && attachmentCheck(w,m.id)(m.anchor));
  for (const item of [...w.people, ...anchors(w)]) {
    check(!item.mapId || maps.has(item.mapId));
    const area = item.region || item.parent;
    check(!area || regions.get(area) === (item.mapId || ''));
  }
}

export function validateTools(w, check) {
  const ids = list => new Set(list.map(x=>x.id));
  const people = ids(w.people), locations = ids(anchors(w)), quests = ids(w.quests);
  const records = ids([...w.people, ...anchors(w), ...w.notes]);
  const refs = (list,pool) => Array.isArray(list) && list.every(key=>pool.has(key));
  const strings = (item, keys) => keys.every(key=>item[key] == null || typeof item[key] === 'string');
  check(strings(w,['mapName']));
  validateLocations(w,check);
  const scenes=ids(w.scenes || []), events=ids(w.events), eras=ids(w.eras || []);
  for (const p of w.people) check(strings(p,['birth','death']));
  for (const s of w.scenes || []) {
    check(sceneTypes.includes(s.type) && strings(s,['note','event','quest']) && refs(s.links,records));
    check((!s.event || events.has(s.event)) && (!s.quest || quests.has(s.quest)));
    check(Array.isArray(s.choices) && s.choices.every(c=>scenes.has(c.target) &&
      typeof c.label==='string' && c.label.trim() && strings(c,['condition'])));
  }
  for (const r of w.relations) {
    check(people.has(r.from) && people.has(r.to) && r.from !== r.to);
    check(/^#[a-f\d]{6}$/i.test(r.color) && typeof r.mutual === 'boolean' && strings(r,['note']));
  }
  for (const e of w.events) {
    check(!e.era || eras.has(e.era));
    check(typeof e.year === 'string' && e.year.trim() && refs(e.links,records) && strings(e,['note']));
    check(e.order == null || (['number','string'].includes(typeof e.order) && Number.isFinite(Number(e.order))));
  }
  for (const q of w.quests) {
    check(questTypes.includes(q.type) && questStates.includes(q.status));
    check((!q.giver || people.has(q.giver)) && (!q.location || locations.has(q.location)));
    check(refs(q.next,quests) && !q.next.includes(q.id));
    check(strings(q,['condition','objective','reward','success','failure']));
  }
  for (const t of w.templates) {
    check(templateKinds.includes(t.kind) && Array.isArray(t.fields) && strings(t,['note','story','secret']));
  }
}
