import {imageSlots, imageFile, prepareBackup, restoredCopy, restoreArt} from './store.js';

// WALIB001 + length (little-endian) + SHA-256 of the UTF-8 directory + directory + binary parts.
// Image bytes are stored directly. Digests are for detecting damage, not proof of authorship.
const magic='WALIB001', header=44, maxDirectory=32*1024*1024, block=4*1024*1024;
const decoder=new TextDecoder('utf-8',{fatal:true});
const hash=async blob=>new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()));
const hex=digest=>Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('');
function requireValid(ok) {
  if (!ok) throw new Error('서재 백업이 손상되었거나 지원하지 않는 버전입니다. 다른 사본을 선택하세요.');
}
async function readJSON(blob) {
  try { return JSON.parse(decoder.decode(await blob.arrayBuffer())); }
  catch { requireValid(false); }
}
async function hashes(blob) {
  const list=[];
  for (let i=0;i<blob.size;i+=block) list.push(hex(await hash(blob.slice(i,i+block))));
  return list;
}
export async function createArchive(worlds,progress=()=>{}) {
  const items=[], parts=[], files=[];
  const active=worlds.filter(w=>!w.deleted);
  if (!active.length) throw new Error('백업할 세계관이 없습니다.');
  async function append(blob) {
    const index=files.length;
    requireValid(blob instanceof Blob && blob.size>0);
    files.push({size:blob.size,type:blob.type,blocks:await hashes(blob)});
    parts.push(blob);
    return index;
  }
  for (const source of active) {
    progress(items.length+1,active.length);
    const world=structuredClone(source);
    delete world.preview;
    delete world.currentEra;
    const images=[];
    for (const [item,key] of imageSlots(world,true)) {
      images.push(await append(item[key]));
      item[key]=images.length;
    }
    const body=await append(new Blob([JSON.stringify(world)],{type:'application/json'}));
    items.push({name:world.name,body,images,people:world.people.length,notes:world.notes.length});
  }
  const dir=new Blob([JSON.stringify({created:Date.now(),items,files})]);
  if (dir.size>maxDirectory) throw new Error('서재 목록이 너무 큽니다. 세계관별 백업을 사용하세요.');
  const prefix=new Uint8Array(header);
  prefix.set(new TextEncoder().encode(magic));
  new DataView(prefix.buffer).setUint32(8,dir.size,true);
  prefix.set(await hash(dir),12);
  return new Blob([prefix,dir,...parts],{type:'application/octet-stream'});
}

export async function inspectArchive(blob) {
  const prefix=new Uint8Array(await blob.slice(0,header).arrayBuffer());
  requireValid(prefix.length===header && new TextDecoder().decode(prefix.slice(0,8))===magic);
  const size=new DataView(prefix.buffer).getUint32(8,true);
  requireValid(size>0 && size<=maxDirectory && header+size<blob.size);
  const directory=blob.slice(header,header+size);
  requireValid(hex(await hash(directory))===hex(prefix.slice(12)));
  const data=await readJSON(directory);
  requireValid(data && Array.isArray(data.files) && Array.isArray(data.items) && data.items.length &&
    Number.isFinite(data.created) && Math.abs(data.created)<=8.64e15);
  const {files,items,created}=data;
  let offset=header+size;
  const chunks=files.map(part=>{
    requireValid(part && Number.isSafeInteger(part.size) && part.size>0 && offset+part.size<=blob.size &&
      Array.isArray(part.blocks) && part.blocks.length===Math.ceil(part.size/block) &&
      part.blocks.every(str=>typeof str==='string' && /^[0-9a-f]{64}$/.test(str)));
    const piece=blob.slice(offset,offset+part.size);
    offset+=part.size;
    return piece;
  });
  requireValid(offset===blob.size);
  let pos=0;
  for (const row of items) {
    requireValid(row && typeof row.name==='string' && row.name.trim() && Array.isArray(row.images));
    for(const count of [row.people,row.notes]) requireValid(Number.isSafeInteger(count) && count>=0);
    for(const index of row.images)
      requireValid(index===pos++ && /^image\/(jpeg|png|webp|gif|bmp)$/i.test(files[index]?.type));
    requireValid(row.body===pos++ && files[row.body]?.type==='application/json');
  }
  requireValid(pos===files.length);
  async function verify(index) {
    const chunk=chunks[index], part=files[index];
    const sums=await hashes(chunk);
    requireValid(sums.every((s,i)=>s===part.blocks[i]));
    return chunk.slice(0,chunk.size,part.type);
  }
  async function restore(index) {
    const row=items[index];
    requireValid(row && Number.isInteger(index));
    const w=prepareBackup(await readJSON(await verify(row.body)));
    const slots=imageSlots(w);
    requireValid(w.name===row.name && w.people.length===row.people && w.notes.length===row.notes &&
      slots.length===row.images.length);
    for (const [i,[item,key]] of slots.entries()) {
      requireValid(item[key]===i+1);
      item[key]=await imageFile(await verify(row.images[i]));
    }
    restoreArt(w,slots);
    return restoredCopy(w);
  }
  return {created,items:items.map(({name,people,notes})=>({name,people,notes})),restore};
}
