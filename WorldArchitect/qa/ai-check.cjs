const assert=require('node:assert/strict');

// An isolated mock of the WebView transport for exercising review UI failures.
module.exports=async function ({page,load,open,click,submit,shot,size,errors}) {
  await page.addInitScript(()=>{
    const listeners=[];
    const emit=data=>listeners.forEach(listener=>listener({data}));
    window.waTest={send:(name,args)=>{
      window.waTest.result=null;
      emit({type:'wa-call',id:'test',call:{name,arguments:args}});
      return window.waTest.result;
    }};
    window.chrome.webview={
      postMessage(value) {
        if (value==='ai:start') queueMicrotask(()=>emit({type:'wa-link',active:true}));
        if (value==='ai:stop') window.waTest.stopped=true;
        if (value.startsWith('ai:reply:test:')) window.waTest.result=JSON.parse(value.slice(14));
      },
      addEventListener:(type,callback)=>{ if (type==='message') listeners.push(callback); }
    };
  });
  const call=(name,args={})=>page.evaluate(([name,args])=>window.waTest.send(name,args),[name,args]);
  await load(); await open();
  await click('worldMenu'); await click('assistant');
  await shot('ai-connect',80);
  await submit();
  const context=(await call('world_overview')).data.context;
  const changes=[
    {kind:'people',id:'kai',values:{role:'왕실 근위대장',note:'열세 번째 종이 울린 밤, 사라진 왕관의 행방을 찾아 남문으로 돌아왔다.'}},
    {kind:'quests',values:{name:'남문에 남은 흔적',giver:'kai',location:'palace',objective:'새벽궁의 문지기에게 교대 기록을 받아 온다.'}}
  ];
  const draft={context,reason:'카이의 목격담과 새벽궁의 기록을 연결하는 단서를 추가합니다.',changes};
  const first=await call('propose_changes',draft);
  assert.equal(first.data.saved,false);
  await click('assistant');
  await shot('ai-review',150);
  const buttons=page.locator('#dialog button[type=submit]');
  assert.ok(await buttons.isDisabled());
  await page.locator('[name=review]').first().check();
  await page.keyboard.press('Control+s');
  assert.ok(await page.locator('dialog').isVisible());
  await click('dismiss');
  assert.equal((await call('get_record',{context,id:'kai'})).data.item.role,'왕실 기사단장');
  await size(815,570);
  assert.equal(await page.evaluate(()=>document.querySelector('.top').scrollWidth<=document.querySelector('.top').clientWidth),true);
  await click('assistant');
  await page.locator('[name=review]').last().check();
  await submit();
  const current=await call('world_overview');
  const status=(context,proposalId)=>call('proposal_status',{context,proposalId}).then(x=>x.data);
  assert.equal((await status(current.data.context,first.data.proposalId)).status,'partially_applied');
  assert.notEqual(current.data.context,context);
  assert.equal(current.data.counts.quests,3);
  assert.equal((await call('get_record',{context:current.data.context,id:'kai'})).data.item.role,'왕실 기사단장');
  assert.ok(await page.evaluate(async()=>{
    const {readLibrary}=await import('./store.js');
    const {listEntries,getEntry}=await import('./vault.js');
    const w=(await readLibrary())[0];
    const entry=(await listEntries(w.id)).find(e=>e.name==='AI 수정안 반영 전');
    return entry && (await getEntry(w.id,entry.id)).item.quests.length===2;
  }));
  const second=await call('propose_changes',{...draft,context:current.data.context});
  await click('undo');
  await page.waitForSelector('[data-action=redo]:enabled');
  await click('assistant');
  assert.equal(await buttons.count(),0);
  assert.match(await page.locator('.aiReviewInfo').innerText(),/바뀌었습니다/);
  const restored=(await call('world_overview')).data.context;
  assert.equal((await status(restored,second.data.proposalId)).status,'stale');
  await page.locator('#aiDiscard').click();
  assert.equal((await status(restored,second.data.proposalId)).status,'discarded');
  const linked={context:restored,reason:'동지가 오기 전에 수문을 열어야 하는 이유를 새 의뢰인과 연결합니다.',changes:[
    {kind:'quests',ref:'@gate',values:{name:'종이 울리기 전',giver:'@keeper',location:'port',
      objective:'등대의 불이 세 번 깜빡이면 동쪽 수문을 연다.',reward:'옛 수로의 열쇠'}},
    {kind:'people',ref:'@keeper',values:{name:'이솔',role:'미르 항구 수문지기',region:'port'}},
    {kind:'relations',values:{name:'경계',from:'leon',to:'@keeper',mutual:false}}
  ]};
  const preview=await call('propose_changes',{...linked,preview:true});
  assert.equal(preview.data.status,'preview');
  assert.equal((await call('world_overview')).data.proposalPending,false);
  const batch=(await call('propose_changes',linked)).data;
  await size(1320,800);
  await click('assistant');
  await page.locator('[name=review]').first().check();
  assert.ok(await buttons.isDisabled());
  assert.match(await page.locator('#aiInclude').innerText(),/필요한 1건/);
  await page.locator('#dialog .modalBody').evaluate(el=>el.scrollTop=0);
  await shot('ai-linked',100);
  await size(815,570);
  assert.ok(await page.locator('#aiInclude').isVisible());
  await page.locator('#aiInclude').click();
  assert.equal(await page.locator('[name=review]:checked').count(),2);
  await page.locator('#aiAll').check();
  assert.equal(await page.locator('[name=review]:checked').count(),3);
  await submit();
  const now=(await call('world_overview')).data.context;
  const decision=await status(now,batch.proposalId);
  assert.equal(decision.status,'applied');
  const keeperId=decision.accepted.find(x=>x.ref==='@keeper').id;
  const questId=decision.accepted.find(x=>x.ref==='@gate').id;
  assert.equal((await call('get_record',{context:now,id:questId})).data.item.giver,keeperId);
  const path=await call('trace_connections',{context:now,fromId:'leon',toId:keeperId,mode:'people'});
  assert.equal(path.data.steps[0].via.label,'경계');
  await click('undo');
  await page.waitForSelector('[data-action=redo]:enabled');
  const again=(await call('world_overview')).data.context;
  assert.equal((await status(again,batch.proposalId)).worldChangedSince,true);
  assert.equal((await call('search_records',{context:again,query:'이솔'})).data.total,0);
  assert.equal((await call('search_records',{context:again,query:'종이 울리기 전'})).data.total,0);
  const conflict=await call('propose_changes',{context:again,changes:[{kind:'people',id:'kai',values:{birth:'제국력 300년'}}]});
  assert.ok(conflict.data.warningCount>=1);
  await click('assistant');
  assert.match(await page.locator('.aiWarnings').innerText(),/출생/);
  await page.locator('#aiDiscard').click();
  const latest=(await call('world_overview')).data;
  const passage=async query=>(await call('find_passages',{context:latest.context,query,recordId:'kai'})).data.items[0];
  const {field,start,match}=await passage('왕궁의 남문');
  const graph=(await call('explore_plot',{context:latest.context,recordId:'midnight',view:'endpoints'})).data;
  assert.equal(graph.endings,2);
  const mentions=(await call('analyze_impact',{context:latest.context,recordId:'kai',aliases:['카이'],unlinkedOnly:true})).data;
  assert.ok(mentions.items.some(x=>x.id==='archive' && !x.linked));
  const revise=await call('propose_changes',{context:latest.context,reason:'왕궁의 출입구와 목격자의 증언을 앞 장면에 맞춥니다.',changes:[
    {kind:'people',id:'kai',values:{textEdits:[{field,start,find:match,replace:'새벽궁의 서문'},
      {field:'story',find:'죽은 형의 목소리',replace:'형이 부르던 자장가'}]}},
    {kind:'scenes',id:'midnight',values:{textEdits:[{field:'note',find:'궁전 쪽에서',replace:'서문 앞에서'}]}}
  ]});
  assert.equal(revise.data.saved,false);
  await size(1280,990);
  await click('assistant');
  assert.deepEqual(await page.locator('.aiPassage mark').allTextContents(),
    ['왕궁의 남문','새벽궁의 서문','죽은 형의 목소리','형이 부르던 자장가','궁전 쪽에서','서문 앞에서']);
  await page.locator('#aiAll').check();
  if (process.env.WA_QA_OUTPUT) await page.locator('#toast').waitFor({state:'hidden'});
  await shot('ai-passages',120);
  await size(815,570);
  assert.equal(await page.locator('.aiPanel .modalBody').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await submit();
  latest.context=(await call('world_overview')).data.context;
  assert.ok(await passage('새벽궁의 서문을 지키고 있다.'));
  await click('undo');
  await page.waitForSelector('[data-action=redo]:enabled');
  Object.assign(latest,(await call('world_overview')).data);
  assert.ok(await passage('왕궁의 남문을 지키고 있다.'));
  const before=latest.revision;
  const unsafe={kind:'people',id:'kai',values:{textEdits:[{field,start,find:match,replace:'<img src=x onerror=alert(1)><script>bad()</script>'}]}};
  await call('propose_changes',{context:latest.context,changes:[unsafe]});
  await click('assistant');
  assert.equal(await page.locator('.aiRow img,.aiRow script').count(),0);
  await page.locator('[name=review]').check();
  await page.evaluate(()=>{
    const real=IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction=function(...args) {
      if (this.name==='WorldArchitectVault' && args[1]==='readwrite') throw Error('no space');
      return real.apply(this,args);
    };
  });
  await buttons.click();
  await page.waitForSelector('#formError:not([hidden])');
  assert.match(await page.locator('#formError').innerText(),/복구 지점/);
  assert.match(errors.shift(),/^Error: 복구 지점을 만들지 못해 수정안을 반영하지 않았습니다\./);
  assert.equal((await call('world_overview')).data.revision,before);
  await click('dismiss');
  await click('home'); await page.waitForSelector('.worldCard');
  assert.ok(await page.evaluate(()=>window.waTest.stopped));
  assert.equal(await call('world_overview'),null);
};
