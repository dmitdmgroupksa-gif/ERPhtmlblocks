/* Browser test + screenshot QA for "02. Sales & CRM/My Sales Dashboard" (new, on the DM kit).
   my_sales_dashboard_data is mocked in its response shape. Three sessions:
   - salesperson (roles Salesman): scope "own" — quotations, orders and sales vs target only: no invoices / outstanding /
     collected (the API does not return them), no Invoices or Team tab, no salesperson filter, no salesperson column;
   - sales manager (roles Sales Manager / Section Manager, often a salesperson too): scope "team" — Team tab with two
     salespeople, salesperson filter sent to the API, but still no invoices / receivables;
   - CEO-level (roles CEO): scope "all" — every salesperson, still no invoices (this dashboard has none for anyone);
   - unlinked user: a clear "not linked to a Sales Person" message, no figures.
   Priorities (own) = follow-ups overdue 1 + quotation expiring 1 + follow-up today 1 + open task 1 + orders on hold 1
   + orders past delivery 1 + open quotations 2 = 8 (no overdue-invoice action for a salesperson). */
const { run, TODAY, add } = require('./dms-harness.cjs');
const d = n => add(TODAY, n);
function data(scope, sp) {
  const FIN = false;
  const mine = !sp || sp === 'Ali Hassan', S = mine ? 'Ali Hassan' : 'Omar Saleh';
  const rows = {
    quotations: [{ name: 'SAL-QTN-0001', transaction_date: d(-3), customer_name: 'Najd Builders', status: 'Open', workflow_state: 'Pending', valid_till: d(10), days_to_expiry: 10, mine: 1, value: 50000, sales_person: S },
      { name: 'SAL-QTN-0002', transaction_date: d(-5), customer_name: 'Riyadh Steel', status: 'Draft', workflow_state: 'Approved', valid_till: d(3), days_to_expiry: 3, mine: 0, value: 20000, sales_person: S },
      { name: 'SAL-QTN-0003', transaction_date: d(-8), customer_name: 'Gulf Co', status: 'Ordered', workflow_state: 'Accepted By Customer', valid_till: d(-1), days_to_expiry: -1, mine: 0, value: 30000, sales_person: S }],
    orders: [{ name: 'SAL-ORD-0001', transaction_date: d(-2), customer_name: 'Gulf Co', status: 'To Deliver and Bill', delivery_date: d(5), per_delivered: 0, per_billed: 0, value: 30000, sales_person: S }],
    open_orders: [{ name: 'SAL-ORD-0001', transaction_date: d(-2), customer_name: 'Gulf Co', status: 'To Deliver and Bill', delivery_date: d(5), per_delivered: 0, per_billed: 0, value: 30000, days_late: 0, sales_person: S },
      { name: 'SAL-ORD-0000', transaction_date: d(-40), customer_name: 'Najd Builders', status: 'On Hold', delivery_date: d(-10), per_delivered: 20, per_billed: 0, value: 15000, days_late: 10, sales_person: S },
      { name: 'SAL-ORD-0099', transaction_date: d(-30), customer_name: 'Riyadh Steel', status: 'To Deliver', delivery_date: d(-4), per_delivered: 50, per_billed: 50, value: 8000, days_late: 4, sales_person: S }],
    invoices: [{ name: 'ACC-SINV-0001', posting_date: d(-1), customer_name: 'Gulf Co', status: 'Unpaid', is_return: 0, due_date: d(29), value: 40000, sales_person: S },
      { name: 'ACC-SINV-0002', posting_date: d(-1), customer_name: 'Gulf Co', status: 'Return', is_return: 1, due_date: d(29), value: -1000, sales_person: S }],
    outstanding: [{ name: 'ACC-SINV-0090', posting_date: d(-60), due_date: d(-30), customer_name: 'Najd Builders', status: 'Overdue', value: 12000, days_overdue: 30, sales_person: S },
      { name: 'ACC-SINV-0091', posting_date: d(-40), due_date: d(-5), customer_name: 'Riyadh Steel', status: 'Overdue', value: 3000, days_overdue: 5, sales_person: S },
      { name: 'ACC-SINV-0001', posting_date: d(-1), due_date: d(29), customer_name: 'Gulf Co', status: 'Unpaid', value: 40000, days_overdue: 0, sales_person: S }]
  };
  if (!FIN) { delete rows.invoices; delete rows.outstanding; }
  const months = []; for (let i = 11; i >= 0; i--) { const x = new Date(TODAY + 'T00:00:00Z'); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() - i); months.push(x.toISOString().slice(0, 7)); }
  return {
    meta: { scope, user: 'u@dm.test', from: d(-25), to: TODAY, today: TODAY, company: '', companies: ['Durar Masagh Trading Company'], row_limit: 500,
      followup_errors: [], totals: { quotations: 3, orders: 1, open_orders: 3, invoices: 2, outstanding: 3 }, departments: scope !== 'own' ? ['BMD - BUILDING - DMG'] : [],
      sales_persons: [{ sales_person: 'Ali Hassan', employee_name: 'Ali Hassan', department: 'BMD - BUILDING - DMG' }].concat(scope !== 'own' ? [{ sales_person: 'Omar Saleh', employee_name: 'Omar Saleh', department: 'BMD - BUILDING - DMG' }] : []),
      options: scope !== 'own' ? [{ sales_person: 'Ali Hassan', department: 'BMD - BUILDING - DMG' }, { sales_person: 'Omar Saleh', department: 'BMD - BUILDING - DMG' }] : [], finance: FIN, basis: 'Values are base_net_total x the Sales Team share.' },
    kpi: Object.assign({ booked: 30000, target: 60000, orders: 1, quotations: 3, quoted: 100000, quotations_won: 1, quotations_open: 2, open_orders: 3, open_value: 45000, on_hold: 1 },
      { followups_overdue: 1, followups_today: 1, followups_open: 3, tasks_open: 1 }, FIN ? { invoiced: 39000, invoices: 1, returns: -1000, collected: 25000, outstanding: 55000, outstanding_invoices: 3, overdue: 15000, overdue_invoices: 2, draft_invoices: 0 } : {}),
    target: { set: true, amount: 60000, achieved: 30000, achievement: 50, remaining: 30000, months: [TODAY.slice(0, 7)], basis: 'Target: CEO Sales Target (Overall).' },
    quote_states: [{ state: 'Pending', count: 1, value: 50000 }, { state: 'Approved', count: 1, value: 20000 }, { state: 'Accepted By Customer', count: 1, value: 30000 }],
    trend: months.map((m, i) => Object.assign({ month: m, booked: i === 11 ? 30000 : 8000 * (i % 3), target: 60000 }, FIN ? { invoiced: i === 11 ? 39000 : 10000 * (i % 4) } : {})),
    team: scope !== 'own' ? [{ sales_person: 'Ali Hassan', employee_name: 'Ali Hassan', department: 'BMD - BUILDING - DMG', invoiced: 39000, booked: 30000, target: 60000, achievement: 50, quoted: 100000, quotations: 3, collected: 25000, outstanding: 55000, overdue: 15000 },
      { sales_person: 'Omar Saleh', employee_name: 'Omar Saleh', department: 'BMD - BUILDING - DMG', invoiced: 12000, booked: 0, target: 0, achievement: null, quoted: 5000, quotations: 1, collected: 0, outstanding: 2000, overdue: 0 }] : [],
    rows,
    followups: [{ src: 'lead', doctype: 'Lead Allocation', name: 'LA-0001', title: 'Najd Builders', detail: 'Eng. Fahad · Follow Up Required', priority: 'High', status: 'Follow Up', due: d(-3), due_time: '10:00', days: 3, sales_person: S },
      { src: 'dms', doctype: 'DMS Project', name: 'DMS-0007', title: 'Tower B Facade', detail: 'P-0007', priority: 'Medium', status: 'Contacted', due: TODAY, due_time: '', days: 0, sales_person: S },
      { src: 'todo', doctype: 'ToDo', name: 'TD-1', title: 'Quotation SAL-QTN-0001', ref_doctype: 'Quotation', ref_name: 'SAL-QTN-0001', detail: '<p>Call the client about the revised price</p>', priority: 'Low', status: 'Open', due: d(2), due_time: '', days: -2, sales_person: S }]
  };
}
const CALLS = [];
/* ceo_signals for the assignee: action=mine (their open CEO signals), action=done (Actioned with a note) */
const SIG = [{ name: 'sg1', kind: 'Opportunity', rule: 'dormant_customer', department: 'sales', title: 'Najd Builders: no order for 120 days', explanation: 'Last order 2026-08-01; they ordered every month before.',
  action_hint: 'Call them and offer the new price list.', subject_doctype: 'Customer', subject_name: 'CUST-0001', assigned_by: 'info@dmgroupksa.com', assigned_by_name: 'Samiulla Nakwa', assigned_on: TODAY + ' 08:00:00', note: '', auto: 1 },
  { name: 'sg2', kind: 'Risk', rule: 'customer_payment_risk', department: 'finance', title: 'Gulf Co: SAR 120K overdue', explanation: 'Oldest invoice 95 days.', action_hint: '', subject_doctype: '', subject_name: '',
    assigned_by: 'info@dmgroupksa.com', assigned_by_name: 'Samiulla Nakwa', assigned_on: TODAY + ' 07:00:00', note: 'Visit them this week', auto: 0 }];
