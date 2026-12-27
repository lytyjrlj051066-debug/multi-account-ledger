'use strict';

// node tests/<suite>.test.cjs <folder containing index.html or standalone HTML file> <isolated output folder>
// Uses an existing Playwright and Chromium browser. No browser profile is reused.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');

function browserPath() {
  const paths = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']]
    .filter(Boolean).flatMap(root => [
      path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
    ]);
  const installed = process.env.LEDGER_BROWSER || paths.find(p => fs.existsSync(p));
  assert.ok(installed && fs.existsSync(installed), 'Set LEDGER_BROWSER to an installed Chromium browser executable');
  return installed;
}

function inside(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep);
}

async function run(suite) {
  const [, , repo, out] = process.argv;
  assert.ok(repo && out, 'Provide the ledger folder or HTML file and an output folder');
  const entry = fs.realpathSync(repo);
  const single = fs.statSync(entry).isFile();
  const root = single ? path.dirname(entry) : entry;
  const url = pathToFileURL(single ? entry : path.join(root, 'index.html')).href;
  assert.ok(fs.statSync(fileURLToPath(url)).isFile());
  fs.mkdirSync(out, { recursive: true });
  const output = fs.realpathSync(out);
  assert.notEqual(output, root, 'Use a dedicated output folder');
  // Set temp paths before Playwright creates its ephemeral profile, artifacts or downloads.
  const tmp = fs.mkdtempSync(path.join(output, 'tmp-'));
  Object.assign(process.env, { TMP: tmp, TEMP: tmp, TMPDIR: tmp });
  const { chromium } = require(require.resolve('playwright', {
    paths: [__dirname, path.resolve(path.dirname(process.execPath), '..')]
  }));
  const executablePath = browserPath();
  const browser = await chromium.launch({
    headless: true, executablePath, downloadsPath: tmp,
    args: [
      '--disable-background-networking', '--disable-sync', '--disable-component-update',
      '--disable-breakpad', '--disable-crash-reporter', '--disable-extensions',
      '--no-first-run', '--no-default-browser-check', '--host-resolver-rules=MAP * ~NOTFOUND'
    ]
  });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Shanghai',
      locale: 'zh-CN', reducedMotion: 'reduce', offline: true,
      serviceWorkers: 'block', acceptDownloads: true
    });
    const errors = [];
    await ctx.route('**/*', route => {
      const resource = new URL(route.request().url());
      if (['data:', 'blob:', 'about:'].includes(resource.protocol)) return route.continue();
      if (resource.protocol === 'file:' && !resource.hostname &&
          (single ? fileURLToPath(resource) === entry : inside(root, fileURLToPath(resource)))) return route.continue();
      errors.push('Blocked unexpected resource ' + resource.protocol);
      return route.abort();
    });
    const page = await ctx.newPage();
    let expectedPage=false;
    ctx.on('page', () => { if (!expectedPage) errors.push('An unexpected page opened'); });
    const secondTab=async()=>{
      expectedPage=true;
      try {
        const other=await ctx.newPage();
        other.on('pageerror',e=>errors.push(e.message));
        await other.clock.setFixedTime(new Date('2026-06-20T11:00:00Z'));
        await other.goto(url);
        await other.locator('#main').waitFor();
        return other;
      } finally { expectedPage=false; }
    };
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.setDefaultTimeout(6000);
    // The example ledger uses a fixed set of sample days. Keep the real test month stable.
    await page.clock.setFixedTime(new Date('2026-06-20T11:00:00Z'));
    const $ = selector => page.locator(selector);
    const cmd = (name, key) => $('[data-cmd="' + name + '"]' +
      (key === undefined ? '' : '[data-key="' + key + '"]') + ':visible');
    const nav = key => cmd('nav', key).first().click();
    const field = name => $('#sheet [name="' + name + '"]');
    const submit = () => $('#sheet [type=submit]').click();
    const save = async () => {
      await submit();
      await $('#panel').waitFor({ state: 'hidden' });
    };
    const expectText = async (selector, expected) => {
      const actual = (await $(selector).textContent()).replace(/\s/g, '');
      assert.equal(actual, expected, selector);
    };
    const screenshot = async name => {
      if (name !== 'failure') await $('#toast.visible').waitFor({ state: 'hidden' });
      await page.screenshot({ path: path.join(output, name + '.png'), animations: 'disabled' });
    };
    const layout = async label => {
      const { width, scroll } = await page.evaluate(() => ({
        width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth
      }));
      assert.ok(scroll <= width + 1, label + ' overflows by ' + (scroll - width) + 'px');
      const mobile = width <= 390;
      assert.equal(await $('.mobile-nav').isVisible(), mobile, label + ' mobile navigation');
      assert.equal(await $('.wide-nav').isVisible(), !mobile, label + ' desktop navigation');
    };
    try {
      await page.goto(url);
      await expectText('.hero-amount', '¥0.00');
      console.log(path.basename(executablePath), browser.version(), 'Ledger', await $('meta[name=version]').getAttribute('content'));
      await suite({ page, ctx, $, cmd, nav, field, submit, save, expectText, screenshot, layout, secondTab, output, errors });
      assert.equal(ctx.pages().length, 1);
      assert.deepEqual(errors, []);
    } catch (err) {
      await screenshot('failure').catch(() => {});
      console.error('Visible errors:', await $('#panel .error:visible, #ask:visible, #toast.visible').allTextContents(), errors);
      throw err;
    } finally {
      await ctx.close();
    }
  } finally {
    await browser.close();
    if (fs.existsSync(tmp) && !fs.readdirSync(tmp).length) fs.rmdirSync(tmp);
  }
}

module.exports = run;
