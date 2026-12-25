// Local timings for tool logic. No WebView, transport, model or private library is involved.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { newWorld } from '../Web/store.js';

const {callTool}=await import(process.argv[2] ? pathToFileURL(resolve(process.argv[2],'ai-world.js')) : '../Web/ai-world.js');
const world=newWorld('속도 시험',null);
for (let i=0;i<100;i++) world.regions.push({id:'r'+i,name:'지역 '+i,shapes:[]});
for (let i=0;i<10000;i++) {
  world.people.push({id:'p'+i,name:'사람 '+i,role:i%9?'경비':'수리공',region:'r'+(i%100),
    note:'항구에서 자랐다. '.repeat(12)+(i%137===0?'은빛 나침반':'나무 단추')+' · 표식 '+i+'번',links:i?['p'+(i-1)]:[]});
}
const call=(name,args)=>callTool(world,{mapId:''},'bench',null,name,{context:'bench',...args});
function measure(fn) {
  const start=performance.now(); fn(); return +(performance.now()-start).toFixed(3);
}
function median(fn) {
  const a=Array.from({length:9},()=>measure(fn)).sort((a,b)=>a-b);
  return a[4];
}
const read=i=>assert.equal(call('get_record',{id:'p'+i}).item.id,'p'+i);
const search=()=>assert.equal(call('search_records',{query:'은빛 나침반'}).total,73);
const result={};
result.firstRecord=measure(()=>read(8090));
result.firstSearch=measure(search);
result.read20=median(()=>{ for (let i=0;i<20;i++) read(314*i); });
result.search5=median(()=>{ for (const i of [375,8134,63,9928,5022])
  assert.equal(call('search_records',{query:'표식 '+i+'번'}).items[0].id,'p'+i); });
let next=2050;
result.fresh5=median(()=>{ for (let k=0;k<5;k++) {
  const i=next++;
  assert.equal(call('search_records',{query:'표식 '+i+'번'}).items[0].id,'p'+i);
}});
const query={kind:'people',query:'경비',limit:40};
const bytes=data=>Buffer.byteLength(JSON.stringify(data));
const full=bytes(call('search_records',query));
const compact=process.argv[2]?undefined:bytes(call('search_records',{...query,compact:true}));
console.log(JSON.stringify({people:world.people.length,milliseconds:result,bytes:{full,compact}}));
