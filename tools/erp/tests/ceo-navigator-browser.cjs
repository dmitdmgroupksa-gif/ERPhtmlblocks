// CEO Navigator browser check (synthetic data only). Run from repository root: node tools/erp/tests/ceo-navigator-browser.cjs
const path = require('path'), fs = require('fs'), assert = require('assert/strict');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('../node_modules/playwright')); }
const base = path.resolve(__dirname, '../../../01. Leadership & Corporate/CEO Navigator') + '/';
const SHOTS = process.env.NV_SHOTS || path.resolve(__dirname, '../../../.local/qa/ceo-navigator');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const SRC = { html: fs.readFileSync(base + 'dashboard.html', 'utf8'), css: fs.readFileSync(base + 'dashboard.css', 'utf8'), js: fs.readFileSync(base + 'dashboard.js', 'utf8') };
const W = (name, parent, extra) => Object.assign({ name, title: name, parent_page: parent || '', public: 1, is_hidden: 0 }, extra || {});
const WS = [W('Leadership & Corporate'), W('CEO Command Centre v2', 'Leadership & Corporate'), W('CEO Navigator', 'Leadership & Corporate'), W('DMCC Dashboard', 'Leadership & Corporate'),
  W('Sales & CRM'), W('My Sales', 'Sales & CRM'), W('Lead Management', 'Sales & CRM'), W('Finance & Credit Control'), W('Treasury Dashboard', 'Finance & Credit Control'), W('SOA Manager', 'Finance & Credit Control'),
  W('Operations & Logistics'), W('Fleet Dashboard', 'Operations & Logistics'), W('Company DMG', 'CEO Navigator'), W('Lead Management BACKUP 2026-11-02'), W('Hidden One', '', { is_hidden: 1 }),
  W('Accounting'), W('Accounts', 'Accounting'), W('Stock')];
const CARDS = { asof: '2026-11-17', cards: [
  { key: 'dmg', state: 'complete', sales_ytd: 75000000, sales_mtd: 6300000, receivables: 8900000, overdue: 6600000, employees: 129, signals: 23, last_activity: '2026-11-17' },
  { key: 'bss', state: 'complete', sales_ytd: 1400000, sales_mtd: 500000, receivables: 776000, overdue: 776000, employees: 0, signals: 0, last_activity: '2026-11-15' },
  { key: 'aadrec', state: 'complete', sales_ytd: 0, sales_mtd: 0, receivables: 0, overdue: 0, employees: 0, signals: 0, last_activity: '2025-12-31' },
  { key: 'dmcc', state: 'complete', sales_ytd: 0, sales_mtd: 0, receivables: 0, overdue: 0, employees: 0, signals: 0, last_activity: '' },
  { key: 'qdcc', state: 'unavailable', message: 'x' }] };
