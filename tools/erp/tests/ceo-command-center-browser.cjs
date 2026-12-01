// CEO Command Centre v3 browser check (synthetic data only; no live ERP records).
// Run from repository root: npm --prefix tools/erp run test:ceo   (CEO_SHOTS=<dir> to change where screenshots go)
// The block runs in a shadow root like a Frappe Custom HTML Block; /api/method/ceo_command_center_api is served from
// tools/erp/tests/ceo-fixture.cjs, whose totals are computed independently of the dashboard code.
const path = require('path'), fs = require('fs'), assert = require('assert/strict');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('../../../.local/audit/node_modules/playwright')); }
const fx = require('./ceo-fixture.cjs');
/* The CEO panel's API sends only the CEO's decisions and critical escalations (no routine follow-ups): the fixture's follow-up rows play escalations here. */
fx.ROWS.forEach(a => { if (a.group === 'followup') a.group = 'escalation'; });
const base = path.resolve(__dirname, '../../../01. Leadership & Corporate/CEO Command Center') + '/';
const SHOTS = process.env.CEO_SHOTS || path.resolve(__dirname, '../../../.local/qa/ceo');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const SRC = { html: fs.readFileSync(base + 'dashboard.html', 'utf8'), css: fs.readFileSync(base + 'dashboard.css', 'utf8'), js: fs.readFileSync(base + 'dashboard.js', 'utf8') };

