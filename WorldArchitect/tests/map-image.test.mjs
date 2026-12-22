import test from 'node:test';
import assert from 'node:assert/strict';
import {canWarmMap,previewSize,takeMap,warmMap,returnMap,clearRecentMap} from '../Web/map-image.js';

test('preview respects the longer side, orientation and minimum dimension',()=>{
  assert.equal(previewSize(3072,1536),null);
  assert.deepEqual(previewSize(8192,6144),[2048,1536]);
  assert.deepEqual(previewSize(6144,8192),[1536,2048]);
  assert.deepEqual(previewSize(65535,1),[2048,1]);
  assert.deepEqual(previewSize(4095,4095),[2048,2048]);
});

test('skip speculative decoding of animated and unusually large files',()=>{
  assert.ok(!canWarmMap(null));
  assert.ok(!canWarmMap({type:'image/gif',size:32}));
  assert.ok(!canWarmMap({type:'image/png',size:49*1024*1024}));
  assert.ok(canWarmMap({type:'image/jpeg',size:12*1024*1024}));
});

test('only the same immutable Blob consumes a pending read, and aborted requests free bitmaps',async t=>{
  const saved=['Image','createImageBitmap'].map(key=>[key,globalThis[key]]);
  t.after(()=>{
    warmMap(null);
    for (const [key,value] of saved) {
      if (value===undefined) delete globalThis[key];
      else globalThis[key]=value;
    }
  });
  globalThis.Image=class {
    naturalWidth=4096;
    naturalHeight=2048;
    set src(url) { queueMicrotask(()=>this.onload()); }
  };
  let closed=0;
  const bitmap={close(){closed++;}};
  globalThis.createImageBitmap=async()=>bitmap;
  const a=new Blob(['A'],{type:'image/png'});
  const b=new Blob(['B'],{type:'image/png'});
  const pending=warmMap(a);
  assert.equal(pending,warmMap(a));
  const active=takeMap(a);
  assert.equal(pending,active.ready);
  assert.equal((await active.ready).preview,bitmap);
  warmMap(null);
  assert.equal(closed,0);
  active.dispose();
  assert.equal(closed,1);
  let finish,begin;
  const started=new Promise(resolve=>{begin=resolve;});
  globalThis.createImageBitmap=()=>new Promise(resolve=>{finish=resolve;begin();});
  const obsolete=warmMap(a);
  await started;
  globalThis.createImageBitmap=async()=>{throw new Error('resize unavailable');};
  const newer=takeMap(b);
  finish(bitmap);
  assert.equal(await obsolete,null);
  assert.equal(closed,2);
  assert.equal((await newer.ready).preview,null);
  assert.ok((await newer.ready).image);
  newer.dispose();
});

test('only a reusable unzoomed map survives a short visit to another view',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  t.after(clearRecentMap);
  const make=()=>({file:new Blob(['same bytes']),reusable:true,disposed:false,dispose(){this.disposed=true;}});
  const old=make(),next=make(),zoomed=make();
  returnMap(old);
  returnMap(next);
  assert.ok(old.disposed);
  assert.ok(!next.disposed);
  t.mock.timers.tick(59000);
  assert.equal(takeMap(next.file),next);
  t.mock.timers.tick(5000);
  assert.ok(!next.disposed);
  returnMap(next);
  t.mock.timers.tick(60000);
  assert.ok(next.disposed);
  zoomed.usedFullSize=true;
  returnMap(zoomed);
  assert.ok(zoomed.disposed);
  const last=make();
  returnMap(last);
  clearRecentMap();
  assert.ok(last.disposed);
});
