'use strict';
const assert=require('node:assert/strict');
const run=require('./browser.cjs');

run(async({page})=>{
  const result=await page.evaluate(async()=>{
    const max=Backups.maxBytes;
    const d=Book.blank();
    d.ignored=Array.from({length:50000},(_,i)=>({id:'i'+i,key:'忽略'+i}));
    const text=Backups.make(d).text,blob=new Blob([text]);
    const exact=await Backups.read(new Blob([blob,' '.repeat(max-blob.size)]));
    return [exact.book.ignored.length,Book.equal(d,exact.book),Store.state.stamp,max];
  });
  assert.deepEqual(result,[50000,true,0,134217728]);
  console.log('PASS exactly 128 MiB input and 50,000 items parsed with no writes');
  const rescue=await page.evaluate(()=>{
    // Extra application metadata is included in the byte budget.
    const d=Book.blank();d.extra='x'.repeat(Backups.maxBytes);
    const b=Backups.make(d);
    return [b.rescue,b.size>Backups.maxBytes,b.reason.includes('128 MiB'),Store.state.stamp];
  });
  assert.deepEqual(rescue,[true,true,true,0]);
  console.log('PASS oversize export flagged as rescue, original kept');
}).catch(err=>{console.error(err);process.exitCode=1;});