const SIG = { signals: [{ department: 'finance', status: 'Open' }, { department: 'finance', status: 'Seen' }, { department: 'sales', status: 'Dismissed' }, { department: 'operations', status: 'Open' }] };
(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch({ executablePath: fs.existsSync(EDGE) ? EDGE : undefined, headless: true });
  let passed = 0; const ok = m => { passed++; console.log('  ✓ ' + m); };
  async function open(viewport, opts = {}) {
    const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce' }); const page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/files/ceo-logo-*.png', r => r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') }));
    await page.route('**/api/method/ceo_company_360', r => opts.cardsFail ? r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ exc_type: 'PermissionError', _server_messages: JSON.stringify([JSON.stringify({ message: 'Not permitted' })]) }) }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: CARDS }) }));
    await page.route('**/api/method/ceo_signals', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: SIG }) }));
    await page.route('http://nv.test/app/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html data-theme="' + (opts.dark ? 'dark' : 'light') + '"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:10px;background:#f3f4f6"><div id="t"></div></body></html>' }));
    await page.goto('http://nv.test/app/ceo-navigator');
    await page.evaluate(({ html, css, ws }) => { localStorage.clear(); const sh = document.querySelector('#t').attachShadow({ mode: 'open' }); sh.innerHTML = '<style>' + css + '</style>' + html; window.root_element = sh;
      window.frappe = { csrf_token: 't', boot: { allowed_workspaces: ws }, router: { slug: n => n.toLowerCase().replace(/ /g, '-') } }; }, { html: SRC.html, css: SRC.css, ws: WS });
    await page.addScriptTag({ content: SRC.js }); await page.waitForTimeout(400);
    const $ = s => page.locator('#t').locator(s);
    return { ctx, page, errors, $, noOverflow: () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1) };
  }
  const shot = (p, n) => p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: true });
  const a = await open({ width: 1440, height: 1000 });
  let tx = await a.$('.nv-group').innerText();
  assert.match(tx, /Group companies[\s\S]*DMG\s*98.2%[\s\S]*AlDam AlAfdal\s*1.8%/); ok('share of group sales: DMG 98.2%, AlDam AlAfdal 1.8%');
  assert.deepEqual(await a.$('a.nv-row b').allInnerTexts().then(x => x.filter(t => !/%$/.test(t))), ['DMG', 'AlDam AlAfdal', 'Qimmah']);
  const dmg = await a.$('a.nv-row').first().innerText(); assert.match(dmg, /75M[\s\S]*6.3M[\s\S]*8.9M[\s\S]*74%[\s\S]*23 signals/); assert.match(dmg, /129 employees/);
  assert.match(await a.$('a.nv-row').nth(2).innerText(), /Figures unavailable/); assert.match(await a.$('.nv-row-t').innerText(), /Group total[\s\S]*76.4M[\s\S]*6.8M[\s\S]*9.68M/);
  ok('ledger: companies with sales (DMG first), overdue as % of receivables, failed company flagged, group total');
  assert.match(await a.$('.nv-quiet').innerText(), /No sales in the ERP this year[\s\S]*Asas Al Daam[\s\S]*Last entry Dec 2025[\s\S]*DMCC[\s\S]*Runs on its own system/);
  const hrefs = await a.$('a.nv-row, a.nv-qco').evaluateAll(x => x.map(e => e.getAttribute('href')).sort());
  assert.deepEqual(hrefs, ['/app/company-aldam-alafdal', '/app/company-asas-al-daam', '/app/company-dmcc', '/app/company-dmg', '/app/company-qimmah']); ok('quiet companies folded into one line; all five open their Company 360 workspace');
  assert.equal(await a.page.evaluate(() => [...root_element.querySelectorAll('.nv-h, .nv-sec-h h3')].some(e => getComputedStyle(e).textTransform === 'uppercase')), false); ok('section headings in sentence case');
  assert.deepEqual(await a.$('.nv-dept > header').allInnerTexts().then(x => x.map(s => s.split('\n')[0]).filter(Boolean)), ['Leadership & Corporate', 'Sales & CRM', 'Finance & Credit Control', 'Operations & Logistics']);
  tx = await a.$('.nv-depts').last().innerText(); assert.doesNotMatch(await a.$('#ceo-navigator').innerText(), /BACKUP|Hidden One|Company DMG\n/); ok('departments in CEO order; backups, hidden and company workspaces left out');
  assert.match(await a.$('.nv-dept').filter({ hasText: 'Finance & Credit Control' }).innerText(), /2 signals/); assert.match(await a.$('.nv-dept').filter({ hasText: 'Operations' }).innerText(), /1 signal\n/); assert.doesNotMatch(await a.$('.nv-dept').filter({ hasText: 'Sales & CRM' }).innerText(), /signals/); ok('open signal badges per department (dismissed ignored)');
  assert.ok((await a.$('.nv-q').allInnerTexts()).join('|').includes('Signals')); assert.equal(await a.$('.nv-q').filter({ hasText: 'Signals' }).getAttribute('href'), '/app/ceo-command-centre-v2?tab=signals'); ok('quick links deep-link into the Command Centre tabs');
  assert.match(await a.$('.nv-more summary').innerText(), /Other ERP areas \(2\)/); ok('older ERP areas collapsed (Accounting, Stock)');
  await a.$('[data-fav="Treasury Dashboard"]').click(); assert.match(await a.$('.nv-dept').first().innerText(), /Favourites[\s\S]*Treasury Dashboard/); ok('favourite pinned to the top');
  await a.$('[data-q]').fill('lead'); await a.page.waitForTimeout(100); assert.equal(await a.$('.nv-co').count(), 0); assert.deepEqual(await a.$('.nv-item a').allInnerTexts(), ['Lead Management']); assert.ok(await a.$('mark').count());
  assert.equal(await a.page.evaluate(() => root_element.activeElement && root_element.activeElement.matches('[data-q]')), true); ok('search filters dashboards, highlights the match and keeps focus');
  await a.$('[data-q]').fill(''); assert.ok(await a.noOverflow()); await shot(a.page, 'navigator-1440'); assert.deepEqual(a.errors, []); await a.ctx.close();
  for (const dark of [false, true]) { const m = await open({ width: 390, height: 844 }, { dark, cardsFail: dark }); assert.ok(await m.noOverflow()); if (dark) assert.match(await m.$('.nv-group').innerText(), /could not be loaded: Not permitted/); await shot(m.page, 'navigator-390' + (dark ? '-dark' : '')); assert.deepEqual(m.errors, []); await m.ctx.close(); }
  ok('390px light and dark, no overflow; refused figures leave the navigation usable');
  await browser.close(); console.log('\nCEO Navigator: ' + passed + ' checks passed · screenshots in ' + SHOTS);
})().catch(e => { console.error(e); process.exit(1); });
