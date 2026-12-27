'use strict';

// Node.js 20+ (built-ins only). From this repository: node --test tests/core.test.cjs
// From a separate checkout: node path/to/core.test.cjs "path/to/repository"
// The fixture can also be imported without registering tests. Never reads live storage.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, webcrypto } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const LEGACY_BYTES = 33_220_090;
const LEGACY_SHA256 = '711ac784f94a8995cae9464460c38d4b7f08b98fbe8ee3fa7f3dc5c9ef27a7a3';

// Keep the schema-1 fixture independent of Book.blank(), Bills.parse(), time and RNG.
// Small IDs and synthetic data intentionally reproduce the original failure by byte size.
function makeLegacyBackup() {
  const at = '2026-02-02 10:00:00';
  const note = '例'.repeat(110);
  const accounts = [
    ['ali', '支付宝余额', 'alipay'], ['wx', '微信零钱', 'wechat'],
    ['card', '银行卡', 'bank'], ['stock', '证券账户', 'stock']
  ].map(([id, name, kind]) => ({ id, name, kind, opening: 0, start: '' }));
  const entries = Array.from({ length: 25_000 }, (_, i) => ({
    id: 'x' + i, at, order: 1_770_000_000_000 + i, category: '其他',
    type: 'expense', account: 'wx', amount: 5000, note, merchant: '虚构店',
    method: '零钱', channel: '微信支付', number: 'n' + i, status: '支付成功',
    profile: '本人', source: '微信支付', batch: 'batch'
  }));
  const batches = [{
    id: 'batch', label: '微信支付 · 本人', at,
    count: entries.length, added: entries.length, updated: 0, skipped: 0,
    undo: entries.map(after => ({ id: after.id, list: 'entries', before: null, after }))
  }];
  const book = {
    format: 1, epoch: 'default', accounts, entries, budgets: [], checks: [],
    batches, ignored: [], rules: [], reviews: []
  };
  return JSON.stringify({ name: '多账户记账本', schema: 1, created: at, book });
}

module.exports = { loadCore, makeLegacyBackup, LEGACY_BYTES, LEGACY_SHA256 };

function loadCore(root) {
  // Only the browser's two pure accounting modules are loaded. No DOM or app boot.
  const ctx = vm.createContext({ crypto: webcrypto, TextDecoder, TextEncoder, Blob });
  for (const name of ['ledger.js', 'bills.js']) {
    const filename = path.join(root, 'js', name);
    vm.runInContext(readFileSync(filename, 'utf8'), ctx, { filename });
  }
  return vm.runInContext('({ Book, Bills })', ctx);
}

