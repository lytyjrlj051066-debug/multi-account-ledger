'use strict';
const assert = require('node:assert/strict');
const run = require('./browser.cjs');

run(async ({ page, ctx, $, cmd, nav, field, submit, save, expectText, screenshot, layout, errors }) => {
  const fillEntry = async (amount, time, note) => {
    await field('amountText').fill(amount);
    await field('time').fill(time);
    await field('note').fill(note);
    await save();
  };
  const entry = async (type, amount, time, note) => {
    await cmd('entry').first().click();
    if (type !== 'expense') await cmd('entry-type', type).click();
    await field('account').selectOption('card');
    await fillEntry(amount, time, note);
  };
  const csv = async (button, prefix) => {
    const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
    assert.ok(download.suggestedFilename().startsWith(prefix), 'CSV name');
    assert.ok(download.suggestedFilename().endsWith('.csv'));
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8');
    assert.ok(raw.startsWith('\uFEFF'), 'UTF-8 BOM');
    // These fixtures contain commas and escaped quotes but no newlines in fields.
    return raw.slice(1).split(/\r?\n/).map(line => {
      const fields = Array.from(line.matchAll(/"((?:[^"]|"")*)"/g), m => m[1].replaceAll('""', '"'));
      assert.equal(fields.map(f => '"' + f.replaceAll('"', '""') + '"').join(','), line);
      return fields;
    });
  };
  const checkHome = async () => {
    await expectText('.hero-amount', '¥41.50');
    await expectText('.budget-main b', '¥158.50');
    assert.deepEqual(await $('.budget-card .quota-row b').allTextContents(), ['¥23.32', '¥15.85']);
    await expectText('.meta-row [data-cmd="view-income"] b', '¥1,000.50');
  };
  const checkAccounts = async () => {
    await expectText('.asset-summary .big-number', '¥971.90');
    await expectText('[data-cmd="acc-detail"][data-key="card"]', '¥859.00');
    await expectText('[data-cmd="acc-detail"][data-key="stock"]', '¥112.90');
  };
  const checkMonth = async () => {
    assert.deepEqual(await $('.report-summary .kpis b').allTextContents(),
      ['¥41.50', '¥51.55', '¥10.05', '¥1,000.50', '¥959.00', '+¥12.90']);
    await expectText('.cats [data-key="手续费"] b', '¥1.30');
    await expectText('.cats [data-key="餐饮"] b', '¥40.20');
  };
  await layout('desktop home');
  await $('.budget-body').click();
  await field('amount').fill('200');
  await save();
  await entry('income', '1000.50', '08:01', '=样本,"收入"');
  await entry('expense', '50.25', '09:02', '样本消费');
  await nav('list');
  await $('#results .ledger-row').filter({ hasText: '样本消费' }).click();
  await cmd('refund').click();
  assert.equal(await field('amountText').inputValue(), '50.25');
  await field('amountText').fill('50.26');
  await submit();
  await $('#sheet .error:visible').waitFor();
  assert.match(await $('#sheet .error').textContent(), /退款.*超过/);
  await fillEntry('10.05', '10:03', '部分退款');
  await $('#results .ledger-row').filter({ hasText: '样本消费' }).click();
  await cmd('refund').click();
  assert.equal(await field('amountText').inputValue(), '40.20');
  await $('#panel .sheet-head [data-cmd=close]').click();
  console.log('PASS income, expense, refund ceiling and remaining amount');

  await nav('accounts');
  await cmd('transfer', 'card').click();
  await field('to').selectOption('stock');
  await field('feeText').fill('1.30');
  await fillEntry('100', '11:04', '账户划转');
  await expectText('[data-cmd="acc-detail"][data-key="stock"]', '¥100.00');
  await cmd('value', 'stock').click();
  await expectText('#before-value', '¥100.00');
  await fillEntry('112.90', '12:05', '估值样本');
  await checkAccounts();
  await nav('home');
  await checkHome();
  await screenshot('desktop-home');
  console.log('PASS transfer, fee, valuation, balances and budget');

  await nav('reports');
  await checkMonth();
  await layout('desktop reports');
  await screenshot('desktop-reports');
  const totals = ['1000.50', '51.55', '10.05', '41.50', '959.00', '100.00'];
  for (const [period, prefix] of [['2026-06-20', '收支月报'], ['2026-06', '收支年报']]) {
    if (period.length === 7) {
      await cmd('report-mode', 'year').click();
      assert.deepEqual(await $('.kpis b').allTextContents(), ['¥41.50', '¥1,000.50', '¥959.00', '¥10.05']);
    }
    const rows = await csv($('.report-tabs [data-cmd=export-report]'), prefix);
    for (const label of [period, '合计']) assert.deepEqual(rows.find(r => r[0] === label)?.slice(1, 7), totals);
    if (period.length === 10) assert.deepEqual(rows.at(-1).slice(0, 2), ['12.90', '0.00']);
  }
  await cmd('annual-month', '2026-06').click();
  await checkMonth();
  await nav('settings');
  const [header, ...records] = await csv(cmd('export-all'), '账本流水');
  assert.equal(records.length, 5);
  const byType = Object.fromEntries(records.map(r =>
    [r[header.indexOf('类型')], Object.fromEntries(header.map((k, i) => [k, r[i]]))]));
  assert.equal(byType.收入.备注, "'=样本,\"收入\"");
  assert.ok(byType.支出.记录编号);
  assert.equal(byType.退款.原记录编号, byType.支出.记录编号);
  assert.equal(byType.退款.净支出, '-10.05');
  assert.equal(byType.转账.转账手续费, '1.30');
  assert.equal(byType.转账.净支出, '1.30');
  assert.equal(byType.估值.估值变动, '12.90');
  assert.equal(byType.估值.净支出, '0.00');
  console.log('PASS monthly and annual reports, CSV totals, links and escaping');

  await cmd('demo-in').click();
  await cmd('demo-out').waitFor();
  await entry('expense', '7.77', '13:06', '仅体验可见');
  await nav('list');
  await $('[name=query]').fill('仅体验可见');
  assert.equal(await $('#results .ledger-row').count(), 1);
  await cmd('demo-out').click();
  await checkHome();
  await nav('settings');
  assert.deepEqual(await csv(cmd('export-all'), '账本流水'), [header, ...records]);
  await page.reload();
  await checkHome();
  await nav('settings');
  assert.deepEqual(await csv(cmd('export-all'), '账本流水'), [header, ...records]);
  console.log('PASS example isolation and full ledger CSV after reload');

  await page.setViewportSize({ width: 390, height: 844 });
  await nav('home');
  await checkHome();
  await layout('mobile home');
  await screenshot('mobile-home');
  await $('.mobile-add').click();
  await field('amountText').fill('1.23');
  await layout('mobile entry');
  await screenshot('mobile-entry');
  await $('#panel .sheet-head [data-cmd=close]').click();
  await nav('list');
  await layout('mobile list');
  assert.equal(await $('#results .ledger-row').count(), 5);
  await $('.filters [name=type]').selectOption('refund');
  assert.equal(await $('#results .ledger-row').count(), 1);
  await nav('accounts');
  await layout('mobile accounts');
  await checkAccounts();
  await nav('reports');
  await layout('mobile reports');
  await checkMonth();
  await screenshot('mobile-reports');
  await nav('settings');
  await layout('mobile settings');
  assert.equal(ctx.pages().length, 1);
  assert.deepEqual(errors, []);
  console.log('PASS 1440px and 390px navigation, mobile form cancellation, filters and layout');
}).catch(err => { console.error(err); process.exitCode = 1; });
