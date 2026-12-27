'use strict';
const assert=require('node:assert/strict');
const run=require('./browser.cjs');
const {loadCore}=require('./core.test.cjs');
const path=require('node:path');
const header='交易时间,交易类型,交易对方,收/支,金额(元),支付方式,当前状态,交易单号,原交易单号,退款单号';
const pay='2026-06-01 08:01:02,普通消费,虚构商户,支出,50.00,零钱,支付成功,ORDER01,,';
const returned=(day,no='',amount='10.00')=>'2026-06-0'+day+' 09:01:02,退款,虚构商户,收入,'+amount+',零钱,退款成功,ORDER01,ORDER01,'+no;
const rows=[pay,returned(2),returned(3)];
run(async({page,$,cmd,nav,field,submit,expectText,screenshot})=>{
  const agree=()=>cmd('agree').click();
  const close=()=>$('#panel [data-cmd=close]').first().click();
  const preview=async(lines,profile='本人')=>{
    await nav('home');await cmd('import').first().click();
    const file=Array.isArray(lines)?{name:'虚构账单.csv',mimeType:'text/csv',buffer:Buffer.from([header,...lines].join('\n'))}:lines;
    await $('#sheet [type=file]').setInputFiles(file);
    await field('profile').fill(profile);await submit();await $('.import-stats').waitFor();await expectText('#sheetTitle','核对导入记录');
  };
  const next=async mode=>{
    await submit();await field('decision').waitFor();
    await field('decision').selectOption(mode);
  };
  const commit=async()=>{
    await submit();await agree();await $('#panel').waitFor({state:'hidden'});
  };
  const totals=()=>page.evaluate(()=>{
    const c=Book.calc(Store.doc),s=Book.summary(c.rows);
    return [c.rows.length,c.total,s.net,s.refund,Store.doc.batches.length];
  });
  const undo=async()=>{
    await nav('settings');await cmd('history').click();await cmd('undo-import').first().click();
    await agree();await $('#panel').waitFor({state:'hidden'});
  };
  if(process.env.LEDGER_FORMATS){
    for(const file of ['mock.xlsx','mock-gbk.csv','mock-utf16.tsv']){
      await preview(path.resolve(process.env.LEDGER_FORMATS,file));
      assert.match(await $('.import-stats').innerText(),file.includes('gbk')?/支付宝/:/微信支付/);
      await next('add');await submit();await next('add');await submit();await commit();
      assert.deepEqual(await totals(),[3,-3000,3000,2000,1]);
      assert.deepEqual(await page.evaluate(()=>Store.doc.entries.slice(1).map(e=>e.refundNo)),['RF1','RF2']);
      await undo();assert.deepEqual(await totals(),[0,0,0,0,0]);
    }
    await nav('home');await cmd('import').first().click();
    await $('#sheet [type=file]').setInputFiles({name:'损坏.xlsx',mimeType:'application/octet-stream',buffer:Buffer.from('truncated')});
    await submit();await $('#sheet .error:visible').waitFor();await close();
    assert.deepEqual(await totals(),[0,0,0,0,0]);
    console.log('PASS XLSX, GB18030 Alipay CSV, UTF-16 WeChat TSV, invalid file rejected');
  }
  await preview(rows);
  assert.equal(await $('.review-item').count(),2);
  await next('add');assert.ok(await field('rowRef').inputValue());
  const origin=await field('rowRef').inputValue();
  await submit();await submit();
  await field('decision').waitFor();
  assert.equal(await $('.compare-item').count(),2);
  assert.match(await $('.compare-item').first().innerText(),/本批第 3 行/);
  await field('decision').selectOption('add');
  assert.equal(await field('rowRef').inputValue(),origin);
  assert.match(await field('rowRef').innerText(),/40\.00/);
  await screenshot('refund-compare');
  await page.setViewportSize({width:390,height:844});
  assert.ok(await $('#panel').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  assert.ok(await $('.sheet-body').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await screenshot('refund-mobile');
  await submit();await commit();await page.reload();await $('.hero-amount').waitFor();
  assert.deepEqual(await totals(),[3,-3000,3000,2000,1]);
  await nav('reports');
  assert.deepEqual((await $('.report-summary .kpis b').allTextContents()).slice(0,3),['¥30.00','¥50.00','¥20.00']);
  await page.setViewportSize({width:1440,height:900});
  await preview(rows);assert.equal(await $('.review-item').count(),0);
  assert.match(await $('.import-stats').innerText(),/跳过 3 笔/);await close();
  if(process.env.LEDGER_LEGACY){
    const legacy=loadCore(path.resolve(process.env.LEDGER_LEGACY));
    const value=await page.evaluate(()=>JSON.parse(Backups.make(Store.doc).text).book);
    const validated=legacy.Book.validate(value);
    assert.equal(legacy.Book.calc(validated).total,-3000);
    assert.equal(legacy.Book.rollback(validated,validated.batches[0]),0);
    assert.equal(legacy.Book.validate(validated).entries.length,0);
    console.log('PASS earlier ledger reader validates extended schema 1 incl. undo history');
  }
  await preview([returned(4)],'别的账号');await next('add');
  assert.equal(await field('rowRef').inputValue(),'');assert.equal(await field('rowRef').locator('option').count(),1);
  await close();
  await undo();assert.deepEqual(await totals(),[0,0,0,0,0]);
  console.log('PASS two separate 10 refunds, monthly report 30, repeat 0 new, cross-profile no match, full undo and responsive review');

  await preview([pay,returned(2),returned(2)]);
  await next('add');await submit();await next('join');await submit();await commit();
  assert.deepEqual(await totals(),[2,-4000,4000,1000,1]);await undo();
  console.log('PASS same-batch link and undo');
  await preview([pay,returned(2,'ONE'),returned(3,'TWO')]);
  await next('add');await submit();await next('add');await submit();await commit();
  assert.deepEqual(await totals(),[3,-3000,3000,2000,1]);
  await preview([returned(2,'ONE','15')]);await next('replace');
  assert.equal(await field('decision').locator('option[value=add]').count(),0);
  await submit();await commit();assert.deepEqual(await totals(),[3,-2500,2500,2500,2]);
  await undo();assert.deepEqual(await totals(),[3,-3000,3000,2000,1]);
  await preview([returned(4,'THREE','30.01')]);await next('add');await submit();
  await $('#panel .error:visible').waitFor();assert.match(await $('#panel .error').innerText(),/超过/);
  await close();assert.deepEqual(await totals(),[3,-3000,3000,2000,1]);
  console.log('PASS separate refund IDs, changed amount requires review, replacement undone, excess 0.01 rejected');

  await nav('list');await $('.ledger-row').filter({hasText:'退款'}).first().click();
  await cmd('entry-edit').click();await field('note').fill('人工修改，不应丢失');await submit();
  await $('#panel').waitFor({state:'hidden'});
  await nav('settings');await cmd('history').click();await cmd('undo-import').first().click();
  await $('#panel .error:visible').waitFor();assert.match(await $('#panel .error').innerText(),/暂停整批撤销/);
  await page.reload();await $('.hero-amount').waitFor();
  assert.ok(await page.evaluate(()=>Store.doc.entries.some(r=>r.note==='人工修改，不应丢失')));
  assert.deepEqual(await totals(),[3,-3000,3000,2000,1]);
  console.log('PASS manual edit preserved after rejected undo and reload');
}).catch(err=>{console.error(err);process.exitCode=1;});