/* synthetic v1 payloads (shapes of the live ceo_command_center_* scripts) for the Deep dive sub-tab */
function V1(m, q) {
  const lvl = q.get('level'), tr = [{ date: '2026-11-01', amount: 100, count: 1 }, { date: '2026-11-02', amount: 300, count: 2 }];
  if (m === 'ceo_command_center_collections') {
    if (lvl === 'records') return { currency: 'SAR', summary: { receipts_amount: 500, receipts_count: 3 }, groups: [], trend: tr, records: [{ name: 'PE-0001', date: '2026-11-02', customer: 'Gulf Steel', amount: 300 }] };
    const groups = lvl === 'company' ? [{ key: 'DMG', label: 'DMG', count: 3, amount: 500 }, { key: 'BSS', label: 'BSS', count: 1, amount: 50 }] : [{ key: 'EP', label: 'EP', count: 2, amount: 400 }, { key: '~unassigned~', label: 'Unassigned', count: 1, amount: 100 }];
    return { currency: 'SAR', summary: { receipts_amount: 550, receipts_count: 4, unallocated_amount: 20, refunds_amount: 0, refunds_count: 0 }, groups, trend: tr, records: [] };
  }
  if (m === 'ceo_command_center_finance_details' && q.get('mode') === 'cash') return { currency: 'SAR', summary: { balance: 1000, net: 10, debit: 20, credit: 10, account_count: 2 }, accounts: [{ name: 'Bank A', amount: 900 }, { name: 'Cash B', amount: -5 }],
    weeks: [{ week: 1, from: '2026-11-30', to: '2026-12-06', receipts: 10, payments: 2000, overdue_payments: 1500, closing: -990 }, { week: 2, from: '2026-12-07', to: '2026-12-13', receipts: 50, payments: 0, overdue_payments: 0, closing: -940 }], scenario_available: true, scenario_basis: 'Invoice due-date scenario only.' };
  if (m === 'ceo_command_center_finance_details') return null;   // payables / plans: access denied in this fixture
  return { currency: 'SAR' };
}
/* synthetic ceo_signals payload */
function SIGNALS(action) {
  const S = (name, kind, rule, dept, score, title, status) => ({ name, kind, rule, department: dept, score, title, status: status || 'Open', explanation: 'Rule and numbers for ' + title, action_hint: 'Do something', owner_hint: 'Owner ' + name, subject_doctype: 'Customer', subject_name: 'CUST-' + name, first_seen: '2026-11-30 05:00:00' });
  return { last_run: action === 'refresh' ? '2026-11-30 12:00:00' : '2026-11-30 05:00:00', ran_now: action === 'refresh' ? 1 : 0, errors: action === 'refresh' ? {} : { slow_stock: 'timeout' }, asof: '2026-11-30', signals: [
    S('s1', 'Risk', 'customer_payment_risk', 'finance', 92, 'Gulf Steel: SAR 1.2M overdue'), Object.assign(S('s2', 'Risk', 'stockout', 'operations', 70, 'Pipe 60: 3 days of stock left'), { assignments: [{ to: 'Ali Hassan', user: 'ali@example.com', on: '2026-11-29 09:15', by: 'ceo@example.com', note: 'Check with the warehouse' }] }),
    S('s3', 'Opportunity', 'dormant_customer', 'sales', 66, 'Najd Builders: no order for 120 days'), S('s4', 'Anomaly', 'duplicate_bill', 'finance', 88, 'Supplier bill entered twice'),
    S('s5', 'Recommendation', 'collection_calls', 'finance', 80, 'Collection calls this week'), S('s6', 'Recommendation', 'supplier_price_gap', 'procurement', 40, 'Pipe bought above best price'),
    S('s7', 'Risk', 'supplier_delay', 'procurement', 50, 'Old handled risk', 'Actioned')] };
}
/* synthetic ceo_production payload (shape of the live script) */
function PRODUCTION(q) {
  const M = (month, ach, done, pend, late, scrap, short) => ({ month, from: month + '-01', to: month + '-28', target_source: 'work_orders', achievement: ach, completed: done, pending: pend, overdue: late,
    rejections: { orders: 1, qty: 4 }, scrap: { entries: 3, qty: 120, value: scrap }, downtime_hours: null, shortages: short });
  const items = Array.from({ length: 30 }, (_, i) => ({ item: 'IT' + i, item_name: 'Ledger ' + i, uom: i % 2 ? 'Kg' : 'PCS', target: 1000 - i, actual: 900 - i, variance: -100, pct: 90, cmp_pct: i ? 80 : null }));
  items[0] = { item: '11000110', item_name: 'DM - Spigot With Double Hole', uom: 'PCS', target: 42000, actual: 40000, variance: -2000, pct: 95.2, cmp_pct: null };
  const W = (wo, resp, name, issue, status, late, as) => ({ wo, item: '13000262', item_name: 'HDG Pipe 48.3 X 3.20MM', qty: 100, produced: 50, pending: 50, uom: 'PCS', status, location: '28 DM FACTORY - DMG', due: '2026-01-31', start: '2026-01-31',
    days_late: late, responsible: resp, responsible_name: name, issue, short_items: issue === 'Material shortage' ? ['RM-1', 'RM-2'] : [], assignments: as || [] });
  return { asof: '2026-11-17', company: q.get('company') || '', location: q.get('location') || '', item_group: q.get('item_group') || '', report: M(q.get('month'), 88.6, 119, 8, 7, 14556.51, 8), compare: M(q.get('compare'), 88.7, 87, 6, 5, 18908.75, 6),
    items, items_total: 30, overdue: [W('WO-1', 'sara@example.com', 'Sara Omar', 'Material shortage', 'In Process', 304), W('WO-2', 's.c2@vendor.com', 'Saniya Banu', 'Not started', 'Not Started', 20, [{ type: 'assign', to: 'Ali Hassan', user: 'ali@example.com', on: '2026-11-30 10:00', by: 'ceo@example.com', note: '' }])],
    overdue_more: false, downtime_recorded: false, locations: ['28 DM FACTORY - DMG', '31 DM STORE - DMG'], item_groups: ['Scaffolding', 'Formwork'] };
}
/* synthetic Reports tab previews (shape of ceo_report_sparks): 12 months, the last one still running */
const SPK_M = ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
const SPARKS = { asof: '2026-11-30', errors: {}, series: {
  sales_m: { kind: 'bars', unit: 'SAR', labels: SPK_M, values: [5, 6, 7, 6, 5, 6, 7, 6, 7, 6, 5000000, 1000000], caption: 'Sales per month, last 12 months (before VAT)' },
  target_m: { kind: 'bars', unit: 'SAR', labels: SPK_M, values: [5, 6, 7, 6, 5, 6, 7, 6, 7, 6, 5000000, 1000000], target: 20000000, caption: 'Sales per month against the company target (250M a year)' },
  ar_age: { kind: 'cats', unit: 'SAR', labels: ['Not due', '1–30', '31–60', '61–90', '90+'], values: [100, 200, 300, 400, 4000000], bad_from: 3, caption: 'Receivables by days past due date' },
  cr_exp: { kind: 'cats', unit: 'count', labels: ['Expired', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04'], values: [2, 0, 1, 0, 0, 1, 0], months: 1, caption: 'Commercial registrations: expired, then expiring per month' } } };
/* synthetic Management Insights payload (shape of ceo_management_insights) */
const INSIGHTS = { meta: { asof: '2026-11-17', month_from: '2026-11-01', prev_month: ['2026-10-01', '2026-10-31'], ytd_from: '2026-01-01', ly_window: ['2025-01-01', '2025-11-17'], company: '', currency: 'SAR', months_elapsed: 11 },
  sales: { month: 3000000, prev_month: 6000000, ytd: 60000000, ly_ytd: 80000000, ytd_target: 250000000, ytd_target_to_date: 229166667, months: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, current: i < 11 ? 5000000 + i * 100000 : null, previous: 7000000 })) },
  locations: [{ location: 'CP', salespeople: 6, target: 3000000, month: 1500000, prev_month: 2500000, ytd: 20000000, ytd_target: 33000000, pct_month: 50, pct_ytd: 60.6 }, { location: 'Not set', salespeople: 3, target: 0, month: 10000, prev_month: 0, ytd: 90000, ytd_target: 0, pct_month: null, pct_ytd: null }],
  orders: { new: 40, invoiced: 30, pending: 8, closed: 2, value: 900000 }, collections: { month: 4000000, prev_month: 7000000, ytd: 90000000 },
  payments: { total: 2500000, by_party: [{ party_type: 'Supplier', value: 2400000, count: 50 }, { party_type: 'Employee', value: 100000, count: 9 }], petty_cash: 50000 },
  cash_bank: { opening: 9000000, in: 100000, out: 50000, closing: 9050000, bank: 8800000, cash: 250000, accounts: [{ account: 'A1', name: 'Al Rajhi Bank', type: 'Bank', company: 'DM Trading', opening: 8750000, in: 100000, out: 50000, closing: 8800000 }, { account: 'A2', name: 'Main Cash', type: 'Cash', company: 'DM Trading', opening: 250000, in: 0, out: 0, closing: 250000 }] },
  receivables: { outstanding: 10000000, overdue: 8000000, invoices: 500 }, inventory: { stock_value: 22000000, purchased_month: 3000000, to_bill: 1500000, to_bill_n: 100 } };

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch({ executablePath: fs.existsSync(EDGE) ? EDGE : undefined, headless: true });
  let passed = 0; const ok = m => { passed++; console.log('  ✓ ' + m); };
  async function open(viewport, opts = {}) {
    const ctx = opts.ctx || await browser.newContext({ viewport, deviceScaleFactor: opts.dpr || 1, reducedMotion: 'reduce', hasTouch: !!opts.touch, isMobile: !!opts.touch });
    const page = await ctx.newPage(), errors = [], log = [];
    page.on('pageerror', e => errors.push(e.message));
    page.writes = []; page.ctl = { delay: 0, fail: null };
    await page.route('**/api/method/frappe.**', r => {
      const q = new URLSearchParams(r.request().postData()), m = r.request().url().split('/').pop();
      /* leave visibility lookup (live edit of 30 Nov): the CEO is the Leave Approver on every fixture leave, so none is hidden */
      if (m === 'frappe.client.get_list' && q.get('doctype') === 'Leave Application') {
        const names = (JSON.parse(q.get('filters') || '[]').find(f => f[0] === 'name') || [, , []])[2];
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: names.map(n => ({ name: n, leave_approver: 'ceo@example.com', leave_approver_name: 'CEO' })) }) });
      }
      if (m === 'frappe.client.get_list') return r.fulfill({ status: 200, contentType: 'application/json', body: '{"message":[]}' });
      page.writes.push([m, q.get('action') || q.get('content'), q.get('doctype'), q.get('name'), q.get('assign_to'), q.get('description')]); r.fulfill({ status: 200, contentType: 'application/json', body: '{"message":{}}' });
    });
    await page.route('**/api/method/ceo_command_center_api', async r => {
      const q = new URLSearchParams(r.request().postData()), a = q.get('action'); log.push([a, q.get('company'), q.get('from_date'), q.get('to_date'), q.get('window'), q.get('department'), q.get('page_size'), q.get('q')]);
      const delay = typeof page.ctl.delay === 'function' ? page.ctl.delay(a, q) : page.ctl.delay;
      if (delay) await new Promise(res => setTimeout(res, delay));
      if (page.ctl.fail && page.ctl.fail(a)) return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ exc_type: 'ValidationError', _server_messages: JSON.stringify([JSON.stringify({ message: 'Server busy' })]) }) });
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: fx.respond(a, q) }) });
    });
    await page.route('**/api/method/ceo_command_center_*', r => { const m = r.request().url().split('/').pop().split('?')[0], q = new URLSearchParams(r.request().postData()); if (m === 'ceo_command_center_api') return r.fallback();
      log.push(['v1', m, q.get('level'), q.get('mode'), q.get('company'), q.get('location'), q.get('record_page')]); const msg = V1(m, q); r.fulfill({ status: msg ? 200 : 417, contentType: 'application/json', body: JSON.stringify(msg ? { message: msg } : { exc_type: 'ValidationError', _server_messages: JSON.stringify([JSON.stringify({ message: 'CEO dashboard access required.' })]) }) }); });
    await page.route('**/api/method/ceo_signals', r => { const q = new URLSearchParams(r.request().postData()); log.push(['signals', q.get('action'), q.get('name'), q.get('status')]);
      if (opts.signalsFail) return r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ exc_type: 'PermissionError', _server_messages: JSON.stringify([JSON.stringify({ message: "CEO signals are restricted to the CEO's team." })]) }) });
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: q.get('action') === 'set_status' ? { name: q.get('name'), status: q.get('status') } : SIGNALS(q.get('action')) }) }); });
    /* Durar Messenger relay and the panel's upload URL (assigning a signal) */
    await page.route('**/api/method/durar_messenger', r => { const q = new URLSearchParams(r.request().postData()), op = q.get('operation'), data = JSON.parse(q.get('data') || '{}'); log.push(['msgr', op, data]);
      if (page.msgrFail === op) return r.fulfill({ status: 417, contentType: 'application/json', body: JSON.stringify({ exc_type: 'ValidationError', _server_messages: JSON.stringify([JSON.stringify({ message: op === 'directory' ? 'Messenger is available to active employees with an ERP user' : 'Messenger is unavailable. Check your connection and try again.' })]) }) });
      const out = op === 'directory' ? { people: [{ user: 'ceo@example.com', name: 'CEO' }, { user: 'sara@example.com', name: 'Sara Omar', department: 'Sales', designation: 'Sales Manager' }, { user: 'ali@example.com', name: 'Ali Hassan', department: 'Finance', designation: 'Credit Controller' }] }
        : op === 'conversations.direct' ? { conversation: { id: 'conv-' + data.user.split('@')[0] } } : op === 'files.ticket' ? { url: 'https://panel.test/api/messenger/v1/files?t=tk', maxBytes: 15728640 } : { message: { id: 'm1' } };
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: out }) }); });
    await page.route('https://panel.test/**', r => { const q = r.request(), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-file-name', 'access-control-allow-methods': 'POST, OPTIONS' };
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      const b = q.postDataBuffer() || Buffer.alloc(0); log.push(['upload', q.headers()['content-type'], b.length, decodeURIComponent(q.headers()['x-file-name'] || ''), b.slice(1, 4).toString()]);
      r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ file: { id: 'file-1' } }) }); });
    await page.route('**/api/method/ceo_production', r => { const q = new URLSearchParams(r.request().postData()); log.push(['production', q.get('month'), q.get('compare'), q.get('location'), q.get('item_group'), q.get('company')]);
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: PRODUCTION(q) }) }); });
    await page.route('**/api/method/ceo_report_sparks', r => { log.push(['sparks']); if (opts.sparksFail) return r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: SPARKS }) }); });
    await page.route('**/api/method/ceo_management_insights', r => { log.push(['insights']); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: INSIGHTS }) }); });
    await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ contentType: 'text/css', body: '' }));
    await page.route('http://cc.test/', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html data-theme="' + (opts.dark ? 'dark' : 'light') + '"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:10px;background:#f3f4f6"><div id="t"></div></body></html>' }));
    await page.goto('http://cc.test/');
    await page.evaluate(({ html, css, state }) => {
      if (state) localStorage.setItem('cc-v2-state', JSON.stringify(state));
      const sh = document.querySelector('#t').attachShadow({ mode: 'open' }); sh.innerHTML = '<style>' + css + '</style>' + html; window.root_element = sh;
      window.frappe = { csrf_token: 't', session: { user: 'ceo@example.com', user_fullname: 'CEO' }, datetime: { get_today: () => '2026-11-17' }, set_route: (...a) => { window.__route = a; }, show_alert: () => {}, msgprint: () => {} }; window.__ = s => s;
    }, { html: SRC.html, css: SRC.css, state: opts.state });
    if (opts.roles) await page.evaluate(r => { window.frappe.user_roles = r; }, opts.roles);
    await page.addScriptTag({ content: SRC.js });
    const $ = s => page.locator('#t').locator(s);
    const idle = async () => { await page.waitForTimeout(80); await $('.cc-view').first().waitFor(); for (let i = 0; i < 100 && await $('.cc-btn.busy').count(); i++) await page.waitForTimeout(50); await page.waitForTimeout(80); };
    const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    return { ctx, page, errors, log, $, idle, noOverflow };
  }
  const shot = (p, n, full) => p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: full !== false });
  const rows = fx.ROWS, sum = fx.summarize(rows).total;

  /* 1. overview: figures, toolbar order, queue, drawer, matrix */
  let { ctx, page, errors, $, idle, log, noOverflow } = await open({ width: 1440, height: 900 }, { dpr: 2 });
  await idle();
  assert.equal(await $('.cc-tabs [role=tab]').count(), 13); ok('13 tabs (overview, approvals, signals, 10 departments)');
  const kv = async i => (await $('.cc-kpis > .cc-kpi').nth(i).locator('.cc-kpi-v').innerText()).trim();
  assert.equal(await kv(1), String(sum.critical)); assert.equal(await kv(2), String(sum.overdue)); assert.equal(await $('.cc-kpis > .cc-kpi').count(), 3); ok('critical / overdue cards = fixture (' + [sum.critical, sum.overdue].join(' / ') + '); no due-soon or unowned cards on the CEO panel');
  for (let i = 0; i < 40 && (await kv(0)) !== String(fx.APPROVALS.length); i++) await page.waitForTimeout(100);   /* approvals prefetch + name lookups */
  assert.equal(await kv(0), String(fx.APPROVALS.length)); assert.ok(log.some(l => l[0] === 'approvals'), 'approvals prefetched after the overview'); ok('decisions card uses the prefetched approvals inbox (' + fx.APPROVALS.length + ')');
  const bx = async s => (await $(s).first().boundingBox());
  const [pe, pr, fi, rf, la] = await Promise.all(['.cc-pend', '[data-pop="period"]', '[data-pop="filters"]', '[data-action="refresh"]', '.cc-lang'].map(bx));
  assert.ok(la.x > rf.x && rf.x > fi.x && fi.x > pr.x && pr.x > pe.x); ok('toolbar order right→left: language, refresh, filters, period, decisions');
  await $('.cc-row').first().click(); await $('.cc-drawer').waitFor(); assert((await $('.cc-drawer').innerText()).includes('Approve, Reject'));
  await page.keyboard.press('Escape'); assert.equal(await $('.cc-drawer').count(), 0); ok('row opens the evidence drawer; Escape closes it');
  assert.deepEqual(await $('.cc-queue [data-group]').evaluateAll(b => b.map(x => x.dataset.group)), ['decision', 'escalation']); await $('[data-group="escalation"]').click(); assert.ok((await $('.cc-rows').innerText()).length > 50); ok('queue offers only CEO decisions and escalations; groups switch');
  assert.equal(await $('.cc-upc').count(), 0); ok('no upcoming-commitments panel on the CEO overview');
  assert((await $('.cc-matrix').innerText()).includes('1 source unavailable'), 'restricted source flagged in matrix'); ok('matrix flags restricted sources');
  await $('[data-att="overdue"]').click(); assert.ok(await $('.cc-row .cc-pill.overdue, .cc-row .cc-pill.critical').count() > 0); await $('[data-att="overdue"]').click(); ok('attention cards filter the queue');
  await shot(page, 'overview-en-1440');

  /* 2. View all: one heavy server call per 4 local pages */
  const n0 = log.length; await $('[data-action="view-all"]').click(); await idle();
  await $('[data-page="1"]').click(); await $('[data-page="1"]').click(); await $('[data-page="1"]').click(); await page.waitForTimeout(100);
  assert.equal(log.slice(n0).filter(l => l[0] === 'actions').length, 1); assert.equal(log.slice(n0).find(l => l[0] === 'actions')[6], '100'); ok('View all: 4 pages from one 100-row actions call');
  await $('[data-page="1"]').click(); await idle(); assert.equal(log.slice(n0).filter(l => l[0] === 'actions').length, 2); ok('page 5 fetches the next 100 rows');
  await $('[data-action="view-top"]').click();

  /* 3. period presets, custom calendar, filters (scope sent to the API) */
  await $('[data-pop="period"]').click(); await $('.cc-pop-p').waitFor(); await shot(page, 'state-period-1440', false);
  await $('[data-preset="lastMonth"]').click(); await idle();
  assert.deepEqual(log.filter(l => l[0] === 'overview').pop().slice(2, 4), ['2026-10-01', '2026-10-31']); ok('Last month preset → 2026-10-01 … 2026-10-31');
  await $('[data-pop="period"]').click(); await $('[data-preset="custom"]').click(); await $('.cc-cal').waitFor();
  await $('[data-calnav="1"]').click();   // opens on the current range (October); step to November
  assert.equal(await $('[data-day="2026-11-20"]').isDisabled(), true); assert.equal(await $('[data-calnav="1"]').isDisabled(), true); ok('future days and months are not selectable');
  await $('[data-calnav="-1"]').click(); await $('[data-calnav="-1"]').click(); await $('[data-day="2026-09-03"]').click(); await shot(page, 'state-calendar-1440', false);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');   // 09-11
  await $('[data-calapply]').click(); await idle();
  assert.deepEqual(log.filter(l => l[0] === 'overview').pop().slice(2, 4), ['2026-09-03', '2026-09-11']); ok('custom range with keyboard → 2026-09-03 … 2026-09-11');
  await $('[data-pop="filters"]').click(); await $('.cc-pop-f').waitFor(); await $('[data-fd="company"]').selectOption('Alpha Trading'); await $('[data-fw="14"]').click();
  await shot(page, 'state-filters-1440', false); await $('[data-fapply]').click(); await idle();
  const lo = log.filter(l => l[0] === 'overview').pop(); assert.equal(lo[1], 'Alpha Trading'); assert.equal(lo[4], '14');
  assert.equal(await $('.cc-chip').count(), 1); assert.equal(await kv(2), String(fx.summarize(rows.filter(a => !a.company || a.company === 'Alpha Trading')).total.overdue)); ok('company + 14-day window reach the API; chip shown; counts follow');
  await $('[data-rmco]').click(); await idle(); assert.equal(await $('.cc-chip').count(), 0); ok('chip removes the company filter');

  /* 4. department tab, sections, keyboard tabs */
  await $('.cc-tabs [data-tab=finance]').click(); await $('.cc-dept-head').waitFor(); await idle();
  assert.equal(await $('.cc-rows .cc-row').count(), Math.min(25, rows.filter(a => a.dept === 'finance' && a.group !== 'verification').length)); ok('finance actions page = fixture rows');
  await $('.cc-seg [data-sub=performance]').click(); assert((await $('.cc-view').innerText()).includes('Overdue share'));
  assert.deepEqual(await $('.cc-seg [data-sub]').evaluateAll(b => b.map(x => x.dataset.sub)), ['actions', 'performance', 'analysis']); await $('.cc-seg [data-sub=actions]').click(); ok('department sections render (actions, performance, deep dive)');
  await shot(page, 'finance-en-1440');
  await $('.cc-tabs [data-tab=it]').click(); await idle(); assert((await $('.cc-view').innerText()).includes('Permission restricted')); ok('restricted source shown, not zero');
  await $('.cc-tabs [data-tab=dmcc]').click(); await idle(); assert((await $('.cc-view').innerText()).includes('Not configured')); ok('DMCC not configured state');
  await $('.cc-tabs [data-tab=dmcc]').focus(); await page.keyboard.press('ArrowLeft'); await idle(); assert.equal(await $('#cc-tab-legal').getAttribute('aria-selected'), 'true'); ok('arrow keys move between tabs');

  /* Every native Performance view: headline cards, per-source count + value, status split, monthly series; restricted sources stay labelled. */
  for (const dept of ['sales', 'procurement', 'finance', 'people', 'projects', 'operations', 'manufacturing', 'it', 'legal']) {
    await $('.cc-tabs [data-tab="' + dept + '"]').click(); await idle();
    await $('.cc-seg [data-sub=performance]').click();
    const money = ['sales', 'procurement', 'finance'].includes(dept), src = $('.cc-executive-source').first();
    assert.equal(await $('.cc-executive-source').count(), 2);
    assert.equal((await src.locator('.cc-kpi-v').first().innerText()).trim(), '30');
    if (money) {
      assert.match(await src.locator('.cc-kpi-v').nth(1).innerText(), /SAR 3M/, dept + ' largest currency leads');
      assert.match(await src.locator('.cc-kpi-s').nth(1).innerText(), /AED 500K/, dept + ' second currency kept separate, never added');
      assert.match(await src.locator('.cc-perf-legend').innerText(), /SAR 2M/, 'legend shows status value');
    } else assert.match(await src.locator('.cc-perf-legend').innerText(), /20[\s\S]*66\.7%/);
    assert.match(await src.locator('.cc-trend-b').getAttribute('aria-label'), money ? /Oct 26: SAR 1\.2M, Nov 26: SAR 1\.8M/ : /Oct 26: 12, Nov 26: 18/);
    assert.equal(await $('.cc-donut').count(), dept === 'it' ? 1 : 2);
    if (dept === 'it') assert.match(await $('.cc-executive-source').nth(1).innerText(), /Permission restricted/);
    if (dept === 'finance') assert.equal(await $('.cc-performance-kpis .cc-kpi').count(), 4, 'one headline card per finance measure');
    assert.ok(await noOverflow()); await shot(page, 'performance-' + dept + '-1440');
  }
  ok('nine Performance views: counts, values per currency, status split, monthly trend; restricted source labelled');
  await $('.cc-tabs [data-tab=dmcc]').click(); await idle();
  await page.route('**/api/method/dmcc_dashboard_proxy?**', r => { const e = new URL(r.request().url()).searchParams.get('entity'); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: e === 'Project' ? { error: 'Not configured' } : { total: 2, data: [{ status: 'paid', total_amount: 1500 }, { status: 'sent', total_amount: 500 }] } }) }); });
  await $('.cc-seg [data-sub=actions]').click(); await $('.cc-seg [data-sub=performance]').click();
  await $('.cc-executive-source').first().waitFor();
  assert.equal(await $('.cc-executive-source').count(), 3); assert.equal((await $('.cc-executive-source .cc-kpi-v').first().innerText()).trim(), '2');
  assert.match(await $('.cc-executive-source').first().innerText(), /SAR 2,000/); assert.match(await $('.cc-executive-source').nth(2).innerText(), /Source unavailable/);
  await shot(page, 'performance-dmcc-1440'); ok('DMCC: external snapshots with billed value via its proxy; a failing entity is labelled, never zero');

  /* 5. approvals: priority groups, reject needs a reason, comment before rejection, bulk via native workflow */
  await $('.cc-tabs [data-tab=approvals]').click(); await $('.ap-card').first().waitFor(); await idle();
  const urgent = fx.APPROVALS.filter(a => a.priority === 'urgent').length, bulk = fx.APPROVALS.filter(a => a.bulk).length;
  assert.equal(await $('.ap-group.urgent .ap-card').count(), urgent); assert.equal(await $('[data-apsel]').count(), bulk, 'only bulk-eligible items selectable'); ok('approvals: ' + urgent + ' urgent, ' + bulk + ' bulk-eligible');
  await shot(page, 'approvals-en-1440');
  await $('.ap-card [data-apaction="Reject"]').first().click(); await $('.ap-modal').waitFor();
  await $('[data-apgo]').focus(); await page.keyboard.press('Tab');
  assert.equal(await $('[data-apcomment]').evaluate(el => el.getRootNode().activeElement === el), true, 'Tab wraps inside the confirmation dialog');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await $('[data-apgo]').evaluate(el => el.getRootNode().activeElement === el), true); ok('confirmation traps forward and backward keyboard focus');
  await $('[data-apgo]').click(); await page.waitForTimeout(150); assert.equal(page.writes.length, 0, 'reject blocked without reason');
  await $('[data-apcomment]').fill('Not justified'); await $('[data-apgo]').click(); await $('[data-apdone]').waitFor(); await $('[data-apdone]').click();
  assert.deepEqual(page.writes.map(w => w[0]), ['frappe.desk.form.utils.add_comment', 'frappe.model.workflow.apply_workflow'], 'reason saved before the rejection is applied'); ok('reject requires a reason, saved before the workflow call');
  const boxes = await $('[data-apsel]').all(); for (const b of boxes.slice(0, 3)) await b.check();
  await $('[data-apbulk]').click(); await $('[data-apgo]').click(); await $('[data-apdone]').waitFor(); await $('[data-apdone]').click();
  assert.equal(page.writes.filter(w => w[0] === 'frappe.model.workflow.apply_workflow').length, 4); ok('bulk approve applies the native workflow per item');
  assert.deepEqual(errors, []); await ctx.close();

  /* 6. saved results: repeat visit paints at once from cache; decisions stay disabled until fresh data arrives */
  ({ ctx, page, errors, $, idle, log } = await open({ width: 1440, height: 900 }, {}));
  await idle(); await page.waitForTimeout(400);
  const page2 = await ctx.newPage(); page2.on('pageerror', e => errors.push(e.message));
  await page2.route('**/api/method/ceo_command_center_api', async r => { await new Promise(res => setTimeout(res, 2500)); const q = new URLSearchParams(r.request().postData()); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: fx.respond(q.get('action'), q) }) }); });
  await page2.route('**/api/method/frappe.**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"message":[]}' }));   /* leave / name lookups answer at once */
  await page2.route('https://fonts.googleapis.com/**', r => r.fulfill({ contentType: 'text/css', body: '' }));
  await page2.route('http://cc.test/', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><div id="t"></div></body></html>' }));
  await page2.goto('http://cc.test/'); const t0 = Date.now();
  await page2.evaluate(({ html, css }) => { const sh = document.querySelector('#t').attachShadow({ mode: 'open' }); sh.innerHTML = '<style>' + css + '</style>' + html; window.root_element = sh; window.frappe = { csrf_token: 't', session: { user: 'ceo@example.com' }, datetime: { get_today: () => '2026-11-17' }, set_route() {} }; }, { html: SRC.html, css: SRC.css });
  await page2.addScriptTag({ content: SRC.js }); await page2.locator('#t').locator('.cc-kpi').first().waitFor();
  const paint = Date.now() - t0; assert.ok(paint < 1000, 'saved overview painted in ' + paint + ' ms despite a 2.5 s server');
  assert.match(await page2.locator('#t').locator('.cc-top-t p').innerText(), /Saved .*Updating/); ok('repeat visit paints saved data in ' + paint + ' ms and says it is updating');
  await page2.locator('#t').locator('.cc-tabs [data-tab=approvals]').click(); await page2.locator('#t').locator('.ap-card').first().waitFor();
  assert.equal(await page2.locator('#t').locator('.ap-card [data-apaction="Approve"]').first().isDisabled(), true); ok('saved approvals cannot be acted on until refreshed');
  await page2.waitForTimeout(2800); assert.equal(await page2.locator('#t').locator('.ap-card [data-apaction="Approve"]').first().isDisabled(), false); ok('decisions enabled once fresh data arrives');
  await page2.close();

  /* 7. refresh failure keeps the view and says so */
  page.ctl.fail = a => a === 'overview'; await $('[data-fk="refresh"]').click(); await page.waitForTimeout(300);
  assert.match(await $('.cc-sheet').innerText(), /Could not refresh: .*Server busy/); assert.ok(await $('.cc-kpis').count()); ok('failed refresh keeps the last data and shows the error');
  page.ctl.fail = null;
  await $('[data-group="escalation"]').click(); await $('[data-action="view-all"]').click(); await idle();
  page.ctl.delay = (a, q) => a === 'actions' ? (q.get('q') === 'Najd' ? 900 : 50) : 0;
  await $('[data-search]').fill('Najd');
  await page.waitForFunction(() => document.querySelector('#t').shadowRoot.querySelector('.cc-dim'));
  await $('[data-search]').fill('Oasis');
  await page.waitForResponse(r => r.url().endsWith('/ceo_command_center_api') && new URLSearchParams(r.request().postData()).get('q') === 'Oasis');
  await page.waitForTimeout(1000);
  const titles = await $('.cc-row-t').allTextContents();
  assert.ok(titles.length && titles.every(t => t.includes('Oasis')), 'slow earlier search must not replace newer results'); ok('out-of-order queue responses keep the latest search');
  const beforeRefresh = log.filter(l => l[0] === 'actions').length;
  await $('[data-fk="refresh"]').click(); await idle();
  assert.equal(log.filter(l => l[0] === 'actions').length, beforeRefresh + 1);
  assert.equal(await $('[data-search]').inputValue(), 'Oasis'); assert.ok(await $('[data-action="view-top"]').count()); ok('refresh reloads the full queue and preserves search');
  page.ctl.delay = 0;
  await $('.cc-tabs [data-tab=finance]').click(); await idle();
  page.ctl.fail = a => a === 'department'; await $('[data-fk="refresh"]').click(); await idle();
  assert.ok(await $('.cc-dept-head').count()); assert.match(await $('.cc-sheet').innerText(), /Could not refresh/); ok('department refresh failure retains the current view');
  assert.deepEqual(errors, []); await ctx.close();

  /* 8. Arabic / RTL, dark, phone and tablet widths */
  for (const [w, h, lang, dark] of [[1440, 900, 'ar', false], [1440, 900, 'en', true], [768, 1000, 'en', false], [375, 812, 'en', false], [375, 812, 'ar', false], [320, 740, 'en', false], [812, 375, 'ar', false], [1024, 768, 'en', false], [1920, 1080, 'en', false], [3440, 1440, 'en', false]]) {
    ({ ctx, page, errors, $, idle, noOverflow } = await open({ width: w, height: h }, { dpr: w < 800 ? 2 : 1, dark, touch: w < 800, state: { lang } }));
    await idle();
    if (lang === 'ar') { assert.equal(await $('.cc').evaluate(el => getComputedStyle(el).direction), 'rtl'); assert.equal(await $('#cc-tab-overview').innerText(), 'نظرة عامة'); }
    assert.ok(await noOverflow(), 'no horizontal page scroll at ' + w + ' ' + lang);
    const tag = (dark ? 'dark-' : '') + lang + '-' + w;
    await shot(page, 'overview-' + tag);
    if (w <= 768) {
      const tgt = await page.evaluate(() => { const sh = document.querySelector('#t').shadowRoot; return [...sh.querySelectorAll('.cc-top button, .cc-tabs button')].filter(b => b.getBoundingClientRect().height < 44).map(b => b.className + '/' + (b.dataset.tab || b.dataset.lang || '') + ':' + Math.round(b.getBoundingClientRect().height)); });
      assert.deepEqual(tgt, [], 'toolbar and tab targets ≥ 44 px on touch');
      await $('.cc-row').first().click(); await $('.cc-drawer').waitFor(); const d = await $('.cc-drawer').boundingBox(); assert.ok(d.x >= -1 && d.x + d.width <= w + 1 && (w > 640 || d.width >= w - 1), 'drawer inside the viewport, full width on phones');
      await shot(page, 'state-drawer-' + tag, false); await page.keyboard.press('Escape');
      await $('[data-pop="period"]').click(); await $('[data-preset="custom"]').click(); await $('.cc-cal').waitFor(); const p = await $('.cc-pop').boundingBox();
      assert.ok(p.x >= 0 && p.x + p.width <= w + 1, 'calendar inside the viewport'); await shot(page, 'state-calendar-' + tag, false); await page.keyboard.press('Escape');
      await $('.cc-tabs [data-tab=approvals]').click(); await $('.ap-card').first().waitFor(); await idle(); assert.ok(await noOverflow()); await shot(page, 'approvals-' + tag);
      await $('.cc-tabs [data-tab=sales]').click(); await idle(); assert.ok(await noOverflow()); await shot(page, 'sales-' + tag);
    }
    if (lang === 'ar' && w === 1440) { await $('.cc-tabs [data-tab=approvals]').click(); await $('.ap-card').first().waitFor(); await idle(); await shot(page, 'approvals-' + tag); }
    await $('.cc-tabs [data-tab=finance]').click(); await idle(); await $('.cc-seg [data-sub=performance]').click();
    assert.ok(await noOverflow()); await shot(page, 'performance-finance-' + tag);
    assert.equal(await $('.cc-executive-source').count(), 2);
    assert.deepEqual(errors, []); await ctx.close();
    ok('layout ' + tag + ': no overflow' + (w <= 768 ? ', touch targets, drawer and calendar in view' : ''));
  }
  /* Deep dive: v1 views inside the department tab */
  {
    const v = await open({ width: 1440, height: 1000 }); await v.idle();
    await v.$('.cc-tabs [data-tab=finance]').click(); await v.idle(); await v.$('.cc-seg [data-sub=analysis]').click(); await v.idle();
    assert.deepEqual(await v.$('.cc-an-chips button').evaluateAll(b => b.map(x => x.dataset.anSec)), ['coll', 'recv', 'pay', 'cash', 'plans']);
    let tx = await v.$('.cc-view').innerText(); assert.match(tx, /Customer receipts[\s\S]*SAR 550/); assert.match(tx, /Collections · by Company/); ok('deep dive opens on Collections with v1 figures, grouped by company');
    await v.$('.cc-an-drill').first().click(); await v.idle(); let last = v.log.filter(x => x[0] === 'v1').pop(); assert.equal(last[2], 'location'); assert.equal(v.log.filter(x => x[0] === 'v1').length, 2);
    await v.$('.cc-an-drill').filter({ hasText: 'Unassigned' }).first().click(); await v.idle(); await v.$('.cc-an-drill').first().click().catch(() => {}); await v.idle();
    tx = await v.$('.cc-view').innerText(); assert.match(tx, /All › DMG › Unassigned|All\s*›\s*DMG\s*›\s*Unassigned/);
    const nCalls = v.log.filter(x => x[0] === 'v1').length; await v.$('.cc-an-crumbs button[data-an-crumb="1"]').click(); await v.idle(); assert.match(await v.$('.cc-view').innerText(), /Collections · by Location/); assert.equal(v.log.filter(x => x[0] === 'v1').length, nCalls); ok('drill: company → location → salesperson; breadcrumb returns a level up');
    await v.$('.cc-an-chips [data-an-sec=cash]').click(); await v.idle(); tx = await v.$('.cc-view').innerText(); assert.match(tx, /13-week invoice due-date scenario/); assert.match(tx, /Lowest projected balance[\s\S]*-?SAR -990|SAR -990/);
    assert.ok(await v.$('.cc-neg').filter({ hasText: 'SAR' }).count() >= 1); ok('cash: 13-week scenario with negative balances flagged');
    await v.$('.cc-an-chips [data-an-sec=pay]').click(); await v.idle(); tx = await v.$('.cc-view').innerText(); assert.match(tx, /CEO dashboard access required/); assert.ok(await v.$('[data-an-retry]').count()); ok('a v1 script refusing access shows its own message and Retry');
    assert.ok(await v.noOverflow()); await shot(v.page, 'deep-dive-1440'); assert.deepEqual(v.errors, []); await v.ctx.close();
    const w = await open({ width: 390, height: 900 }); await w.idle(); await w.$('.cc-tabs [data-tab=finance]').click(); await w.idle(); await w.$('.cc-seg [data-sub=analysis]').click(); await w.idle();
    assert.ok(await w.noOverflow()); await shot(w.page, 'deep-dive-390'); await w.ctx.close(); ok('deep dive: no overflow at 390px');
  }
  /* Signals tab: pillars, filters, status changes, recalculation */
  {
    const g = await open({ width: 1440, height: 1000 }, { roles: ['CEO'] }); await g.idle();
    await g.$('.cc-tabs [data-tab=signals]').click(); await g.idle();
    let tx = await g.$('.cc-view').innerText();
    assert.match(tx, /Reports & Dashboards[\s\S]*Predictive Alerts[\s\S]*Risks\s*2[\s\S]*Opportunities\s*1[\s\S]*Anomalies\s*1[\s\S]*Recommendations[\s\S]*Action suggestions\s*1[\s\S]*Cost optimisation\s*1/);
    assert.equal(await g.$('.cc-sig').count(), 6); assert.match(tx, /1 rules could not run: slow_stock/); ok('signals: three pillars with counts, 6 open signals, failed rule named');
    await g.$('.cc-pillar-r[data-sig-kind=Risk]').click(); await g.idle(); assert.equal(await g.$('.cc-sig').count(), 2); assert.match(await g.$('.cc-sig').first().innerText(), /Gulf Steel[\s\S]*Why:[\s\S]*Suggested: Do something/);
    await g.$('[data-sig-dept]').selectOption('operations'); await g.idle(); assert.equal(await g.$('.cc-sig').count(), 1); await g.$('[data-sig-dept]').selectOption(''); ok('filters: kind from the pillar, department select');
    await g.$('.cc-sig [data-sig-set="s1|Actioned"]').click(); await g.idle(); assert.equal(await g.$('.cc-sig').count(), 1); assert.ok(g.log.some(x => x[0] === 'signals' && x[1] === 'set_status' && x[2] === 's1' && x[3] === 'Actioned'));
    await g.$('[data-sig-handled]').click(); await g.idle(); assert.match(await g.$('.cc-view').innerText(), /Gulf Steel[\s\S]*Actioned|Actioned[\s\S]*Gulf Steel/); assert.ok(await g.$('[data-sig-set="s1|Open"]').count()); ok('actioned signal leaves the open list, appears under handled with Reopen');
    await g.$('[data-sig-refresh]').click(); await g.idle(); assert.ok(g.log.some(x => x[0] === 'signals' && x[1] === 'refresh')); assert.doesNotMatch(await g.$('.cc-view').innerText(), /could not run/); ok('recalculate calls refresh and shows the new run');
    /* assign: Risk, Opportunity and Anomaly cards only; picture + note go to the chosen employee through Durar Messenger */
    await g.$('[data-sig-handled]').click(); await g.idle(); await g.$('.cc-chips [data-sig-kind=""]').click(); await g.idle(); assert.equal(await g.$('.cc-sig').count(), 6);
    assert.equal(await g.$('.cc-sig.k-recommendation [data-sig-assign]').count(), 2); assert.equal(await g.$('.cc-sig.k-recommendation [data-sig-justify]').count(), 2); assert.equal(await g.$('[data-sig-assign]').count(), 6); ok('assign and justify: on every open signal, recommendations included');
    await g.$('[data-sig-assign=s3]').click(); await g.page.waitForTimeout(400);
    assert.ok(await g.$('.sa-modal').isVisible()); assert.ok(await g.$('.sa-modal [data-sa-send]').isDisabled());
    const pic = await g.$('.sa-pic').evaluate(i => ({ w: i.naturalWidth, h: i.naturalHeight })); assert.equal(pic.w, 1200); assert.ok(pic.h > 600 && pic.h < 2400, 'picture height ' + pic.h);
    assert.equal(await g.$('.sa-p').count(), 2); assert.equal(await g.page.evaluate(() => { const r = document.querySelector('#t').shadowRoot; return (r.activeElement || {}).getAttribute && r.activeElement.getAttribute('data-fk'); }), 'saq'); ok('assign popup: picture of the card (1200 px wide), employees without the CEO, search focused');
    await g.$('[data-sa-q]').pressSequentially('sales'); assert.equal(await g.$('.sa-p:visible').count(), 1);
    await g.$('[data-sa-q]').fill(''); await g.$('[data-sa-q]').pressSequentially('zzz'); assert.equal(await g.$('.sa-p:visible').count(), 0); assert.ok(await g.$('.sa-none').isVisible());
    await g.$('[data-sa-q]').fill(''); await g.$('[data-sa-q]').pressSequentially('sara'); ok('search filters by name or department, says when nothing matches');
    await g.$('[data-sa-note]').fill('Call them today, please.'); await g.$('.sa-p[data-sa-user="sara@example.com"]').click(); await g.page.waitForTimeout(100);
    assert.equal(await g.$('[data-sa-note]').inputValue(), 'Call them today, please.'); assert.equal(await g.$('.sa-p[aria-selected=true]').count(), 1); assert.ok(!(await g.$('[data-sa-send]').isDisabled())); ok('choosing an employee keeps the typed note and enables Send');
    await shot(g.page, 'signals-assign-1440', false);
    await g.$('[data-sa-send]').click(); await g.$('.sa-ok').waitFor();
    const ops = g.log.filter(x => x[0] === 'msgr').map(x => x[1]); assert.deepEqual(ops, ['directory', 'conversations.direct', 'files.ticket', 'messages.send']);
    const direct = g.log.find(x => x[1] === 'conversations.direct')[2], up = g.log.find(x => x[0] === 'upload'), sent = g.log.find(x => x[1] === 'messages.send')[2];
    assert.equal(direct.user, 'sara@example.com'); assert.equal(up[1], 'image/png'); assert.equal(up[4], 'PNG'); assert.ok(up[2] > 5000); assert.match(up[3], /^Opportunity - Najd Builders/);
    assert.equal(sent.conversationId, 'conv-sara'); assert.equal(sent.fileId, 'file-1'); assert.match(sent.clientId, /^[A-Za-z0-9_-]{8,64}$/);
    assert.match(sent.body, /^Call them today, please\.\n\nAssigned to you by CEO · Opportunity: Najd Builders: no order for 120 days\nPlease follow up and update me\.\nOpen in ERP: http:\/\/cc\.test\/app\/customer\/CUST-s3$/);
    assert.match(await g.$('.sa-ok').innerText(), /Sent to Sara Omar in Durar Messenger\. Added to their ToDo list\./);
    const todo = g.page.writes.find(w => w[0] === 'frappe.desk.form.assign_to.add'); assert.deepEqual(todo.slice(2, 5), ['CEO Signal', 's3', '["sara@example.com"]']); assert.match(todo[5], /Call them today[\s\S]*Assigned to you by CEO/); ok('send: direct chat with the employee, PNG uploaded, one message with the picture and the note as its caption; added to their ERP ToDo');
    await g.page.waitForTimeout(150); assert.ok(g.page.writes.some(w => w[0] === 'frappe.desk.form.utils.add_comment' && /Assigned to Sara Omar \(sara@example.com\) in Durar Messenger: Call them today/.test(w[1]))); ok('assignment recorded as a comment on the CEO Signal');
    await g.$('.sa-modal [data-sa-close]').first().click(); await g.idle(); assert.equal(await g.$('.sa-modal').count(), 0);
    assert.match(await g.$('.cc-sig.k-opportunity').innerText(), /Assigned to Sara Omar · 20\d\d-\d\d-\d\d \d\d:\d\d — “?Call them today, please\.”?/); ok('after Done the card shows who it was assigned to, when, and the note');
    assert.match(await g.$('.cc-sig', ).nth(1).innerText(), /Assigned to Ali Hassan · 2026-11-29 09:15 — “?Check with the warehouse”?/); ok('an earlier assignment from the server is shown on its card');
    g.page.msgrFail = 'files.ticket'; await g.$('[data-sig-assign=s4]').click(); await g.page.waitForTimeout(200); assert.equal(await g.log.filter(x => x[1] === 'directory').length, 1);
    await g.$('.sa-p[data-sa-user="ali@example.com"]').click(); await g.$('[data-sa-send]').click(); await g.$('.sa-modal [role=alert]').waitFor();
    assert.match(await g.$('.sa-modal [role=alert]').innerText(), /Could not send: Messenger is unavailable/); assert.equal(g.log.filter(x => x[1] === 'messages.send').length, 1);
    g.page.msgrFail = null; await g.$('[data-sa-send]').click(); await g.$('.sa-ok').waitFor(); assert.equal(g.log.filter(x => x[1] === 'messages.send').length, 2); ok('a failed send shows the reason, keeps the popup and can be retried; directory loaded once');
    await g.$('.sa-modal [data-sa-close]').first().click(); await g.idle();
    assert.equal(await g.$('[data-sig-justify]').count(), 6); const todos = g.page.writes.filter(w => w[0] === 'frappe.desk.form.assign_to.add').length;
    await g.$('[data-sig-justify=s4]').click(); await g.page.waitForTimeout(300); assert.match(await g.$('.sa-modal h3').innerText(), /Request justification/); assert.match(await g.$('.sa-modal').innerText(), /Nothing is added to their ToDo list/);
    await g.$('.sa-p[data-sa-user="ali@example.com"]').click(); await g.$('[data-sa-send]').click(); await g.$('.sa-ok').waitFor();
    assert.match(g.log.filter(x => x[1] === 'messages.send').pop()[2].body, /^Justification requested by CEO · Anomaly: Supplier bill entered twice\nPlease reply with the reason for this and what you will do about it\./);
    assert.doesNotMatch(await g.$('.sa-ok').innerText(), /ToDo/); await g.page.waitForTimeout(150); assert.equal(g.page.writes.filter(w => w[0] === 'frappe.desk.form.assign_to.add').length, todos);
    assert.ok(g.page.writes.some(w => w[0] === 'frappe.desk.form.utils.add_comment' && /Justification requested from Ali Hassan/.test(w[1]))); await g.$('.sa-modal [data-sa-close]').first().click(); await g.idle();
    assert.match(await g.$('.cc-sig.k-anomaly').innerText(), /Justification requested from Ali Hassan/); ok('Justify beside Assign: asks for a justification, no ToDo, shown on the card');
    await g.$('[data-sig-assign=s2]').click(); await g.page.waitForTimeout(200); await g.page.keyboard.press('Escape'); await g.page.waitForTimeout(100); assert.equal(await g.$('.sa-modal').count(), 0); ok('Escape closes the popup without sending');
    assert.ok(await g.noOverflow()); await shot(g.page, 'signals-1440'); assert.deepEqual(g.errors, []); await g.ctx.close();
    const v = await open({ width: 390, height: 900 }, { roles: ['CEO Command Center Viewer'] }); await v.idle(); await v.$('.cc-tabs [data-tab=signals]').click(); await v.idle();
    assert.equal(await v.$('[data-sig-set]').count(), 0); assert.equal(await v.$('[data-sig-assign]').count(), 0); assert.ok(await v.noOverflow()); await shot(v.page, 'signals-390'); await v.ctx.close(); ok('viewer: read-only signals (no status buttons), no overflow at 390px');
    const e = await open({ width: 1440, height: 900 }, { roles: ['System Manager'] }); e.page.msgrFail = 'directory'; await e.idle(); await e.$('.cc-tabs [data-tab=signals]').click(); await e.idle();
    await e.$('[data-sig-assign]').first().click(); await e.$('.sa-modal [role=alert]').waitFor();
    assert.match(await e.$('.sa-modal [role=alert]').innerText(), /signed in as ceo@example\.com, which is not linked to an active Employee[\s\S]*info@dmgroupksa\.com/); await e.ctx.close(); ok('signed in without an Employee record: the popup says which account and what to do');
    const f = await open({ width: 1440, height: 900 }, { signalsFail: true }); await f.idle(); await f.$('.cc-tabs [data-tab=signals]').click(); await f.page.waitForTimeout(1500);
    assert.match(await f.$('.cc-state').first().innerText(), /restricted to the CEO's team/); await f.ctx.close(); ok('signals refused: the server message is shown');
  }
  /* Production tab (CEO): months, KPIs, target vs actual, exceptions, overdue work orders with Assign / Request justification */
  {
    const g = await open({ width: 1440, height: 1000 }, { roles: ['CEO'] }); await g.idle();
    assert.deepEqual(await g.$('.cc-tabs [role=tab]').evaluateAll(b => b.map(x => x.dataset.tab).slice(3, 6)), ['insights', 'production', 'reports']); ok('production: tab sits between Management Insights and Reports');
    await g.$('.cc-tabs [data-tab=production]').click(); await g.idle();
    const call = g.log.filter(x => x[0] === 'production'); assert.deepEqual(call[call.length - 1].slice(1, 5), ['2026-10', '2026-09', '', '']);
    let tx = await g.$('.cc-view').innerText();
    assert.match(tx, /Target achievement · Oct 2026\s*88\.6%\s*vs Sep 2026: 88\.7%/); assert.match(tx, /Completed work orders\s*119\s*vs Sep 2026: 87/); assert.match(tx, /Overdue work orders\s*7/);
    assert.match(tx, /DM - Spigot With Double Hole[\s\S]*PCS[\s\S]*42,000[\s\S]*40,000[\s\S]*-2,000[\s\S]*95\.2%/); assert.match(tx, /no Manufacturing Production Target is entered/);
    assert.match(tx, /Downtime\s*Not recorded/); assert.match(tx, /Material shortages\s*8/); ok('production: KPIs against the comparison month, target vs actual by item, exceptions (downtime labelled, not zero)');
    assert.equal(await g.$('.cc-ins table').nth(0).locator('tbody tr').count(), 25); await g.$('[data-pr-all]').click(); await g.idle(); assert.equal(await g.$('.cc-ins table').nth(0).locator('tbody tr').count(), 30); ok('items: first 25, Show all lists every item');
    assert.match(tx, /WO-1[\s\S]*HDG Pipe[\s\S]*50[\s\S]*2026-01-31\s*304 days late[\s\S]*Sara Omar[\s\S]*Material shortage RM-1, RM-2[\s\S]*In Process/); assert.match(tx, /WO-2[\s\S]*Assigned to Ali Hassan · 2026-11-30 10:00/); ok('overdue work orders: due date with days late, responsible person, issue, earlier assignment');
    await g.$('[data-pr=location]').selectOption('31 DM STORE - DMG'); await g.idle(); let last = g.log.filter(x => x[0] === 'production').pop(); assert.equal(last[3], '31 DM STORE - DMG');
    await g.$('[data-pr=month]').selectOption('2026-11'); await g.idle(); await g.$('[data-pr=compare]').selectOption('2026-09'); await g.idle(); last = g.log.filter(x => x[0] === 'production').pop(); assert.deepEqual(last.slice(1, 4), ['2026-11', '2026-09', '31 DM STORE - DMG']);
    assert.match(await g.$('.cc-view').innerText(), /vs Sep 2026/); ok('filters reload with the chosen location and comparison month');
    await g.$('[data-wo-justify="WO-1"]').click(); await g.page.waitForTimeout(400);
    assert.match(await g.$('.sa-modal h3').innerText(), /Request justification/); assert.equal(await g.$('.sa-p[aria-selected=true]').getAttribute('data-sa-user'), 'sara@example.com'); assert.ok(!(await g.$('[data-sa-send]').isDisabled()));
    const pic = await g.$('.sa-pic').evaluate(i => i.naturalWidth); assert.equal(pic, 1200); ok('request justification: picture of the work order, responsible person chosen');
    await g.$('[data-sa-note]').fill('Why is this still open?'); await g.$('[data-sa-send]').click(); await g.$('.sa-ok').waitFor();
    const sent = g.log.filter(x => x[1] === 'messages.send').pop()[2];
    assert.match(sent.body, /^Why is this still open\?\n\nJustification requested by CEO · Work order WO-1 \(HDG Pipe 48\.3 X 3\.20MM\): pending 50 PCS, 304 days late\nPlease reply with the reason for the delay and the new completion date\.\nOpen in ERP: http:\/\/cc\.test\/app\/work-order\/WO-1$/);
    assert.match(g.log.find(x => x[0] === 'upload' && /WO-1/.test(x[3]))[3], /^WO-1 - HDG Pipe/);
    await g.page.waitForTimeout(150); assert.ok(!g.page.writes.some(w => w[0] === 'frappe.desk.form.assign_to.add' && w[2] === 'Work Order')); assert.ok(g.page.writes.some(w => w[0] === 'frappe.desk.form.utils.add_comment' && /Justification requested from Sara Omar \(sara@example.com\) in Durar Messenger: Why is this still open/.test(w[1])));
    await g.$('.sa-modal [data-sa-close]').first().click(); await g.idle(); assert.match(await g.$('.cc-view').innerText(), /WO-1[\s\S]*Justification requested from Sara Omar/); ok('justification sent: message asks for reason and new date, comment on the Work Order, shown in the Sent column');
    await g.$('[data-wo-justify="WO-2"]').click(); await g.page.waitForTimeout(300);
    assert.equal(await g.$('.sa-p[aria-selected=true]').count(), 0); assert.ok(await g.$('[data-sa-send]').isDisabled()); assert.match(await g.$('.sa-modal').innerText(), /Saniya Banu is not in Durar Messenger/);
    await g.page.keyboard.press('Escape'); await g.idle(); ok('responsible person without Messenger: nobody pre-chosen, the popup says why');
    await g.$('[data-wo-assign="WO-2"]').click(); await g.page.waitForTimeout(300); assert.match(await g.$('.sa-modal h3').innerText(), /Assign to an employee/); assert.equal(await g.$('.sa-p[aria-selected=true]').count(), 0);
    await g.$('.sa-p[data-sa-user="ali@example.com"]').click(); await g.$('[data-sa-send]').click(); await g.$('.sa-ok').waitFor();
    assert.match(g.log.filter(x => x[1] === 'messages.send').pop()[2].body, /^Assigned to you by CEO · Work order WO-2/); await g.page.waitForTimeout(150); assert.deepEqual(g.page.writes.find(w => w[0] === 'frappe.desk.form.assign_to.add' && w[2] === 'Work Order').slice(2, 5), ['Work Order', 'WO-2', '["ali@example.com"]']); await g.$('.sa-modal [data-sa-close]').first().click(); await g.idle(); assert.match(await g.$('.cc-view').innerText(), /WO-2[\s\S]*Ali Hassan[\s\S]*Not started/); ok('assign a work order: ToDo added, the assignee becomes the responsible person');
    assert.ok(await g.noOverflow()); await shot(g.page, 'production-1440'); assert.deepEqual(g.errors, []); await g.ctx.close();
    const n = await open({ width: 390, height: 900 }, { roles: ['CEO'] }); await n.idle(); await n.$('.cc-tabs [data-tab=production]').click(); await n.idle();
    assert.ok(await n.noOverflow()); await shot(n.page, 'production-390'); await n.ctx.close(); ok('production: no overflow at 390px');
  }
  /* Management Insights + Reports: CEO role only */
  {
    const a = await open({ width: 1440, height: 1000 }); await a.idle();
    assert.equal(await a.$('.cc-tabs [data-tab=insights]').count(), 0); assert.equal(await a.$('.cc-tabs [data-tab=production]').count(), 0); assert.ok(!a.log.some(x => x[0] === 'production')); assert.equal(await a.$('.cc-tabs [data-tab=reports]').count(), 0);
    assert.ok(!a.log.some(x => x[0] === 'insights')); await a.ctx.close(); ok('without the CEO role: no Management Insights / Reports tabs and the insights API is never called');
    const c = await open({ width: 1440, height: 1000 }, { roles: ['CEO'] }); await c.idle();
    await c.$('.cc-tabs [data-tab=insights]').click(); await c.idle(); const tx = await c.$('.cc-view').innerText();
    assert.match(tx, /Sales year to date[\s\S]*60M/); assert.match(tx, /vs last year -25\.0%/); assert.match(tx, /Receivables outstanding[\s\S]*10M/); assert.match(tx, /Cash & bank[\s\S]*9\.05M/);
    assert.match(tx, /CP[\s\S]*50\.0%[\s\S]*60\.6%/); assert.match(tx, /Not set/); assert.ok(await c.noOverflow()); await shot(c.page, 'insights-en-1440');
    ok('CEO: Management Insights (sales vs last year, locations vs target, collections, receivables, cash & bank, stock)');
    await c.$('.cc-tabs [data-tab=reports]').click(); await c.idle(); const hrefs = await c.$('.cc-linkcard').evaluateAll(xs => xs.map(x => x.getAttribute('href')));
    assert.ok(hrefs.length >= 20); assert.ok(hrefs.includes('/app/query-report/Approvals%20Report')); assert.ok(hrefs.includes('/app/weekly-sales-report')); assert.ok(hrefs.includes('/app/dashboard-view/Collection%20Analysis%20Dashboard'));
    const card = n => c.$('.cc-rcard').filter({ hasText: n }).first();
    assert.equal(await (await card('Monthly Sales Report - Individual')).locator('svg.cc-spark-g rect').count(), 12);
    assert.match(await (await card('Monthly Sales Report - Individual')).innerText(), /SAR 5M[\s\S]*Oct 2026/); ok('report card: 12-month bars, headline = last complete month');
    assert.match(await (await card('Sales Vs Target VS Collection Analysis Manual Date')).innerText(), /25\.0%[\s\S]*of target/); assert.equal(await (await card('Sales Vs Target VS Collection Analysis Manual Date')).locator('line.tg').count(), 1); ok('target card: % of the monthly target and a target line');
    assert.equal(await (await card('Posting Date')).locator('.cc-spark-t i.bad').count(), 2); assert.match(await (await card('Posting Date')).innerText(), /90\+[\s\S]*SAR 4M/); assert.match(await (await card('CR Expiry Report')).innerText(), /2 expired[\s\S]*2 in the next 6 months/); ok('ageing bars flag 61+ days; expiry card leads with the expired count');
    assert.match(await (await card('Approvals Report')).innerText(), /Preview unavailable/); assert.ok(await c.noOverflow());
    await shot(c.page, 'reports-en-1440'); assert.deepEqual(c.errors, []); await c.ctx.close(); ok('CEO: Reports tab links the ' + hrefs.length + ' working reports of the old Management Reports / Sales Comparison workspaces');
    const f = await open({ width: 390, height: 900 }, { roles: ['CEO'], sparksFail: true }); await f.idle();
    await f.$('.cc-tabs [data-tab=reports]').click(); await f.idle();
    assert.ok(await f.$('.cc-linkcard').count() >= 20); assert.match(await f.$('.cc-view').innerText(), /Report previews could not be loaded/); assert.ok(await f.noOverflow());
    await shot(f.page, 'reports-fail-390'); await f.ctx.close(); ok('previews failing: links stay usable with a notice, no overflow at 390px');
  }
  await browser.close(); console.log('\nCEO Command Centre: ' + passed + ' browser checks passed · screenshots in ' + SHOTS);
})().catch(e => { console.error(e); process.exit(1); });
