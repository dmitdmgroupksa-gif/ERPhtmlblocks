// CEO Navigator browser check (synthetic data only). Run from repository root: node tools/erp/tests/ceo-navigator-browser.cjs
const path = require('path'), fs = require('fs'), assert = require('assert/strict');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('../node_modules/playwright')); }
const base = path.resolve(__dirname, '../../../01. Leadership & Corporate/CEO Navigator') + '/';
const SHOTS = process.env.NV_SHOTS || path.resolve(__dirname, '../../../.local/qa/ceo-navigator');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const SRC = { html: fs.readFileSync(base + 'dashboard.html', 'utf8'), css: fs.readFileSync(base + 'dashboard.css', 'utf8'), js: fs.readFileSync(base + 'dashboard.js', 'utf8') };
const W = (name, parent, extra) => Object.assign({ name, title: name, parent_page: parent || '', public: 1, is_hidden: 0 }, extra || {});
const WS = [W('Air Tickets'), W('Leadership & Corporate'), W('CEO Command Centre', 'Leadership & Corporate'), W('CEO Navigator', 'Leadership & Corporate'), W('DMCC Dashboard', 'Leadership & Corporate'),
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
    await page.evaluate(({ html, css, ws, roles }) => { localStorage.clear(); const sh = document.querySelector('#t').attachShadow({ mode: 'open' }); sh.innerHTML = '<style>' + css + '</style>' + html; window.root_element = sh;
      window.frappe = { csrf_token: 't', user_roles: roles, boot: { allowed_workspaces: ws }, router: { slug: n => n.toLowerCase().replace(/ /g, '-') } }; }, { html: SRC.html, css: SRC.css, ws: opts.ws || WS, roles: opts.roles || [] });
    await page.addScriptTag({ content: SRC.js }); await page.waitForTimeout(400);
    const $ = s => page.locator('#t').locator(s);
    return { ctx, page, errors, $, noOverflow: () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1) };
  }
  const shot = (p, n) => p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: true });
  const a = await open({ width: 1440, height: 1000 });
  assert.equal(await a.$('.nv-co').count(), 5); let tx = await a.$('.nv-cos').innerText();
  assert.match(tx, /DMG[\s\S]*SAR 75M[\s\S]*SAR 6.3M[\s\S]*SAR 8.9M[\s\S]*129 employees[\s\S]*23 signals/); assert.match(tx, /Qimmah[\s\S]*Figures unavailable/);
  assert.deepEqual(await a.$('.nv-co').evaluateAll(x => x.map(e => e.getAttribute('href'))), ['/app/company-dmg', '/app/company-aldam-alafdal', '/app/company-asas-al-daam', '/app/company-dmcc', '/app/company-qimmah']); ok('5 company cards with figures, each opening its Company 360 workspace');
  assert.deepEqual(await a.$('.nv-dept > header').allInnerTexts().then(x => x.map(s => s.split('\n')[0]).filter(Boolean)), ['Leadership & Corporate', 'Sales & CRM', 'Finance & Credit Control', 'Operations & Logistics']);
  tx = await a.$('.nv-depts').last().innerText(); assert.doesNotMatch(await a.$('#ceo-navigator').innerText(), /BACKUP|Hidden One|Company DMG\n/); ok('departments in CEO order; backups, hidden and company workspaces left out');
  assert.match(await a.$('.nv-dept').filter({ hasText: 'Finance & Credit Control' }).innerText(), /2 signals/); assert.match(await a.$('.nv-dept').filter({ hasText: 'Operations' }).innerText(), /1 signal\n/); assert.doesNotMatch(await a.$('.nv-dept').filter({ hasText: 'Sales & CRM' }).innerText(), /signals/); ok('open signal badges per department (dismissed ignored)');
  assert.ok((await a.$('.nv-q').allInnerTexts()).join('|').includes('Signals')); assert.equal(await a.$('.nv-q').filter({ hasText: 'Signals' }).getAttribute('href'), '/app/ceo-command-centre?tab=signals'); ok('quick links deep-link into the Command Centre tabs');
  assert.equal(await a.$('.nv-q').filter({ hasText: 'Air Tickets' }).getAttribute('href'), '/app/air-tickets'); ok('quick link to Air Tickets');
  {
    /* info@'s sidebar hides the department folders and Air Tickets (blocked module): departments still list their dashboards, Air Tickets stays a quick link for the CEO role */
    const hidden = ['Air Tickets', 'Sales & CRM', 'Finance & Credit Control', 'Operations & Logistics'];
    const ceo = await open({ width: 1440, height: 1000 }, { ws: WS.filter(w => !hidden.includes(w.name)), roles: ['CEO'] });
    assert.equal(await ceo.$('.nv-q').filter({ hasText: 'Air Tickets' }).getAttribute('href'), '/app/air-tickets');
    assert.deepEqual(await ceo.$('.nv-dept > header').allInnerTexts().then(x => x.map(s => s.split('\n')[0]).filter(Boolean)), ['Leadership & Corporate', 'Sales & CRM', 'Finance & Credit Control', 'Operations & Logistics']);
    assert.equal(await ceo.$('.nv-item a[href="/app/treasury-dashboard"]').count(), 1); assert.deepEqual(ceo.errors, []); await ceo.ctx.close();
    const other = await open({ width: 1440, height: 1000 }, { ws: WS.filter(w => w.name !== 'Air Tickets'), roles: ['System Manager'] });
    assert.equal(await other.$('.nv-q').filter({ hasText: 'Air Tickets' }).count(), 0); await other.ctx.close();
    ok('CEO with the folders hidden: departments and their dashboards still listed; Air Tickets quick link kept for the CEO role only');
  }

  assert.match(await a.$('.nv-more summary').innerText(), /Other ERP areas \(3\)/); ok('older ERP areas collapsed (Accounting, Stock, Air Tickets)');
  await a.$('[data-fav="Treasury Dashboard"]').click(); assert.match(await a.$('.nv-dept').first().innerText(), /Favourites[\s\S]*Treasury Dashboard/); ok('favourite pinned to the top');
  assert.equal(await a.page.evaluate(() => { const q = root_element.querySelector('.nv-quick'), r = root_element.querySelector('#ceo-navigator'); return Math.abs(q.getBoundingClientRect().width - (r.getBoundingClientRect().width - 24)) < 2; }), true); ok('quick links span the full dashboard width');
  await a.page.evaluate(() => { window.__leak = 0; document.addEventListener('keydown', () => { window.__leak++; }); });
  await a.$('[data-q]').focus(); await a.page.keyboard.type('flee'); assert.equal(await a.page.evaluate(() => window.__leak), 0); ok('keys typed in search never reach the ERP page (its search bar stays untouched)');
  await a.$('[data-q]').fill('lead'); await a.page.waitForTimeout(100); assert.equal(await a.$('.nv-co').count(), 0); assert.deepEqual(await a.$('.nv-item a').allInnerTexts(), ['Lead Management']); assert.ok(await a.$('mark').count());
  assert.equal(await a.page.evaluate(() => root_element.activeElement && root_element.activeElement.matches('[data-q]')), true); ok('search filters dashboards, highlights the match and keeps focus');
  await a.$('[data-q]').fill(''); assert.ok(await a.noOverflow()); await shot(a.page, 'navigator-1440'); assert.deepEqual(a.errors, []); await a.ctx.close();
  for (const dark of [false, true]) { const m = await open({ width: 390, height: 844 }, { dark, cardsFail: dark }); assert.ok(await m.noOverflow()); if (dark) assert.match(await m.$('.nv-cos').innerText(), /Figures unavailable: Not permitted/); await shot(m.page, 'navigator-390' + (dark ? '-dark' : '')); assert.deepEqual(m.errors, []); await m.ctx.close(); }
  ok('390px light and dark, no overflow; refused figures leave the navigation usable');
  await browser.close(); console.log('\nCEO Navigator: ' + passed + ' checks passed · screenshots in ' + SHOTS);
})().catch(e => { console.error(e); process.exit(1); });
