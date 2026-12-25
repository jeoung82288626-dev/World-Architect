import { collections, validateTools, validateLocations } from './model.js';
import { spatialKinds, project } from './eras.js';

const dbName = 'WorldArchitect';
const storeName = 'worlds';
let db;

export const id = () => crypto.randomUUID();
export const colors = ['#278769', '#387bc2', '#d88931', '#ab5cac', '#cd4f51', '#247f98', '#856a45'];
export const stages = ['아이디어', '작성 중', '확정', '수정 필요', '보류'];
export const kinds = { regions: '지역', people: '인물', places: '장소', notes: '설정' };

export function newWorld(name, map) {
  return {
    id: id(), revision: 0, updated: Date.now(), name, map, summary: '',
    regions: [], people: [], places: [], notes: [], categories: [],
    maps: [], relations: [], events: [], quests: [], templates: [], eras: [], scenes: [], dismissed: []
  };
}

export async function openLibrary() {
  let first = false;
  db = await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(storeName, { keyPath: 'id' });
      first = true;
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.onversionchange = () => db.close();
  if (first) {
    const { example } = await import('./sample.js');
    await write(await example());
  }
  return readLibrary();
}

// Open older libraries in memory. Only an ordinary save persists new fields.
function migrate(world) {
  delete world.currentEra;
  delete world.readIssue;
  world.revision ??= 0;
  for (const group of collections) world[group] ??= [];
  world.dismissed ??= [];
  for (const item of [...world.people, ...world.places]) {
    if (!Object.hasOwn(item, 'quest')) continue;
    const quest = String(item.quest ?? '');
    if (quest.trim()) {
      item.fields ||= [];
      if (!item.fields.some(([name, text]) => name === '퀘스트' && text === quest)) {
        item.fields.push(['퀘스트', quest]);
      }
    }
    delete item.quest;
  }
  return world;
}

export async function readLibrary() {
  const worlds = await new Promise((resolve, reject) => {
    const request = db.transaction(storeName).objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return worlds.map(openRecordSafely);
}

// A malformed project must not prevent other projects or the recovery vault from opening.
// This guard is entirely in memory and never writes a replacement for a damaged record.
export function openRecordSafely(raw) {
  try {
    const w=migrate(raw);
    if (typeof w.name!=='string' || !(w.map instanceof Blob) || !w.map.size) throw new Error();
    for (const kind of [...Object.keys(kinds),'categories',...collections]) {
      if (!Array.isArray(w[kind]) || !w[kind].every(item=>item && typeof item.name==='string' &&
        typeof item.id==='string')) throw new Error();
    }
    if (!w.regions.every(r=>Array.isArray(r.shapes))) throw new Error();
    validateArt(w,true);
    if (!(w.preview instanceof Blob)) delete w.preview;
    return w;
  } catch {
    return {id:raw.id,name:typeof raw.name==='string'?raw.name:'이름 없는 세계관',readIssue:true,
      updated:0,deleted:!!raw.deleted,people:[],regions:[],places:[],notes:[]};
  }
}

// Compare revisions inside the write transaction so that two windows cannot overwrite one another.
export function write(world, remove = false) {
  if (world.readIssue) return Promise.reject(new Error('원본을 보호하기 위해 저장하지 않았습니다.'));
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite', { durability: 'strict' });
    const store = tx.objectStore(storeName);
    const request = store.get(world.id);
    const revision = world.revision ?? 0;
    let conflict = false;
    request.onsuccess = () => {
      if ((request.result?.revision ?? 0) !== revision) {
        conflict = true;
        tx.abort();
        return;
      }
      if (remove) store.delete(world.id);
      else store.put({ ...world, revision: revision + 1 });
    };
    tx.oncomplete = () => {
      world.revision = revision + 1;
      resolve();
    };
    tx.onabort = () => reject(new Error(conflict
      ? '다른 창에서 변경된 세계관입니다. 앱을 다시 열고 확인해 주세요.'
      : '저장에 실패했습니다. 디스크 여유 공간을 확인해 주세요.'));
  });
}

export function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(blob);
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('이미지를 읽을 수 없습니다.'));
    };
    image.src = url;
  });
}

export async function imageFile(file) {
  if (!file || !/^image\/(png|jpeg|webp|gif|bmp)$/i.test(file.type)) {
    throw new Error('PNG, JPG, WebP, GIF, BMP 이미지 파일을 선택해 주세요.');
  }
  const image = await loadImage(file);
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('비어 있는 이미지입니다.');
  return file.slice(0, file.size, file.type);
}

