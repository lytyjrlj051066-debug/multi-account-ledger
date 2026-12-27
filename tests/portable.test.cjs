'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const run = require('./browser.cjs');

const html = fs.readFileSync(process.argv[2], 'utf8');
const scripts = Array.from(html.matchAll(/<script>(.*?)<\/script>/gs), m => m[1]);
assert.equal(scripts.length, 4);
for (const script of scripts) {
  const hash = createHash('sha256').update(script).digest('base64');
  assert.ok(html.includes("'sha256-" + hash + "'"));
}
assert.ok(html.includes("connect-src 'none'") && html.includes('MIT License'));
assert.ok(!html.includes('multi-account-ledger-web-v1:') && !html.includes('<script src='));

run(async ({ page, $, cmd, nav, field, save, expectText, layout }) => {
  const ns = 'daily-ledger-portable-1';
  const reload = async () => {
    await page.reload();
    await $('.hero-amount').waitFor();
  };
  const original = await page.evaluate(async name => {
    const doc = Book.blank();
    doc.entries.push({id: 'test-entry', type: 'expense', account: 'card',
      at: '2026-06-20 08:01:00', amount: 525, category: '餐饮', note: '虚构的早餐'});
    Book.validate(doc);
    const seed = {doc, base: Book.blank(), rev: 0, stamp: 7, pending: 0, seen: 0};
    await new Promise((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('books', 'readwrite');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
        tx.objectStore('books').put(seed, 'book');
      };
    });
    localStorage.setItem(name + 'last', 'card');
    return seed;
  }, ns);
  await reload();
  await expectText('.hero-amount', '¥5.25');
  assert.deepEqual(await page.evaluate(() => Store.doc), original.doc);
  await cmd('entry').first().click();
  assert.equal(await field('account').inputValue(), 'card');
  await field('amountText').fill('4.75');
  await field('time').fill('14:30');
  await save();
  await reload();
  await expectText('.hero-amount', '¥10.00');
  const saved = await page.evaluate(name => new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const r = db.transaction('books', 'readonly').objectStore('books').get('book');
      r.onsuccess = () => { db.close(); resolve(r.result); };
      r.onerror = () => { db.close(); reject(r.error); };
    };
  }), ns);
  assert.equal(saved.stamp, 8);
  for (const field of ['base', 'rev', 'pending', 'seen']) assert.deepEqual(saved[field], original[field]);
  assert.deepEqual(saved.doc.entries[0], original.doc.entries[0]);
  assert.deepEqual(await page.evaluate(async () => (await indexedDB.databases()).map(d => d.name)), [ns]);
  await nav('settings');
  const [download] = await Promise.all([page.waitForEvent('download'), $('#main [data-cmd=backup]').first().click()]);
  const data = [];
  for await (const chunk of await download.createReadStream()) data.push(chunk);
  const exported = JSON.parse(Buffer.concat(data).toString('utf8').replace(/^\uFEFF/, ''));
  assert.deepEqual(exported.book, saved.doc);
  await page.setViewportSize({ width: 390, height: 844 });
  await layout('portable settings');
  console.log('PASS offline HTML, CSP, legacy data, account, append, reload, JSON export and mobile layout');
}).catch(err => { console.error(err); process.exitCode = 1; });
