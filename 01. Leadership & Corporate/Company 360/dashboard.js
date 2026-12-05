/* Company 360 — Frappe Custom HTML Block (Script field). One block, placed in five workspaces (company-dmg, company-aldam-alafdal,
   company-asas-al-daam, company-dmcc, company-qimmah); the workspace route picks the company, and the switcher changes it in place.
   Data: Server Script API `ceo_company_360` (action=summary) — read-only; DMCC's own system through `dmcc_dashboard_proxy`.
   Colours come from each company's letterhead logo (logos uploaded as /files/ceo-logo-*.png). */
(function () {
  'use strict';
  const root = typeof root_element !== 'undefined' ? root_element : document;
  const host = root.querySelector('#company-360');
  if (!host) return;
  if (host.c3Dispose) host.c3Dispose();
  const controller = new AbortController();
  let disposed = false, gen = 0;
  host.c3Dispose = () => { disposed = true; gen++; controller.abort(); };
  /* Keys typed in a field stop here: past the shadow root Frappe sees the block, not the field, and its global
     shortcuts would send the keystrokes to the ERP search bar (same guard as the DM kit). */
  ['keydown', 'keypress', 'keyup'].forEach(type => host.addEventListener(type, ev => { const n = ev.composedPath ? ev.composedPath()[0] : ev.target; if (n && (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) || n.isContentEditable)) ev.stopPropagation(); }));

  const COS = [
    { key: 'dmg', company: 'Durar Masagh Trading Company', short: 'DMG', name: 'Durar Masagh Trading Co.', line: 'Building materials, industrial supply & scaffolding', slug: 'company-dmg' },
    { key: 'bss', company: 'AlDam AlAfdal for Building Materials Co', short: 'AlDam AlAfdal', name: 'AlDam AlAfdal Building Materials Co.', line: 'Best Support · building materials', slug: 'company-aldam-alafdal' },
    { key: 'aadrec', company: 'Asas Al Daam Rental Equipment Co.', short: 'Asas Al Daam', name: 'Asas Al-Daam Rental Equipment Co.', line: 'Basic Support · equipment rental', slug: 'company-asas-al-daam' },
    { key: 'dmcc', company: 'Durar Masagh Contracting Co.', short: 'DMCC', name: 'Durar Masagh Contracting Co.', line: 'Contracting and scaffolding rental', slug: 'company-dmcc' },
    { key: 'qdcc', company: 'Qimmah Dynamic Contracting Company', short: 'Qimmah', name: 'Qimmah Dynamic Contracting Co.', line: 'Contracting', slug: 'company-qimmah' }
  ];
  const logo = k => '/files/ceo-logo-' + k + '.png';
  const AR = {
    'This month': 'هذا الشهر', 'Last month': 'الشهر الماضي', 'This quarter': 'هذا الربع', 'Year to date': 'منذ بداية السنة', 'Last 12 months': 'آخر 12 شهرًا', 'Refresh': 'تحديث',
    'Net sales': 'صافي المبيعات', 'Received': 'المحصل', 'Receivables': 'الذمم المدينة', 'Payables': 'الذمم الدائنة', 'Cash & bank': 'النقد والبنوك', 'Stock value': 'قيمة المخزون', 'Employees': 'الموظفون',
    'Sales': 'المبيعات', 'Pipeline': 'خط المبيعات', 'Collections & cash': 'التحصيل والنقد', 'Purchasing': 'المشتريات', 'Stock': 'المخزون', 'Manufacturing': 'التصنيع', 'Deliveries': 'التوصيل',
    'People & payroll': 'الموظفون والرواتب', 'Projects': 'المشاريع', 'Registrations & licences': 'السجلات والتراخيص', 'Open signals': 'المؤشرات المفتوحة', 'Open list': 'فتح القائمة',
    'vs previous period': 'مقابل الفترة السابقة', 'vs last year': 'مقابل العام الماضي', 'overdue': 'متأخر', 'Overdue': 'متأخر', 'Top customers': 'أكبر العملاء', 'By item department': 'حسب قسم الصنف',
    'By salesperson location': 'حسب موقع المندوب', 'Sales per month, last 12 months': 'المبيعات شهريًا، آخر 12 شهرًا', 'Receipts per month, last 12 months': 'التحصيل شهريًا، آخر 12 شهرًا',
    'Ageing': 'الأعمار', 'Largest overdue customers': 'أكبر العملاء المتأخرين', 'Largest supplier balances': 'أكبر أرصدة الموردين', 'Bank and cash accounts': 'حسابات البنوك والنقد',
    'Warehouses': 'المستودعات', 'No records for this company in this period.': 'لا توجد سجلات لهذه الشركة في هذه الفترة.', 'Section unavailable:': 'القسم غير متاح:',
    'This company has almost no transactions in the ERP.': 'لا تكاد توجد معاملات لهذه الشركة في النظام.', 'Last ledger entry': 'آخر قيد', 'none': 'لا يوجد',
    'Quotations issued': 'عروض الأسعار الصادرة', 'turned into orders': 'تحولت إلى طلبات', 'Open quotations': 'عروض أسعار مفتوحة', 'Sales orders booked': 'أوامر البيع', 'Still to deliver': 'متبقٍ للتسليم',
    'Still to bill': 'متبقٍ للفوترة', 'Late orders': 'طلبات متأخرة', 'Paid out': 'المدفوع', 'Orders placed': 'أوامر الشراء', 'Not yet received': 'لم يُستلم بعد', 'Past required date': 'بعد التاريخ المطلوب',
    'Supplier invoices': 'فواتير الموردين', 'Open purchase requests': 'طلبات شراء مفتوحة', 'Items in stock': 'أصناف بالمخزون', 'Negative stock': 'مخزون سالب', 'Work orders': 'أوامر العمل', 'Produced': 'المنتج',
    'Late work orders': 'أوامر عمل متأخرة', 'Delivery trips': 'رحلات التوصيل', 'Delivery notes': 'إشعارات التسليم', 'Delivered value': 'قيمة المسلَّم', 'Active': 'نشط', 'Joined': 'انضموا', 'Left': 'غادروا',
    'Payroll (net)': 'الرواتب (صافي)', 'Open leave requests': 'طلبات إجازة مفتوحة', 'Expense claims': 'المصروفات', 'Open projects': 'مشاريع مفتوحة', 'Late tasks': 'مهام متأخرة',
    'Expired': 'منتهي', 'Within 90 days': 'خلال 90 يومًا', 'Active facilities': 'مرافق نشطة', 'days left': 'يوم متبقٍ', 'days ago': 'يوم مضى', 'No open signals for this company.': 'لا توجد مؤشرات مفتوحة لهذه الشركة.',
    'All signals': 'كل المؤشرات', 'DMCC system (external)': 'نظام DMCC (خارجي)', 'Invoices in period': 'فواتير الفترة', 'Balance due': 'الرصيد المستحق', 'Quotations in period': 'عروض الفترة',
    'Active projects': 'مشاريع نشطة', 'Read-only. Amounts in SAR before VAT unless stated. Balances are as of today.': 'للقراءة فقط. المبالغ بالريال قبل الضريبة ما لم يُذكر. الأرصدة حتى اليوم.',
    'Not set': 'غير محدد', 'Invoices': 'الفواتير', 'Nothing recorded in this period:': 'لا شيء مسجل في هذه الفترة:', 'Could not load:': 'تعذر التحميل:', 'Retry': 'إعادة المحاولة', 'Company': 'الشركة', 'Period': 'الفترة', 'Language': 'اللغة', 'Bank': 'بنك', 'Cash': 'نقد'
  };
  const S = { co: '', period: 'ytd', lang: 'en', data: {}, busy: false, err: '', dmcc: null };
  try { const s = JSON.parse(localStorage.getItem('c3-state') || '{}'); if (s.period) S.period = s.period; if (s.lang) S.lang = s.lang; } catch (e) { /* optional */ }
  const persist = () => { try { localStorage.setItem('c3-state', JSON.stringify({ period: S.period, lang: S.lang })); } catch (e) { /* optional */ } };
  const t = s => (S.lang === 'ar' && AR[s]) || s;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const loc = () => (S.lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB');
  const n0 = v => (v == null || isNaN(v) ? '—' : Number(v).toLocaleString(loc(), { maximumFractionDigits: 0 }));
  function sar(v) {
    if (v == null || isNaN(v)) return '—';
    const a = Math.abs(v), s = a >= 1e6 ? (v / 1e6).toLocaleString(loc(), { maximumFractionDigits: 2 }) + 'M' : a >= 1e4 ? (v / 1e3).toLocaleString(loc(), { maximumFractionDigits: 1 }) + 'K' : Number(v).toLocaleString(loc(), { maximumFractionDigits: 0 });
    return '<bdi>SAR ' + s + '</bdi>';
  }
  const chg = (a, b) => { if (!b) return '<span class="muted">—</span>'; const p = 100 * (a - b) / Math.abs(b); return '<span class="' + (p < 0 ? 'neg' : 'pos') + '">' + (p > 0 ? '+' : '') + p.toLocaleString(loc(), { maximumFractionDigits: 1 }) + '%</span>'; };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const today = () => (window.frappe && frappe.datetime ? frappe.datetime.get_today() : new Date().toISOString().slice(0, 10));
  function range(p) {
    const d = today(), y = +d.slice(0, 4), m = +d.slice(5, 7), pad = x => String(x).padStart(2, '0'), last = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    if (p === 'month') return [d.slice(0, 8) + '01', d];
    if (p === 'last') { const yy = m === 1 ? y - 1 : y, mm = m === 1 ? 12 : m - 1; return [yy + '-' + pad(mm) + '-01', yy + '-' + pad(mm) + '-' + pad(last(yy, mm))]; }
    if (p === 'quarter') { const q = Math.floor((m - 1) / 3) * 3 + 1; return [y + '-' + pad(q) + '-01', d]; }
    if (p === '12m') { const s = new Date(Date.UTC(y, m - 12, 1)); return [s.toISOString().slice(0, 10), d]; }
    return [y + '-01-01', d];
  }
  const PERIODS = [['month', 'This month'], ['last', 'Last month'], ['quarter', 'This quarter'], ['ytd', 'Year to date'], ['12m', 'Last 12 months']];
  const slug = dt => '/app/' + dt.toLowerCase().replace(/ /g, '-');
  const listLink = (dt, extra) => slug(dt) + '?company=' + encodeURIComponent(cur().company) + (extra || '');
  const cur = () => COS.find(c => c.key === S.co) || COS[0];

  function pickCompany() {
    const path = (location.pathname || '').toLowerCase(), q = new URLSearchParams(location.search).get('company');
    const byQ = q && COS.find(c => c.key === q.toLowerCase() || c.company === q);
    if (byQ) return byQ.key;
    const bySlug = COS.find(c => path.indexOf('/app/' + c.slug) === 0);
    return bySlug ? bySlug.key : 'dmg';
  }

  async function post(method, params) {
    const res = await fetch('/api/method/' + method, { method: 'POST', body: new URLSearchParams(params), credentials: 'same-origin', signal: controller.signal, headers: { 'X-Frappe-CSRF-Token': (window.frappe && frappe.csrf_token) || '', Accept: 'application/json' } });
    let data = null; try { data = await res.json(); } catch (e) { /* non-JSON */ }
    if (!res.ok || !data || data.exc) {
      let msg = 'HTTP ' + res.status;
      try { const sm = JSON.parse((data && data._server_messages) || '[]'); if (sm.length) msg = JSON.parse(sm[sm.length - 1]).message || msg; } catch (e) { /* keep */ }
      throw new Error(String(msg).replace(/<[^>]+>/g, ''));
    }
    return data.message;
  }
  const dkey = () => S.co + '|' + range(S.period).join('|');
  async function load(force) {
    const k = dkey(), my = ++gen;
    if (S.data[k] && !force) { render(); return; }
    S.busy = true; S.err = ''; render();
    try {
      const r = range(S.period), d = await post('ceo_company_360', { action: 'summary', company: cur().company, from_date: r[0], to_date: r[1] });
      if (my !== gen || disposed) return; S.data[k] = d;
    } catch (e) { if (disposed || e.name === 'AbortError') return; if (my === gen) S.err = e.message; }
    S.busy = false; render();
    if (S.co === 'dmcc') loadDMCC();
  }
  async function loadDMCC() {
    const k = range(S.period).join('|');
    if (S.dmcc && S.dmcc.k === k) return;
    S.dmcc = { k, busy: true }; render();
    try {
      const all = {};
      for (const e of ['Invoice', 'Quotation', 'Project']) {
        let rows = [], total = 0;
        do { const page = await post('dmcc_dashboard_proxy', { entity: e, limit: '500', skip: String(rows.length) }); rows = rows.concat(page.data || []); total = +page.total || 0; if (!(page.data || []).length) break; } while (rows.length < total && rows.length < 5000);
        all[e] = rows;
      }
      const r = range(S.period), inP = d => d && String(d).slice(0, 10) >= r[0] && String(d).slice(0, 10) <= r[1];
      const inv = all.Invoice.filter(x => inP(x.invoice_date)), q = all.Quotation.filter(x => inP(String(x.created_date || '').slice(0, 10)));
      S.dmcc = { k, invoices: inv.length, invoiced: inv.reduce((a, x) => a + (+x.subtotal || 0), 0), balance: all.Invoice.reduce((a, x) => a + (+x.balance_due || 0), 0),
        quotes: q.length, quoted: q.reduce((a, x) => a + (+x.subtotal || 0), 0), active: all.Project.filter(x => String(x.status).toLowerCase() === 'active').length, projects: all.Project.length };
    } catch (e) { if (disposed || e.name === 'AbortError') return; S.dmcc = { k, err: e.message }; }
    render();
  }

  /* ---------- building blocks ---------- */
  const kpi = (label, value, sub, bad) => '<div class="c3-kpi' + (bad ? ' bad' : '') + '"><span>' + esc(t(label)) + '</span><b class="c3-v">' + value + '</b><small>' + (sub || '&nbsp;') + '</small></div>';
  const fact = (label, value) => '<div class="c3-fact"><span>' + esc(t(label)) + '</span><b>' + value + '</b></div>';
  function sec(title, body, link, meta, wide) {
    return '<section class="c3-sec' + (wide ? ' wide' : '') + '"><header><h3>' + esc(t(title)) + '</h3>' + (meta ? '<span class="c3-meta">' + meta + '</span>' : '') + (link ? '<a href="' + esc(link) + '">' + esc(t('Open list')) + ' ↗</a>' : '') + '</header>' + body + '</section>';
  }
  function bars(rows, fmt, badF) {
    rows = (rows || []).filter(r => r.value);
    if (!rows.length) return '<p class="c3-empty">' + esc(t('No records for this company in this period.')) + '</p>';
    const mx = Math.max(...rows.map(r => Math.abs(r.value)));
    return '<div class="c3-bars">' + rows.map((r, i) => '<div class="c3-bar"><span title="' + esc(r.label) + '">' + esc(t(r.label || 'Not set')) + '</span><span class="c3-track"><i class="' + (badF && badF(r, i) ? 'bad' : '') + '" style="width:' + (100 * Math.abs(r.value) / mx).toFixed(1) + '%"></i></span><b>' + (fmt || sar)(r.value, r) + '</b></div>').join('') + '</div>';
  }
  function cols(vals, labels, title) {
    if (!vals || !vals.some(v => v)) return '';
    const W = 240, H = 90, n = vals.length, mx = Math.max(1, ...vals), bw = W / n;
    const lab = l => /^\d{4}-\d{2}$/.test(l) ? t(MON[+l.slice(5, 7) - 1]) + ' ' + l.slice(2, 4) : l;
    return '<p class="c3-sub">' + esc(t(title)) + '</p><svg class="c3-cols" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(t(title) + ': ' + vals.map((v, i) => lab(labels[i]) + ' ' + Math.round(v)).join(', ')) + '">'
      + vals.map((v, i) => { const h = Math.max(v ? 1.5 : 0, (H - 2) * v / mx); return '<rect class="' + (i === n - 1 ? 'p' : '') + '" x="' + (i * bw + 2).toFixed(1) + '" y="' + (H - h).toFixed(1) + '" width="' + Math.max(1, bw - 4).toFixed(1) + '" height="' + h.toFixed(1) + '"><title>' + esc(lab(labels[i]) + ': SAR ' + Math.round(v).toLocaleString('en')) + '</title></rect>'; }).join('')
      + '</svg><div class="c3-axis"><span>' + esc(lab(labels[0])) + '</span><span>' + esc(lab(labels[n - 1])) + '</span></div>';
  }
  const bad = s => !s || s.state === 'unavailable';
  /* a section is shown when it failed (to say why) or holds any non-zero figure */
  const nz = v => (typeof v === 'number' ? v !== 0 : Array.isArray(v) ? v.some(nz) : v && typeof v === 'object' ? Object.keys(v).some(k => k !== 'days' && nz(v[k])) : false);
  const show = o => bad(o) || Object.keys(o).some(k => k !== 'state' && nz(o[k]));
  const unavailable = s => '<p class="c3-err">' + esc(t('Section unavailable:')) + ' ' + esc((s && s.message) || '') + '</p>';

  /* ---------- views ---------- */
  function header(d) {
    const c = cur(), info = d && d.company_info && !bad(d.company_info) ? d.company_info : null;
    return '<div class="c3-head"><span class="c3-logo"><img src="' + esc(logo(c.key)) + '" alt="' + esc(c.name + ' logo') + '"></span><div class="c3-title"><h2>' + esc(c.name) + '</h2><p>' + esc(t(c.line))
      + (info ? ' · ' + esc(info.abbr) + (info.parent ? ' · ' + esc(info.parent) : '') : '') + '</p></div><div class="c3-tools">'
      + '<label><span class="sr-only">' + t('Period') + '</span><select data-period>' + PERIODS.map(p => '<option value="' + p[0] + '"' + (S.period === p[0] ? ' selected' : '') + '>' + esc(t(p[1])) + '</option>').join('') + '</select></label>'
      + '<button type="button" class="c3-hbtn" data-refresh title="' + esc(t('Refresh')) + '" aria-label="' + esc(t('Refresh')) + '">↻</button>'
      + '<span role="group" aria-label="' + esc(t('Language')) + '"><button type="button" class="c3-hbtn" data-lang="en" aria-pressed="' + (S.lang === 'en') + '">EN</button> <button type="button" class="c3-hbtn" data-lang="ar" aria-pressed="' + (S.lang === 'ar') + '">ع</button></span></div></div>'
      + '<nav class="c3-cos" aria-label="' + esc(t('Company')) + '">' + COS.map(x => '<button type="button" class="c3-co" data-co="' + x.key + '" aria-current="' + (x.key === S.co) + '"><img src="' + esc(logo(x.key)) + '" alt=""><span>' + esc(x.short) + '</span></button>').join('') + '</nav>';
  }
  function body(d) {
    const s = d.sales || {}, p = d.pipeline || {}, ca = d.cash || {}, rc = d.receivables || {}, py = d.payables || {}, pu = d.purchasing || {}, st = d.stock || {}, mf = d.manufacturing || {}, dl = d.deliveries || {}, pe = d.people || {}, pr = d.projects || {}, cp = d.compliance || {}, sg = d.signals || {}, info = d.company_info || {};
    const quiet = !bad(s) && !s.net && !bad(rc) && !rc.total && !bad(st) && !st.value && !bad(pe) && !pe.active;
    let h = quiet ? '<div class="c3-note">' + esc(t('This company has almost no transactions in the ERP.')) + ' ' + esc(t('Last ledger entry')) + ': <b>' + esc(info.last_entry || t('none')) + '</b>.' + (S.co === 'dmcc' ? ' ' + esc(t('DMCC system (external)')) + ' ↓' : '') + '</div>' : '';
    h += '<div class="c3-kpis">' + kpi('Net sales', sar(s.net), chg(s.net, s.prev) + ' ' + esc(t('vs previous period')) + ' · ' + chg(s.net, s.last_year) + ' ' + esc(t('vs last year')))
      + kpi('Received', sar(ca.received), esc(t('Paid out')) + ' ' + sar(ca.paid)) + kpi('Receivables', sar(rc.total), sar(rc.overdue) + ' ' + esc(t('overdue')), rc.overdue > 0.5 * (rc.total || 0) && rc.overdue > 0)
      + kpi('Payables', sar(py.total), sar(py.overdue) + ' ' + esc(t('overdue'))) + kpi('Cash & bank', sar(ca.balance), esc(t('Bank')) + ' ' + sar(ca.bank) + ' · ' + esc(t('Cash')) + ' ' + sar(ca.cash))
      + kpi('Stock value', sar(st.value), n0(st.warehouses) + ' ' + esc(t('Warehouses'))) + kpi('Employees', n0(pe.active), n0(pe.joined) + ' ' + esc(t('Joined')) + ' · ' + n0(pe.left) + ' ' + esc(t('Left'))) + '</div>';
    if (S.co === 'dmcc') h += dmccSec();
    const empty = [];
    h += '<div class="c3-grid">';
    h += !show(s) ? (empty.push(t('Sales')), '') : sec('Sales', bad(s) ? unavailable(s) : '<div class="c3-facts">' + fact('Net sales', sar(s.net)) + fact('Invoices', n0(s.invoices)) + '</div>' + cols(s.monthly, s.months, 'Sales per month, last 12 months')
      + '<p class="c3-sub">' + esc(t('Top customers')) + '</p>' + bars(s.customers) + '<p class="c3-sub">' + esc(t('By item department')) + '</p>' + bars(s.departments) + '<p class="c3-sub">' + esc(t('By salesperson location')) + '</p>' + bars(s.locations), listLink('Sales Invoice'), '', true);
    h += !show(p) ? (empty.push(t('Pipeline')), '') : sec('Pipeline', bad(p) ? unavailable(p) : '<div class="c3-facts">' + fact('Quotations issued', n0(p.quotes) + ' · ' + sar(p.quotes_value)) + fact('turned into orders', p.quotes ? Math.round(100 * p.quotes_won / p.quotes) + '%' : '—')
      + fact('Open quotations', n0(p.open_quotes) + ' · ' + sar(p.open_quotes_value)) + fact('Sales orders booked', n0(p.orders) + ' · ' + sar(p.orders_value)) + fact('Still to deliver', sar(p.to_deliver)) + fact('Still to bill', sar(p.to_bill))
      + fact('Late orders', '<span class="' + (p.late_orders ? 'neg' : '') + '">' + n0(p.late_orders) + '</span>') + '</div>', listLink('Quotation'));
    h += !show(ca) ? (empty.push(t('Collections & cash')), '') : sec('Collections & cash', bad(ca) ? unavailable(ca) : '<div class="c3-facts">' + fact('Received', sar(ca.received)) + fact('Paid out', sar(ca.paid)) + fact('Cash & bank', sar(ca.balance)) + '</div>' + cols(ca.monthly, ca.months, 'Receipts per month, last 12 months')
      + '<p class="c3-sub">' + esc(t('Bank and cash accounts')) + '</p>' + bars(ca.accounts, null, r => r.value < 0), listLink('Payment Entry'));
    h += !show(rc) ? (empty.push(t('Receivables')), '') : sec('Receivables', bad(rc) ? unavailable(rc) : '<div class="c3-facts">' + fact('Receivables', sar(rc.total)) + fact('Overdue', '<span class="neg">' + sar(rc.overdue) + '</span>') + '</div><p class="c3-sub">' + esc(t('Ageing')) + '</p>' + bars(rc.ageing, null, (r, i) => i >= 2)
      + '<p class="c3-sub">' + esc(t('Largest overdue customers')) + '</p>' + bars(rc.top, (v, r) => sar(v) + ' · ' + n0(r.days) + ' ' + esc(t('days ago'))), listLink('Sales Invoice', '&outstanding_amount=%5B%22%3E%22%2C0%5D'));
    h += !show(py) ? (empty.push(t('Payables')), '') : sec('Payables', bad(py) ? unavailable(py) : '<div class="c3-facts">' + fact('Payables', sar(py.total)) + fact('Overdue', sar(py.overdue)) + '</div><p class="c3-sub">' + esc(t('Ageing')) + '</p>' + bars(py.ageing, null, (r, i) => i >= 3)
      + '<p class="c3-sub">' + esc(t('Largest supplier balances')) + '</p>' + bars(py.top), listLink('Purchase Invoice', '&outstanding_amount=%5B%22%3E%22%2C0%5D'));
    h += !show(pu) ? (empty.push(t('Purchasing')), '') : sec('Purchasing', bad(pu) ? unavailable(pu) : '<div class="c3-facts">' + fact('Orders placed', n0(pu.orders) + ' · ' + sar(pu.orders_value)) + fact('Not yet received', sar(pu.open_value)) + fact('Past required date', '<span class="' + (pu.late_value ? 'neg' : '') + '">' + sar(pu.late_value) + '</span>')
      + fact('Supplier invoices', sar(pu.invoiced)) + fact('Open purchase requests', n0(pu.open_requests)) + '</div>', listLink('Purchase Order'));
    h += !show(st) ? (empty.push(t('Stock')), '') : sec('Stock', bad(st) ? unavailable(st) : '<div class="c3-facts">' + fact('Stock value', sar(st.value)) + fact('Items in stock', n0(st.items)) + fact('Negative stock', '<span class="' + (st.negative ? 'neg' : '') + '">' + n0(st.negative) + '</span>') + '</div>'
      + '<p class="c3-sub">' + esc(t('Warehouses')) + '</p>' + bars(st.top), listLink('Warehouse'));
    h += !show(mf) ? (empty.push(t('Manufacturing')), '') : sec('Manufacturing', bad(mf) ? unavailable(mf) : (mf.orders ? '<div class="c3-facts">' + fact('Work orders', n0(mf.orders)) + fact('Produced', n0(mf.produced) + ' / ' + n0(mf.qty)) + fact('Late work orders', '<span class="' + (mf.late ? 'neg' : '') + '">' + n0(mf.late) + '</span>') + '</div>' + bars(mf.statuses, v => n0(v)) : '<p class="c3-empty">' + esc(t('No records for this company in this period.')) + '</p>'), listLink('Work Order'));
    h += !show(dl) ? (empty.push(t('Deliveries')), '') : sec('Deliveries', bad(dl) ? unavailable(dl) : '<div class="c3-facts">' + fact('Delivery notes', n0(dl.notes)) + fact('Delivered value', sar(dl.delivered)) + fact('Delivery trips', n0(dl.trip_count)) + '</div>' + (dl.trip_count ? bars(dl.trips, v => n0(v)) : ''), listLink('Delivery Note'));
    h += !show(pe) ? (empty.push(t('People & payroll')), '') : sec('People & payroll', bad(pe) ? unavailable(pe) : '<div class="c3-facts">' + fact('Active', n0(pe.active)) + fact('Joined', n0(pe.joined)) + fact('Left', n0(pe.left)) + fact('Payroll (net)', sar(pe.payroll)) + fact('Open leave requests', n0(pe.open_leave)) + fact('Expense claims', sar(pe.expenses)) + '</div>'
      + (pe.active ? bars(pe.departments, v => n0(v)) : ''), listLink('Employee', '&status=Active'));
    h += !show(pr) ? (empty.push(t('Projects')), '') : sec('Projects', bad(pr) ? unavailable(pr) : '<div class="c3-facts">' + fact('Open projects', n0(pr.open)) + fact('Late tasks', '<span class="' + (pr.late_tasks ? 'neg' : '') + '">' + n0(pr.late_tasks) + '</span>') + '</div>' + bars(pr.statuses, v => n0(v)), listLink('Project'));
    h += sec('Registrations & licences', bad(cp) ? unavailable(cp) : '<div class="c3-facts">' + fact('Expired', '<span class="' + (cp.expired ? 'neg' : '') + '">' + n0(cp.expired) + '</span>') + fact('Within 90 days', n0(cp.within_90)) + fact('Active facilities', n0(cp.facilities)) + '</div>'
      + (cp.items && cp.items.length ? '<div class="c3-list">' + cp.items.map(i => '<div class="c3-li"><span>' + esc(i.kind) + ' · <span class="muted">' + esc(i.name) + '</span></span><span class="c3-tag' + (i.days < 30 ? ' bad' : '') + '">' + esc(i.date) + ' · ' + n0(Math.abs(i.days)) + ' ' + esc(t(i.days < 0 ? 'days ago' : 'days left')) + '</span></div>').join('') + '</div>' : '<p class="c3-empty">' + esc(t('No records for this company in this period.')) + '</p>'), '/app/dm-companies-management');
    h += sec('Open signals', bad(sg) ? unavailable(sg) : (sg.items && sg.items.length ? '<div class="c3-list">' + sg.items.map(i => '<div class="c3-li"><span>' + esc(i.title) + '</span><span class="c3-tag">' + esc(i.kind) + ' · ' + n0(i.score) + '</span></div>').join('') + '</div>' : '<p class="c3-empty">' + esc(t('No open signals for this company.')) + '</p>'), '/app/ceo-command-centre?tab=signals');
    h += '</div>' + (empty.length ? '<p class="c3-foot"><b>' + esc(t('Nothing recorded in this period:')) + '</b> ' + esc(empty.join(' · ')) + '</p>' : '') + '<p class="c3-foot">' + esc(t('Read-only. Amounts in SAR before VAT unless stated. Balances are as of today.')) + ' ' + esc(d.from_date + ' – ' + d.to_date) + '</p>';
    return h;
  }
  function dmccSec() {
    const x = S.dmcc;
    const b = !x || x.busy ? '<div class="c3-skel"><i style="height:50px"></i></div>' : x.err ? '<p class="c3-err">' + esc(t('Could not load:')) + ' ' + esc(x.err) + '</p>'
      : '<div class="c3-facts">' + fact('Invoices in period', n0(x.invoices) + ' · ' + sar(x.invoiced)) + fact('Balance due', sar(x.balance)) + fact('Quotations in period', n0(x.quotes) + ' · ' + sar(x.quoted)) + fact('Active projects', n0(x.active) + ' / ' + n0(x.projects)) + '</div>';
    return '<div class="c3-gap">' + sec('DMCC system (external)', b, '/app/dmcc-dashboard', '', true) + '</div>';
  }
  function render() {
    if (disposed) return;
    host.setAttribute('data-co', S.co); host.setAttribute('dir', S.lang === 'ar' ? 'rtl' : 'ltr'); host.setAttribute('lang', S.lang);
    const d = S.data[dkey()];
    let h = header(d);
    if (S.err && !d) h += '<div class="c3-note bad">' + esc(t('Could not load:')) + ' ' + esc(S.err) + ' <button type="button" class="c3-co" data-refresh>' + esc(t('Retry')) + '</button></div>';
    else if (!d) h += '<div class="c3-skel"><i></i><i></i><i></i></div>';
    else h += '<div' + (S.busy ? ' class="c3-dim" aria-busy="true"' : '') + '>' + body(d) + '</div>';
    const focus = root.activeElement && root.activeElement.getAttribute ? (root.activeElement.getAttribute('data-co') || root.activeElement.getAttribute('data-lang') || (root.activeElement.hasAttribute('data-period') ? 'period' : '')) : '';
    host.innerHTML = h;
    if (focus) { const el = host.querySelector(focus === 'period' ? '[data-period]' : '[data-co="' + focus + '"], [data-lang="' + focus + '"]'); if (el) el.focus({ preventScroll: true }); }
  }
  host.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b || !host.contains(b)) return;
    if (b.dataset.co) { if (b.dataset.co !== S.co) { S.co = b.dataset.co; S.err = ''; load(); } return; }
    if (b.dataset.lang) { S.lang = b.dataset.lang; persist(); render(); return; }
    if (b.hasAttribute('data-refresh')) { S.dmcc = null; load(true); }
  });
  host.addEventListener('change', ev => { if (ev.target.matches('[data-period]')) { S.period = ev.target.value; persist(); load(); } });
  const syncTheme = () => host.classList.toggle('c3-dark', document.documentElement.getAttribute('data-theme') === 'dark');
  syncTheme();
  const mo = new MutationObserver(syncTheme); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const prevDispose = host.c3Dispose; host.c3Dispose = () => { prevDispose(); mo.disconnect(); };
  S.co = pickCompany();
  load();
})();
