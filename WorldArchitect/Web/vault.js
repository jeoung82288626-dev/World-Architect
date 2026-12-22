// A separate database keeps the original version-1 library readable by older builds.
let connection;
const autos = 5;
const interval = 15 * 60 * 1000;
function open() {
  if (!connection) connection = new Promise((resolve,reject)=>{
    const request = indexedDB.open('WorldArchitectVault',1);
    request.onupgradeneeded = () => {
      const meta = request.result.createObjectStore('entries',{keyPath:'id'});
      meta.createIndex('world','worldId');
      request.result.createObjectStore('content');
    };
    request.onerror = () => { connection = null; reject(request.error); };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); connection = null; };
      db.onclose = () => { connection = null; };
      resolve(db);
    };
  });
  return connection;
}

async function transaction(mode,operation) {
  const db = await open();
  return new Promise((resolve,reject)=>{
    const tx = db.transaction(['entries','content'],mode,{durability:'strict'});
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(new Error('복구 보관함에 접근하지 못했습니다. 디스크 여유 공간을 확인해 주세요.'));
    operation(tx.objectStore('entries'),tx.objectStore('content'),value=>{result=value;});
  });
}

export function recent(entries,kind) {
  return entries.filter(e=>e.type===kind).sort((a,b)=>b.time-a.time);
}
export function retention(entries,record,force) {
  if (record.type!=='auto') return [];
  const versions = recent(entries,'auto');
  if (versions.length && (versions[0].revision===record.revision ||
      (!force && record.time>=versions[0].time && record.time-versions[0].time<interval))) return null;
  return versions.slice(autos-1).map(e=>e.id);
}
function store(record,payload,force=false) {
  return transaction('readwrite',(meta,data,done)=>{
    meta.index('world').getAll(record.worldId).onsuccess = e=>{
      const prune = retention(e.target.result,record,force);
      if (!prune) return;
      for (const key of prune) {
        meta.delete(key);
        data.delete(key);
      }
      data.put(payload,record.id);
      meta.put(record);
      done(record);
    };
  });
}
export function checkpoint(world,reason='',manual=false) {
  const record = {
    id:crypto.randomUUID(),worldId:world.id,revision:world.revision,time:Date.now(),type:manual?'manual':'auto',
    name:reason || '자동 저장', summary:`지역 ${world.regions.length} · 인물 ${world.people.length} · 설정 ${world.notes.length}`
  };
  return store(record,world,Boolean(reason));
}
export function saveDraft(worldId,key,kind,item) {
  const name = item.name?.trim() || '제목 없음';
  return store({id:key,worldId,type:'draft',kind,name,time:Date.now()},item);
}
export function listEntries(worldId) {
  return transaction('readonly',(meta,data,done)=>{
    meta.index('world').getAll(worldId).onsuccess = e=>done(e.target.result.sort((a,b)=>b.time-a.time));
  });
}
export function getEntry(worldId,key) {
  return transaction('readonly',(meta,data,done)=>{
    meta.get(key).onsuccess = e=>{
      const record = e.target.result;
      if (record?.worldId===worldId) data.get(key).onsuccess = payload=>done({record,item:payload.target.result});
    };
  });
}
export function removeEntry(worldId,key) {
  return transaction('readwrite',(meta,data)=>{
    meta.index('world').getAllKeys(worldId).onsuccess = e=>{
      for (const id of e.target.result) {
        if (key!==undefined && id!==key) continue;
        meta.delete(id);
        data.delete(id);
      }
    };
  });
}
