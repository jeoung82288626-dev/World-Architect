// Each case uses its own disposable browser context and routes all page traffic to local files.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
let chromium;
try { ({chromium} = require('playwright')); }
catch { ({chromium} = require(path.resolve(process.execPath,'../../node_modules/playwright'))); }
process.chdir(path.resolve(__dirname,'../..'));
const cases = ['mapMask','firstMap','assistant','artwork','quarantine','themes08','overview','text','trail','draftTools','desk','archive','recovery','customFields','concurrent','faults','transfer','workflow','appearance','sizes','longNames','workshop','smallWorkshop','images','volume'];
const selected = process.argv.slice(2);
const target = 'https://worldarchitect.example';
const output = process.env.WA_QA_OUTPUT;
async function runCase(browser,name) {
  const page = await browser.newPage({viewport:{width:1320,height:800},locale:'ko-KR',acceptDownloads:true});
  const errors = [];
  page.setDefaultTimeout(15000);
  page.on('pageerror',error=>errors.push(error.stack));
  page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text());});
  page.on('dialog',dialog=>dialog.accept());
  let dir = path.resolve(process.env.WA_WEB || 'WorldArchitect/Web');
  if (!fs.existsSync(path.join(dir,'index.html'))) throw new Error('Missing app Web folder');
  await page.route('**/*',async route=>{
    const {origin,pathname}=new URL(route.request().url());
    const file=path.resolve(dir,'.'+pathname);
    if(origin!==target || !file.startsWith(dir+path.sep) || !fs.existsSync(file))
      return route.fulfill({status:404,body:'missing'});
    await route.fulfill({path:file,headers:{'Cache-Control':'no-store'}});
  });
  const shot = async (label,ms)=>{
    await pause(ms);
    if (output) await page.screenshot({path:path.join(output,label+'.png')});
  };
    const action=(a,k)=>page.locator('[data-action="'+a+'"]'+(k?'[data-key="'+k+'"]':'')).first();
    const click=(a,k)=>action(a,k).click();
    const field=n=>page.locator('#dialog [name="'+n+'"]');
    const submit=async()=>{await page.locator('#dialog button[type=submit]').click();
    await page.locator('#dialog').waitFor({state:'hidden'}).catch(async e=>{throw Error(e.message+' '+await page.locator('#dialog').innerText())})};
    const load=async()=>{await page.goto('https://worldarchitect.example/index.html');
    await page.waitForSelector('.worldCard')};
    const open=async()=>{await click('openWorld');
    await page.waitForSelector('.marker.regions')};
    const pause=async(ms=420)=>{await page.mouse.move(3,10);
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(ms)};
    const size=(width,height)=>page.setViewportSize({width,height});
    const theme=async(key,font,size)=>{await click('theme');
    await page.locator('#dialog input[value="'+key+'"]').check();
    if(font)await field('font').selectOption(font);
    if(size)await field('size').selectOption(String(size));
    await submit();};
  try {
    switch(name) {
    case 'artwork': {
      await require('./art-check.cjs')({page,load,open,click,submit,shot,size,errors});
      break;
    }
    case 'assistant': {
      await require('./ai-check.cjs')({page,load,open,click,submit,shot,size,errors});
      break;
    }
    case 'mapMask':
      await load();await open();
      await require('./atlas-check.cjs').shapes(page);
      break;
    case 'panBaseline':
    case 'panCandidate':
      if(name==='panBaseline') dir=path.resolve(process.env.WA_LEGACY_WEB);
      await require('./atlas-check.cjs').pan(page,load,open);
      break;
    case 'firstMap': {
      await load();
      await page.evaluate(async()=>{
        const {readLibrary,write,restoredCopy}=await import('./store.js');
        const w=(await readLibrary())[0];
        async function solid(width,height,color,mime='image/png') {
          const canvas=document.createElement('canvas');
          canvas.width=width;canvas.height=height;
          const ctx=canvas.getContext('2d');
          ctx.fillStyle=color;ctx.fillRect(0,0,width,height);
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime,.95));
          canvas.width=1;
          return blob;
        }
        w.preview=w.cover=await solid(180,100,'#dd0088');
        w.map=await solid(4096,2048,'#f42613','image/jpeg');
        w.name='붉은 지도';w.updated=200;
        await write(w);
        const other=restoredCopy(w);
        other.updated=100;other.name='푸른 지도';
        other.map=await solid(2300,4600,'#164ee8');
        await write(other);
      });
      await page.addInitScript(()=>{
        // Observe real map draws, not the cropped artwork on the library card.
        const draw=CanvasRenderingContext2D.prototype.drawImage;
        window.framesDrawn=[];
        CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
          if(this.canvas.classList.contains('surface') && (source instanceof ImageBitmap || source instanceof Image))
            window.framesDrawn.push([source.width,source.height]);
          return draw.call(this,source,...args);
        };
      });
      const checkColor=async channel=>{
        await page.waitForFunction(channel=>{
          const c=document.querySelector('.mapStage .surface');
          if (!c || !window.framesDrawn.length) return false;
          const p=c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data;
          return p[channel]>145 && p[2-channel]<100 && p[3]===255;
        },channel);
      };
      await load();await open();await checkColor(0);
      assert.deepEqual(await page.evaluate(()=>framesDrawn[0]),[2048,1024]);
      for(let i=0;i<5;i++) await click('plus');
      await page.waitForFunction(()=>framesDrawn.at(-1)?.[0]===4096);
      await checkColor(0);
      await click('home');await page.waitForSelector('.worldCard');
      await page.evaluate(()=>{framesDrawn.length=0;document.querySelectorAll('.worldOpen')[1].click();});
      await checkColor(2);
      assert.deepEqual(await page.evaluate(()=>framesDrawn[0]),[1024,2048]);
      await click('home');await page.waitForSelector('.worldCard');
      await page.evaluate(()=>{
        Object.defineProperty(window,'ImageDecoder',{value:undefined});
        window.createImageBitmap=()=>Promise.reject(new Error('test resize failure'));
        framesDrawn.length=0;
        document.querySelectorAll('.worldOpen')[1].click();
      });
      await checkColor(2);
      assert.deepEqual(await page.evaluate(()=>framesDrawn[0]),[2300,4600]);
      assert.ok(await page.evaluate(async()=>{
        const {readLibrary}=await import('./store.js');
        return (await readLibrary()).every(w=>w.revision===(w.name==='붉은 지도'?2:1));
      }));
      console.log('Map and cover isolation, actual JPEG and PNG pixels, zoom, fast switch, fallback and unchanged revisions');
      break;
    }
    case 'archive': {
      await load();
      await page.evaluate(async()=>{
        const {readLibrary,write,restoredCopy}=await import('./store.js');
        const source=(await readLibrary())[0];
        await write({...restoredCopy(source),name:'서리와 잉크'});
        await write({...restoredCopy(source),name:'비공개 휴지통',deleted:true});
      });
      await load();
      await click('exportShelf');
      const [download]=await Promise.all([page.waitForEvent('download'),submit()]);
      const bytes=fs.readFileSync(await download.path());
      assert.equal(bytes.subarray(0,8).toString(),'WALIB001');
      const feed=async buffer=>{
        await page.locator('#importFile').setInputFiles({name:'작업.walib',mimeType:'application/octet-stream',buffer});
        await page.waitForSelector('.archiveList');
        assert.equal(await page.locator('.archiveList label').count(),2);
      };
      const bad=Buffer.from(bytes);
      bad[bad.length-4]^=1;
      await feed(bad);
      await page.locator('#dialog button[type=submit]').click();
      await page.waitForSelector('#formError:not([hidden])');
      assert.match(await page.locator('#formError').innerText(),/손상/);
      assert.match(errors.shift()||'',/손상/);
      await click('dismiss');await load();
      assert.equal(await page.locator('.worldCard').count(),2);
      await feed(bytes);
      await page.locator('.archiveList input').first().uncheck();
      await shot('q8-archive');
      await submit();await load();
      assert.equal(await page.locator('.worldCard').count(),3);
      await feed(bytes);await submit();await load();
      assert.equal(await page.locator('.worldCard').count(),5);
      assert.equal(new Set(await page.locator('.worldInfo h2').allTextContents()).size,5);
      assert(await page.evaluate(async()=>{
        const {readLibrary}=await import('./store.js');
        const list=await readLibrary();
        const hash=async img=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',await img.arrayBuffer()))].join(',');
        return list.length===6 && new Set(await Promise.all(list.map(x=>hash(x.map)))).size===1 &&
          list.every(w=>w.people.length===6 && w.notes.length===3 && w.eras.length===list[0].eras.length);
      }));
      console.log('Archive verification, all-or-nothing failure, selective restore, unique names and image hashes');
      break;
    }
    case 'desk': {
      await load();await open();await click('notes');await click('editRecord');
      const draft='왕관이 사라진 밤, 시계탑의 종은 열세 번 울렸다.\n\n그날 이후로 왕도에는 단 하나의 금기가 생겼다. 열세 번째 종이 울리면, 누구도 자신의 이름을 말하지 않는 것이다.\n\n그 규칙을 깨뜨린 첫 번째 사람은 ';
      await field('note').fill(draft);await page.keyboard.press('End');
      await page.keyboard.press('F8');await page.keyboard.press('F9');
      await page.locator('#refQuery').fill('카이');
      await page.locator('[data-ref]').first().click();
      await page.waitForSelector('.refPreview h3');
      assert.equal(await page.locator('.refPreview h3').innerText(),'카이 에른스트');
      await page.locator('#refInsert').click();
      assert.equal(await field('note').inputValue(),draft+'카이 에른스트');
      const link=page.locator('#refLink');
      if(await link.getAttribute('aria-pressed')==='false') await link.click();
      assert.equal(await page.locator('[name=links][value=kai]').count(),1);
      await shot('q8-ref');
      for(const [width,height] of [[815,560],[1320,800]]) {
        await size(width,height);await pause(80);
        const ok=await page.evaluate(()=>[...document.querySelectorAll('#dialog form,.refTools,.refSearch,.modalHead,.writingTools')].every(e=>e.scrollWidth<=e.clientWidth+1) && document.querySelector('.referenceDesk').clientHeight>240);
        assert(ok);
      }
      await page.keyboard.press('F9');await page.keyboard.press('Control+s');
      await page.locator('#dialog').waitFor({state:'hidden'});
      await page.waitForSelector('.document');
      assert.match(await page.locator('.document').innerText(),/사람은 카이 에른스트/);
      assert.equal(await page.locator('.detail [data-key=kai]').count(),1);
      console.log('Side-by-side references, selection insert, link and F8/F9');
      break;
    }
    case 'draftTools': {
      await load();
      for(const [kind,fieldName] of [['quests','objective'],['scenes','note'],['events','note']]){
        await open();await click('tool');await click('tool',kind);await click('addTool');
        await field('name').fill('집필 중 '+kind);
        if(kind==='events') await field('year').fill('제국력 423년');
        await field(fieldName).fill('장문 원고\n\n별의 노래');
        await page.keyboard.press('F8');
        await page.waitForSelector('#dialog.writing');
        await page.waitForFunction(()=>document.querySelector('#draftStatus')?.textContent==='임시 저장됨');
        await load();await open();await click('vault');await page.waitForSelector('.restoreRow');
        await page.locator('[data-open]').first().click();assert.equal(await field(fieldName).inputValue(),'장문 원고\n\n별의 노래');
        await submit();
        const text=await page.evaluate(async kind=>{const {readLibrary}=await import('./store.js');return (await readLibrary())[0][kind].at(-1).name},kind);
        assert.match(text,/복구/);await click('home');await page.waitForSelector('.worldCard');
      }
      console.log('Three tool drafts persisted across interruption and restored to copies');
      break;
    }
    case 'trail': {
      await load();await shot('q8-first');await open();
      await click('regions','capital');await click('people','kai');await click('notes');
      await page.waitForSelector('.document');await page.keyboard.press('Alt+ArrowLeft');
      await page.waitForSelector('.detailTitle');assert.match(await page.locator('.detailTitle').innerText(),/카이/);
      await click('earlier');await page.waitForSelector('.entityList');
      await click('later');await page.waitForSelector('.detailTitle');
      await click('later');await page.waitForSelector('.document');
      await click('home');await page.waitForSelector('.visits [data-action=resume]');
      await shot('q8-home');await load();
      await page.locator('.visits [data-action=resume]').filter({hasText:'카이'}).first().click();
      await page.waitForSelector('.detailTitle');
      assert.match(await page.locator('.detailTitle').innerText(),/카이/);
      await shot('q8-character');await click('back');await shot('q8-area');
      await click('home');await page.waitForSelector('.worldCard');
      await theme('book','auto',17);await size(815,560);await shot('q8-book');
      assert(await page.locator('.shelf').evaluate(el=>el.scrollWidth<=el.clientWidth));
      console.log('Back/forward, resume and narrow library verified')
      break;
    }
    case 'text': {
      await load();await open();await click('regions','capital');await click('people','kai');
      await click('editRecord');await field('secret').fill('PRIVATE-DONOTSHARE');
      await field('story').fill('공유 전 확인할 배경 이야기');
      await submit();await page.keyboard.press('Control+p');await page.waitForSelector('#printCopy');
      assert.doesNotMatch(await page.locator('#printCopy').innerText(),/PRIVATE-DONOTSHARE|공유 전 확인할 배경 이야기/);
      await page.locator('#printStory').check();await page.locator('#printExtra').check();
      await shot('q8-print');
      const [download]=await Promise.all([page.waitForEvent('download'),submit()]);
      const body=fs.readFileSync(await download.path(),'utf8');
      assert.doesNotMatch(body,/PRIVATE-DONOTSHARE/);assert.match(body,/공유 전 확인할 배경 이야기/);
      assert.match(download.suggestedFilename(),/\.txt$/);
      await click('worldMenu');await page.locator('#dialog [data-action=printText]').click();
      await page.locator('#printScope').selectOption('category/kingdoms');
      assert.match(await page.locator('#printCopy').innerText(),/시계/);
      await click('dismiss');console.log('Plain text preview, category selection, author memo exclusion verified');
      break;
    }
    case 'overview': {
      await load();await open();
      await click('regions','capital');await page.waitForSelector('.overviewMap:not([hidden])');
      await page.locator('.mapZoom [data-action=plus]').click();
      await shot('q8-map');
      const region=page.locator('.overviewMap i');
      const old=await region.boundingBox();
      await page.locator('.overviewMap').click({position:{x:30,y:34}});
      await page.waitForFunction(x=>Math.abs(document.querySelector('.overviewMap i').getBoundingClientRect().x-x)>2,old.x);
      await page.locator('.overviewMap').focus();
      await page.keyboard.press('ArrowRight');
      await page.locator('.mapZoom [data-action=overview]').click();await page.waitForSelector('.overviewMap[hidden]',{state:'attached'});
      await click('allRegions');await click('regions','capital');await pause(300);
      assert(!(await page.locator('.overviewMap').isVisible()));
      await click('people','kai');await click('editRecord');await field('role').fill('궁정 서기관');await submit();
      await click('undo');await page.waitForFunction(()=>document.querySelector('.role')?.textContent.includes('왕실 기사단장'));
      await click('redo');await page.waitForFunction(()=>document.querySelector('.role')?.textContent.includes('궁정 서기관'));
      console.log('Mini-map pointer, arrows, persistent display and undo/redo for edited person');
      break;
    }
    case 'themes08': {
      await load();await open();
      for(const key of ['classic','dark','light','book','custom']){
        await theme(key,'auto',key==='book'?17:15);
        await click('regions','capital');
        await shot('q8-'+key);
        await size(815,560);await pause(280);
        const dims=await page.evaluate(()=>[...document.querySelectorAll('.top,.listTools,.panelHead,.entityList,.explorer,.tabs')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className));
        assert.deepEqual(dims,[]);
        await click('people','kai');await click('editRecord');await page.keyboard.press('F8');await page.keyboard.press('F9');
        await page.waitForSelector('.referenceDesk');
        assert(await page.locator('#dialog form').evaluate(e=>e.scrollWidth<=e.clientWidth+1 && e.scrollHeight<=e.clientHeight+1));
        await click('dismiss');await click('back');await click('allRegions');await size(1320,800);
      }
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.equal(await page.locator('.mapStage').evaluate(e=>getComputedStyle(e).transitionDuration),'0s');
      console.log('All themes with references, large fonts, reduced motion');
      break;
    }
    case 'quarantine': {
      await load();
      await page.evaluate(async()=>{
        const {readLibrary,restoredCopy,write}=await import('./store.js');
        const {checkpoint}=await import('./vault.js');
        const w={...restoredCopy((await readLibrary())[0]),name:'시험 세계관'};
        await write(w);await checkpoint(w,'직접 저장',true);
        await write({...w,people:null});
      });
      await load();
      assert.equal(await page.locator('.damaged').count(),1);
      await page.locator('.damaged [data-action=vault]').click();
      assert.equal(await page.locator('#savePoint').count(),0);
      await page.locator('.restoreRow [data-open]').click();
      await page.waitForSelector('.marker.regions');
      await click('home');await page.waitForSelector('.damaged');
      assert.equal(await page.locator('.worldCard').count(),3);
      assert.equal(await page.locator('.damaged').count(),1);
      console.log('Malformed world isolated, other projects left intact, intact snapshot restored separately');
      break;
    }
    case 'faults': {
      // Inject two write failures in this disposable page only.
      await load();
      await open();
      await click('notes');
      await click('editRecord');
      const original=await field('note').inputValue();
      const updated=original+'\n\n새 원고를 안전하게 재시도한다.';
      const stored=()=>page.evaluate(async()=>{
        const {readLibrary}=await import('./store.js');
        return (await readLibrary())[0].notes.map(n=>n.note);
      });
      const before=await stored();
      await field('note').fill(updated);
      await page.waitForFunction(()=>document.querySelector('#draftStatus')?.textContent==='임시 저장됨');
      await page.evaluate(()=>{
        const real=IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction=function(...args){
          if (this.name===window.failNext && args[1]==='readwrite') {
            window.failNext=null;
            throw new DOMException('TEST_WRITE_REJECTED','QuotaExceededError');
          }
          return real.apply(this,args);
        };
      });
      const testFailure=async(db,pattern)=>{
        await page.evaluate(key=>window.failNext=key,db);
        await page.locator('#dialog button[type=submit]').click();
        // A previous failure's alert stays visible during the next asynchronous
        // attempt. Check the new result only after the injected transaction ran.
        await page.waitForFunction(()=>window.failNext===null &&
          !document.querySelector('#dialog').hasAttribute('data-saving'));
        const error=page.locator('#formError');
        await error.waitFor({state:'visible'});
        assert.match(await error.innerText(),pattern);
        assert.equal(await field('note').inputValue(),updated);
        assert.deepEqual(await stored(),before);
        assert.match(errors.shift() || '',pattern);
      };
      page.removeAllListeners('dialog');
      page.once('dialog',dialog=>dialog.dismiss());
      await testFailure('WorldArchitectVault',/저장을 취소했습니다/);
      await testFailure('WorldArchitect',/TEST_WRITE_REJECTED/);
      await submit();
      assert((await stored()).includes(updated));
      console.log('Failed restore point, failed save, editor text, unchanged source and retry verified');
      break;
    }
    case 'transfer': {
      await load();
      await open();
      await click('notes');
      await click('editRecord');
      await field('note').fill('새 컴퓨터로 옮기는 원고\n\n둘째 문단');
      await page.locator('#dialog [data-slot=images] input').setInputFiles(path.join(dir,'assets/dusk.png'));
      await page.waitForSelector('#dialog [data-slot=images] .thumb img');
      await submit();
      const [download]=await Promise.all([page.waitForEvent('download'),page.keyboard.press('Control+Shift+s')]);
      const buffer=fs.readFileSync(await download.path());
      // A second Playwright context has no access to the exporter's local database.
      const receiver=await browser.newPage({locale:'ko-KR'});
      const receivedErrors=[];
      receiver.on('pageerror',e=>receivedErrors.push(e.message));
      try {
        await receiver.route('**/*',async route=>{
          const url=new URL(route.request().url());
          const file=path.resolve(dir,'.'+url.pathname);
          if (url.origin!==target || !file.startsWith(dir+path.sep)) return route.abort();
          await route.fulfill({path:file});
        });
        await receiver.goto(target+'/index.html');
        await receiver.waitForSelector('.worldCard');
        const receive=async data=>{
          await receiver.locator('#importFile').setInputFiles({name:'copy.wa.json',mimeType:'application/json',buffer:data});
        };
        await receive(buffer.subarray(0,120));
        await receiver.waitForSelector('#toast:not([hidden])');
        assert.equal(await receiver.locator('.worldCard').count(),1);
        await receive(buffer);
        await receiver.waitForSelector('.marker.regions');
        const facts=await receiver.evaluate(async()=>{
          const {readLibrary}=await import('./store.js');
          const worlds=await readLibrary();
          const copy=worlds.find(w=>!w.sample);
          const note=copy.notes.find(n=>n.note.includes('새 컴퓨터로 옮기는 원고'));
          const hash=await crypto.subtle.digest('SHA-256',await note.images.at(-1).arrayBuffer());
          return [worlds.length,note.note,Array.from(new Uint8Array(hash))];
        });
        const sourceHash=require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(dir,'assets/dusk.png'))).digest();
        assert.deepEqual(facts,[2,'새 컴퓨터로 옮기는 원고\n\n둘째 문단',Array.from(sourceHash)]);
        assert.deepEqual(receivedErrors,[]);
        console.log('Damaged JSON rejected and intact manuscript with its image transferred to fresh local storage');
      } finally { await receiver.close(); }
      break;
    }
    case 'recovery': {
      await load();
      await open();
      await click('notes');
      await click('editRecord');
      await page.locator('#writeMode').click();
      const prose='\n   새 원고\n\n거대한 바다가 사라진 아침, 세상은 처음으로 물결 소리를 잊었다.\n  ';
      await field('note').fill(prose);
      await page.waitForFunction(()=>document.querySelector('#draftStatus')?.textContent==='임시 저장됨');
      await shot('q7-write');
      await load();
      await open();
      await click('vault');
      await page.waitForSelector('.restoreRow');
      await page.locator('[data-open]').first().click();
      assert.equal(await field('note').inputValue(),prose);
      await page.keyboard.press('Control+s');
      await page.waitForSelector('.detail .document');
      assert.equal(await page.locator('.document').textContent(),prose);
      await click('vault');
      await page.waitForSelector('.restoreRow');
      await page.locator('#savePoint').click();
      await page.waitForFunction(()=>document.querySelectorAll('.restoreRow').length===2);
      if (output) await page.locator('#toast').waitFor({state:'hidden'});
      await shot('q7-vault');
      await click('dismiss');
      await click('deleteRecord');
      await submit();
      await click('vault');
      await page.waitForSelector('.restoreRow');
      await page.locator('[data-open]').first().click();
      await page.waitForSelector('.marker.regions');
      await click('home');
      await page.waitForSelector('.worldCard');
      assert.equal(await page.locator('.worldCard').count(),2);
      console.log('autosave interruption, new draft copy, Ctrl+S, deletion, recovery verified')
      break;
    }
    case 'customFields': {
      await load();
      await open();
      await click('regions','capital');
      await click('people','kai');
      await click('editRecord');
      await field('story').focus();
      await page.keyboard.press('F8');
      await field('story').fill('왕관이 사라졌다.');
      await page.waitForSelector('.writing');
      await page.keyboard.press('Escape');
      await page.waitForSelector('#dialog:not(.writing)[open]');
      await page.locator('#addField').click();
      await page.locator('.customField input').last().fill('별칭');
      await page.locator('.customField textarea').last().fill('별');
      await page.waitForFunction(()=>document.querySelector('#draftStatus')?.textContent==='임시 저장됨');
      await load();
      await open();
      await click('vault');
      await page.locator('[data-open]').first().click();
      assert.equal(await page.locator('.customField textarea').last().inputValue(),'별');
      assert.equal(await field('story').inputValue(),'왕관이 사라졌다.');
      await submit();
      await page.waitForSelector('.detailTitle');
      await click('home');
      await page.waitForSelector('.worldCard');
      assert.match(await page.locator('.stats').innerText(),/인물 7/);
      break;
    }
    case 'concurrent': {
      await load();
      const result=await page.evaluate(async()=>{
       const store=await import('./store.js');
       const {listEntries,checkpoint,getEntry,removeEntry}=await import('./vault.js');
       const a=(await store.readLibrary())[0],b=structuredClone(a);
       a.name="보존할 원고 1";b.name="저장 전";
      await store.write(a);
       let blocked=false;try{await store.write(b)}catch(e){blocked=e.message.includes('다른 창')}
       const c=(await store.readLibrary())[0];
       const manual=await checkpoint(c,'직접 저장',true);
       for(let i=0;i<8;i++){await checkpoint(c,'삭제 전');c.name='변경 '+i;
      await store.write(c)}
       const after=await listEntries(c.id);
       const copy=await getEntry(c.id,manual.id);
       const invalid=await getEntry('later',manual.id);
       await removeEntry('later',manual.id);
       const kept=(await listEntries(c.id)).length;
      await removeEntry(c.id);
       return [blocked,copy.item.name,after.filter(x=>x.type==='auto').length,kept,!invalid,(await listEntries(c.id)).length];
      });
      assert.deepEqual(result,[true,'보존할 원고 1',5,6,true,0]);
      await load();
      await click('layout');
      await load();
      await page.waitForSelector('.worlds.grid');
      await open();
      await click('notes');
      await click('editRecord');
      await field('note').focus();
      await field('note').fill('');
      for(let i=0;i<24;i++){await field('note').pressSequentially('ab');
      await page.waitForTimeout(460)}
      const saved=await page.evaluate(async()=>{const {readLibrary}=await import('./store.js');
      const {listEntries,getEntry}=await import('./vault.js');
      const w=(await readLibrary())[0];
      const draft=(await listEntries(w.id)).find(e=>e.type==='draft');
      return draft && (await getEntry(w.id,draft.id)).item.note.length});
      assert(saved>30 && saved<48);
      console.log('stale save blocked, manual and last five versions, retention by library, layout and sustained input draft verified');
      break;
    }
    case 'workflow': {
      await load();
      await shot('q7-home');
      await open();
      await shot('q7-map');
      await click('regions','capital');
      await page.locator('#listFilter').click();
      await page.locator('#sortEntities').selectOption('importance');
      await shot('q7-region');
      await page.locator('#showEntities').selectOption('unplaced');
      assert.equal(await page.locator('.entityRow').count(),0);
      await page.locator('#clearFilter').click();
      await page.keyboard.press('Control+f');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'entityQuery');
      await page.locator('#entityQuery').fill('카이');
      await click('people','kai');
      await shot('q7-detail');
      await click('relatedNew');
      await click('linkedTool','quests');
      assert.equal(await field('giver').inputValue(),'kai');
      assert.equal(await field('location').inputValue(),'capital');
      await field('name').fill('새 출발');
      await submit();
      await page.getByText('새 출발').first().waitFor();
      await page.keyboard.press('Control+k');
      await page.locator('#query').fill('카이');
      await page.locator('#dialog [data-key=kai]').click();
      await page.waitForSelector('.detailTitle');
      assert.match(await page.locator('.detail').innerText(),/새 출발/);
      await click('relatedNew');
      await click('linkedTool','events');
      assert.equal(await page.locator('.connections input[name=links][value=kai]').count(),1);
      await click('dismiss');
      await click('relatedNew');
      await click('linkedTool','scenes');
      assert.equal(await page.locator('.connections input[name=links][value=kai]').count(),1);
      await click('dismiss');
      await click('relatedNew');
      await click('linkedNote');
      assert.equal(await page.locator('.connections input[name=links][value=kai]').count(),1);
      await click('dismiss');
      console.log('Filters, shortcuts and auto-linked quest, scene, event and note')
      break;
    }
    case 'appearance': {
      const facts=()=>page.evaluate(async()=>{await document.fonts.ready; const root=document.documentElement; const ui=getComputedStyle(document.body);
      return [root.dataset.theme,ui.fontSize,ui.fontFamily.split(',')[0].replaceAll('"',''),root.dataset.light]});
      const pretend='Pretendard Variable',serif='Noto Serif KR';
      await load();
      assert.deepEqual(await facts(),['classic','15px',pretend,'0']);
      assert(await page.evaluate(()=>Array.from(document.fonts).some(f=>f.family.includes('Pretendard')&&f.status==='loaded')));
      await click('help');
      await page.locator('.help details summary').click();
      await page.waitForFunction(()=>document.querySelector('.licenses')?.textContent?.includes('ISC License') && document.querySelectorAll('.licenses pre').length===7 && document.querySelector('.licenses pre:last-child')?.textContent.length>50000);
      assert.match(await page.locator('.licenses').innerText(),/OPEN FONT LICENSE/);
      await click('dismiss');
      await theme('book','auto',16);
      assert.deepEqual(await facts(),['book','16px',serif,'1']);
      await click('theme');
      await field('font').selectOption('pretendard');
      await field('size').selectOption('17');
      assert.deepEqual(await page.locator('.themePreview').evaluate(el=>[getComputedStyle(el).fontSize,getComputedStyle(el).fontFamily.includes('Pretendard')]),['17px',true]);
      await click('dismiss');
      assert.deepEqual(await facts(),['book','16px',serif,'1']);
      await load();
      assert.deepEqual(await facts(),['book','16px',serif,'1']);
      await open();
      assert.deepEqual(await facts(),['book','16px',serif,'1']);
      await theme('light','pretendard',17);
      assert.deepEqual(await facts(),['light','17px',pretend,'1']);
      await click('undo');
      await page.waitForSelector('html[data-theme=book]');
      assert.deepEqual(await facts(),['book','16px',serif,'1']);
      await click('redo');
      await page.waitForSelector('html[data-theme=light]');
      await click('home');
      await page.waitForSelector('.worldCard');
      assert.deepEqual(await facts(),['book','16px',serif,'1']);
      await open();
      assert.deepEqual(await facts(),['light','17px',pretend,'1']);
      await click('worldMenu');
      const [file]=await Promise.all([page.waitForEvent('download'),click('export')]);
      const buf=fs.readFileSync(await file.path());
      const world=JSON.parse(buf).world;
      assert.equal(world.style.font,'pretendard');
      assert.equal(world.style.size,'17');
      assert.equal(world.people[0].name,'카이 에른스트');
      await click('home');
      await page.locator('#importFile').setInputFiles({name:'test.wa.json',mimeType:'application/json',buffer:buf});
      await page.waitForSelector('.marker.regions');
      assert.deepEqual(await facts(),['light','17px',pretend,'1']);
      await theme('dark','serif',14);
      assert.deepEqual(await facts(),['dark','14px',serif,'0']);
      await theme('custom','pretendard',15);
      assert.deepEqual(await facts(),['custom','15px',pretend,'0']);
      await click('theme');
      await field('base').fill('#efecec');
      await field('accent').fill('#1a326b');
      await submit();
      assert.deepEqual(await facts(),['custom','15px',pretend,'1']);
      console.log('5 themes, preview cancel, undo/redo, scope, backup + restore, local font and license notices verified');
      break;
    }
    case 'sizes': {
      await load();
      await theme('classic','pretendard',15);
      await open();
      const layout=async(where,wait=20)=>{await pause(wait);
      const problems=await page.evaluate(()=>{
      const check=['#app','#workspace','header','.notebook','.home','.shelf','.shelfBar','.panelHead','.explorer','.entityList','.detail','.notePage','.categories','.noteList','.mapBar','.eraBar','.mapContext','.noteList .between','.toolTabs','.toolHeading','.questList','.flowInfo','.detailBar','.tabs','.dialogBody','.modalBody','footer','.themeGrid','.themeChoice','.relationEntry','.themePreview','.categoryItems'];
      const issues=[];
      for(const el of document.querySelectorAll(check.join(','))){if(!el.getBoundingClientRect().width)continue;
      if(el.scrollWidth>el.clientWidth+1)issues.push([el.nodeName,el.className,'x overflow',el.scrollWidth-el.clientWidth]);}
      const map=document.querySelector('.mapStage');
      if(map){
      const rect=map.getBoundingClientRect(); const tools=document.querySelector('.mapTools').getBoundingClientRect();
      const layers=document.querySelector('.mapCorner').getBoundingClientRect();
      if(tools.right+1>layers.left)issues.push(['tool overlap',rect.width]);
      const exp=document.querySelector('.expanded');
      if(!document.querySelector('.fullscreen')&&Math.abs(rect.height*(exp ? .75 : 1)-rect.width)>1)issues.push(['ratio',rect.width,rect.height]);
      for(const label of document.querySelectorAll('.marker:not([hidden]) span:not(.avatar)')){const r=label.getBoundingClientRect();
      if(r.left<rect.left-.1||r.right>rect.right+.1||r.bottom>rect.bottom+.1||r.top<rect.top-.1)issues.push(['edge',label.textContent,r.x,r.y]);}}
      const list=document.querySelector('.entityList');
      if(list&&list.clientHeight<110)issues.push(['entity list height',list.clientHeight]);
      return issues});
      if(problems.length)console.log(where,JSON.stringify(problems));
      return problems};
      const bad=[];
      const check=async (n,ms)=>bad.push(...await layout(n,ms));
      for(const [w,h] of [[815,560],[900,670],[1016,692],[1190,694],[1320,800],[1440,997],[1920,1040]]){
      await size(w,h);
      await check('map '+w,375);
      await click('regions','capital');
      await check('region '+w,160);
      await click('people','kai');
      await check('detail '+w,400);
      await click('notes');
      await check('notes '+w);
      await click('map');
      await page.waitForSelector('.marker.people');
      await click('back');
      await click('allRegions');
      await page.waitForSelector('.marker.regions');}
      assert.equal(bad.length,0);
      console.log('7 viewports verified')
      break;
    }
    case 'longNames': {
      await size(815,560);
      await load();
      await theme('book','serif',17);
      await open();
      await click('regions','capital');
      await click('regionDetail');
      await click('editRecord');
      await field('name').fill('어둠에 둘러싸인 신성한 도시 '.repeat(6).slice(0,90));
      await field('owner').fill('새벽을 기다리는 아르카디아 왕국의 후손들 '.repeat(4));
      await field('note').fill('서로의 이름을 잊어버린 채 살고 있는 도시의 사람들. '.repeat(25));
      await submit();
      if(await action('back').count())await click('back');
      await shot('q7-stress');
      const metrics=await page.locator('.entityList').evaluate(e=>[e.clientHeight,e.scrollHeight]);
      console.log('list:',metrics);
      assert(metrics[0]>=110);
      await click('people','kai');
      await click('editRecord');
      await field('name').fill('별빛으로 짠 이름 '.repeat(9));
      await field('role').fill('왕성의 장서관 내부 성소를 지키는 신전 기사단의 수호대장 '.repeat(3));
      await submit();
      await shot('q7-name');
      assert(await page.locator('.detail').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
      await click('notes');
      await click('addCategory');
      await field('name').fill('비밀무기와 함정 그리고 마법의 주문');
      await field('pinned').check();
      await submit();
      await shot('q7-pin');
      assert(await page.locator('.sections').evaluate(el=>{const r=el.getBoundingClientRect();
      return [...el.querySelectorAll(':scope > button,.active')].every(node=>{const x=node.getBoundingClientRect();
      return x.left>=r.left-1&&x.right<r.right+1})}));
      await click('theme');
      await page.locator('#dialog input[value="custom"]').check();
      await shot('q7-themec');
      break;
    }
    case 'workshop': {
      await load();
      await theme('light');
      await open();
      await shot('q7-new-mapl');
      await click('tool');
      await shot('q7-new-relations');
      for(const key of ['events','eras','quests','scenes','review','templates','maps']){await page.locator('.toolTabs [data-key="'+key+'"]').click();
      await shot('q7-new-'+key,160)}await click('notes');
      await shot('q7-new-notesl')
      break;
    }
    case 'smallWorkshop': {
      await size(815,560);
      await load();
      await theme('classic','serif',17);
      await open();
      await click('tool');
      await shot('q7-new-relations-sm');
      for(const key of ['events','eras','quests','scenes','review','templates','maps']){await page.locator('.toolTabs [data-key="'+key+'"]').click();
      await shot('q7-new-'+key+'-sm',140)}
      break;
    }
    case 'images': {
      await page.addInitScript(()=>{
        const active=new Set();
        const make=URL.createObjectURL.bind(URL),drop=URL.revokeObjectURL.bind(URL);
        URL.createObjectURL=blob=>{const uri=make(blob);active.add(uri);return uri};
        URL.revokeObjectURL=uri=>{active.delete(uri);return drop(uri)};
        window.countAppImages=()=>active.size;
      });
      await load();await pause(180);
      const sample=()=>page.evaluate(()=>[window.countAppImages(),document.querySelectorAll('*').length]);
      // Establish the same two recent-record shortcuts as the measured cycles.
      await open();await click('regions','capital');await click('people','kai');await click('home');
      await page.waitForSelector('.worldCard');await pause(140);
      assert.equal(await page.locator('.visits [data-action=resume]').count(),2);
      const before=await sample();
      for(let i=0;i<8;i++){
        await open();await click('regions','capital');await click('people','kai');await click('editRecord');
        await page.locator('#dialog [data-slot=image] input[type=file]').setInputFiles(path.resolve('WorldArchitect/Web/assets/dusk.png'));
        await page.waitForSelector('#dialog [data-slot=image] .thumb img');
        await click('dismiss');await click('notes');await click('map');await click('home');
        await page.waitForSelector('.worldCard');await pause(100);
        assert.deepEqual(await sample(),before);
      }
      console.log('8 repeated open, edit, image cancel, return cycles: live object URLs and DOM nodes stayed at',before);
      break;
    }
    case 'baseline':
    case 'candidate':
    case 'volume': {
      if (name==='baseline') {
        if (!process.env.WA_LEGACY_WEB) throw new Error('WA_LEGACY_WEB required');
        dir=path.resolve(process.env.WA_LEGACY_WEB);
      }
      console.log('Workload',name);
      await size(1320,800);
      await load();
      await open();
      await click('home');
      await page.waitForSelector('.worldCard');
      const stats=await page.evaluate(async()=>{
       const {readLibrary,write}=await import('./store.js');
       const w=(await readLibrary())[0];
       const canvas=document.createElement('canvas');canvas.width=8192;canvas.height=6144;
       const g=canvas.getContext('2d');
      const img=new Image();img.src=URL.createObjectURL(w.map);
      await img.decode();g.drawImage(img,0,0,canvas.width,canvas.height);URL.revokeObjectURL(img.src);
       w.map=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94));canvas.width=canvas.height=0;
       for(let n=1;n<=3000;n++)w.people.push({id:'ex'+n,name:'기록관 '+String(n).padStart(4,'0'),role:'왕립 첩보단',region:'capital',note:'이곳에서 일어난 일을 매일 기록하는 기록관. '.repeat(6),point:[.35+(n%60)/200,.236+(Math.floor(n/60))/200]});
       for(let n=1;n<=600;n++)w.notes.push({id:'page'+n,name:'연구 일지 '+n,note:'연구 기록 '.repeat(35),category:'history',links:[]});
       w.eras=[];w.events.forEach(e=>e.era='');
      await write(w);
       return [w.people.length,w.notes.length,w.map.size];});
      console.log('dataset:',stats);
      await load();
      if (name!=='volume') await page.evaluate(async()=>{
        const {Atlas}=await import('./atlas.js');
        const original=Atlas.prototype.draw;
        let start;
        addEventListener('click',event=>{
          if(event.target.closest('[data-action=openWorld],[data-action=map]')) {
            start=performance.now();
            window.mapFrameMs=undefined;
          }
        },true);
        Atlas.prototype.draw=function(...args){
          original.apply(this,args);
          if(start===undefined || !this.image || !this.markers.querySelector('.marker.regions')) return;
          const at=start;
          start=undefined;
          requestAnimationFrame(()=>{window.mapFrameMs=Math.round(performance.now()-at);});
        };
      });
      const perf=async(name,action,sel,wait=0)=>{const t=Date.now();
      await action();
      if(sel)await page.waitForSelector(sel,{timeout:30000});
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
      const ms=Date.now()-t;
      if(wait)await page.waitForTimeout(wait);
      console.log(name,ms+'ms',await page.evaluate(()=>[document.querySelectorAll('*').length,document.querySelectorAll('.entityRow').length,document.querySelectorAll('.marker').length,Math.round(performance.memory.usedJSHeapSize/1048576)+'MB heap']))};
      await perf('open map',open,'.marker.regions',320);
      if(name!=='volume') {
        await page.waitForFunction(()=>Number.isFinite(window.mapFrameMs));
        console.log('click to painted map',await page.evaluate(()=>window.mapFrameMs)+'ms');
      }
      await perf('open region',()=>click('regions','capital'),'.entityList [data-action=people]',200);
      await shot('q7-many');
      console.log('group:',await page.locator('.marker.pinGroup').count());
      await perf('filter search',()=>page.locator('#entityQuery').fill('2999'),'[data-key=ex2999]');
      await perf('detail',()=>click('people','ex2999'),'.detailTitle',500);
      await perf('edit',()=>click('editRecord'),'#dialog input[name=name]');
      await click('dismiss');
      await perf('global search',()=>click('search'),'#query');
      await shot('q7-search');
      await perf('find',()=>page.locator('#query').fill('기록관 3000'),'#dialog [data-key=ex3000]');
      if (name!=='volume') {
        await click('dismiss');
        await perf('notes',()=>click('notes'),'#notes');
        await click('map');
        await page.waitForFunction(()=>Number.isFinite(window.mapFrameMs));
        console.log('map from notes',await page.evaluate(()=>window.mapFrameMs)+'ms');
        // Match click timing across versions, independent of the old moving list.
        await click('home');
        await page.waitForSelector('.worldCard');
        await page.waitForTimeout(450);
        await open();
        await page.waitForFunction(()=>Number.isFinite(window.mapFrameMs));
        console.log('map after shelf settled',await page.evaluate(()=>window.mapFrameMs)+'ms');
        break;
      }
      await page.locator('#query').press('Enter');
      await page.waitForSelector('.marker.chosen[data-key=ex3000]');
      await click('back');
      await page.waitForSelector('#entityQuery');
      assert.equal(await page.locator('#entityQuery').inputValue(),'2999');
      await page.locator('.marker.pinGroup').first().click();
      await page.waitForSelector('#query');
      await page.locator('.results [data-action]').first().click();
      await page.waitForSelector('.detailTitle');
      await click('back');
      await page.locator('#entityQuery').fill('');
      await page.locator('.entityList [data-index-picker]').selectOption({value:'46'});
      await page.waitForSelector('.entityList [data-key=ex3000]');
      await click('people','ex3000');
      await click('editRecord');
      await page.locator('.connections summary').click();
      await page.locator('#filterLinks').fill('기록관 2999');
      await page.locator('.connections input[value=ex2999][type=checkbox]').check();
      await page.locator('#filterLinks').fill('기록관 0001');
      await page.locator('.connections input[value=ex1][type=checkbox]').check();
      await submit();
      await page.waitForSelector('.detail [data-key=ex2999]');
      await page.waitForSelector('.detail [data-key=ex1]');
      await perf('notes',()=>click('notes'),'#notes');
      await page.keyboard.press('Control+s');
      await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('복구 지점을 만들었습니다'));
      await click('tool');
      await page.waitForSelector('.relationsPane');
      assert(await page.locator('.characterNode').count()<40);
      const [file]=await Promise.all([page.waitForEvent('download'),page.keyboard.press('Control+Shift+s')]);
      const buf=fs.readFileSync(await file.path());
      console.log('archive length',buf.length);
      const obj=JSON.parse(buf);
      assert.equal(obj.world.people.length,3006);
      assert.equal(obj.world.notes.length,603);
      await click('home');
      await page.waitForSelector('.worldCard');
      await page.locator('#importFile').setInputFiles({name:'test.wa.json',mimeType:'application/json',buffer:buf});
      await page.waitForSelector('.marker.regions',{timeout:30000});
      const imported=await page.evaluate(async()=>{const {readLibrary}=await import('./store.js');
      const worlds=await readLibrary();
      const answer=[];
      for(const w of worlds){
      const hex=Bufferless(await crypto.subtle.digest('SHA-256',await w.map.arrayBuffer()));
      function Bufferless(a){return Array.from(new Uint8Array(a)).join(',')}
      answer.push([w.people.length,w.notes.length,w.map.size,hex,w.people.at(-1).links]);}return answer;});
      assert.equal(imported.length,2);
      assert.deepEqual(imported[0],imported[1]);
      console.log('Identical 8K map SHA-256, counts, links and original retained after restore');
      const largeLibrary=await page.evaluate(async()=>{
        const {readLibrary}=await import('./store.js');
        const {createArchive,inspectArchive}=await import('./archive.js');
        const originals=await readLibrary();
        const blob=await createArchive(originals);
        const listing=await inspectArchive(blob);
        const copy=await listing.restore(1);
        const digest=async image=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await image.arrayBuffer()))).join(',');
        return [listing.items.length,copy.people.length,copy.notes.length,await digest(copy.map)===await digest(originals[1].map),blob.size];
      });
      assert.deepEqual(largeLibrary.slice(0,4),[2,3006,603,true]);
      console.log('Two large worlds in WALIB, verified second restore. Total bytes',largeLibrary[4]);
      break;
    }
    case 'upgrade': {
      const newer=dir;
      dir=path.resolve(process.env.WA_LEGACY_WEB || 'MISSING_PREVIOUS_WEB');
      await load();
      await theme('book');
      await open();
      await theme('custom','serif',17);
      await click('regions','capital');
      await click('regionDetail');
      await click('editRecord');
      await field('name').fill('새 루멘 왕도');
      await page.locator('.regionPicture input[type=file]').setInputFiles(path.resolve('WorldArchitect/Web/assets/dusk.png'));
      await page.waitForSelector('.regionPicture .thumb');
      await submit();
      await click('home');
      dir=newer;
      await load();
      assert.equal(await page.evaluate(()=>getComputedStyle(document.body).fontSize),'15px');
      assert.match(await page.evaluate(()=>getComputedStyle(document.body).fontFamily),/Serif/);
      await open();
      assert.equal(await page.evaluate(()=>getComputedStyle(document.body).fontSize),'17px');
      assert.match(await page.evaluate(()=>getComputedStyle(document.body).fontFamily),/Serif/);
      await click('regions','capital');
      await page.waitForSelector('.mapStage.illustration');
      assert.equal(await page.locator('.panelHead h2').innerText(),'새 루멘 왕도');
      assert.equal(await page.locator('.entityList [data-action="people"]').count(),3);
      await click('switchSurface');
      await page.waitForSelector('.marker.people[data-key="kai"]');
      await click('people','kai');
      await page.waitForSelector('.detailTitle');
      assert.match(await page.locator('.detail').innerText(),/왕관의 파편/);
      await click('theme');
      assert.equal(await field('font').inputValue(),'serif');
      assert.equal(await field('size').inputValue(),'17');
      await click('dismiss');
      console.log('Upgrade preserved theme, region image, people and custom fields')
      break;
    }
    default: throw new Error('Unknown test '+name);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',name);
  } finally { await page.close(); }
}
(async()=>{
  const browser=await chromium.launch({
    executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless:true,args:['--enable-precise-memory-info']
  });
  try { for (const name of selected.length ? selected : cases) await runCase(browser,name); }
  finally { await browser.close(); }
})().catch(e=>{ console.error(e.stack); process.exitCode=1; });