export function imageSlots(world,packing=false) {
  const slots = [[world, 'map']];
  for (const map of world.maps) slots.push([map, 'image']);
  for (const era of world.eras) for (const layer of era.backgrounds) slots.push([layer,'image']);
  if (world.cover) slots.push([world, 'cover']);
  for (const kind of Object.keys(kinds)) {
    for (const item of world[kind]) {
      if (item.image) slots.push([item, 'image']);
      item.images?.forEach((_, index) => slots.push([item.images, index]));
    }
  }
  if (world.artwork?.length) {
    // Write an attached picture only once. Slot numbers point into this same
    // backup and are resolved after its ordinary image files are decoded.
    const refs=new Map(slots.map(([item,key],i)=>[item[key],i]));
    for (const entry of world.artwork) {
      if (packing && refs.has(entry.image)) {
        entry.imageSlot=refs.get(entry.image);
        delete entry.image;
      } else if (!Object.hasOwn(entry,'imageSlot')) slots.push([entry,'image']);
    }
  }
  return slots;
}

export function restoreArt(world,slots) {
  for (const entry of world.artwork||[]) if (Object.hasOwn(entry,'imageSlot')) {
    const pair=slots[entry.imageSlot];
    check(pair && pair[0][pair[1]] instanceof Blob);
    entry.image=pair[0][pair[1]];
    delete entry.imageSlot;
  }
  validateArt(world,true);
}

function validateArt(world,local=false) {
  if (world.artStyle!==undefined) check(world.artStyle && typeof world.artStyle.style==='string' &&
    world.artStyle.style.length<=600 && typeof world.artStyle.palette==='string' && world.artStyle.palette.length<=300);
  if (world.artwork===undefined) return;
  check(Array.isArray(world.artwork));
  const ids=new Set();
  for (const e of world.artwork) {
    check(e && typeof e.id==='string' && /^[\w-]+$/.test(e.id) && !ids.has(e.id) &&
      ['map','cover','maps','regions','people','places','scenes','events','quests','notes'].includes(e.kind) &&
      typeof e.recordId==='string' && /^[\w-]*$/.test(e.recordId) && typeof e.shown==='boolean' &&
      ['ai','original'].includes(e.source) && Number.isFinite(e.created) &&
      ['name','label','prompt','appearance'].every(k=>typeof e[k]==='string' && e[k].length<=1600));
    ids.add(e.id);
    if (local) check(e.image instanceof Blob && e.image.size && !Object.hasOwn(e,'imageSlot'));
    else if (Object.hasOwn(e,'imageSlot')) check(!Object.hasOwn(e,'image') && Number.isSafeInteger(e.imageSlot) && e.imageSlot>=0);
    else check(!!e.image);
  }
}

function encode(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function worldBackup(source) {
  const world = structuredClone(source);
  delete world.preview;
  // Keep the existing JSON format without allocating one huge base64 string.
  const images = [];
  const token = 'wa-image-' + id() + '-';
  for (const [item,key] of imageSlots(world,true)) {
    images.push(item[key]);
    item[key] = token+(images.length-1);
  }
  const json = JSON.stringify({format:'WorldArchitect',version:3,world});
  const parts = [];
  let start = 0;
  const block = 3*1024*1024; // base64 blocks must be multiples of three
  for (const match of json.matchAll(new RegExp('"'+token+'([0-9]+)"','g'))) {
    const image = images[Number(match[1])];
    if (!(image instanceof Blob) || !image.size || !/^image\/(jpeg|png|webp|gif|bmp)$/i.test(image.type))
      throw new Error('손상된 이미지가 있어 백업을 만들지 못했습니다.');
    parts.push(json.slice(start,match.index),'"data:'+image.type+';base64,');
    for (let i=0;i<image.size;i+=block) {
      const encoded = await encode(image.slice(i,i+block));
      parts.push(new Blob([encoded.slice(encoded.indexOf(',')+1)]));
    }
    parts.push('"');
    start = match.index+match[0].length;
  }
  parts.push(json.slice(start));
  return new Blob(parts,{type:'application/json'});
}

export async function exportWorld(source) {
  downloadFile(await worldBackup(source),source.name,'.wa.json');
}

export function downloadFile(file,name,extension) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  const title = name.replace(/[<>:"/\\|?*\x00-\x1F]/g,'_').slice(0,80).trim().replace(/[. ]+$/,'');
  link.download = (/^(con|nul|prn|aux|com\d|lpt\d)(\.|$)/i.test(title)?'_':'') + (title || 'world') + extension;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}

// New copies share one transaction. A failed write cannot leave a partial import.
export async function writeCopies(copies) {
  if (!copies.length || copies.some(w=>w.revision!==0)) throw new Error('복원할 새 사본을 선택하세요.');
  const tx = db.transaction(storeName,'readwrite',{durability:'strict'});
  const done = new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(new Error('서재를 복원하지 못했습니다. 디스크 여유 공간을 확인하세요.'));
  });
  try {
    for (const w of copies) tx.objectStore(storeName).add({...w,revision:1});
  } catch (e) {
    tx.abort();
    await done.catch(()=>{});
    throw e;
  }
  await done;
  for (const w of copies) w.revision=1;
}

export function restoredCopy(world) {
  return {...world,id:id(),revision:0,updated:Date.now(),deleted:false,sample:false};
}

export function prepareBackup(world) {
  try { validate(world); migrate(world); }
  catch { check(false); }
  delete world.preview;
  return world;
}