const SIGCALLS = [];
const methods = {
  ceo_signals: (a, db) => {
    SIGCALLS.push(a);
    if (a.action === 'done') {
      if (db.__sigFail) { const e = new Error('frappe.exceptions.ValidationError: This signal is not assigned to you.'); e.status = 417; throw e; }
      db.__sig = (db.__sig || []).filter(x => x.name !== a.name); return { name: a.name, status: 'Actioned' };
    }
    return { signals: db.__sig || [], done_30d: db.__sig ? 2 : 0, asof: TODAY };
  },
  my_sales_dashboard_data: (a, db) => {
    CALLS.push(a);
    if (db.__scope === 'none') { const e = new Error('frappe.exceptions.ValidationError: Your user is not linked to a Sales Person. HR or IT must set Employee > User ID and Sales Person > Employee.'); e.status = 417; throw e; }
    return data(db.__scope || 'own', a.sales_person);
  }
};
const content = t => t.$('[data-ref="content"]').innerText();
const rowsIn = async (t, id) => +((await t.$('[data-tbl="' + id + '"]').innerText()).match(/([\d,]+) (?:rows?|records?)\b/)[1].replace(/,/g, ''));
run({
  slug: 'my-sales', folder: '02. Sales & CRM/My Sales Dashboard', methods, frappe: { user_roles: ['Salesman'] },
  build: () => ({ __scope: 'own' }),
  figures: async (t, H) => {
    const k = await Promise.all([0, 1, 2, 5, 6, 7].map(i => t.kpiVal(i)));
    H.assert.equal(await t.$('button.dms-kpi').count(), 0); H.ok('salesperson: KPI cards are not links');
    H.assert.equal(k[0], '50%'); H.assert.match(k[1], /30.0K/); H.assert.match(k[2], /60.0K/); H.assert.equal(k[3], '3'); H.assert.equal(k[4], '2'); H.assert.equal(k[5], '1');
    H.ok('own figures: 50% of target, booked 30K, target 60K, 3 open orders, 2 follow-ups due, 1 open task');
    const all = await content(t); H.assert.doesNotMatch(all, /Invoiced|Outstanding|Overdue|Collected/); H.ok('salesperson sees no invoiced / outstanding / overdue / collected figures');
    H.assert.equal((await t.$('[data-act="pending"] b').innerText()).trim(), '8'); H.ok('priorities = follow-up overdue 1 + quotation expiring 1 + due today 1 + task 1 + on hold 1 + past delivery 1 + open quotations 2 (no invoice actions)');
    H.assert.match(await t.$('[data-ref="stamp"]').innerText(), /Your figures · Ali Hassan/); H.ok('header states the scope: your figures');
    H.assert.equal(await t.$('.ms-sig').count(), 0); H.assert.ok(SIGCALLS.some(a => a.action === 'mine')); H.ok('no CEO signals assigned: no panel');
  },
  interactions: async (t, H) => {
    H.assert.equal(await t.$('[data-act="tab"][data-v="team"]').count(), 0); H.ok('salesperson: no Team tab');
    await t.$('[data-v="filters"]').click(); H.assert.equal(await t.$('select[data-fd="sp"]').count(), 0); await t.page.keyboard.press('Escape'); H.ok('salesperson: no salesperson filter');
    H.assert.equal(await t.$('[data-act="tab"][data-v="invoices"]').count(), 0); H.ok('salesperson: no Invoices & Outstanding tab');
    await t.$('[data-act="tab"][data-v="orders"]').click(); await t.idle(); H.assert.equal(await rowsIn(t, 't_open'), 3); H.assert.match(await t.$('[data-tbl="t_open"]').innerText(), /10 days late/); H.ok('open orders with days late');
    await t.$('[data-act="tab"][data-v="quotes"]').click(); await t.idle(); H.assert.equal(await rowsIn(t, 't_q'), 3);
    H.assert.match(await t.$('[data-tbl="t_q"]').innerText(), /SAL-QTN-0001 ↗\s*· created by you/); H.ok('quotations in the period; the ones the salesperson created are marked');
    await t.$('[data-act="tab"][data-v="followups"]').click(); await t.idle(); H.assert.equal(await rowsIn(t, 't_fu'), 3);
    const fu = await t.$('[data-tbl="t_fu"]').innerText(); H.assert.match(fu, /3 days overdue[\s\S]*Najd Builders/); H.assert.match(fu, /Call the client about the revised price/); H.assert.doesNotMatch(fu, /<p>/);
    H.ok('follow-ups & tasks: leads, DMS projects and ERP tasks, overdue first, task text without HTML');
    await t.$('[data-act="tab"][data-v="actions"]').click(); await t.idle(); const pr = await content(t);
    H.assert.match(pr, /Follow-ups overdue/); H.assert.match(pr, /Quotations expiring/); H.assert.doesNotMatch(pr, /Overdue invoices/); H.ok('priorities tab: follow-ups and expiring quotations, no invoice items');
    H.assert.ok(CALLS.every(a => !a.sales_person)); H.ok('the page never asks the API for another salesperson');
  },
  after: async H => {
    let t = await H.open({ __scope: 'team' }, { frappe: { user_roles: ['Sales Manager', 'Salesman'] } }); await t.idle();
    H.assert.match(await t.$('[data-ref="stamp"]').innerText(), /Your department · BMD - BUILDING - DMG/);
    H.assert.equal(await t.$('[data-act="tab"][data-v="invoices"]').count(), 0); H.assert.doesNotMatch(await content(t), /Invoiced|Outstanding|Collected/); H.assert.equal(await t.$('button.dms-kpi').count(), 0);
    H.ok('sales / section manager: no invoices tab, no invoice figures, KPI cards not links');
    await t.$('[data-act="tab"][data-v="team"]').click(); await t.idle(); H.assert.equal(await rowsIn(t, 't_team'), 2); H.assert.match(await content(t), /Omar Saleh/); H.assert.match(await content(t), /Achievement[\s\S]*50%/);
    H.ok('sales manager: Team tab lists the department\'s salespeople');
    await t.$('[data-v="filters"]').click(); await t.$('select[data-fd="sp"]').selectOption('Omar Saleh'); await t.$('[data-act="fapply"]').click(); await t.idle();
    H.assert.equal(CALLS[CALLS.length - 1].sales_person, 'Omar Saleh'); H.ok('manager picks a salesperson; the pick goes to the API (which checks it against the department)');
    H.assert.doesNotMatch(await t.$('[data-tbl="t_team"]').innerText(), /Invoiced|Outstanding|Collected/); H.ok('manager team table has no invoice columns');
    H.assert.deepEqual(t.errors, []); await H.shot(t.page, 'state-manager-1440', { fullPage: false }); await t.ctx.close();
    t = await H.open({ __scope: 'all' }, { frappe: { user_roles: ['CEO'] } }); await t.idle();
    H.assert.equal(await t.$('[data-act="tab"][data-v="invoices"]').count(), 0); H.assert.doesNotMatch(await content(t), /Invoiced|Outstanding|Collected/); H.ok('CEO-level: no invoices here either');
    H.assert.deepEqual(t.errors, []); await t.ctx.close();
    /* a BDM with signals from the CEO: Actioned needs a note on what was done */
    const sdb = { __scope: 'own', __sig: JSON.parse(JSON.stringify(SIG)) };
    t = await H.open(sdb, { frappe: { user_roles: ['Salesman'] } }); await t.idle(); await t.$('.ms-sig').waitFor();
    let sg = await t.$('.ms-sig').innerText();
    H.assert.match(sg, /Signals from the CEO\s*2[\s\S]*2 actioned in the last 30 days[\s\S]*OPPORTUNITY\s*Najd Builders: no order for 120 days[\s\S]*Why: Last order[\s\S]*Suggested: Call them[\s\S]*Assigned automatically/i);
    H.assert.match(sg, /Gulf Co: SAR 120K overdue[\s\S]*CEO note: Visit them this week[\s\S]*Assigned by Samiulla Nakwa/); H.assert.equal(await t.$('.ms-sig a[href*="customer/CUST-0001"]').count(), 1);
    await t.$('[data-act="tab"][data-v="quotes"]').click(); await t.idle(); H.assert.equal(await t.$('.ms-sig-i').count(), 2); await t.$('[data-act="tab"][data-v="overview"]').click(); await t.idle();
    H.ok('BDM: the CEO signals above every tab, with why, suggested action, the CEO note, who assigned it and the record link');
    await t.$('[data-act="sigopen"][data-v="sg1"]').click(); await t.page.waitForTimeout(60);
    H.assert.equal(await t.page.evaluate(() => { const a = window.root_element.activeElement; return a && a.getAttribute('data-sig-note'); }), 'sg1');
    const save = t.$('[data-act="sigsave"][data-v="sg1"]'); H.assert.ok(await save.isDisabled());
    await t.$('[data-sig-note="sg1"]').fill('called'); H.assert.ok(await save.isDisabled()); await H.shot(t.page, 'ceo-signals-form-1440', { fullPage: false });
    await t.$('[data-sig-note="sg1"]').fill('Called Eng. Fahad; they ordered 200 pcs on SAL-ORD-0123.'); H.assert.ok(!(await save.isDisabled()));
    await save.click(); await t.page.waitForTimeout(250);
    H.assert.deepEqual(SIGCALLS.filter(a => a.action === 'done').pop(), { action: 'done', name: 'sg1', note: 'Called Eng. Fahad; they ordered 200 pcs on SAL-ORD-0123.' });
    sg = await t.$('.ms-sig').innerText(); H.assert.match(sg, /Marked as actioned\. The CEO can see your note: Najd Builders/); H.assert.equal(await t.$('.ms-sig-i').count(), 1); H.assert.match(sg, /3 actioned in the last 30 days/);
    H.ok('Actioned opens a note box: under 10 characters it cannot be sent; the note goes to the server and the signal leaves the list');
    sdb.__sigFail = true; await t.$('[data-act="sigopen"][data-v="sg2"]').click(); await t.$('[data-sig-note="sg2"]').fill('Visited, they pay on the 15th.'); await t.$('[data-act="sigsave"][data-v="sg2"]').click(); await t.page.waitForTimeout(250);
    H.assert.match(await t.$('.ms-sig-i').innerText(), /Could not save: This signal is not assigned to you\./); H.assert.equal(await t.$('[data-sig-note="sg2"]').inputValue(), 'Visited, they pay on the 15th.');
    await t.$('[data-act="sigcancel"][data-v="sg2"]').click(); H.assert.equal(await t.$('[data-sig-note]').count(), 0); H.ok('a refused save shows the reason and keeps the note; Cancel closes the box');
    H.assert.deepEqual(t.errors, []); await H.shot(t.page, 'ceo-signals-1440', { fullPage: false }); await t.ctx.close();
    t = await H.open({ __scope: 'own', __sig: JSON.parse(JSON.stringify(SIG)) }, { frappe: { user_roles: ['Salesman'] }, viewport: { width: 390, height: 900 } }); await t.idle(); await t.$('.ms-sig').waitFor();
    await t.$('[data-act="sigopen"][data-v="sg1"]').click(); H.assert.ok(await t.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); await H.shot(t.page, 'ceo-signals-390', { fullPage: false }); await t.ctx.close(); H.ok('390px: panel and note box fit');
    t = await H.open({ __scope: 'none' }, { frappe: { user_roles: ['Sales User'] } }); await t.idle();
    H.assert.match(await t.$('[data-ref="content"]').innerText(), /not linked to a Sales Person/); H.assert.equal(await t.$('.dms-kpi').count(), 0);
    await t.ctx.close(); H.ok('unlinked user: a clear message and no figures');
  }
});
