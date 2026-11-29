/* Browser test + screenshot QA for "01. Leadership & Corporate/CEO Review Dashboard" (new, on the DM kit).
   Quotation / Sales Order / Purchase Order lists come from the harness get_list mock over the fixture below;
   frappe.client.get returns a fixture document with its child tables. Expected figures are computed here. */
const { run, TODAY, add } = require('./dms-harness.cjs');
const M = TODAY.slice(0, 8) + '01', D1 = add(M, 2), D2 = add(M, 5), OLD = add(M, -40);
function build() {
  const db = {
    Quotation: [
      { name: 'QTN-001', party_name: 'CUST-A', customer_name: 'Gulf Steel Co', transaction_date: D1, valid_till: add(TODAY, 3), status: 'Open', docstatus: 1, base_grand_total: 115000, grand_total: 115000, company: 'DM Trading', currency: 'SAR' },
      { name: 'QTN-002', party_name: 'CUST-B', customer_name: 'Red Sea Builders', transaction_date: D2, valid_till: add(TODAY, 30), status: 'Ordered', docstatus: 1, base_grand_total: 50000, grand_total: 50000, company: 'DM Trading', currency: 'SAR' },
      { name: 'QTN-003', party_name: 'CUST-C', customer_name: 'Najd Contracting', transaction_date: D2, valid_till: add(TODAY, 30), status: 'Draft', docstatus: 0, base_grand_total: 9000, grand_total: 9000, company: 'DM Contracting', currency: 'SAR' },
      { name: 'QTN-OLD', party_name: 'CUST-A', customer_name: 'Gulf Steel Co', transaction_date: OLD, valid_till: OLD, status: 'Expired', docstatus: 1, base_grand_total: 1, grand_total: 1, company: 'DM Trading', currency: 'SAR' }
    ],
    'Sales Order': [
      { name: 'SO-001', customer: 'CUST-B', customer_name: 'Red Sea Builders', transaction_date: D2, delivery_date: add(TODAY, -2), status: 'To Deliver and Bill', docstatus: 1, base_grand_total: 50000, grand_total: 50000, per_delivered: 40, per_billed: 0, company: 'DM Trading', currency: 'SAR' },
      { name: 'SO-002', customer: 'CUST-A', customer_name: 'Gulf Steel Co', transaction_date: D1, delivery_date: add(TODAY, 10), status: 'To Bill', docstatus: 1, base_grand_total: 240000, grand_total: 64000, per_delivered: 100, per_billed: 20, company: 'DM Trading', currency: 'USD' }
    ],
    'Purchase Order': [
      { name: 'PO-001', supplier: 'SUP-1', supplier_name: 'Jubail Pipes', transaction_date: D1, schedule_date: add(TODAY, -1), status: 'To Receive and Bill', docstatus: 1, base_grand_total: 80000, grand_total: 80000, per_received: 0, per_billed: 0, company: 'DM Trading', currency: 'SAR' },
      { name: 'PO-002', supplier: 'SUP-2', supplier_name: 'Dammam Fittings', transaction_date: D2, schedule_date: add(TODAY, 9), status: 'Draft', docstatus: 0, base_grand_total: 12000, grand_total: 12000, per_received: 0, per_billed: 0, company: 'DM Contracting', currency: 'SAR' }
    ],
    'Sales Order Item': [{ parent: 'SO-001', parenttype: 'Sales Order', prevdoc_docname: 'QTN-002', item_code: 'P-60', item_name: 'HDG Pipe 60.3', qty: 100, uom: 'PCS', rate: 434.78, amount: 43478, delivered_qty: 40, delivery_date: add(TODAY, -2), warehouse: 'Main - DMT' }],
    'Purchase Order Item': [{ parent: 'PO-001', parenttype: 'Purchase Order', sales_order: 'SO-001', material_request: 'MR-009', item_code: 'P-60', item_name: 'HDG Pipe 60.3', qty: 200, uom: 'PCS', rate: 347.8, amount: 69565, received_qty: 0, schedule_date: add(TODAY, -1), warehouse: 'Main - DMT' }],
    'Delivery Note': [{ name: 'DN-001', posting_date: D2, status: 'To Bill', base_grand_total: 20000, docstatus: 1 }],
    'Delivery Note Item': [{ parent: 'DN-001', parenttype: 'Delivery Note', against_sales_order: 'SO-001' }, { parent: 'DN-001', parenttype: 'Delivery Note', against_sales_order: 'SO-001' }],
    'Sales Invoice': [], 'Sales Invoice Item': [],
    'Purchase Receipt': [], 'Purchase Receipt Item': [], 'Purchase Invoice': [], 'Purchase Invoice Item': [],
    Comment: [{ name: 'C1', reference_doctype: 'Sales Order', reference_name: 'SO-001', comment_type: 'Comment', owner: 'sales@example.com', creation: D2 + ' 10:00:00', content: '<p>Customer asked to <b>split</b> delivery.</p>' }]
  };
  return db;
}
const DOCS = {
  'Sales Order|SO-001': () => ({ doctype: 'Sales Order', name: 'SO-001', customer: 'CUST-B', customer_name: 'Red Sea Builders', transaction_date: D2, delivery_date: add(TODAY, -2), status: 'To Deliver and Bill', workflow_state: 'Approved by CEO', docstatus: 1,
    currency: 'SAR', grand_total: 50000, base_grand_total: 50000, net_total: 43478, total: 43478, total_taxes_and_charges: 6522, discount_amount: 0, per_delivered: 40, per_billed: 0, advance_paid: 10000, company: 'DM Trading', po_no: 'PO-RSB-77',
    owner: 'sales@example.com', creation: D2 + ' 09:00:00', modified_by: 'ceo@example.com', modified: D2 + ' 11:00:00', terms: '<p>Payment 30 days.</p><p>Delivery ex-works.</p>',
    items: [{ item_code: 'P-60', item_name: 'HDG Pipe 60.3', qty: 100, uom: 'PCS', rate: 434.78, discount_percentage: 5, amount: 43478, delivered_qty: 40, delivery_date: add(TODAY, -2), warehouse: 'Main - DMT', prevdoc_docname: 'QTN-002' }],
    taxes: [{ description: 'VAT 15%', rate: 15, tax_amount: 6522 }], payment_schedule: [{ due_date: add(D2, 30), invoice_portion: 100, payment_amount: 50000 }],
    sales_team: [{ sales_person: 'Ahmed Ali', allocated_percentage: 100 }] }),
  'Quotation|QTN-001': () => ({ doctype: 'Quotation', name: 'QTN-001', party_name: 'CUST-A', customer_name: 'Gulf Steel Co', transaction_date: D1, valid_till: add(TODAY, 3), status: 'Open', docstatus: 1,
    currency: 'SAR', grand_total: 115000, base_grand_total: 115000, net_total: 100000, total: 100000, total_taxes_and_charges: 15000, company: 'DM Trading', sales_person: 'Omar Saleh', owner: 'sales@example.com', creation: D1, modified_by: 'sales@example.com', modified: D1,
    items: [{ item_code: 'S-1', item_name: 'Scaffold tube', qty: 500, uom: 'PCS', rate: 200, amount: 100000 }], taxes: [{ description: 'VAT 15%', rate: 15, tax_amount: 15000 }] })
};
run({
  slug: 'ceo-review', folder: '01. Leadership & Corporate/CEO Review Dashboard', build,
  methods: { 'frappe.client.get': a => { const f = DOCS[a.doctype + '|' + a.name]; if (!f) { const e = new Error('DoesNotExistError: ' + a.doctype + ' ' + a.name + ' not found'); e.status = 417; throw e; /* 417: the harness treats it as an expected server error */ } return f(); } },
  figures: async (t, H) => {
    /* overview: quotations 3 (115,000 + 50,000 + 9,000 = 174K), sales orders 2 (290K), purchase orders 2 (92K), drafts 2 */
    H.assert.deepEqual(await Promise.all([0, 1, 2, 3].map(i => t.kpiVal(i))), ['3', '2', '2', '2']); H.ok('counts per type in the period (old quotation left out), drafts 2');
    const ov = await t.$('.dms-ov-kpis').innerText(); H.assert.match(ov, /174\.0K/); H.assert.match(ov, /290\.0K/); H.assert.match(ov, /92,000|92\.0K/); H.ok('values per type in SAR (base_grand_total)');
    /* actions: QTN-001 expires in 3 days, SO-001 late for delivery, PO-001 late for receipt, 2 drafts = 5 */
    H.assert.equal((await t.$('[data-act="pending"] b').innerText()).trim(), '5'); H.ok('pending = 1 expiring quotation + 1 late SO + 1 late PO + 2 drafts');
    const big = await t.$('[data-tbl="t_big"] tbody tr').allInnerTexts(); H.assert.match(big[0], /SO-002/); H.assert.match(big[1], /QTN-001/); H.ok('largest submitted documents first');
  },
  interactions: async (t, H) => {
    /* list tab, then the document view with items, taxes, payment terms, links and comments */
    await t.$('[data-act="tab"][data-v="so"]').click(); await t.idle();
    H.assert.equal(await t.$('[data-tbl="t_so"] tbody tr').count(), 2); H.ok('sales orders tab lists the period\'s orders');
    await t.$('[data-tbl="t_so"] button[data-v="doc:so:SO-001"]').click(); await t.idle();
    const m = await t.$('.dms-modal').innerText();
    H.assert.match(m, /Red Sea Builders/); H.assert.match(m, /Approved by CEO/); H.assert.match(m, /HDG Pipe 60\.3/); H.assert.match(m, /VAT 15%/); H.assert.match(m, /PO-RSB-77/); H.assert.match(m, /Ahmed Ali/);
    H.ok('document view: party, workflow stage, items, taxes, customer PO, sales person');
    H.assert.match(m, /DN-001/); H.assert.equal((m.match(/DN-001/g) || []).length, 1); H.assert.match(m, /QTN-002/); H.assert.match(m, /PO-001/); H.ok('linked quotation, delivery note (once) and purchase order');
    H.assert.match(m, /split delivery/); H.assert.doesNotMatch(m, /<b>/); H.ok('comments shown as plain text');
    await H.shot(t.page, 'state-document-1440', { fullPage: false });
    await t.page.keyboard.press('Escape'); H.assert.equal(await t.$('.dms-modal').count(), 0);
    /* find by number: unknown -> not found, partial -> list of hits */
    await t.$('[data-act="tab"][data-v="overview"]').click(); await t.idle();
    await t.$('[data-find="k"]').selectOption('qtn'); await t.$('[data-find="q"]').fill('QTN-00'); await t.$('[data-act="find"]').click(); await t.idle();
    H.assert.equal(await t.$('.cr-hits li').count(), 3); H.ok('find: a partial number lists the matching quotations');
    await t.$('[data-find="q"]').fill('QTN-001'); await t.$('[data-find="q"]').press('Enter'); await t.idle();
    const q1 = await t.$('.dms-modal').innerText(); H.assert.match(q1, /Gulf Steel Co/); H.assert.match(q1, /Omar Saleh/); H.assert.match(q1, /Scaffold tube/); H.ok('find: Enter on an exact number opens that quotation');
    await t.page.keyboard.press('Escape');
    await t.page.evaluate(() => {}); await t.$('[data-act="tab"][data-v="so"]').click(); await t.idle();
    await t.$('[data-tbl="t_so"] button[data-v="doc:so:SO-002"]').click(); await t.idle();
    H.assert.match(await t.$('.dms-modal').innerText(), /does not exist/); H.ok('a document the server cannot find shows a clear message'); await t.page.keyboard.press('Escape');
  }
});