function registerTests({ Book, Bills }) {
  const stamp = '2024-02-01 08:00:00';
  function row(id, type, amount, fields = {}) {
    return { id, type, account: 'card', at: stamp, amount, ...fields };
  }

  test('金额、异形小数、上限、北京时间与闰年', () => {
    assert.equal(Book.cents('￥1,234.56'), 123456);
    assert.equal(Book.cents('-.09'), -9);
    assert.equal(Book.cents('1。5'), 150);
    assert.equal(Book.cents(Book.decimal(9_999_999_999_999)), 9_999_999_999_999);
    for (const bad of ['', '1.009', '1e2', '1,23.00', '100000000000']) {
      assert.throws(() => Book.cents(bad), undefined, bad);
    }
    assert.equal(Book.time(Date.UTC(2024, 1, 28, 16)), '2024-02-29 00:00:00');
    assert.equal(Book.dayShift('2024-02-29', 1), '2024-03-01');
    assert.equal(Book.monthShift('2024-01', -1), '2023-12');
    assert.equal(Book.validDay('2023-02-29'), false);
  });

  test('200 组独立核算，共 12,000 笔，检查每组中途余额及最终收支', () => {
    // Seeded inputs, integer cents, and a cash-flow oracle independent of Book.*.
    let seed = 0x7204a981;
    function random(limit) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return Math.floor((seed / 4294967296) * limit);
    }
    const names = ['ali', 'wx', 'card', 'stock'];
    let count = 0;
    for (let trial = 0; trial < 200; trial++) {
      const b = Book.blank();
      const balances = { ali: 0, wx: 0, card: 0, stock: 0 };
      let opening = 0, income = 0, spent = 0, refund = 0, fees = 0, moved = 0, pnl = 0;
      for (const a of b.accounts) {
        const start = random(800000) + 20000;
        a.opening = balances[a.id] = start;
        opening += start;
      }
      const available = [];
      let midpoint;
      for (let i = 0; i < 60; i++) {
        const k = random(available.length ? 5 : 4);
        const account = names[random(names.length)];
        const amount = 1 + random(5000);
        const at = '2024-02-03 12:00:' + String(i).padStart(2, '0');
        const r = row('x' + i, ['income', 'expense', 'transfer', 'value', 'refund'][k],
          amount, { account, at, order: i });
        switch (r.type) {
          case 'income':
            r.category = '工资';
            income += amount;
            balances[account] += amount;
            break;
          case 'expense':
            r.category = '餐饮';
            spent += amount;
            balances[account] -= amount;
            available.push(r);
            break;
          case 'transfer':
            r.to = names[(names.indexOf(account) + 1 + random(3)) % 4];
            r.fee = random(15);
            fees += r.fee;
            moved += amount;
            balances[account] -= amount + r.fee;
            balances[r.to] += amount;
            break;
          case 'value':
            r.account = 'stock';
            pnl += amount - balances.stock;
            balances.stock = amount;
            break;
          case 'refund': {
            const e = available.pop();
            r.ref = e.id;
            r.amount = 1 + random(e.amount);
            refund += r.amount;
            balances[account] += r.amount;
            break;
          }
        }
        b.entries.push(r);
        if (i === 29) midpoint = { at, balances: { ...balances } };
        count++;
      }
      b.entries.reverse(); // chronology must not depend on CSV row order
      Book.validate(b);
      assert.deepEqual({ ...Book.calc(b, midpoint.at).balances }, midpoint.balances, 'mid ' + trial);
      const result = Book.calc(b);
      const s = Book.summary(result.rows);
      assert.deepEqual({ ...result.balances }, balances, 'closing ' + trial);
      assert.equal(result.total, opening + income - spent + refund - fees + pnl, 'total ' + trial);
      assert.deepEqual([s.income, s.expense, s.refund, s.transfer, s.fee, s.net, s.profit, s.surplus],
        [income, spent + fees, refund, moved, fees, spent + fees - refund, pnl,
          income - spent + refund - fees], 'summary ' + trial);
    }
    assert.equal(count, 12000);
  });

  test('起算时间与同秒排序，跨账户转账仅手续费计支出', () => {
    const b = Book.blank();
    const card = b.accounts.find(a => a.id === 'card');
    Object.assign(card, { start: stamp, opening: 20000 });
    const transfer = row('m', 'transfer', 10000, { to: 'stock', fee: 80, order: 1 });
    const value = row('v', 'value', 10200, { account: 'stock', order: 2 });
    b.entries.push(value, transfer);
    Book.validate(b);
    assert.equal(Book.calc(b, '2024-02-01 07:59:59').total, 0);
    const sum = Book.calc(b);
    assert.deepEqual([sum.balances.card, sum.balances.stock, sum.total], [9920, 10200, 20120]);
    assert.equal(sum.lastValue.stock.delta, 200);
    assert.deepEqual(Object.fromEntries(Book.summary(sum.rows).cats), { 手续费: 80 });
    for (const fields of [{ to: 'card' }, { fee: -1 }, { at: '2024-01-30 00:00:00' }]) {
      assert.throws(() => Book.validate({ ...b, entries: [{ ...transfer, ...fields }] }));
    }
    assert.throws(() => Book.validate({ ...b, entries: [{ ...value, account: 'wx' }] }));
  });

  test('月末估值和净转入分离，缺上月末估值时单列跨期差额', () => {
    const b = Book.blank();
    const asset = b.accounts.find(a => a.id === 'stock');
    const mark = (id, day, amount) => row(id, 'value', amount, {
      at: day + ' 23:59:59', account: asset.id
    });
    b.entries = [
      mark('a', '2024-01-31', 10000), row('t', 'transfer', 4000, { to: 'stock' }),
      mark('b', '2024-02-08', 14500), mark('c', '2024-02-29', 14300)
    ];
    const estimate = () => Book.estimate(b, Book.calc(Book.validate(b)).rows, '2024-02', '2024-03-01');
    const full = estimate();
    assert.deepEqual([full.profit, full.across, full.gaps.length, full.stale.length], [300, 0, 0, 0]);
    b.entries[0].at = '2024-01-30 23:59:59';
    const gap = estimate();
    assert.deepEqual([gap.profit, gap.across, ...gap.gaps], [-200, 500, asset.name]);
    b.entries.pop();
    assert.deepEqual([...estimate().stale], [asset.name]);
  });

  test('闰月预算继承、当日退款、最后一天与超支', () => {
    const b = Book.blank();
    b.budgets = [{ id: '2024-01', amount: 29000 }, { id: '2024-03', amount: 90000 }];
    b.entries = [
      row('a', 'expense', 27000, { category: '日用' }),
      row('b', 'expense', 600, { category: '日用', at: '2024-02-28 09:00:00' }),
      row('r', 'refund', 200, { ref: 'a', at: '2024-02-28 10:00:00' })
    ];
    const budget = date => Book.budget(b, Book.calc(Book.validate(b)).rows, '2024-02', date);
    const today = budget('2024-02-28');
    assert.deepEqual([today.from, today.left, today.now, today.after, today.quota, today.remaining, today.per],
      ['2024-01', 1600, 400, 1, 1000, 600, 1600]);
    const end = budget('2024-02-29');
    assert.deepEqual([end.after, end.remaining, end.per], [0, 1600, null]);
    b.budgets.push({ id: '2024-02', amount: 26600 });
    const over = budget('2024-02-28');
    assert.deepEqual([over.left, over.quota, over.remaining, over.per], [-800, 0, -400, 0]);
  });

  test('累计退款至原消费可通过，超出 1 分、无原消费及早于原消费均拒绝', () => {
    const b = Book.blank();
    const expense = row('x', 'expense', 5000, { category: '学习' });
    const first = row('r1', 'refund', 1000, { ref: 'x', at: '2024-02-02 12:00:00' });
    const second = row('r2', 'refund', 1000, { ref: 'x', at: '2024-02-03 12:00:00' });
    b.entries = [expense, first, second];
    const result = Book.calc(Book.validate(b));
    assert.equal(result.paidBack.x, 2000);
    assert.equal(result.total, -3000);
    assert.deepEqual(Object.fromEntries(Book.summary(result.rows).cats), { 学习: 3000 });
    b.entries.push(row('r3', 'refund', 3000, { ref: 'x', at: '2024-02-04 12:00:00' }));
    assert.equal(Book.calc(Book.validate(b)).total, 0);
    for (const bad of [{ amount: 3001 }, { ref: 'missing' }, { at: '2024-01-30 10:00:00' }]) {
      const trial = structuredClone(b);
      Object.assign(trial.entries[3], bad);
      assert.throws(() => Book.validate(trial));
    }
  });

  test('转账改动只撤销双方自该时刻起的对账，以及对应日期核对', () => {
    const b = Book.blank();
    const check = (id, account, at) => ({ id, account, at, amount: 123 });
    b.checks = [
      check('old', 'wx', '2024-02-01 07:59:59'), check('from', 'card', stamp),
      check('to', 'wx', '2024-02-02 08:00:00'), check('other', 'ali', stamp)
    ];
    b.reviews = [{ id: '2024-02-01' }, { id: '2024-02-02' }];
    Book.validate(b);
    Book.uncheck(b, [row('t', 'transfer', 100, { to: 'wx' })]);
    assert.deepEqual(Array.from(b.checks, x => x.id), ['old', 'other']);
    assert.deepEqual(Array.from(b.reviews, x => x.id), ['2024-02-02']);
    Book.uncheck(b, [], ['wx']);
    assert.deepEqual(Array.from(b.checks, x => x.id), ['other']);
  });

  const header = '交易时间,交易类型,收/支,金额(元),交易单号,当前状态,支付方式,备注';
  const payment = '2024-02-01 09:30:00,商户消费,支出,8.01,TEST01,支付成功,零钱,"虚构,文具""套装""\n第二行"';
  function csvFile(csv) {
    const bytes = Buffer.from(csv, 'utf8');
    return {
      name: '虚构样本.csv', size: bytes.length,
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)
    };
  }

  test('微信 CSV 自动识别、引号与换行、同文件重复导入、金额变更和账号隔离', async () => {
    const b = Book.blank();
    const file = csvFile(['\uFEFF微信支付账单', header, payment, ''].join('\r\n'));
    const read = (f, account = '本人') => Bills.read(f, '', account, b);
    const first = await read(file);
    assert.equal(first.errors.length, 0);
    assert.equal(first.items.length, 1);
    const { e, action } = first.items[0];
    assert.deepEqual([first.source, e.account, e.amount, e.note, action],
      ['微信支付', 'wx', 801, '虚构,文具"套装"\n第二行', 'add']);
    b.entries.push(e);
    assert.equal(Book.calc(Book.validate(b)).total, -801);
    const repeat = await read(file);
    assert.equal(repeat.skipped, 1);
    assert.equal(repeat.items.length, 0);
    const changed = await read(csvFile(header + '\n' + payment.replace('8.01', '9.01')));
    assert.equal(changed.items[0].action, 'check');
    const other = await read(file, '备用账号');
    assert.equal(other.skipped, 0);
    assert.equal(other.items.length, 1);
    assert.notEqual(Book.external(e), Book.external(other.items[0].e));
  });

  test('支付宝 TSV 的余额映射、千分位、失败订单、非法时间和缺列', async () => {
    const file = csvFile([
      '支付宝交易明细',
      '交易时间\t收/支\t金额(元)\t交易订单号\t交易状态\t收/付款方式',
      '2024-02-29 09:30:00\t收入\t1,234.56\tA1\t交易成功\t账户余额',
      '2024-02-29 09:31:00\t支出\t10.00\tA2\t交易失败\t账户余额',
      '2024-02-30 09:32:00\t支出\t10.00\tA3\t交易成功\t账户余额'
    ].join('\n'));
    file.name = '支付宝.tsv';
    const parsed = await Bills.read(file, '', '本人', Book.blank());
    assert.equal(parsed.source, '支付宝');
    assert.equal(parsed.errors.length, 2);
    assert.equal(parsed.items.length, 1);
    const e = parsed.items[0].e;
    assert.deepEqual([e.type, e.amount, e.account], ['income', 123456, 'ali']);
    assert.throws(() => Bills.csv('名字,备注\nx,"缺少闭合'));
    await assert.rejects(Bills.read(csvFile('交易时间,金额\n2024-03-01,10'), '', '本人', Book.blank()));
  });

  test('批次撤销恢复原流水和规则，清除新增项与相应对账，保留无关记录', () => {
    const b = Book.blank();
    const original = row('old', 'expense', 2300, { category: '日用', note: '保留原备注' });
    const changed = { ...original, amount: 2500, batch: 'batch1' };
    const fresh = row('new', 'income', 1200, {
      category: '其他收入', account: 'wx', batch: 'batch1'
    });
    const untouched = row('keep', 'income', 100, { category: '工资', account: 'ali' });
    const former = {
      id: 'rule', key: JSON.stringify(['微信支付', '本人', '模拟方式']), account: 'wx'
    };
    const current = { ...former, account: 'card' };
    const ignored = { id: 'hidden', key: 'historical-key' };
    b.entries = [changed, fresh, untouched];
    b.rules = [current];
    b.ignored = [ignored];
    b.checks = ['wx', 'card', 'ali'].map(account => ({ id: account, account, amount: 0, at: stamp }));
    b.reviews = [{ id: '2024-02-01' }];
    const op = (list, before, after) => ({ list, before, after: structuredClone(after), id: after.id });
    b.batches = [{
      id: 'batch1', at: stamp, label: '模拟导入', count: 2, added: 1, updated: 1, skipped: 0,
      undo: [
        op('entries', original, changed), op('entries', null, fresh),
        op('rules', former, current), op('ignored', null, ignored)
      ]
    }];
    Book.validate(b);
    // As in app.js, use a disposable copy for the conflict probe; do not commit it.
    const edited = structuredClone(b);
    edited.entries[0].note = '导入之后的人工修改';
    const probe = structuredClone(edited);
    assert.equal(Book.rollback(probe, probe.batches[0]), 1);
    assert.equal(edited.entries[0].note, '导入之后的人工修改');
    assert.equal(Book.rollback(b, b.batches[0]), 0);
    assert.deepEqual(Array.from(b.entries), [original, untouched]);
    assert.deepEqual(Array.from(b.rules), [former]);
    assert.deepEqual(Array.from(b.checks, c => c.id), ['ali']);
    assert.deepEqual([b.batches.length, b.ignored.length, b.reviews.length], [0, 0, 0]);
    assert.equal(Book.calc(Book.validate(b)).total, -2200);
  });

  test('旧格式大备份字节数与独立摘要稳定，25,000 笔流水和撤销副本一致', () => {
    const json = makeLegacyBackup();
    assert.equal(Buffer.byteLength(json, 'utf8'), LEGACY_BYTES);
    assert.equal(createHash('sha256').update(json, 'utf8').digest('hex'), LEGACY_SHA256);
    const { schema, book } = JSON.parse(json);
    assert.deepEqual([schema, book.format, book.entries.length, book.batches[0].undo.length],
      [1, 1, 25000, 25000]);
    for (let i = 0; i < book.entries.length; i++) {
      const entry = book.entries[i];
      const op = book.batches[0].undo[i];
      assert.equal(op.id, entry.id);
      assert.deepEqual(op.after, entry);
    }
    const result = Book.calc(Book.validate(book));
    assert.equal(result.total, -125000000);
    assert.equal(result.balances.wx, -125000000);
    assert.equal(Book.summary(result.rows).net, 125000000);
  });
}

if (require.main === module) {
  const root = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
  registerTests(loadCore(root));
}
