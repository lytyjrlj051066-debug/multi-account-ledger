'use strict';
const assert = require('node:assert/strict');
const run = require('./browser.cjs');
const { createHash } = require('node:crypto');
run(async({page,$,nav,submit,field})=>{
 page.setDefaultTimeout(120000);
 const prepared=await page.evaluate(async()=>{
   const old=Book.blank();
   old.entries.push({id:'one',at:'2026-02-02 10:00:00',category:'其他',account:'wx',type:'expense',amount:500});
   await Store.save(old,Store.state.stamp);
   const check=x=>{if(!x)throw new Error('invalid fixture')};
   const n=50000, max=Backups.maxBytes, b=Book.blank();
   const note='记'.repeat(230);
   b.entries=Array.from({length:n},(_,i)=>({id:'x'+i,at:'2026-02-02 10:00:00',category:'其他',account:'wx',type:'expense',amount:1,note}));
   b.ignored=Array.from({length:n},(_,i)=>({id:'i'+i,key:'忽略'+i}));
   let remaining=max-Backups.make(b).size;
   for(let row of b.ignored){
    const chars=Math.min(700-row.key.length,Math.floor(remaining/3));
    row.key+='试'.repeat(chars);remaining-=3*chars;
    const ascii=Math.min(700-row.key.length,remaining);
    row.key+='a'.repeat(ascii);remaining-=ascii;
   }
   check(!remaining);
   const saved=Backups.make(b);
   check(saved.size===max&&!saved.rescue);
   // Keep only the in-memory JSON File for the UI to read, never a user's file.
   window.__qaFile=new File([saved.text],'账本 上限测试.json',{type:'application/json'});
   window.__qaBefore=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({...b,epoch:'x'}))).then(d=>[...new Uint8Array(d)].join(','));
   return {max,epoch:b.epoch.length,entries:b.entries.length,ignored:b.ignored.length,hash:window.__qaBefore};
 });
 const {hash,...sizes}=prepared;console.log('PASS exact production backup generated',JSON.stringify(sizes));
 const preview=async()=>{
   await nav('settings');
   await $('#main .menu-row[data-cmd=restore],#main button[data-cmd=restore]:not(.subtle)').first().click();
 };
 await preview();
 await $('#sheet [type=file]').evaluate(input=>{
   const transfer=new DataTransfer();transfer.items.add(window.__qaFile);
   input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
   delete window.__qaFile;
 });
 await submit();await field('confirmText').waitFor();
 assert.match(await $('#sheet').innerText(),/50000/);
 assert.equal(await page.evaluate(()=>Store.state.stamp),1);
 await field('confirmText').fill('恢复');await submit();
 await $('#ask [data-cmd=agree]').click();await $('#panel').waitFor({state:'hidden'});
 const state=await page.evaluate(()=>{
   return [Store.state.stamp,Store.doc.entries.length,Store.doc.ignored.length];
 });
 assert.deepEqual(state,[2,50000,50000]);
 console.log('PASS UI preview, restore and read-back in isolated IndexedDB. Stamp and list sizes',state);
 await page.reload();
 await $('.hero-amount').waitFor();
 const proof=await page.evaluate(async hash0=>{
   const b=Store.doc;
   const original=await Store.previous();
   const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({...b,epoch:'x'}))).then(d=>[...new Uint8Array(d)].join(','));
   const before=Store.version;
   const result=Backups.make(b);
   if(Store.version!==before||b.epoch.length!==25)throw Error('live epoch changed on export');
   const expected=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(result.text)).then(d=>Array.from(new Uint8Array(d),n=>n.toString(16).padStart(2,'0')).join(''));
   const reimport=result.rescue?null:(await Backups.read(new Blob([result.text]))).book;
   return {expected,stamp:Store.state.stamp,old:Book.calc(original).balances.wx,after:Book.calc(b).balances.wx,epoch:b.epoch.length,
     allFieldsExceptEpoch:h===hash0,exportBytes:result.size,rescue:result.rescue,
     reimportSame:!!reimport&&Book.equal({...reimport,epoch:'x'},{...b,epoch:'x'})};
 },hash);
 console.log('Reopen and export',JSON.stringify(proof));
 assert.equal(proof.old,-500);assert.equal(proof.after,-50000);assert.equal(proof.stamp,2);assert.ok(proof.allFieldsExceptEpoch);
 assert.equal(proof.rescue,false,'a restored backup should be directly exportable again');
 assert.ok(proof.reimportSame);
 assert.equal(proof.exportBytes,134217722);
 await nav('settings');
 const [d]=await Promise.all([page.waitForEvent('download'),$('#main [data-cmd=backup]').first().click()]);
 assert.doesNotMatch(d.suggestedFilename(),/救援/);
 const fileHash=createHash('sha256');let count=0;
 for await(const chunk of await d.createReadStream()){fileHash.update(chunk);count+=chunk.length;}
 assert.equal(count,proof.exportBytes);assert.equal(fileHash.digest('hex'),proof.expected);
 await preview();
 // Reopen the exact bytes downloaded by this test (the temp path has no extension).
 await $('#sheet [type=file]').setInputFiles(await d.path());
 await submit();await field('confirmText').waitFor();
 assert.match(await $('#sheet').innerText(),/50000/);
 assert.equal(await page.evaluate(()=>Store.state.stamp),2);
 await $('#panel [data-cmd=close]').first().click();
 console.log('PASS reopened snapshot, balances, every business field, UI download, byte comparison and second UI preview');
 const above=await page.evaluate(()=>{
   const draft={...Store.doc,entries:Store.doc.entries.slice()};
   draft.entries[0]={...draft.entries[0],note:draft.entries[0].note+'1234567'};
   const copy=Backups.make(draft);
   return [copy.rescue,copy.size>Backups.maxBytes,Store.doc.entries[0].note.length,Store.state.stamp];
 });
 assert.deepEqual(above,[true,true,230,2]);
 console.log('PASS 1 byte over with the shortest marker stays rescue-only, no changes to live data');
}).catch(e=>{console.error(e);process.exitCode=1;});