function check(ok) {
  if (!ok) throw new Error('올바른 World Architect 백업 파일이 아닙니다.');
}

function validateRegion(item,point) {
  check(typeof item.name==='string' && item.name.trim() && typeof item.color==='string' &&
    /^#[a-f\d]{6}$/i.test(item.color) && Array.isArray(item.shapes));
  for (const shape of item.shapes) {
    check(['poly', 'brush', 'erase'].includes(shape.type));
    check(Array.isArray(shape.points) && shape.points.length && shape.points.every(point));
    if (shape.type !== 'poly') check(shape.size > 0 && shape.size <= 2 && Number.isFinite(shape.size));
  }
}

function validate(world) {
  validateArt(world);
  const ids = new Set();
  const point = p => Array.isArray(p) && p.length === 2 &&
    p.every(n => Number.isFinite(n) && n >= 0 && n <= 1);
  check(typeof world.name === 'string' && world.name.trim());
  for (const kind of [...Object.keys(kinds), 'categories', ...collections]) {
    check(Array.isArray(world[kind]));
    for (const item of world[kind]) {
      check(item && typeof item.name === 'string' && item.name.trim());
      for (const field of ['role','note','secret','summary','owner']) {
        check(item[field]==null || typeof item[field]==='string');
      }
      if (kind==='people') check(item.importance==null ||
        (Number.isInteger(Number(item.importance)) && item.importance>=1 && item.importance<=5));
      check(typeof item.id === 'string' && /^[\w-]+$/.test(item.id) && !ids.has(item.id));
      ids.add(item.id);
      check(!item.point || point(item.point));
      check(item.regionPoint == null || (item.region && point(item.regionPoint)));
      check(!item.links || (Array.isArray(item.links) && item.links.every(x => typeof x === 'string')));
      check(!item.images || Array.isArray(item.images));
      check(item.quest == null || typeof item.quest === 'string');
      check(item.fields == null || (Array.isArray(item.fields) && item.fields.every(x =>
        Array.isArray(x) && x.length === 2 && x.every(v=>typeof v === 'string'))));
      if (kind === 'regions') validateRegion(item,point);
    }
  }
  validateTools(world, check);
  validateParents(world.regions);
  check(Array.isArray(world.dismissed) && world.dismissed.every(x=>typeof x==='string'));
  for (const era of world.eras) {
    check(typeof era.year==='string' && (era.order==null || Number.isFinite(Number(era.order))));
    const maps = new Set(['',...world.maps.map(m=>m.id)]);
    check(Array.isArray(era.backgrounds) && era.backgrounds.every(x=>maps.delete(x.mapId) && x.image));
    for (const kind of spatialKinds) {
      const remaining = new Set(world[kind].map(r=>r.id));
      check(Array.isArray(era[kind]));
      for (const row of era[kind]) {
        check(remaining.delete(row.id) && (!row.point || point(row.point)));
        check(row.regionPoint == null || (row.region && point(row.regionPoint)));
        if (kind === 'regions') {
          validateRegion(row,point);
          check((row.mapId || '')===(world.regions.find(r=>r.id===row.id).mapId || ''));
        }
      }
      check(!remaining.size);
    }
    validateParents(era.regions);
    validateLocations(project(world,era.id),check);
  }
}

function validateParents(regions) {
  const parents = new Map(regions.map(r => [r.id, r.parent]));
  for (const region of regions) {
    const ancestors = new Set([region.id]);
    for (let p = region.parent; p; p = parents.get(p)) {
      check(parents.has(p) && !ancestors.has(p));
      ancestors.add(p);
    }
  }
}

export async function importWorld(file) {
  let data;
  try { data = JSON.parse(await file.text()); }
  catch { throw new Error('백업 파일을 읽을 수 없습니다.'); }
  check(data?.format === 'WorldArchitect' && [1,2,3].includes(data.version) &&
    data.world && typeof data.world==='object' && !Array.isArray(data.world));
  const world = data.world;
  if (data.version === 1) for (const group of collections) world[group] ??= [];
  if (data.version < 3) {
    world.eras ??= [];
    world.scenes ??= [];
    world.dismissed ??= [];
  }
  prepareBackup(world);
  const slots=imageSlots(world);
  for (const [item, key] of slots) {
    const uri = item[key];
    check(typeof uri === 'string' && /^data:image\/(png|jpeg|gif|webp|bmp);base64,/i.test(uri));
    const comma = uri.indexOf(',');
    const chunks = [];
    try {
      const block = 4*1024*1024;
      for (let i=comma+1;i<uri.length;i+=block) {
        const part = uri.slice(i,i+block);
        chunks.push(Uint8Array.fromBase64 ? Uint8Array.fromBase64(part) :
          Uint8Array.from(atob(part),c=>c.charCodeAt(0)));
      }
    } catch { throw new Error('백업 파일의 이미지가 손상되었습니다.'); }
    item[key] = await imageFile(new Blob(chunks,{type:uri.slice(5,comma-7)}));
  }
  restoreArt(world,slots);
  return restoredCopy(world);
}
