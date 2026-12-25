const assert=require('node:assert/strict');
const path=require('node:path');

module.exports=async function ({page,load,open,click,submit,shot,size}) {
  await page.route('https://worldarchitect.example/kai.png',route=>route.fulfill({path:path.resolve('WorldArchitect/docs/kai-sample.png')}));
  await page.addInitScript(()=>{
    const listeners={};
    const emit=(type,event)=>(listeners[type]||[]).forEach(cb=>cb(event));
    let result,seq=0,active;
    window.aiArt={released:0,call:(name,args)=>new Promise(resolve=>{
      result=resolve;
      active={type:'wa-call',id:String(++seq),call:{name,arguments:args}};
      emit('message',{data:active});
    })};
    window.chrome.webview={
      addEventListener:(key,cb)=>(listeners[key]??=[]).push(cb),
      releaseBuffer:()=>window.aiArt.released++,
      async postMessage(message) {
        if (message==='ai:start') queueMicrotask(()=>emit('message',{data:{type:'wa-link',active:true}}));
        if (message.startsWith('ai:reply:')) result(JSON.parse(message.slice(('ai:reply:'+active.id+':').length)));
        if (message.startsWith('ai:art:')) {
          const files=active.call.arguments.variants;
          for (const [index,v] of files.entries()) {
            const buffer=v.path==='bad.png'?new ArrayBuffer(80):await (await fetch(v.path==='kai.png'?'./kai.png':'./assets/dusk.png')).arrayBuffer();
            emit('sharedbufferreceived',{getBuffer:()=>buffer,additionalData:{type:'wa-art',index,id:active.id,mime:'image/png'}});
          }
        }
      }
    };
  });
  const call=(name,args={})=>page.evaluate(([name,args])=>window.aiArt.call(name,args),[name,args]);
  const overview=async()=>{const r=await call('world_overview'); return r.data;};
  const gallery=async()=>{await click('worldMenu');await click('artGallery');await page.waitForSelector('#galleryLink');};
  const brief=async()=> (await call('get_image_brief',{context:(await overview()).context,recordId:'kai'})).data;
  const variant={path:'kai.png',label:'왕도의 수호자',appearance:'은빛으로 센 옆머리와 왼쪽 눈썹의 흉터, 황동 시계 브로치',
    prompt:'석양이 비치는 왕도의 시계탑 앞, 남색 망토를 걸친 기사단장 카이의 초상화.'};
  const send=async (variants=[variant],kind='people',recordId='kai')=>call('propose_images',{context:(await overview()).context,kind,recordId,variants});
  await load(); await open();
  await gallery(); await page.locator('#artStyle').click();
  await page.locator('textarea[name=style]').fill('과슈와 유화');
  await page.locator('textarea[name=palette]').fill('남색, 황동');
  await submit();
  await click('worldMenu');await click('assistant');await submit();
  assert.equal((await brief()).style,'과슈와 유화');
  assert.equal((await brief()).palette,'남색, 황동');
  assert.ok((await send([variant,{...variant,path:'bad.png'}])).error);
  assert.equal((await overview()).proposalPending,false);
  const response=(await send()).data;
  assert.equal(response.saved,false);
  assert.equal((await brief()).hasPicture,false);
  assert.doesNotMatch(JSON.stringify(response),/kai\.png|data:image/);
  await size(1260,990);
  await click('assistant');
  await page.waitForFunction(()=>document.querySelector('.artPreview img')?.naturalWidth>500);
  if (process.env.WA_QA_OUTPUT) await page.locator('#toast').waitFor({state:'hidden'});
  await shot('ai-images',90);
  await submit();
  assert.equal((await brief()).appearance,variant.appearance);
  const status=async id=>(await call('proposal_status',{context:(await overview()).context,proposalId:id})).data;
  assert.equal((await status(response.proposalId)).status,'applied');
  await gallery();
  assert.equal(await page.locator('[data-art]').count(),1);
  await page.locator('[data-art]').first().click();
  await page.locator('#artAgain').click();
  assert.equal(await page.locator('[name=useOutput]').isChecked(),false);
  await page.locator('[name=useOutput]').check();
  await page.locator('textarea[name=instruction]').fill('머리색은 유지하고 등대 옆에 그려 줘');
  await submit();
  const request=await overview();
  assert.equal(request.imageRequest.recordId,'kai');
  const redraw=(await call('get_image_brief',{context:request.context})).data;
  assert.match(redraw.revisionRequest,/등대/);
  assert.equal(redraw.referenceOutput,'kai.png');
  assert.equal((await call('get_image_brief',{context:request.context,recordId:'ellia'})).data.referenceOutput,undefined);
  const multi=await send([variant,{...variant,label:'저녁',path:'evening.png'}]);
  assert.equal(multi.data.count,2);
  await size(815,570);
  await click('assistant');
  await page.locator('input[name=variant]').last().check();
  await page.locator('input[name=keep]').check();
  assert.equal(await page.locator('.artPanel .modalBody').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await submit();
  const result=await status(multi.data.proposalId);
  assert.equal(result.accepted[0].number,2);
  assert.equal(result.keptAlternatives,true);
  assert.equal((await brief()).referenceOutput,undefined);
  const check=await page.evaluate(async()=>{
    const {readLibrary,worldBackup,importWorld}=await import('./store.js');
    const {inspectArchive,createArchive}=await import('./archive.js');
    const [w]=await readLibrary(),single=await importWorld(await worldBackup(w));
    const restored=await (await inspectArchive(await createArchive([w]))).restore(0);
    return [w,single,restored].map(x=>[x.artwork.length,x.people[0].image.size,x.artwork[0].image.size,
      x.artwork[0].image===x.people[0].image,x.artStyle.style,x.artwork.some(e=>'path' in e)]);
  });
  assert.deepEqual(check[0],[3,check[0][1],check[0][1],true,'과슈와 유화',false]);
  assert.deepEqual(check[1],check[0]);assert.deepEqual(check[2],check[0]);
  await gallery();
  await page.locator('[data-art]').last().click();
  await page.locator('#artRestore').click();
  await page.waitForSelector('dialog',{state:'hidden'});
  assert.equal((await brief()).appearance,variant.appearance);
  await send([variant],'scenes','midnight');
  await click('assistant');await submit();
  await click('worldMenu');await click('artGallery');
  assert.equal(await page.locator('[data-art]').count(),4);
  await click('dismiss');
  await send([variant],'regions','capital');
  await click('assistant'); await page.locator('#aiDiscard').click();
  assert.equal((await overview()).proposalPending,false);
  await send([variant],'notes','clock');
  await click('undo');await page.waitForSelector('[data-action=redo]:enabled');
  await click('assistant');
  assert.equal(await page.locator('.artPanel button[type=submit]').count(),0);
  await page.locator('#aiDiscard').click();
  assert.equal(await page.evaluate(()=>window.aiArt.released),8);
  console.log('Image review, redraw request, gallery, backup round trips, failed decode and stale review verified');
};
