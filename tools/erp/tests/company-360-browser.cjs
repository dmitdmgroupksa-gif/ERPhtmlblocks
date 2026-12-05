// Company 360 browser check (synthetic data only; no live ERP records).
// Run from repository root: node tools/erp/tests/company-360-browser.cjs   (C3_SHOTS=<dir> to change where screenshots go)
// The block runs in a shadow root like a Frappe Custom HTML Block; ceo_company_360 and dmcc_dashboard_proxy are mocked here.
const path = require('path'), fs = require('fs'), assert = require('assert/strict');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('../node_modules/playwright')); }
const base = path.resolve(__dirname, '../../../01. Leadership & Corporate/Company 360') + '/';
const SHOTS = process.env.C3_SHOTS || path.resolve(__dirname, '../../../.local/qa/company-360');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const SRC = { html: fs.readFileSync(base + 'dashboard.html', 'utf8'), css: fs.readFileSync(base + 'dashboard.css', 'utf8'), js: fs.readFileSync(base + 'dashboard.js', 'utf8') };
const M12 = ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
const ok_ = { state: 'complete' };
function summary(company, f, t) {
  const busy = company === 'Durar Masagh Trading Company';
  const z = v => (busy ? v : 0);
  return { company, from_date: f, to_date: t, asof: '2026-11-17',
    company_info: { abbr: busy ? 'DMG' : 'X', parent: busy ? '' : 'Durar Masagh Trading Company', currency: 'SAR', first_entry: '2022-01-01', last_entry: busy ? '2026-11-17' : '2025-12-31' },
    sales: Object.assign({ net: z(6000000), invoices: z(500), prev: z(5000000), last_year: z(8000000), months: M12, monthly: M12.map((m, i) => z(1000 * (i + 1))),
      customers: busy ? [{ key: 'C1', label: 'Gulf Steel', value: 900000 }, { key: 'C2', label: 'Red Sea Builders', value: 300000 }] : [], departments: busy ? [{ label: 'Scaffolding', value: 4000000 }] : [], locations: [] }, ok_),
    pipeline: Object.assign({ quotes: z(200), quotes_value: z(9000000), quotes_won: z(50), open_quotes: z(40), open_quotes_value: z(2000000), orders: z(150), orders_value: z(5000000), to_deliver: z(1000000), to_bill: z(200000), late_orders: z(7) }, ok_),
    cash: Object.assign({ received: z(5500000), paid: z(4000000), months: M12, monthly: M12.map(() => z(400000)), balance: z(10000000), bank: z(9800000), cash: z(200000), accounts: busy ? [{ label: 'Al Rajhi', value: 9800000 }, { label: 'Suspense', value: -5000 }] : [] }, ok_),
    receivables: Object.assign({ total: z(9000000), count: z(500), overdue: z(7000000), ageing: [{ label: 'Not due', value: z(2000000) }, { label: '1–30 days', value: z(1000000) }, { label: '31–90 days', value: z(1000000) }, { label: '91–180 days', value: z(1000000) }, { label: 'Over 180 days', value: z(4000000) }],
      top: busy ? [{ key: 'C9', label: 'Slow Payer Co', value: 1200000, days: 240 }] : [] }, ok_),
    payables: busy ? Object.assign({ total: 7700000, count: 200, overdue: 5000000, ageing: [{ label: 'Not due', value: 2700000 }], top: [{ key: 'S1', label: 'Sea Shore Pipes', value: 900000 }] }, ok_) : { state: 'unavailable', message: 'Your ERP role cannot read Purchase Invoice.' },
    purchasing: Object.assign({ orders: z(50), orders_value: z(4700000), open_value: z(16000000), late_value: z(15000000), invoiced: z(4000000), open_requests: z(30) }, ok_),
    stock: Object.assign({ value: z(21000000), warehouses: z(12), negative: z(3), items: z(2900), top: busy ? [{ label: 'Main', value: 15000000, items: 2000 }] : [] }, ok_),
    manufacturing: Object.assign({ statuses: busy ? [{ label: 'Completed', value: 100 }] : [], orders: z(100), qty: z(1000), produced: z(900), late: z(2) }, ok_),
    deliveries: Object.assign({ trips: busy ? [{ label: 'Completed', value: 400 }] : [], trip_count: z(400), notes: z(700), delivered: z(6000000) }, ok_),
    people: Object.assign({ active: z(129), joined: z(3), left: z(2), payroll: z(600000), open_leave: z(4), expenses: z(80000), departments: busy ? [{ label: 'Sales', value: 40 }] : [] }, ok_),
    projects: Object.assign({ statuses: busy ? [{ label: 'Open', value: 30 }] : [], open: z(30), late_tasks: z(5) }, ok_),
    compliance: Object.assign({ items: [{ name: 'Reg A', kind: 'Commercial registration', date: '2026-12-01', days: 14 }, { name: 'Reg A', kind: 'National address', date: '2026-10-01', days: -47 }], expired: 1, within_90: 1, facilities: z(6) }, ok_),
    signals: Object.assign({ items: busy ? [{ name: 's1', kind: 'Risk', title: 'Slow Payer Co: SAR 1.2M overdue', score: 90 }] : [] }, ok_) };
}
(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch({ executablePath: fs.existsSync(EDGE) ? EDGE : undefined, headless: true });
  let passed = 0; const ok = m => { passed++; console.log('  ✓ ' + m); };
  async function open(viewport, opts = {}) {
    const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce' });
    const page = await ctx.newPage(), errors = [], log = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/files/ceo-logo-*.png', r => r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') }));
    await page.route('**/api/method/ceo_company_360', r => { const q = new URLSearchParams(r.request().postData()); log.push(['c3', q.get('company'), q.get('from_date'), q.get('to_date')]);
      if (opts.fail) return r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ exc_type: 'PermissionError', _server_messages: JSON.stringify([JSON.stringify({ message: "Company dashboards are restricted to the CEO's team." })]) }) });
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: summary(q.get('company'), q.get('from_date'), q.get('to_date')) }) }); });
    await page.route('**/api/method/dmcc_dashboard_proxy', r => { const q = new URLSearchParams(r.request().postData()), e = q.get('entity'); log.push(['dmcc', e]);
      const data = e === 'Invoice' ? [{ invoice_date: '2026-03-01', subtotal: 1000, balance_due: 500 }, { invoice_date: '2025-01-01', subtotal: 9, balance_due: 100 }] : e === 'Quotation' ? [{ created_date: '2026-05-01T10:00:00', subtotal: 2000 }] : [{ status: 'active' }, { status: 'closed' }];
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: { data, total: data.length } }) }); });
    await page.route('http://c3.test/app/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html data-theme="' + (opts.dark ? 'dark' : 'light') + '"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:10px;background:#f3f4f6"><div id="t"></div></body></html>' }));
    await page.goto('http://c3.test/app/' + (opts.slug || 'company-dmg'));
    await page.evaluate(({ html, css }) => { localStorage.clear(); const sh = document.querySelector('#t').attachShadow({ mode: 'open' }); sh.innerHTML = '<style>' + css + '</style>' + html; window.root_element = sh;
      window.frappe = { csrf_token: 't', session: { user: 'ceo@example.com' }, datetime: { get_today: () => '2026-11-17' } }; }, SRC);
    await page.addScriptTag({ content: SRC.js });
    const $ = s => page.locator('#t').locator(s);
    const idle = async () => { await page.waitForTimeout(60); for (let i = 0; i < 100 && (await $('.c3-skel, .c3-dim').count()); i++) await page.waitForTimeout(50); await page.waitForTimeout(60); };
    const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    return { ctx, page, errors, log, $, idle, noOverflow };
  }
  const shot = (p, n) => p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: true });

  let a = await open({ width: 1440, height: 1000 }); await a.idle(); if (process.env.C3_DEBUG) { console.log(a.errors, await a.page.evaluate(() => root_element.innerHTML.slice(0, 600))); }
  assert.equal(await a.page.evaluate(() => root_element.querySelector('#company-360').dataset.co), 'dmg');
  assert.deepEqual(a.log[0], ['c3', 'Durar Masagh Trading Company', '2026-01-01', '2026-11-17']); ok('route company-dmg → DMG, default period year to date');
  let tx = await a.$('.c3-kpis').innerText();
  assert.match(tx, /Net sales[\s\S]*SAR 6M[\s\S]*\+20%[\s\S]*-25%/); assert.match(tx, /Receivables[\s\S]*SAR 9M[\s\S]*SAR 7M overdue/); assert.match(tx, /Employees\s*129/); ok('KPIs: sales vs previous and last year, receivables, employees');
  assert.equal(await a.$('.c3-sec').count(), 13);   /* busy company: every section has data */ assert.match(await a.$('.c3-sec').filter({ hasText: 'Largest overdue customers' }).first().innerText(), /Slow Payer Co[\s\S]*240 days ago/);
  assert.equal(await a.$('.c3-sec').filter({ hasText: 'Largest overdue customers' }).first().locator('.c3-bar i.bad').count(), 3); ok('13 sections; ageing over 30 days marked; largest overdue customer listed');
  assert.ok((await a.$('.c3-sec a').first().getAttribute('href')).includes('company=Durar%20Masagh%20Trading%20Company')); ok('section links open the ERP list filtered by company');
  assert.match(await a.$('.c3-sec').filter({ hasText: 'Registrations' }).innerText(), /47 days ago[\s\S]*|14 days left/); assert.ok(await a.noOverflow()); await shot(a.page, 'dmg-1440'); assert.deepEqual(a.errors, []);
  await a.$('.c3-co[data-co=bss]').click(); await a.idle();
  assert.equal(await a.page.evaluate(() => root_element.querySelector('#company-360').dataset.co), 'bss'); tx = await a.$('#company-360').innerText();
  assert.match(tx, /almost no transactions[\s\S]*2025-12-31/); assert.match(tx, /Nothing recorded in this period: Sales · Pipeline · Collections & cash · Receivables · Purchasing · Stock · Manufacturing · Deliveries · People & payroll · Projects/); assert.equal(await a.$('.c3-sec').count(), 3); assert.match(tx, /Section unavailable: Your ERP role cannot read Purchase Invoice/); ok('switcher: AlDam AlAfdal theme, quiet-company note, unavailable section explained');
  await a.$('[data-period]').selectOption('month'); await a.idle(); assert.deepEqual(a.log.filter(x => x[0] === 'c3').pop().slice(2), ['2026-11-01', '2026-11-17']); ok('period preset reaches the API');
  await a.$('[data-lang=ar]').click(); await a.idle(); assert.equal(await a.page.evaluate(() => root_element.querySelector('#company-360').getAttribute('dir')), 'rtl'); assert.match(await a.$('.c3-kpis').innerText(), /صافي المبيعات/);
  assert.ok(await a.noOverflow()); await shot(a.page, 'bss-ar-1440'); ok('Arabic: RTL and translated labels'); await a.ctx.close();

  const d = await open({ width: 1280, height: 900 }, { slug: 'company-dmcc' }); await d.idle(); for (let i = 0; i < 30 && !(await d.$('.c3-sec').filter({ hasText: 'DMCC system' }).locator('.c3-fact').count()); i++) await d.page.waitForTimeout(100);
  tx = await d.$('.c3-sec').filter({ hasText: 'DMCC system' }).innerText(); assert.match(tx, /Invoices in period\s*1 · SAR 1,000/); assert.match(tx, /Balance due\s*SAR 600/); assert.match(tx, /Active projects\s*1 \/ 2/);
  assert.deepEqual(d.log.filter(x => x[0] === 'dmcc').map(x => x[1]), ['Invoice', 'Quotation', 'Project']); await shot(d.page, 'dmcc-1280'); ok('DMCC: external system figures (period invoices, balance due, active projects)'); await d.ctx.close();

  for (const [w, dark] of [[390, false], [390, true]]) {
    const m = await open({ width: w, height: 844 }, { dark, slug: 'company-qimmah' }); await m.idle();
    assert.equal(await m.page.evaluate(() => root_element.querySelector('#company-360').dataset.co), 'qdcc'); assert.ok(await m.noOverflow(), 'no overflow at ' + w + (dark ? ' dark' : ''));
    if (dark) assert.ok(await m.page.evaluate(() => root_element.querySelector('#company-360').classList.contains('c3-dark')));
    await shot(m.page, 'qimmah-' + w + (dark ? '-dark' : '')); assert.deepEqual(m.errors, []); await m.ctx.close();
  }
  ok('Qimmah at 390px, light and dark: no overflow');
  const f = await open({ width: 1280, height: 800 }, { fail: true }); await f.page.waitForTimeout(600);
  assert.match(await f.$('.c3-note.bad').innerText(), /restricted to the CEO's team/); assert.ok(await f.$('.c3-note [data-refresh]').count()); ok('refused: server message with Retry'); await f.ctx.close();
  await browser.close();
  console.log('\nCompany 360: ' + passed + ' checks passed · screenshots in ' + SHOTS);
})().catch(e => { console.error(e); process.exit(1); });
