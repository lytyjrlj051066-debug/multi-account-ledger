'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {makeLegacyBackup,LEGACY_BYTES,LEGACY_SHA256}=require('./core.test.cjs');
const run=require('./browser.cjs');

run(async({page,$,cmd,nav,field,submit,secondTab,output,screenshot})=>{
  page.setDefaultTimeout(30000);
  const current=()=>page.evaluate(()=>Store.doc);
  const info=()=>page.evaluate(()=>Store.state);
  const reload=async()=>{await page.reload();await $('#main').waitFor();};
  const normal=async()=>{await reload();await $('.hero-amount').waitFor();};
  const close=()=>$('#panel [data-cmd=close]').first().click();
  const agree=()=>$('#ask [data-cmd=agree]').click();
  const error=async pattern=>{
    await $('#panel .error:visible').waitFor();
    assert.match(await $('#panel .error').textContent(),pattern);
  };
  async function download(button){
    const [d]=await Promise.all([page.waitForEvent('download'),button.click()]);
    const data=[];
    for await(const chunk of await d.createReadStream())data.push(chunk);
    return JSON.parse(Buffer.concat(data).toString('utf8').replace(/^\uFEFF/,''));
  }
  async function preview(input){
    await nav('settings');
    await $('#main .menu-row[data-cmd=restore],#main button[data-cmd=restore]:not(.subtle)').first().click();
    await $('#sheet [type=file]').setInputFiles(input);
    await submit();
  }
  async function accept(){
    await field('confirmText').fill('恢复');
    await submit();await agree();
  }
  const fixture=makeLegacyBackup();
  assert.equal(Buffer.byteLength(fixture),LEGACY_BYTES);
  assert.equal(createHash('sha256').update(fixture).digest('hex'),LEGACY_SHA256);
  const file=path.join(output,'演练 旧备份.json');
  fs.writeFileSync(file,fixture,{flag:'wx'});
  try{
    await preview(file);
    await field('confirmText').waitFor();
    assert.match(await $('#sheet').innerText(),/25000/);
    assert.equal((await current()).entries.length,0);
    await $('.restore-accounts summary').click();
    await screenshot('restore-preview');
    await field('confirmText').fill('否');
    await submit();await error(/恢复/);
    await field('confirmText').fill('恢复');
    await submit();await cmd('deny').click();
    assert.equal((await info()).stamp,0);
    await page.evaluate(()=>{const f=document.querySelector('#sheet');f.requestSubmit();f.requestSubmit();});
    await agree();
    await $('#panel').waitFor({state:'hidden'});
    assert.equal((await info()).stamp,1);
    await normal();
    assert.deepEqual(await page.evaluate(()=>[Store.doc.entries.length,Store.doc.batches[0].undo.length,Book.calc(Store.doc).balances.wx]),[25000,25000,-125000000]);
    await nav('settings');
    const actual=await download($('#main [data-cmd=backup]').first());
    const old=JSON.parse(fixture);
    assert.notEqual(actual.book.epoch,old.book.epoch);
    actual.book.epoch=old.book.epoch;actual.created=old.created;
    assert.deepEqual(actual,old);
    console.log('PASS 33,220,090 bytes, 25,000 expenses and undo rows, -125000000 cents, preview/cancel/double-submit/reload/field comparison');
  }finally{fs.unlinkSync(file);}

  const sample=await page.evaluate(()=>{
    const d=Book.blank();
    d.entries.push({id:'pay',account:'wx',category:'餐饮',type:'expense',amount:5000,at:'2026-02-01 00:00:01'});
    d.budgets.push({id:'2026-02',amount:20000});
    d.checks.push({id:'check',account:'wx',amount:-5000,at:'2026-02-01 00:00:02'});
    d.reviews.push({id:'2026-02-01'});
    d.ignored.push({id:'ignored',key:'abc'});
    d.rules.push({id:'rule',key:JSON.stringify(['微信支付','本人','零钱']),account:'wx'});
    d.batches.push({id:'batch',at:'2026-02-01 00:00:03',label:'演练',count:1,added:1,updated:0,skipped:0,
      undo:[{list:'entries',id:'pay',after:Book.clone(d.entries[0]),before:null}]});
    return Backups.make(d).text;
  });
  const asFile=text=>({name:'测试.json',mimeType:'application/json',buffer:Buffer.from(text)});
  for(const bytes of [17999999,18000000,18000001]){
    const text=sample+' '.repeat(bytes-Buffer.byteLength(sample));
    await preview(asFile(text));await field('confirmText').waitFor();await accept();
    await $('#panel').waitFor({state:'hidden'});await normal();
    const d=await current(),expected=JSON.parse(sample).book;
    d.epoch=expected.epoch;
    assert.deepEqual(d,expected);
    assert.equal(await page.evaluate(()=>Book.calc(Store.doc).total),-5000);
  }
  console.log('PASS 18,000,000 bytes ±1 restored and reloaded, all eight lists verified');
  await cmd('storage').first().click();
  const prev=await download(cmd('snapshot'));
  assert.deepEqual(prev.book,await page.evaluate(()=>Store.previous()));
  await close();

  const initial=await current();
  const outcomes=await page.evaluate(async text=>{
    const bad=[];
    const invalid=async data=>{try{await Backups.read(data);return false;}catch(e){return !!e.message;}};
    const attempt=async fn=>{
      const payload=JSON.parse(text);fn(payload,payload.book);
      bad.push(await invalid(new Blob([JSON.stringify(payload)])));
    };
    bad.push(await invalid(new Blob([text.slice(0,-2)])),await invalid(new Blob([new Uint8Array([255])])),await invalid(new Blob([])));
    let read=false;
    bad.push(await invalid({size:Backups.maxBytes+1,arrayBuffer(){read=true;}})&&!read);
    for(const mutate of [
      obj=>obj.schema=2,obj=>obj.created='2026-02-30 20:00:00',(_,d)=>d.format=3,(_,d)=>d.epoch='sample',
      (_,d)=>d.entries[0].amount=1.2,(_,d)=>d.entries[0].at='不合法',(_,d)=>d.entries.push(d.entries[0]),
      (_,d)=>d.entries[0].account='lost',(_,d)=>d.checks[0].account='gone',(_,d)=>d.budgets[0].amount=-10,
      (_,d)=>d.rules[0].account='lost',(_,d)=>d.ignored[0].key=null,(_,d)=>d.batches[0].undo[0].after.amount=-1,
      (_,d)=>d.batches[0].undo[0].id='lost',(_,d)=>d.reviews[0].id='2026-02-32',
      (_,d)=>d.ignored=Array.from({length:50001},(_,i)=>({id:'i'+i,key:'x'}))
    ])await attempt(mutate);
    return bad;
  },sample);
  assert.ok(outcomes.every(Boolean),JSON.stringify(outcomes));
  await preview(asFile(sample.slice(0,-1)));await error(/损坏/);await close();
  await normal();assert.deepEqual(await current(),initial);
  console.log('PASS previous snapshot and '+outcomes.length+' invalid/oversize backups fail without writes');

  for(const fault of ['estimate','quota','bad-read','interrupted']){
    const message=await page.evaluate(async scenario=>{
      const put=IDBObjectStore.prototype.put;
      const estimate=navigator.storage.estimate;
      try{
        if(scenario==='estimate')navigator.storage.estimate=async()=>({usage:100,quota:110});
        IDBObjectStore.prototype.put=function(value,key){
          if(key==='pending'&&scenario==='bad-read'){
            value=Book.clone(value);value.doc.accounts[0].opening+=1;
          }
          if(key==='book'&&scenario==='quota')throw new DOMException('模拟磁盘已满','QuotaExceededError');
          if(key==='active'&&scenario==='interrupted')throw new Error('模拟中断');
          return put.call(this,value,key);
        };
        await Store.replace(Book.blank(),Store.version);
        return 'unexpected success';
      }catch(e){return e.message;}
      finally{navigator.storage.estimate=estimate;IDBObjectStore.prototype.put=put;}
    },fault);
    assert.match(message,/空间不足|逐项比对|模拟中断/);
    await normal();assert.deepEqual(await current(),initial);
    assert.deepEqual(await page.evaluate(()=>Store.previous()),prev.book);
    assert.equal(await page.evaluate(()=>new Promise((ok,no)=>{
      const r=indexedDB.open('multi-account-ledger-web-v1:',1);
      r.onerror=()=>no(r.error);r.onsuccess=()=>{
        const db=r.result,g=db.transaction('books').objectStore('books').get('pending');
        g.onsuccess=()=>{db.close();ok(g.result===undefined);};g.onerror=()=>no(g.error);
      };
    })),true);
  }
  console.log('PASS interrupted final switch, read-back mismatch, simulated quota/estimate, no pending residue and previous snapshot unchanged');

  await preview(asFile(sample));await field('confirmText').waitFor();
  const other=await secondTab();
  try{
    const stale=await page.evaluate(()=>({v:Store.version,s:Store.state.stamp,d:Store.doc}));
    assert.match(await page.evaluate(async()=>{
      try{await Store.replace(Book.blank(),Store.version);return 'unexpected';}catch(e){return e.message;}
    }),/关闭其他/);
    await other.evaluate(async()=>{
      const d=Book.clone(Store.doc);d.accounts[0].opening=100;
      await Store.save(d,Store.state.stamp);
    });
    await page.waitForFunction(()=>Store.doc.accounts[0].opening===100);
    await field('confirmText').fill('恢复');await submit();await error(/已变化/);await close();
    assert.match(await page.evaluate(async saved=>{
      try{await Store.save(saved.d,saved.s,saved.v);return 'unexpected';}catch(e){return e.message;}
    },stale),/已变化/);
  }finally{await other.close();}
  await normal();assert.equal((await current()).accounts[0].opening,100);
  console.log('PASS second tab blocks replacement, stale preview and stale save refused; newer entry survives reload');

  const localKey='multi-account-ledger-web-v1:book';
  const main=await current();
  const putLocal=async value=>page.evaluate(([key,v])=>localStorage.setItem(key,v),[localKey,value]);
  const localRaw=()=>page.evaluate(key=>localStorage.getItem(key),localKey);
  const localBook=structuredClone(initial);localBook.entries[0].amount=2123;
  await putLocal(JSON.stringify({stamp:999,doc:localBook}));await reload();
  assert.equal(await $('.source-info').count(),2);
  await screenshot('two-sources');
  await page.setViewportSize({width:390,height:844});
  await screenshot('sources-mobile');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewportSize({width:1440,height:900});
  assert.deepEqual((await download(cmd('source-backup','db'))).book,main);
  assert.deepEqual((await download(cmd('source-backup','local'))).book,localBook);
  await cmd('source-choose','local').click();await agree();await $('.hero-amount').waitFor();
  await normal();assert.equal((await info()).source,'local');assert.deepEqual(await current(),localBook);
  await page.evaluate(async()=>{
    const d=Book.clone(Store.doc);d.accounts[1].opening=77;
    await Store.save(d,Store.state.stamp);
  });
  const raw=await localRaw();
  assert.equal(JSON.parse(raw).doc.accounts[1].opening,77);
  assert.deepEqual(await page.evaluate(()=>Store.sources.find(s=>s.kind==='db').doc),main);
  const second=await secondTab();
  try{
    assert.match(await page.evaluate(async()=>{
      try{await Store.replace(Store.doc,Store.version,'migrate');return 'unexpected';}catch(e){return e.message;}
    }),/关闭其他/);
  }finally{await second.close();}
  await cmd('storage').first().click();await cmd('migrate-local').click();await agree();
  await $('#panel').waitFor({state:'hidden'});await normal();
  assert.equal((await info()).source,'db');
  assert.equal(await localRaw(),raw);
  const migrated=await current(),localDoc=JSON.parse(raw).doc;
  assert.notEqual(migrated.epoch,localDoc.epoch);
  assert.deepEqual(migrated,{...localDoc,epoch:migrated.epoch});
  assert.deepEqual(await page.evaluate(()=>Store.previous()),main);
  await page.evaluate(async()=>{
    const d=Book.clone(Store.doc);d.accounts[1].opening=55;await Store.save(d,Store.state.stamp);
  });
  assert.equal(await localRaw(),raw);
  await normal();assert.equal((await current()).accounts[1].opening,55);
  console.log('PASS 2 different books, both exports, explicit local choice, multi-tab migration guard, DB migration and single-writer persistence');

  await putLocal('{bad');await normal();
  assert.ok((await info()).readOnly);
  assert.match(await page.evaluate(async()=>{
    try{await Store.save(Store.doc,Store.state.stamp);return 'unexpected';}catch(e){return e.message;}
  }),/损坏/);
  assert.equal(await localRaw(),'{bad');
  await putLocal(raw);await normal();
  const setup=b=>page.evaluate(async setup=>{
    await new Promise((ok,no)=>{
      const r=indexedDB.open('multi-account-ledger-web-v1:',1);
      r.onerror=()=>no(r.error);r.onsuccess=()=>{
        const db=r.result,t=db.transaction('books','readwrite'),table=t.objectStore('books');
        table.delete('active');
        if(setup===null)table.delete('book');else table.put(setup,'book');
        t.oncomplete=()=>{db.close();ok();};t.onabort=()=>no(t.error);
      };
    });
  },b);
  await setup({stamp:1,doc:{broken:true}});await normal();
  assert.ok((await info()).readOnly);assert.deepEqual(await current(),localDoc);
  await cmd('storage').first().click();
  assert.deepEqual((await download(cmd('snapshot'))).book,main);await close();
  await page.evaluate(k=>localStorage.removeItem(k),localKey);await reload();
  assert.ok(await $('.source-choice').isVisible());
  assert.deepEqual((await download(cmd('snapshot'))).book,main);
  await putLocal(raw);await setup(null);await normal();assert.equal((await info()).source,'local');
  console.log('PASS pre-replacement snapshot export when main book is broken, with and without a readable local copy');
  assert.ok(!(await info()).readOnly);assert.deepEqual(await current(),localDoc);
  const drift=JSON.parse(raw);drift.doc.accounts[0].opening=701;
  await putLocal(JSON.stringify(drift));
  await page.evaluate(()=>dispatchEvent(new Event('pageshow')));
  await page.waitForFunction(()=>Store.state.readOnly);
  assert.match((await info()).warning,/同一版本/);
  assert.equal((await current()).accounts[0].opening,localDoc.accounts[0].opening);
  assert.equal(JSON.parse(await localRaw()).doc.accounts[0].opening,701);
  await putLocal(raw);await normal();
  for(const fault of ['unchanged','written','other']){
    const result=await page.evaluate(async ([key,fault])=>{
      const transaction=IDBDatabase.prototype.transaction, set=Storage.prototype.setItem;
      let tx;
      IDBDatabase.prototype.transaction=function(...args){
        const t=transaction.apply(this,args);if(args[1]==='readwrite')tx=t;return t;
      };
      Storage.prototype.setItem=function(k,v){
        if(k!==key)return set.call(this,k,v);
        if(fault==='unchanged')throw new DOMException('不可写','QuotaExceededError');
        set.call(this,k,v);
        if(fault==='other'){
          const third=JSON.parse(v);third.doc.accounts[0].opening=12345;
          set.call(this,k,JSON.stringify(third));
        }
        tx.abort();
      };
      let message='';
      try{
        const next=Book.clone(Store.doc);next.accounts[0].opening=871;
        await Store.save(next,Store.state.stamp);
      }catch(e){message=e.message;}
      finally{IDBDatabase.prototype.transaction=transaction;Storage.prototype.setItem=set;}
      return {message,warning:Store.state.warning,value:Store.doc.accounts[0].opening};
    },[localKey,fault]);
    if(fault==='unchanged'){
      assert.match(result.message,/空间不足/);assert.equal(await localRaw(),raw);
    }else if(fault==='written'){
      assert.equal(result.message,'');assert.match(result.warning,/已写入/);
      assert.equal(result.value,871);assert.equal(JSON.parse(await localRaw()).doc.accounts[0].opening,871);
    }else{
      assert.match(result.message,/无法确认/);assert.equal(JSON.parse(await localRaw()).doc.accounts[0].opening,12345);
    }
    await putLocal(raw);await normal();
  }
  console.log('PASS active content drift at same stamp freezes saves; local commit failures distinguish absent, completed and changed writes');
  await setup({stamp:1,doc:localDoc});await normal();assert.equal((await info()).source,'db');
  await page.evaluate(async()=>{
    const d=Book.clone(Store.doc);d.accounts[2].opening=88;await Store.save(d,Store.state.stamp);
  });
  await normal();assert.equal((await info()).source,'db');
  assert.equal((await current()).accounts[2].opening,88);assert.equal(await localRaw(),raw);
  console.log('PASS broken storage remains intact and read only; sole local book and equal copies with different stamps');

  const peerCopy=await localRaw();
  const peer=JSON.parse(peerCopy);peer.doc.accounts[2].opening=312;
  await putLocal(JSON.stringify(peer));await reload();
  assert.equal(await $('.source-info').count(),2);
  assert.equal(await cmd('source-choose').count(),2);
  await putLocal(peerCopy);await normal();
  assert.equal((await current()).accounts[2].opening,88);
  console.log('PASS different legacy content with unchanged stamp prompts for both sources');

  await page.addInitScript(()=>{
    const mode=sessionStorage.getItem('qa-storage');
    if(mode==='blocked'){
      indexedDB.open=()=>{
        const request={result:{close(){window.lateClosed=true;}}};
        setTimeout(()=>{request.onblocked();setTimeout(()=>request.onsuccess(),50);},5);
        return request;
      };
    }
    if(mode==='denied')Object.defineProperty(window,'localStorage',{get(){throw new Error('denied');}});
  });
  await page.evaluate(()=>sessionStorage.setItem('qa-storage','blocked'));await normal();
  await page.waitForFunction(()=>window.lateClosed===true);
  assert.match((await info()).warning,/阻止/);
  assert.deepEqual(await current(),localDoc);
  await page.evaluate(()=>sessionStorage.setItem('qa-storage','denied'));await normal();
  assert.equal((await info()).source,'db');assert.equal((await info()).readOnly,true);
  assert.equal((await current()).accounts[2].opening,88);
  await page.evaluate(()=>sessionStorage.removeItem('qa-storage'));await normal();
  assert.equal((await info()).readOnly,false);
  console.log('PASS blocked open, late success closed, unavailable localStorage, readable data and recovery');
  await nav('settings');await cmd('clear').click();
  await field('confirmText').fill('清空账本');await submit();await agree();
  await $('#panel').waitFor({state:'hidden'});await normal();
  assert.equal((await current()).entries.length,0);
  assert.equal(await localRaw(),peerCopy);
  assert.equal(await page.evaluate(async()=>{try{await Store.previous();return false;}catch{return true;}}),true);
  console.log('PASS clear only the selected source and its restore snapshot; other source retained');
}).catch(err=>{console.error(err);process.exitCode=1;});
