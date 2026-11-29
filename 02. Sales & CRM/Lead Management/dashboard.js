/* ===== DM Group KSA — Lead Management — SCRIPT field · v2 =====
   Leads Generation List (frappe.client.get_list, the user's permissions) and Server Script "bulk_allocate_leads"
   (unchanged; actions report_lead_ids, report_allocations, search_salespersons, unassign_allocations, fu_monitor,
   fu_history, and the plain call that allocates). Writes are only the two v1 coordinator actions: allocate selected leads
   and unassign allocations with a reason. Built on the DM dashboard standard; the shared runtime between the
   "DMS kit" markers is generated from tools/erp/kit/dms-kit.js (edit the kit and run build_kit.py, not the copy). */
(function () {
  'use strict';
  var APP = {
    key: '__dmsLeadMgmt',
    period: false,
    tabs: [
      { id: 'overview', en: 'Overview', ar: 'نظرة عامة' }, { id: 'leads', en: 'Leads', ar: 'العملاء المحتملون' }, { id: 'report', en: 'Detailed report', ar: 'التقرير التفصيلي' },
      { id: 'followups', en: 'Follow-up monitoring', ar: 'متابعة المتابعات' }, { id: 'crm', en: 'CRM pipeline', ar: 'مسار العملاء' }, { id: 'actions', en: 'Actions pending', ar: 'الإجراءات المعلقة' }
    ],
    filters: [
      { k: 'from', en: 'Lead date from', ar: 'تاريخ العميل من', type: 'date', label: function (v) { return v; } },
      { k: 'to', en: 'Lead date to', ar: 'تاريخ العميل إلى', type: 'date', label: function (v) { return v; } },
      { k: 'city', en: 'City', ar: 'المدينة', options: function () { return [{ v: '__none__', l: tr('Missing city', 'بدون مدينة') }].concat(REF.cities); } },
      { k: 'source', en: 'Source', ar: 'المصدر', options: function () { return [{ v: '__none__', l: tr('Not set', 'غير محدد') }].concat(REF.sources); } },
      { k: 'sp', en: 'Assigned salesperson', ar: 'المندوب', options: function () { return REF.sps; } },
      { k: 'alloc', en: 'Allocation', ar: 'التوزيع', options: function () { return [{ v: 'assigned', l: tr('Assigned', 'موزع') }, { v: 'unassigned', l: tr('Unassigned', 'غير موزع') }]; } },
      { k: 'q', en: 'Search', ar: 'بحث', type: 'text', ph: ['Lead ID, company, contact, email or phone', 'رقم العميل، الشركة، جهة الاتصال، البريد أو الهاتف'] }
    ],
    sources: ['ov'],
    dtLabels: { 'Leads Generation List': ['Lead', 'عميل محتمل'] },
    title: function () { return tr('Lead Management', 'إدارة العملاء المحتملين'); },
    stamp: function () { return tr('Lead generation, allocation and follow-up', 'توليد العملاء والتوزيع والمتابعة'); },
    filterNote: function () { return tr('Dates use the lead record field "Date". Assigned = at least one current allocation; Unassigned = never allocated. Salesperson and allocation filters need coordinator access.', 'التواريخ من حقل "Date" في سجل العميل. موزع = توزيع حالي واحد على الأقل؛ غير موزع = لم يوزع مطلقًا. مرشحا المندوب والتوزيع يحتاجان صلاحية منسق.'); },
    load: function () { loadAll(); },
    onFilters: function () { EXTRA = null; },
    onTab: function (id) { if (id === 'report' && !D.rids && !D.ridsErr) { rApply(); } },
    actions: function () { return actModel(actSpecs(), 'act', actClient()); },
    banner: function () { return banner(); },
    content: function (t, AM) { return ({ overview: tabOverview, leads: tabLeads, report: tabReport, followups: tabFu, crm: tabLCCrm, actions: tabActions })[t](AM); },
    drill: function (id) { return drill(id); },
    onAct: function (a, v, n, id) { return onAct(a, v, n, id); },
    onInput: function (n) { return onInputApp(n); }
  };

  /* ==== DMS kit v1 · generated from tools/erp/kit/dms-kit.js by build_kit.py — edit the kit, not this copy ==== */
  /* Shared runtime for DM dashboards on the standard (toolbar, period, filters, tabs, tables, drill-downs, charts,
     actions pending). Copied into each dashboard.js by tools/erp/kit/build_kit.py; the dashboard defines `APP` before
     this block. Read-only helpers: frappe.client.get_list / frappe.desk.query_report.run under the viewer's permissions. */
  var G = window;
  var ROOT = (typeof root_element !== 'undefined' && root_element) ? root_element : document;
  var HOST = ROOT.querySelector('[data-dms-root]');
  if (!HOST) { return; }
  if (G[APP.key] && typeof G[APP.key].destroy === 'function') { try { G[APP.key].destroy(); } catch (e) { /* ignore */ } }
  var abort = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  var SIG = abort ? { signal: abort.signal } : false;
  var timers = [], destroyed = false, GEN = 0, BOOTED = false, LOADED = '';
  G[APP.key] = { destroy: function () { destroyed = true; GEN++; if (abort) { abort.abort(); } timers.forEach(clearTimeout); timers = []; } };
  var CFG = Object.assign({ conc: 6, pageSize: 25, modalPage: 15, weekStart: 0 }, APP.cfg || {});
  var CUR = 'SAR';
  try { CUR = (frappe.boot.sysdefaults && frappe.boot.sysdefaults.currency) || 'SAR'; } catch (e) { /* default */ }
  var LANG = 'en';
  try { var sv = G.localStorage.getItem('dms_lang'); if (sv === 'ar' || sv === 'en') { LANG = sv; } } catch (e) { /* storage unavailable */ }
  function tr(en, ar) { return LANG === 'ar' ? ar : en; }

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function clean(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function plain(s, n) { return clean(String(s || '').replace(/<[^>]*>/g, ' ')).slice(0, n || 90); }
  function $(sel) { return HOST.querySelector(sel); }
  function later(fn, ms) { var id = setTimeout(function () { if (!destroyed) { fn(); } }, ms); timers.push(id); return id; }
  function bdi(s) { return '<bdi>' + esc(s) + '</bdi>'; }
  function num(n) { return (n == null || isNaN(n)) ? '—' : Math.round(n).toLocaleString('en-US'); }
  function money(v) {
    if (v == null || isNaN(v)) { return '—'; }
    var a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e9) { return s + (a / 1e9).toFixed(2) + 'B'; }
    if (a >= 1e6) { return s + (a / 1e6).toFixed(2) + 'M'; }
    if (a >= 1e4) { return s + (a / 1e3).toFixed(1) + 'K'; }
    return s + Math.round(a).toLocaleString('en-US');
  }
  function amt(v) { return (v == null || isNaN(v)) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function moneyS(v, cur) { return (cur || CUR) + ' ' + money(v); }
  function moneyB(v, cur) { return '<bdi>' + esc(moneyS(v, cur)) + '</bdi>'; }
  function moneyFull(v, cur) { return (v == null || isNaN(v)) ? '' : (cur || CUR) + ' ' + amt(v); }
  function cur$(v, cur) { return '<bdi>' + esc(money(v)) + '<small>' + esc(cur || CUR) + '</small></bdi>'; }
  function pct(n, d, dp) { return (d > 0 && n != null) ? (n / d * 100).toFixed(dp == null ? 1 : dp) + '%' : tr('N/A', 'غير متاح'); }
  function sum(arr, f) { var t = 0; for (var i = 0; i < arr.length; i++) { t += (f ? f(arr[i]) : arr[i]) || 0; } return t; }
  function vals(o) { return Object.keys(o).map(function (k) { return o[k]; }); }
  function uniq(a) { var m = {}; a.forEach(function (x) { if (x) { m[x] = 1; } }); return Object.keys(m).sort(function (x, y) { return x.localeCompare(y); }); }
  function rep(s, n) { var o = ''; for (var i = 0; i < n; i++) { o += s; } return o; }
  function one(r) { return (r && r[0]) || {}; }
  function groupBy(rows, f) { var m = {}; rows.forEach(function (r) { var k = f(r); (m[k] || (m[k] = [])).push(r); }); return m; }
  var NAtxt = function () { return tr('Not assigned', 'غير مُعيَّن'); };

  /* ---------- dates (ERP site time zone, calendar arithmetic) ---------- */
  function siteTz() {
    try {
      if (G.frappe && frappe.boot) {
        if (frappe.boot.time_zone && frappe.boot.time_zone.system) { return frappe.boot.time_zone.system; }
        if (frappe.boot.sysdefaults && frappe.boot.sysdefaults.time_zone) { return frappe.boot.sysdefaults.time_zone; }
      }
    } catch (e) { /* ignore */ }
    return null;
  }
  function siteParts() {
    var tz = siteTz(), o = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }, p;
    if (tz) { o.timeZone = tz; }
    try { p = new Intl.DateTimeFormat('en-CA', o).formatToParts(new Date()); } catch (e) { delete o.timeZone; p = new Intl.DateTimeFormat('en-CA', o).formatToParts(new Date()); }
    var m = {}; p.forEach(function (x) { m[x.type] = x.value; }); if (m.hour === '24') { m.hour = '00'; } return m;
  }
  function parseISO(s) {
    if (!s || typeof s !== 'string') { return null; }
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (!m) { return null; }
    var y = +m[1], mo = +m[2], d = +m[3], ms = Date.UTC(y, mo - 1, d), dt = new Date(ms);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) { return null; }
    return ms;
  }
  function isoOf(ms) { var d = new Date(ms); return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2); }
  function addDays(iso, n) { return isoOf(parseISO(iso) + n * 86400000); }
  function diffDays(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }
  var TODAY = '', STAMP = '';
  function setToday() { var p = siteParts(); TODAY = p.year + '-' + p.month + '-' + p.day; STAMP = p.hour + ':' + p.minute; }
  function monthStart(iso) { return iso.slice(0, 8) + '01'; }
  function monthEnd(iso) { var y = +iso.slice(0, 4), m = +iso.slice(5, 7); return isoOf(Date.UTC(y, m, 0)); }
  function addMonths(iso, n) { var y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n; return isoOf(Date.UTC(y, m, 1)); }
  function weekStartOf(iso) { var dow = new Date(parseISO(iso)).getUTCDay(); return addDays(iso, -((dow - CFG.weekStart + 7) % 7)); }
  function quarterStart(iso) { var m = +iso.slice(5, 7); return iso.slice(0, 5) + ('0' + (Math.floor((m - 1) / 3) * 3 + 1)).slice(-2) + '-01'; }
  function shiftMonths(iso, n) {
    var y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n, d = +iso.slice(8, 10), last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return isoOf(Date.UTC(y, m, Math.min(d, last)));
  }
  function periodRange(key, cf, ct) {
    var t = TODAY, y = t.slice(0, 4), ws = weekStartOf(t), qs = quarterStart(t), lm = addMonths(monthStart(t), -1);
    switch (key) {
      case 'today': return [t, t];
      case 'yesterday': return [addDays(t, -1), addDays(t, -1)];
      case 'week': return [ws, addDays(ws, 6)];
      case 'lastWeek': return [addDays(ws, -7), addDays(ws, -1)];
      case 'month': return [monthStart(t), monthEnd(t)];
      case 'lastMonth': return [lm, monthEnd(lm)];
      case 'quarter': return [qs, monthEnd(addMonths(qs, 2))];
      case 'year': return [y + '-01-01', y + '-12-31'];
      case 'prevYear': return [(y - 1) + '-01-01', (y - 1) + '-12-31'];
      case 'custom': return [cf, ct];
      default: return [y + '-01-01', t];   // ytd
    }
  }
  /* Comparison window: the same span one preset unit earlier; custom ranges compare with the equally long range before. */
  function prevRange(key, from, to) {
    switch (key) {
      case 'today': case 'yesterday': return [addDays(from, -1), addDays(to, -1)];
      case 'week': case 'lastWeek': return [addDays(from, -7), addDays(to, -7)];
      case 'month': case 'lastMonth': return [shiftMonths(from, -1), shiftMonths(to, -1)];
      case 'quarter': return [shiftMonths(from, -3), shiftMonths(to, -3)];
      case 'ytd': case 'year': case 'prevYear': return [shiftMonths(from, -12), shiftMonths(to, -12)];
      default: var n = diffDays(from, to) + 1; return [addDays(from, -n), addDays(from, -1)];
    }
  }
  /* In-progress periods stop at today, so this month to date compares with the same days of last month. */
  function clip(r) { return [r[0], r[1] > TODAY && r[0] <= TODAY ? TODAY : r[1]]; }
  function cmpRanges() { var c = clip(PERIOD); return { cur: c, prev: prevRange(F.period, c[0], c[1]) }; }
  function monthList(from, to) { var out = [], cur = monthStart(from); for (var i = 0; i < 72 && cur <= to; i++) { out.push(cur.slice(0, 7)); cur = addMonths(cur, 1); } return out; }
  function locale() { return LANG === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB'; }
  function fmtDate(iso, yr) {
    try { var o = { day: 'numeric', month: 'short', timeZone: 'UTC' }; if (yr) { o.year = 'numeric'; } return new Intl.DateTimeFormat(locale(), o).format(new Date(parseISO(String(iso).slice(0, 10)))); } catch (e) { return iso; }
  }
  function rangeLabel(r) {
    if (!r || !r[0] || !r[1]) { return ''; }
    return r[0] === r[1] ? fmtDate(r[0], true) : fmtDate(r[0], r[0].slice(0, 4) !== r[1].slice(0, 4)) + ' – ' + fmtDate(r[1], true);
  }
  var PLR = null;
  function daysTxt(n) {
    if (LANG !== 'ar') { return num(n) + (n === 1 ? ' day' : ' days'); }
    var c = 'other'; try { c = (PLR || (PLR = new Intl.PluralRules('ar'))).select(n); } catch (e) { /* generic form */ }
    return c === 'one' ? 'يوم واحد' : c === 'two' ? 'يومان' : c === 'few' ? n + ' أيام' : c === 'many' ? n + ' يومًا' : n + ' يوم';
  }
  function ageOf(iso) { var d = iso ? diffDays(String(iso).slice(0, 10), TODAY) : 0; return isNaN(d) ? 0 : Math.max(0, d); }
  function lateTxt(iso) {
    var d = diffDays(String(iso).slice(0, 10), TODAY); if (isNaN(d)) { return ''; }
    return d > 0 ? tr(daysTxt(d) + ' overdue', 'متأخر ' + daysTxt(d)) : d === 0 ? tr('Due today', 'مستحق اليوم') : tr('Due in ' + daysTxt(-d), 'مستحق خلال ' + daysTxt(-d));
  }
  function agoTxt(iso, en, ar) { var a = ageOf(iso); return a ? tr((en || 'Waiting') + ' ' + daysTxt(a), (ar || 'منذ') + ' ' + daysTxt(a)) : tr('Today', 'اليوم'); }

  /* ---------- ERP read-only API layer (bounded concurrency, one retry, cancellation) ---------- */
  var REQ_TIMEOUT = 180000;
  function callRaw(method, args) {
    return new Promise(function (resolve, reject) {
      var done = false, ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var timer = setTimeout(function () { if (done) { return; } done = true; if (ctl) { try { ctl.abort(); } catch (x) { /* ignore */ } } var te = new Error('Request timed out'); te.timeout = true; reject(te); }, REQ_TIMEOUT);
      var body = new URLSearchParams();
      Object.keys(args || {}).forEach(function (k) { var v = args[k]; if (v === undefined || v === null) { return; } body.append(k, (typeof v === 'object') ? JSON.stringify(v) : String(v)); });
      fetch('/api/method/' + method, { method: 'POST', credentials: 'same-origin', signal: ctl ? ctl.signal : undefined,
        headers: { 'X-Frappe-CSRF-Token': (G.frappe && frappe.csrf_token) || '', 'Accept': 'application/json', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }, body: body.toString() })
        .then(function (r) { return r.text().then(function (txt) { return { r: r, txt: txt }; }); })
        .then(function (o) {
          if (done) { return; } done = true; clearTimeout(timer);
          var j = null; try { j = JSON.parse(o.txt); } catch (x) { /* ignore */ }
          if (o.r.ok && j && !j.exc) { resolve(j.message === undefined ? null : j.message); return; }
          var ex = String((j && (j.exception || j.exc_type)) || '');
          var perm = o.r.status === 401 || o.r.status === 403 || /permission/i.test(ex);
          var e = new Error((perm ? 'No access to ' + ((args && (args.doctype || args.report_name)) || method) : (ex.split(':').slice(-1)[0].trim() || ('HTTP ' + o.r.status))));
          e.status = perm ? 403 : o.r.status; reject(e);
        })
        .catch(function (err) { if (done) { return; } done = true; clearTimeout(timer); reject(err || new Error('request failed')); });
    });
  }
  var PEND = {}, pendN = 0, PEND_T = null;
  function pendTick() {
    if (destroyed || !Object.keys(PEND).length) { PEND_T = null; return; }
    var s = $('[data-ref="stamp"]'); if (s) { s.textContent = stampText(busy()); }
    PEND_T = later(pendTick, 1000);
  }
  function callP(method, args) {
    var id = ++pendN, t0 = Date.now(); PEND[id] = { m: method, t0: t0 };
    if (!PEND_T) { PEND_T = later(pendTick, 1000); }
    function fin(tag) { delete PEND[id]; try { console.info('[' + APP.key + '] ' + method + ' ' + tag + ' ' + ((Date.now() - t0) / 1000).toFixed(1) + 's'); } catch (x) { /* ignore */ } }
    return callRaw(method, args).then(function (r) { fin('ok'); return r; }, function (e) { fin(e && e.timeout ? 'TIMEOUT' : 'FAILED' + (e && e.status ? ' ' + e.status : '')); if (e && typeof e === 'object') { e.method = method; } throw e; });
  }
  var active = 0, queue = [];
  function pump() {
    while (active < CFG.conc && queue.length) {
      var j = queue.shift(); active++;
      j.fn().then(j.res, j.rej).then(function () { active--; pump(); });
    }
  }
  function limited(fn) { return new Promise(function (res, rej) { queue.push({ fn: fn, res: res, rej: rej }); pump(); }); }
  function guarded(chk, method, args) {
    return limited(function () {
      if (destroyed || (chk && !chk())) { return Promise.resolve(null); }
      return callP(method, args).catch(function (e) { if (e && (e.status === 403 || e.timeout || e.status === 417 || e.status >= 500)) { throw e; } return new Promise(function (r) { setTimeout(r, 400); }).then(function () { return callP(method, args); }); });
    });
  }
  function errKind(e) {
    if (e && e.timeout) { return 'timeout'; }
    var txt = ''; try { txt = (e && (e.responseText || e.statusText || e.message)) || ''; } catch (x) { /* ignore */ }
    return (/PermissionError|not permitted|No access|403/i.test(String(txt)) || (e && e.status === 403)) ? 'perm' : 'tech';
  }
  function getList(args, chk) { return guarded(chk, 'frappe.client.get_list', args); }
  function getCount(dt, filters, chk) { return getList({ doctype: dt, fields: ['count(name) as n'], filters: filters || [], limit_page_length: 1 }, chk).then(function (r) { return +one(r).n || 0; }); }
  /* All rows of a bounded list (paged); rejects with e.tooLarge when the source exceeds `cap`. */
  function fetchAll(args, chk, cap) {
    cap = cap || 20000;
    return getCount(args.doctype, args.filters, chk).then(function (n) {
      if (n > cap) { var e = new Error('too large'); e.tooLarge = n; throw e; }
      var jobs = []; for (var i = 0; i < Math.ceil(n / 500); i++) { jobs.push(getList(Object.assign({}, args, { order_by: args.order_by || 'name asc', limit_start: i * 500, limit_page_length: 500 }), chk)); }
      return Promise.all(jobs).then(function (res) { var out = []; res.forEach(function (r) { if (r) { out = out.concat(r); } }); return out; });
    });
  }
  function docUrl(dt, name) {
    try { if (G.frappe && frappe.utils && frappe.utils.get_form_link) { return frappe.utils.get_form_link(dt, name); } } catch (e) { /* fall through */ }
    return '/app/' + dt.toLowerCase().replace(/ /g, '-') + '/' + encodeURIComponent(name);
  }
  function docLink(dt, name, label) { return '<a class="dms-link" href="' + esc(docUrl(dt, name)) + '" target="_blank" rel="noopener noreferrer"><bdi>' + esc(label || name) + '</bdi> ↗</a>'; }

  /* ---------- data store: each source loads and renders independently; stale generations are dropped ---------- */
  var D = {};
  var softT = null;
  function soon() { if (softT) { return; } softT = later(function () { softT = null; renderSoft(); }, 40); }
  function run(key, fn) {
    var g = GEN, chk = function () { return g === GEN && !destroyed; }, tok = {};
    D[key] = null; D[key + 'Err'] = null; D[key + 'Tok'] = tok;
    var mine = function () { return chk() && D[key + 'Tok'] === tok; };
    fn(mine).then(function (v) { if (!mine()) { return; } D[key] = v; if (APP.afterLoad) { APP.afterLoad(key); } soon(); },
      function (e) { if (!mine()) { return; } D[key + 'Err'] = e && e.tooLarge ? 'large:' + e.tooLarge : errKind(e); if (G.console && e && !e.status && !e.tooLarge) { console.error(APP.key, key, e); } soon(); });
  }
  function busy() { return !BOOTED || (APP.sources || []).some(function (k) { return D[k] == null && D[k + 'Err'] == null; }) || Object.keys(D).some(function (k) { return /Stale$/.test(k) && D[k] && D[k].live; }); }
  function errText(kind) { return /^large:/.test(String(kind)) ? tr('too many records (' + num(+String(kind).slice(6)) + ') — narrow the filters or period', 'عدد كبير من السجلات (' + num(+String(kind).slice(6)) + ') — ضيّق المرشحات أو الفترة') : kind === 'timeout' ? tr('the server did not answer within ' + Math.round(REQ_TIMEOUT / 1000) + 's — the Server Script is too slow or the request was cut off (see the browser console for timings)', 'لم يرد الخادم خلال ' + Math.round(REQ_TIMEOUT / 1000) + ' ثانية — السكربت بطيء أو تم قطع الطلب (راجع وحدة تحكم المتصفح)') : kind === 'perm' ? tr('permission denied for your user', 'لا تملك صلاحية القراءة') : tr('technical error while reading', 'خطأ تقني أثناء القراءة'); }

  /* ---------- UI primitives ---------- */
  var ICO = {
    refresh: '<path d="M20 11a8 8 0 1 0-2.34 5.66"/><path d="M20 4v7h-7"/>', filter: '<path d="M4 5h16l-6.2 7.6V19l-3.6 1.6v-8z"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>', down: '<path d="m6 9 6 6 6-6"/>',
    prev: '<path d="m15 6-6 6 6 6"/>', next: '<path d="m9 6 6 6-6 6"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
    up: '<path d="M12 19V6M6.5 11.5 12 6l5.5 5.5"/>', dn: '<path d="M12 5v13M6.5 12.5 12 18l5.5-5.5"/>', dl: '<path d="M12 4v11M7 10.5 12 15.5l5-5M5 20h14"/>'
  };
  function ico(n, cls) { return '<svg class="dms-ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + ICO[n] + '</svg>'; }
  function kpi(o) {
    var inner = '<span class="dms-kpi-h"><span class="dms-kpi-l">' + (o.dot ? '<i class="dms-dot" style="--dms-c:' + o.dot + '"></i>' : '') + esc(o.label) + '</span>' + (o.top || '') + '</span>' +
      '<span class="dms-kpi-n">' + o.val + '</span>' + (o.sub ? '<span class="dms-kpi-s">' + o.sub + '</span>' : '') + (o.foot != null ? '<span class="dms-kpi-f">' + o.foot + '</span>' : '');
    var t = o.tip ? ' title="' + esc(o.tip) + '"' : '';
    return o.act ? '<button type="button" class="dms-kpi" data-act="kpi" data-v="' + esc(o.act) + '"' + t + '>' + inner + '</button>' : '<div class="dms-kpi"' + t + '>' + inner + '</div>';
  }
  function kpis(list, ov) { return '<div class="dms-grid dms-kpis' + (ov ? ' dms-ov-kpis' : '') + '">' + list.join('') + '</div>'; }
  function tagc(txt) { return '<span class="dms-tag">' + txt + '</span>'; }
  function stat(k, txt) { return '<span class="dms-stat dms-stat-' + k + '">' + esc(txt) + '</span>'; }
  function ctx(html) { return '<span class="dms-kpi-ctx">' + html + '</span>'; }
  function badge(txt, color) { return '<span class="dms-badge" style="--dms-c:' + color + '">' + esc(txt) + '</span>'; }
  function wait() { return '<span class="dms-sm">' + esc(tr('Calculating…', 'جارٍ الحساب…')) + '</span>'; }
  function asOf() { return tagc(esc(tr('As of today', 'حتى اليوم'))); }
  /* Value of a source-backed KPI: '…' while loading, '—' when the source failed (never a false zero). */
  function kv(key, f) { return D[key + 'Err'] ? '—' : D[key] == null ? '…' : f(D[key]); }
  function ks(key, f) { return D[key + 'Err'] ? esc(tr('Unavailable', 'غير متاح')) : D[key] == null ? wait() : f(D[key]); }
  function spark(vs) {
    var n = vs.length, real = vs.filter(function (v) { return v != null; }), pts = [];
    if (n < 3 || real.length < 3 || !real.some(function (v) { return v > 0; })) { return ''; }
    var max = Math.max.apply(null, real), min = Math.min(0, Math.min.apply(null, real)), rng = (max - min) || 1;
    vs.forEach(function (v, i) { if (v != null) { pts.push([(i / (n - 1) * 100).toFixed(2), (26 - (v - min) / rng * 23).toFixed(2)]); } });
    var line = pts.map(function (p) { return p.join(','); }).join(' L');
    return '<svg class="dms-spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path class="dms-spark-a" d="M' + pts[0][0] + ',28 L' + line + ' L' + pts[pts.length - 1][0] + ',28 Z"/><path class="dms-spark-l" d="M' + line + '"/></svg>';
  }
  /* Change vs the comparison window. fmt formats values; small count bases show "was N" instead of a percentage. */
  function deltaChip(cur, prev, R, fmt, isCount, lowerIsBetter) {
    if (cur == null || prev == null || !R) { return ''; }
    fmt = fmt || moneyS;
    var tip = tr('This period', 'هذه الفترة') + ' (' + rangeLabel(R[0]) + '): ' + fmt(cur) + '\n' + tr('Previous', 'السابقة') + ' (' + rangeLabel(R[1]) + '): ' + fmt(prev);
    var sr = '<span class="dms-sr"> ' + esc(tr('vs previous period', 'مقارنة بالفترة السابقة')) + '</span>';
    if (prev === 0 || (isCount && prev < 5)) { return '<span class="dms-delta dms-flat" data-tip="' + esc(tip) + '">' + esc(tr('was', 'كان')) + ' <bdi>' + esc(fmt(prev)) + '</bdi>' + sr + '</span>'; }
    var p = (cur - prev) / prev * 100, a = Math.abs(p), k = a < 0.05 ? 'flat' : p > 0 ? 'up' : 'down', tone = k === 'flat' ? 'flat' : ((k === 'up') !== !!lowerIsBetter ? 'up' : 'down');
    var txt = a > 999 ? '10×+' : (a < 10 ? a.toFixed(1) : Math.round(a)) + '%';
    return '<span class="dms-delta dms-' + tone + '" data-tip="' + esc(tip) + '">' + (k === 'flat' ? '' : ico(k === 'up' ? 'up' : 'dn')) + '<bdi>' + (k === 'down' ? '−' : '') + txt + '</bdi>' + sr + '</span>';
  }
  function panel(title, body, extra, meta) {
    return '<section class="dms-panelbox ' + (extra || '') + '"><div class="dms-ph"><h3 class="dms-h3">' + esc(title) + '</h3>' + (meta ? '<span class="dms-ph-meta">' + meta + '</span>' : '') + '</div>' + body + '</section>';
  }
  function note(txt) { return '<p class="dms-note">' + txt + '</p>'; }
  function alertBox(kind, html) { return '<div class="dms-alert dms-alert-' + kind + '" role="' + (kind === 'err' ? 'alert' : 'status') + '">' + html + '</div>'; }
  function empty(txt) { return '<div class="dms-empty">' + esc(txt || tr('No data for the current filters.', 'لا توجد بيانات للمرشحات الحالية.')) + '</div>'; }
  function srcErr(kind, what) { return alertBox('err', '<b>' + esc(tr('Source unavailable', 'المصدر غير متاح')) + ':</b> ' + esc(what) + ' — ' + esc(errText(kind)) + ' <button type="button" class="dms-linkbtn" data-act="refresh">' + esc(tr('Retry', 'إعادة المحاولة')) + '</button>'); }
  function skel(n, cls) { return rep('<div class="dms-skel ' + (cls || '') + '"></div>', n); }
  /* Body for a panel backed by source `key`: skeleton while loading, named error on failure, else f(data). */
  function src(key, what, f) { return D[key + 'Err'] ? srcErr(D[key + 'Err'], what) : D[key] == null ? skel(1, 'dms-skel-panel') : f(D[key]); }

  /* ---------- charts (HTML/CSS; hover details via the shared tooltip, data-tip) ---------- */
  function niceMax(v) { if (!(v > 0)) { return 1; } var p = Math.pow(10, Math.floor(Math.log(v) / Math.LN10)), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; }
  function axisFmt(v) { var a = Math.abs(v); return a >= 1e9 ? +(v / 1e9).toFixed(1) + 'B' : a >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : a >= 1e3 ? +(v / 1e3).toFixed(1) + 'K' : String(a < 10 ? +v.toFixed(2) : Math.round(v)); }
  function bucketLabel(k, g, short) {
    if (g === 'cat') { return String(k); }
    if (g === 'week' && !short) { return tr('Week of ', 'أسبوع ') + fmtDate(k, true); }
    if (g !== 'month') { return fmtDate(k, !short); }
    try { return new Intl.DateTimeFormat(locale(), { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(parseISO(k + '-01'))); } catch (e) { return k; }
  }
  /* Count charts get whole-number ticks (top is a multiple of 4), so small counts never show 0, 1, 1, 2, 2. */
  function countTop(max, fmt) { var t = niceMax(max); return fmt === num ? Math.max(4, Math.ceil(t / 4) * 4) : t; }
  function granName(g) { return g === 'day' ? tr('by day', 'يوميًا') : g === 'week' ? tr('by week', 'أسبوعيًا') : tr('by month', 'شهريًا'); }
  /* Time buckets for a range: daily up to 45 days, weekly up to 120 days, monthly beyond; stops at today. */
  function buckets(range) {
    var from = range[0], to = clip(range)[1], span = diffDays(from, to) + 1, g = span <= 45 ? 'day' : span <= 120 ? 'week' : 'month', keys = [], cur, i;
    function keyOf(iso) { iso = String(iso).slice(0, 10); return g === 'day' ? iso : g === 'week' ? weekStartOf(iso) : iso.slice(0, 7); }
    if (to < from) { return { keys: [], gran: g, keyOf: keyOf }; }
    if (g === 'month') { keys = monthList(from, to); } else { cur = keyOf(from); for (i = 0; i < 200 && cur <= to; i++) { keys.push(cur); cur = addDays(cur, g === 'day' ? 1 : 7); } }
    return { keys: keys, gran: g, keyOf: keyOf };
  }
  /* Grouped rows (one per date) folded into buckets: rows[dateField], rows[valField]. */
  function series(range, rows, dateF, valF) {
    var B = buckets(range), d = {}; B.keys.forEach(function (k) { d[k] = { v: 0, n: 0 }; });
    (rows || []).forEach(function (r) { var k = B.keyOf(r[dateF]); if (d[k]) { d[k].v += valF ? (+r[valF] || 0) : 1; d[k].n += +r.n || (valF ? 0 : 1); } });
    B.d = d; return B;
  }
  function legend(series) { return '<div class="dms-legend">' + series.map(function (s) { return '<span><i style="--dms-c:' + s.color + '"></i>' + esc(s.label) + '</span>'; }).join('') + '</div>'; }
  /* Column chart. ser = [{label, color, val: function (key) {}}]; fmt formats values (default money). */
  function barChart(keys, gran, ser, fmt, extraTip, emptyTxt) {
    if (!Array.isArray(ser)) { ser = [ser]; }
    fmt = fmt || moneyFull; var max = 0;
    keys.forEach(function (k) { ser.forEach(function (s) { max = Math.max(max, s.val(k) || 0); }); });
    if (!keys.length || !max) { return empty(emptyTxt || tr('Nothing in this range.', 'لا شيء في هذا النطاق.')); }
    var top = countTop(max, fmt), ticks = [0, 0.25, 0.5, 0.75, 1];
    var cols = keys.map(function (k) {
      var tip = bucketLabel(k, gran) + ser.map(function (s) { return '\n' + s.label + ': ' + fmt(s.val(k) || 0); }).join('') + (extraTip ? extraTip(k) : '');
      return '<div class="dms-col" data-tip="' + esc(tip) + '">' + ser.map(function (s) { var v = s.val(k) || 0; return '<i class="dms-bar' + (v ? '' : ' dms-bar-0') + '" style="height:' + (v / top * 100).toFixed(2) + '%;--dms-c:' + s.color + '"></i>'; }).join('') + '</div>';
    }).join('');
    var aria = ser.map(function (s) { return s.label + ': ' + keys.map(function (k) { return bucketLabel(k, gran, true) + ' ' + fmt(s.val(k) || 0); }).join(', '); }).join('; ');
    return '<div class="dms-chart" role="img" aria-label="' + esc(aria) + '"><div class="dms-yaxis" aria-hidden="true">' + ticks.map(function (t) { return '<span style="bottom:' + t * 100 + '%">' + axisFmt(top * t) + '</span>'; }).join('') + '</div>' +
      '<div class="dms-plot">' + ticks.map(function (t) { return '<i class="dms-gl" style="bottom:' + t * 100 + '%"></i>'; }).join('') + '<div class="dms-cols">' + cols + '</div></div><span></span>' +
      '<div class="dms-xaxis" aria-hidden="true">' + keys.map(function (k) { return '<span>' + esc(bucketLabel(k, gran, true)) + '</span>'; }).join('') + '</div></div>' + (ser.length > 1 ? legend(ser) : '');
  }
  /* Line chart for balances (may go negative). ser = [{label, color, val(key), dash?}]; the first series is the main line. */
  function lineChart(keys, gran, ser, fmt) {
    fmt = fmt || moneyFull; var all = [];
    keys.forEach(function (k) { ser.forEach(function (s) { var v = s.val(k); if (v != null) { all.push(v); } }); });
    if (!keys.length || !all.length) { return empty(); }
    var mx = Math.max.apply(null, all), mn = Math.min.apply(null, all), hi = mx > 0 ? niceMax(mx) : 0, lo = mn < 0 ? -niceMax(-mn) : 0;
    if (hi === lo) { hi = lo + 1; }
    var y = function (v) { return (100 - (v - lo) / (hi - lo) * 100).toFixed(2); }, x = function (i) { return (keys.length < 2 ? 50 : i / (keys.length - 1) * 100).toFixed(2); };
    var ticks = [0, 0.25, 0.5, 0.75, 1].map(function (t) { return lo + (hi - lo) * t; });
    var paths = ser.map(function (s) { var pts = keys.map(function (k, i) { var v = s.val(k); return v == null ? null : x(i) + ',' + y(v); }).filter(Boolean); return '<polyline class="dms-line' + (s.dash ? ' dms-line-ref' : '') + '" style="--dms-c:' + s.color + '" points="' + pts.join(' ') + '"/>'; }).join('');
    var zero = lo < 0 ? '<i class="dms-gl dms-gl-0" style="bottom:' + ((0 - lo) / (hi - lo) * 100).toFixed(2) + '%"></i>' : '';
    var hits = keys.map(function (k) { return '<div class="dms-col dms-col-hit" data-tip="' + esc(bucketLabel(k, gran) + ser.map(function (s) { return '\n' + s.label + ': ' + fmt(s.val(k)); }).join('')) + '"></div>'; }).join('');
    var aria = ser[0].label + ': ' + keys.map(function (k) { return bucketLabel(k, gran, true) + ' ' + fmt(ser[0].val(k)); }).join(', ');
    return '<div class="dms-chart" role="img" aria-label="' + esc(aria) + '"><div class="dms-yaxis" aria-hidden="true">' + ticks.map(function (v, i) { return '<span style="bottom:' + i * 25 + '%">' + axisFmt(v) + '</span>'; }).join('') + '</div>' +
      '<div class="dms-plot">' + [0, 25, 50, 75, 100].map(function (b) { return '<i class="dms-gl" style="bottom:' + b + '%"></i>'; }).join('') + zero + '<svg class="dms-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">' + paths + '</svg><div class="dms-cols">' + hits + '</div></div><span></span>' +
      '<div class="dms-xaxis" aria-hidden="true">' + keys.map(function (k) { return '<span>' + esc(bucketLabel(k, gran, true)) + '</span>'; }).join('') + '</div></div>' + (ser.length > 1 ? legend(ser) : '');
  }
  /* Stacked columns (one bar per key, segments per series). */
  function stackChart(keys, gran, ser, fmt) {
    fmt = fmt || num; var tot = {}, max = 0;
    keys.forEach(function (k) { tot[k] = sum(ser, function (s) { return s.val(k) || 0; }); max = Math.max(max, tot[k]); });
    if (!keys.length || !max) { return empty(); }
    var top = countTop(max, fmt), ticks = [0, 0.25, 0.5, 0.75, 1];
    var cols = keys.map(function (k) {
      var tip = bucketLabel(k, gran) + ser.filter(function (s) { return s.val(k); }).map(function (s) { return '\n' + s.label + ': ' + fmt(s.val(k)); }).join('');
      return '<div class="dms-col" data-tip="' + esc(tip) + '"><span class="dms-stackbar" style="height:' + (tot[k] / top * 100).toFixed(2) + '%">' + ser.map(function (s) { var v = s.val(k) || 0; return v ? '<i style="flex:' + v + ' 0 0;background:' + s.color + '"></i>' : ''; }).join('') + '</span></div>';
    }).join('');
    return '<div class="dms-chart" role="img" aria-label="' + esc(ser.map(function (s) { return s.label; }).join(', ')) + '"><div class="dms-yaxis" aria-hidden="true">' + ticks.map(function (t) { return '<span style="bottom:' + t * 100 + '%">' + axisFmt(top * t) + '</span>'; }).join('') + '</div>' +
      '<div class="dms-plot">' + ticks.map(function (t) { return '<i class="dms-gl" style="bottom:' + t * 100 + '%"></i>'; }).join('') + '<div class="dms-cols">' + cols + '</div></div><span></span>' +
      '<div class="dms-xaxis" aria-hidden="true">' + keys.map(function (k) { return '<span>' + esc(bucketLabel(k, gran, true)) + '</span>'; }).join('') + '</div></div>' + legend(ser);
  }
  function fitChartLabels() {
    HOST.querySelectorAll('.dms-xaxis').forEach(function (axis) {
      var labels = axis.querySelectorAll('span'), widest = 0;
      labels.forEach(function (label) { var range = document.createRange(); range.selectNodeContents(label); widest = Math.max(widest, range.getBoundingClientRect().width); });
      var slots = Math.max(1, Math.min(8, Math.floor(axis.clientWidth / (widest + 16)))), step = Math.max(1, Math.ceil(labels.length / slots));
      labels.forEach(function (label, i) { label.style.visibility = i % step ? 'hidden' : 'visible'; });
    });
  }
  /* Share rows: label · bar · value · %. items = [{label, value, color, act?, tip?}]; ordered=true keeps the given order. */
  function shareList(items, head, fmt, ordered) {
    fmt = fmt || num; var tot = sum(items, function (s) { return s.value; }), rows = items.filter(function (s) { return s.value; });
    if (!ordered) { rows = rows.slice().sort(function (a, b) { return b.value - a.value; }); }
    if (!tot) { return empty(); }
    return (head ? '<div class="dms-share-t">' + head + '</div>' : '') + rows.map(function (s) {
      var tip = s.tip || (s.label + ': ' + fmt(s.value) + ' (' + pct(s.value, tot) + ')');
      var inner = '<span class="dms-share-l"><i class="dms-dot" style="--dms-c:' + s.color + '"></i>' + bdi(s.label) + '</span><span class="dms-share-b"><i style="width:' + (s.value / tot * 100).toFixed(2) + '%;--dms-c:' + s.color + '"></i></span>' +
        '<span class="dms-num">' + esc(fmt(s.value)) + '</span><span class="dms-share-p dms-num">' + pct(s.value, tot, 0) + '</span>';
      return s.act ? '<button type="button" class="dms-share dms-share-btn" data-act="kpi" data-v="' + esc(s.act) + '" data-tip="' + esc(tip) + '">' + inner + '</button>' : '<div class="dms-share" data-tip="' + esc(tip) + '">' + inner + '</div>';
    }).join('');
  }
  /* Ranked horizontal bars: items = [{label, value, color?, act?}]. */
  function hbars(items, fmt, color) {
    if (!items.length) { return empty(); }
    var max = Math.max.apply(null, items.map(function (i) { return Math.abs(i.value); }).concat([1])); fmt = fmt || num;
    return items.map(function (i) {
      var inner = '<span class="dms-split-l">' + bdi(i.label) + '</span><span class="dms-split"><i style="width:' + (Math.abs(i.value) / max * 100).toFixed(2) + '%;background:' + (i.color || color || 'var(--dms-royal)') + '"></i></span><span class="dms-num dms-split-v">' + esc(fmt(i.value)) + '</span>';
      var tip = ' data-tip="' + esc(i.label + ': ' + fmt(i.value)) + '"';
      return i.act ? '<button type="button" class="dms-stack-row dms-split-row" data-act="kpi" data-v="' + esc(i.act) + '"' + tip + '>' + inner + '</button>' : '<div class="dms-stack-row dms-split-row"' + tip + '>' + inner + '</div>';
    }).join('');
  }
  /* Two-part bars ranked by total: items = [{label, total, part, act?}]; parts = [{label, color}] for part and remainder. */
  function splitBars(items, parts, fmt) {
    if (!items.length) { return empty(); }
    fmt = fmt || money; var max = Math.max.apply(null, items.map(function (i) { return i.total; }).concat([1]));
    return items.map(function (i) {
      var tip = i.label + '\n' + parts[0].label + ': ' + fmt(i.part) + '\n' + parts[1].label + ': ' + fmt(i.total - i.part);
      var bar = '<span class="dms-split"><i style="width:' + (i.part / max * 100).toFixed(2) + '%;background:' + parts[0].color + '"></i><i style="width:' + (Math.max(0, i.total - i.part) / max * 100).toFixed(2) + '%;background:' + parts[1].color + '"></i></span>';
      var inner = '<span class="dms-split-l">' + bdi(i.label) + '</span>' + bar + '<span class="dms-num dms-split-v">' + esc(fmt(i.total)) + '</span>';
      return i.act ? '<button type="button" class="dms-stack-row dms-split-row" data-act="kpi" data-v="' + esc(i.act) + '" data-tip="' + esc(tip) + '">' + inner + '</button>' : '<div class="dms-stack-row dms-split-row" data-tip="' + esc(tip) + '">' + inner + '</div>';
    }).join('') + legend(parts);
  }
  function mixBar(segs) {
    var tot = sum(segs, function (s) { return s.value; }); if (!tot) { return ''; }
    return '<span class="dms-mix"><span class="dms-mix-b">' + segs.map(function (s) { return s.value ? '<i style="width:' + (s.value / tot * 100).toFixed(2) + '%;background:' + s.color + '" data-tip="' + esc(s.label + ': ' + (s.fmt || num)(s.value)) + '"></i>' : ''; }).join('') + '</span></span>';
  }
  var PAL = ['var(--dms-royal)', '#6b8be0', '#1f8a5b', '#d97a1e', '#8a97a8', '#a3b4ef', '#c2412d', '#d6a419', '#4b5a6e', '#b6bfca'];

  /* ---------- tables: client-side (search / sort / pagination / PDF) and server-side (paginated, sortable, PDF) ---------- */
  var TBL = {}, TS = {}, SS = {}, focusId = null;
  function regTable(spec) { TBL[spec.id] = spec; return '<div class="dms-tbl" data-tbl="' + esc(spec.id) + '"></div>'; }
  function fillTables(scope) { var els = (scope || HOST).querySelectorAll('[data-tbl]'); for (var i = 0; i < els.length; i++) { fillTable(els[i].getAttribute('data-tbl'), els[i]); } }
  /* Optional column filters: spec.facets = [{k, h, get?(row), opts?: [v | [v, label]] or function}] render as selects
     beside the search box. Client tables filter their rows (options default to the distinct values); server tables
     pass the selected values to spec.loader as a fifth argument {k: v}, or add [dt, field || k, '=', v] filters. */
  function facetVal(f, r) { var v = f.get ? f.get(r) : r[f.k]; return v == null || v === '' ? '(Not set)' : String(v); }
  function facetOpts(sp, f) {
    if (f.opts) { var o = typeof f.opts === 'function' ? f.opts() : f.opts; return (o || []).map(function (x) { return Array.isArray(x) ? [String(x[0]), String(x[1])] : [String(x), String(x)]; }); }
    var m = {}; (sp.rows || []).forEach(function (r) { m[facetVal(f, r)] = 1; });
    return Object.keys(m).sort(function (a, b) { return a.localeCompare(b); }).map(function (v) { return [v, v === '(Not set)' ? tr('(Not set)', '(غير محدد)') : v]; });
  }
  function facetsOn(st) { var fv = st.fv || {}; return Object.keys(fv).some(function (k) { return fv[k]; }); }
  function facetsHTML(id, sp, st) {
    if (!sp.facets || !sp.facets.length) { return ''; }
    var fv = st.fv || {};
    return sp.facets.map(function (f) {
      var opts = facetOpts(sp, f), cur = fv[f.k] || '';
      if (!opts.length && !cur) { return ''; }
      if (cur && !opts.some(function (o) { return o[0] === cur; })) { opts = opts.concat([[cur, cur]]); }
      return '<select class="dms-input dms-facet' + (cur ? ' dms-facet-on' : '') + '" data-tf="' + esc(id) + '" data-tfk="' + esc(f.k) + '" aria-label="' + esc(f.h) + '"><option value="">' + esc(f.all || f.h + ': ' + tr('All', 'الكل')) + '</option>' +
        opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === cur ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
    }).join('');
  }
  function clientRows(sp, st) {
    var rows = sp.rows, q = st.q.trim().toLowerCase(), fv = st.fv || {};
    (sp.facets || []).forEach(function (f) { var v = fv[f.k]; if (v) { rows = rows.filter(function (r) { return facetVal(f, r) === v; }); } });
    if (q) { rows = rows.filter(function (r) { return sp.text(r).toLowerCase().indexOf(q) >= 0; }); }
    if (st.sk) { var col = sp.cols.filter(function (c) { return c.k === st.sk; })[0]; if (col && col.s) { rows = rows.slice().sort(function (a, b) { var x = col.s(a), y = col.s(b); return (x < y ? -1 : x > y ? 1 : 0) * st.dir; }); } }
    return rows;
  }
  function thead(sp, sk, dir, act, id) {
    return '<thead><tr>' + sp.cols.map(function (c) {
      var key = act === 'ssort' ? c.sf : c.k, can = act === 'ssort' ? !!c.sf : !!c.s, on = can && sk === key;
      return '<th class="' + (can ? 'dms-th-s' : '') + (c.num ? ' dms-th-n' : '') + '"' + (can ? ' data-act="' + act + '" data-id="' + esc(id) + '" data-v="' + esc(key) + '" tabindex="0" aria-sort="' + (on ? (dir > 0 ? 'ascending' : 'descending') : 'none') + '"' : '') + '>' + esc(c.h) + (on ? (dir > 0 ? ' ▲' : ' ▼') : '') + '</th>';
    }).join('') + '</tr></thead>';
  }
  function tcells(sp, r) { return '<tr>' + sp.cols.map(function (c) { return '<td' + (c.num ? ' class="dms-td-n"' : '') + '>' + c.r(r) + '</td>'; }).join('') + '</tr>'; }
  function fillTable(id, el) {
    var sp = TBL[id]; el = el || HOST.querySelector('[data-tbl="' + id + '"]'); if (!sp || !el) { return; }
    if (sp.server) { return fillServer(id, el); }
    var st = TS[id] || (TS[id] = { q: '', page: 1, sk: sp.sk || '', dir: sp.dir || 1 }), rows = clientRows(sp, st);
    var ps = sp.pageSize || CFG.pageSize, pages = Math.max(1, Math.ceil(rows.length / ps)); if (st.page > pages) { st.page = pages; }
    var slice = rows.slice((st.page - 1) * ps, st.page * ps);
    var h = '<div class="dms-toolbar"><input type="search" class="dms-input" data-tq="' + esc(id) + '" placeholder="' + esc(tr('Search this table…', 'ابحث في الجدول…')) + '" value="' + esc(st.q) + '" aria-label="' + esc(tr('Search this table', 'ابحث في الجدول')) + '">' + facetsHTML(id, sp, st) + '<span class="dms-tb-r"><span class="dms-sm">' + num(rows.length) + ' ' + esc(rows.length === 1 ? tr('row', 'سجل') : tr('rows', 'سجل')) + (st.q || facetsOn(st) ? ' / ' + num(sp.rows.length) : '') + '</span>' +
      (rows.length ? '<button type="button" class="dms-btn dms-btn-sm" data-act="pdf" data-id="' + esc(id) + '" title="' + esc(tr('PDF on the company letterhead', 'ملف PDF على ترويسة الشركة')) + '">' + ico('dl') + '<span>' + esc(tr('Export PDF', 'تصدير PDF')) + '</span></button>' : '') + '</span></div>';
    if (sp.notice) { h += sp.notice; }
    if (!rows.length) { el.innerHTML = h + '<div class="dms-tablewrap">' + empty(sp.empty) + '</div>'; return restoreFocus(el, id); }
    h += '<div class="dms-tablewrap"><table class="dms-table' + (sp.cols.length <= 3 ? ' dms-table-sm' : '') + '">' + thead(sp, st.sk, st.dir, 'tsort', id) + '<tbody>' + slice.map(function (r) { return tcells(sp, r); }).join('') + '</tbody>' + (sp.foot ? '<tfoot>' + sp.foot(rows) + '</tfoot>' : '') + '</table></div>';
    h += pager(id, 'tpage', st.page, pages, rows.length, ps);
    el.innerHTML = h; restoreFocus(el, id);
  }
  function pager(id, act, pg, pages, total, ps) {
    if (total <= ps) { return ''; }
    return '<div class="dms-pager"><span>' + esc(tr('Showing', 'عرض')) + ' ' + num((pg - 1) * ps + 1) + '–' + num(Math.min(pg * ps, total)) + ' / ' + num(total) + '</span><span><button type="button" class="dms-btn" data-act="' + act + '" data-id="' + esc(id) + '" data-v="-1"' + (pg <= 1 ? ' disabled' : '') + '>‹ ' + esc(tr('Previous', 'السابق')) + '</button> ' +
      esc(tr('Page', 'صفحة')) + ' ' + pg + ' ' + esc(tr('of', 'من')) + ' ' + pages + ' <button type="button" class="dms-btn" data-act="' + act + '" data-id="' + esc(id) + '" data-v="1"' + (pg >= pages ? ' disabled' : '') + '>' + esc(tr('Next', 'التالي')) + ' ›</button></span></div>';
  }
  function restoreFocus(el, id) { if (focusId === id) { var i = el.querySelector('[data-tq]'); if (i) { i.focus(); try { i.setSelectionRange(i.value.length, i.value.length); } catch (e) { /* ignore */ } } } }
  function srvArgs(sp, st) {
    var q = st.q.trim(), base = { doctype: sp.dt, filters: sp.filters };
    if (sp.parent) { base.parent = sp.parent; }
    if (q && sp.search) { base.or_filters = sp.search.map(function (f) { return [sp.dt, f, 'like', '%' + q + '%']; }); }
    if (sp.facets && !sp.loader) { var fv = st.fv || {}; sp.facets.forEach(function (f) { if (fv[f.k]) { base.filters = (base.filters || []).concat([[sp.dt, f.field || f.k, '=', fv[f.k]]]); } }); }
    return base;
  }
  function srvOrder(sp, st) { return st.sk ? st.sk + (st.dir > 0 ? ' asc' : ' desc') : sp.order; }
  function fillServer(id, el) {
    var sp = TBL[id], st = SS[id] || (SS[id] = { q: '', page: 1, total: null, rows: null, loading: false, err: null, req: 0, sk: '', dir: 1 });
    if (!st.dirty && st.rows && st.key === JSON.stringify(sp.filters)) { return paintServer(id, el); }
    st.dirty = false; st.key = JSON.stringify(sp.filters);
    var req = ++st.req; st.loading = true; st.err = null;
    var ps = sp.pageSize || CFG.modalPage, base = srvArgs(sp, st);
    paintServer(id, el);
    var chk = function () { return !destroyed && SS[id] && SS[id].req === req; };
    if (sp.loader) { sp.loader(st.page - 1, ps, st.q.trim(), srvOrder(sp, st), st.fv || {}).then(function (res) { if (!chk()) { return; } st.total = res.total; st.rows = res.rows || []; st.loading = false; paintServer(id, HOST.querySelector('[data-tbl="' + id + '"]')); }, function (e) { if (chk()) { st.loading = false; st.err = errKind(e); paintServer(id, HOST.querySelector('[data-tbl="' + id + '"]')); } }); return; }
    var cnt = getList(Object.assign({}, base, { fields: ['count(name) as n'], limit_page_length: 1 }), chk).then(function (r) { return r ? +one(r).n || 0 : null; });
    var rows = getList(Object.assign({}, base, { fields: sp.fields, order_by: srvOrder(sp, st), limit_start: (st.page - 1) * ps, limit_page_length: ps }), chk);
    Promise.all([cnt, rows]).then(function (res) {
      if (!chk()) { return; } st.total = res[0]; st.rows = res[1] || []; st.loading = false; paintServer(id, HOST.querySelector('[data-tbl="' + id + '"]'));
    }).catch(function (e) { if (chk()) { st.loading = false; st.err = errKind(e); paintServer(id, HOST.querySelector('[data-tbl="' + id + '"]')); } });
  }
  function paintServer(id, el) {
    if (!el) { return; } var sp = TBL[id], st = SS[id], ps = sp.pageSize || CFG.modalPage;
    var h = '<div class="dms-toolbar"><input type="search" class="dms-input" data-tq="' + esc(id) + '" placeholder="' + esc(sp.searchHint || tr('Search…', 'بحث…')) + '" value="' + esc(st.q) + '" aria-label="' + esc(tr('Search', 'بحث')) + '">' + facetsHTML(id, sp, st) + '<span class="dms-tb-r"><span class="dms-sm">' + (st.total == null ? '' : num(st.total) + ' ' + esc(st.total === 1 ? tr('record', 'سجل') : tr('records', 'سجل'))) + '</span>' +
      (st.total ? '<button type="button" class="dms-btn dms-btn-sm" data-act="pdfall" data-id="' + esc(id) + '" title="' + esc(tr('PDF on the company letterhead, up to 2,000 rows', 'ملف PDF على ترويسة الشركة، حتى 2,000 سجل')) + '">' + ico('dl') + '<span>' + esc(tr('Export PDF', 'تصدير PDF')) + '</span></button>' : '') + '</span></div>';
    if (st.err) { el.innerHTML = h + alertBox('err', esc(st.err === 'perm' ? tr('Permission denied for your user.', 'لا تملك صلاحية القراءة.') : tr('Technical error while reading this list.', 'خطأ تقني أثناء قراءة القائمة.')) + ' <button type="button" class="dms-linkbtn" data-act="sretry" data-id="' + esc(id) + '">' + esc(tr('Retry', 'إعادة المحاولة')) + '</button>'); return restoreFocus(el, id); }
    if (st.loading && !st.rows) { el.innerHTML = h + '<div class="dms-skel"></div>'; return restoreFocus(el, id); }
    if (!st.rows || !st.rows.length) { el.innerHTML = h + '<div class="dms-tablewrap">' + empty(sp.empty) + '</div>'; return restoreFocus(el, id); }
    var pages = Math.max(1, Math.ceil((st.total || 0) / ps));
    h += '<div class="dms-tablewrap" style="opacity:' + (st.loading ? .55 : 1) + '"' + (st.loading ? ' aria-busy="true"' : '') + '><table class="dms-table' + (sp.cols.length <= 3 ? ' dms-table-sm' : '') + '">' + thead(sp, st.sk, st.dir, 'ssort', id) + '<tbody>' + st.rows.map(function (r) { return tcells(sp, r); }).join('') + '</tbody></table></div>' + pager(id, 'spage', st.page, pages, st.total || 0, ps);
    el.innerHTML = h; restoreFocus(el, id);
  }
  /* ---------- PDF export on the DM letterhead (replaces CSV) ----------
     The table is laid out as HTML under the company Letter Head and ERPNext renders it to PDF through
     frappe.utils.print_format.report_to_pdf (the route Desk reports use); the browser saves the file.
     APP.letterHead names another Letter Head; the header and footer come from frappe.boot.letter_heads when Desk has them. */
  var PDF_MAX = 2000, LH_DEF = { name: '2026 DMG - NEW', img: '/files/WhatsApp Image 2026-08-20 at 3.32.18 PM.jpeg', foot: '/files/erp footer.jpeg' };
  function absUrl(h) { var o = G.location.origin; return String(h || '').replace(/(src|href)=(["'])\/(?!\/)/g, '$1=$2' + o + '/'); }
  function letterHead() {
    var b = G.frappe && frappe.boot && frappe.boot.letter_heads, lh = b && b[APP.letterHead || LH_DEF.name];
    var head = lh && lh.header ? lh.header : '<div style="text-align:center"><img src="' + encodeURI(LH_DEF.img) + '" style="max-width:100%"></div>';
    var foot = lh && lh.footer ? lh.footer : '<div style="text-align:center"><img src="' + encodeURI(LH_DEF.foot) + '" style="max-width:100%"></div>';
    return { head: absUrl(head), foot: absUrl(String(foot).replace(/position\s*:\s*fixed;?/gi, '')) };
  }
  function pdfCell(v, isNum) { if (v == null) { return ''; } if (isNum && v !== '' && !isNaN(v)) { return Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }); } return String(v); }
  /* o: {title, sub, cols: [{h, c(row), num}], rows, note} or, for a report with several tables, {title, sub, facts: [[label, value]], sections: [{title, cols, rows, empty}], note} */
  function pdfHTML(o) {
    var lh = letterHead(), rtl = LANG === 'ar', st = rtl ? 'right' : 'left';
    return '<!DOCTYPE html><html lang="' + LANG + '" dir="' + (rtl ? 'rtl' : 'ltr') + '"><head><meta charset="utf-8"><style>' +
      'body{font-family:Arial,"DejaVu Sans","Noto Naskh Arabic",sans-serif;font-size:10px;color:#1b2430;margin:0}.lh img{max-width:100%}' +
      '.t{font-size:15px;font-weight:bold;margin:12px 0 2px;color:#0f2147}.s{color:#5b6678;margin:0 0 10px;font-size:9.5px}' +
      'table{width:100%;border-collapse:collapse}thead{display:table-header-group}tr{page-break-inside:avoid}' +
      'th{background:#0f2147;color:#fff;font-weight:bold;text-align:' + st + ';padding:5px 6px;font-size:9.5px}td{padding:4px 6px;border-bottom:1px solid #dde2ea;vertical-align:top;text-align:' + st + '}' +
      'tbody tr:nth-child(even) td{background:#f4f6fa}th.n,td.n{text-align:right;white-space:nowrap}.f{margin-top:16px}.h{font-size:12px;font-weight:bold;color:#0f2147;margin:14px 0 6px}table.kv{width:auto;min-width:50%;margin-bottom:6px}table.kv td{background:none}</style></head><body>' +
      '<div class="lh">' + lh.head + '</div><div class="t">' + esc(o.title) + '</div>' + (o.sub ? '<div class="s">' + esc(o.sub) + '</div>' : '') +
      (o.facts && o.facts.length ? '<table class="kv"><tbody>' + o.facts.map(function (f) { return '<tr><td>' + esc(f[0]) + '</td><td class="n"><b>' + esc(pdfCell(f[1])) + '</b></td></tr>'; }).join('') + '</tbody></table>' : '') +
      (o.sections || [{ cols: o.cols, rows: o.rows }]).map(function (s) {
        return (s.title ? '<div class="h">' + esc(s.title) + '</div>' : '') + (!s.rows.length && s.empty ? '<div class="s">' + esc(s.empty) + '</div>' :
          '<table><thead><tr>' + s.cols.map(function (c) { return '<th' + (c.num ? ' class="n"' : '') + '>' + esc(c.h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          s.rows.map(function (r) { return '<tr>' + s.cols.map(function (c) { return '<td' + (c.num ? ' class="n"' : '') + '>' + esc(pdfCell(c.c(r), c.num)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>');
      }).join('') + (o.note ? '<div class="s" style="margin-top:8px">' + esc(o.note) + '</div>' : '') + '<div class="f">' + lh.foot + '</div></body></html>';
  }
  /* Render o (see pdfHTML) to a PDF through ERPNext and save it as <name>_<today>.pdf. Usable by dashboards for their own reports. */
  function exportPdf(name, o) {
    toast(tr('Preparing PDF…', 'جارٍ تجهيز ملف PDF…'));
    var body = 'html=' + encodeURIComponent(pdfHTML(o)) + '&orientation=' + (o.landscape != null ? (o.landscape ? 'Landscape' : 'Portrait') : Math.max.apply(null, (o.sections || [o]).map(function (s) { return s.cols.length; })) > 6 ? 'Landscape' : 'Portrait');
    return fetch('/api/method/frappe.utils.print_format.report_to_pdf', { method: 'POST', credentials: 'same-origin', body: body,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Frappe-CSRF-Token': (G.frappe && frappe.csrf_token) || '', 'Accept': 'application/pdf' } })
      .then(function (r) { if (!r.ok) { throw new Error('HTTP ' + r.status); } return r.blob(); })
      .then(function (b) {
        var a = document.createElement('a'); a.href = URL.createObjectURL(b.type === 'application/pdf' ? b : new Blob([b], { type: 'application/pdf' }));
        a.download = String(name).replace(/[^\w-]+/g, '_') + '_' + TODAY + '.pdf'; HOST.appendChild(a); a.click(); later(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      }, function () { toast(tr('PDF export failed. Try again or narrow the list.', 'تعذر تصدير PDF. أعد المحاولة أو ضيّق القائمة.'), true); });
  }
  /* Title and context line of a table, taken from its panel / dialog and the active filters. */
  function tableTitle(id) {
    var el = HOST.querySelector('[data-tbl="' + id + '"]'), m = el && el.closest('.dms-modal'), p = el && el.closest('.dms-panelbox');
    var h = m ? m.querySelector('#dms-dialog-title') : p ? p.querySelector('.dms-h3') : null; return h ? h.textContent.trim() : '';
  }
  function exportContext(id, st, n, total) {
    var bits = [], app = APP.title ? APP.title() : '';
    if (app && app !== tableTitle(id)) { bits.push(app); }
    if (APP.period !== false && PERIOD[0] && PERIOD[1]) { bits.push(tr('Period', 'الفترة') + ': ' + PERIOD[0] + ' → ' + PERIOD[1]); }
    (APP.filters || []).forEach(function (f) { if (F[f.k]) { bits.push(tr(f.en, f.ar) + ': ' + F[f.k]); } });
    var sp = TBL[id], fv = (st && st.fv) || {}; (sp && sp.facets || []).forEach(function (f) { if (fv[f.k]) { bits.push(f.h + ': ' + fv[f.k]); } });
    if (st && st.q && st.q.trim()) { bits.push(tr('Search', 'بحث') + ': "' + st.q.trim() + '"'); }
    bits.push(num(n) + ' ' + tr('rows', 'سجل') + (total > n ? ' ' + tr('of', 'من') + ' ' + num(total) : ''));
    bits.push(tr('Printed', 'طُبع') + ' ' + TODAY);
    return bits.join(' · ');
  }
  function download(name, sp, rows, id, total) {
    var cols = sp.cols.filter(function (c) { return c.c && c.h; }), st = sp.server ? SS[id] : TS[id], cut = rows.slice(0, PDF_MAX), all = total != null ? total : rows.length;
    exportPdf(name, { title: tableTitle(id) || (APP.title ? APP.title() : name), sub: exportContext(id, st, cut.length, all), cols: cols, rows: cut,
      note: all > cut.length ? tr('Only the first ' + num(cut.length) + ' rows are included. Narrow the filters to print the rest.', 'تم تضمين أول ' + num(cut.length) + ' سجل فقط. ضيّق المرشحات لطباعة الباقي.') : '' });
  }
  function exportServer(id) {
    var sp = TBL[id], st = SS[id], out = [], step = 500, base = srvArgs(sp, st), g = GEN;
    if (sp.loader) { toast(tr('Collecting rows…', 'جارٍ جمع السجلات…')); var acc = [], pg = function (p) { return sp.loader(p, 500, st.q.trim(), srvOrder(sp, st), st.fv || {}).then(function (res) { acc = acc.concat(res.rows || []); return (res.rows || []).length === 500 && acc.length < PDF_MAX ? pg(p + 1) : acc; }); }; pg(0).then(function (rows) { download(sp.file || id, sp, rows, id, st.total); }, function () { toast(tr('Export failed.', 'تعذر التصدير.'), true); }); return; }
    function next(s) {
      return getList(Object.assign({}, base, { fields: sp.fields, order_by: srvOrder(sp, st), limit_start: s, limit_page_length: step }), function () { return g === GEN; }).then(function (r) {
        out = out.concat(r || []); return (r && r.length === step && out.length < PDF_MAX) ? next(s + step) : out;
      });
    }
    toast(tr('Collecting rows…', 'جارٍ جمع السجلات…'));
    next(0).then(function (rows) { download(sp.file || id, sp, rows, id, st.total); }, function () { toast(tr('Export failed.', 'تعذر التصدير.'), true); });
  }
  function toast(msg, bad) { var e = document.createElement('div'); e.className = 'dms-toast' + (bad ? ' dms-toast-err' : ''); e.setAttribute('role', 'status'); e.textContent = msg; HOST.appendChild(e); later(function () { e.remove(); }, 3500); }
  /* common cells */
  function dtc(v) { return v ? '<span class="dms-num">' + esc(String(v).slice(0, 10)) + '</span>' : '<span class="dms-sm">—</span>'; }
  function who(v) { return v ? bdi(v) : '<span class="dms-sm">' + esc(NAtxt()) + '</span>'; }
  function txt(v) { return v ? bdi(v) : '<span class="dms-sm">—</span>'; }
  function amc(v) { return v == null || v === '' ? '<span class="dms-sm">—</span>' : '<span class="dms-num">' + esc(amt(v)) + '</span>'; }
  function overdueTag(due) { var d = diffDays(String(due || TODAY).slice(0, 10), TODAY); return d > 0 ? '<span class="dms-days ' + (d > 90 ? 'dms-days-bad' : 'dms-days-warn') + '">' + num(d) + '</span>' : '<span class="dms-sm">—</span>'; }
  function col(h, f, o) { o = o || {}; return Object.assign({ h: h, sf: o.sort === false ? undefined : f, r: function (x) { return o.fmt ? o.fmt(x[f], x) : txt(x[f]); }, c: function (x) { return x[f]; } }, o); }
  function linkCol(h, dt, f, labelF) { return { h: h, sf: f, r: function (x) { return docLink(typeof dt === 'function' ? dt(x) : dt, x[f], labelF ? x[labelF] || x[f] : x[f]); }, c: function (x) { return x[f]; } }; }

  /* ---------- actions pending ---------- */
  var PRIO = { high: ['High', 'عالية'], med: ['Medium', 'متوسطة'], low: ['Low', 'منخفضة'] };
  function score(p, amount, age) { return { high: 300, med: 200, low: 100 }[p] + Math.min(40, Math.log(1 + Math.abs(amount || 0)) / Math.LN10 * 6) + Math.min(20, (age || 0) / 10); }
  /* Server specs ({id, server:true, dt, filters, fields, order, it(row) → item}) load count + 6 most urgent rows each. */
  function loadActions(specs, key) {
    run(key || 'act', function (chk) {
      return Promise.all(specs.filter(function (s) { return s.server; }).map(function (s) {
        var c = getList({ doctype: s.dt, fields: ['count(name) as n'], filters: s.filters, limit_page_length: 1 }, chk).then(function (r) { return +one(r).n || 0; }, function (e) { return 'ERR:' + errKind(e); });
        var l = (s.rank ? fetchAll({ doctype: s.dt, fields: s.fields, filters: s.filters, order_by: s.order }, chk, 2000) : getList({ doctype: s.dt, fields: s.fields, filters: s.filters, order_by: s.order, limit_page_length: 6 }, chk)).then(function (r) { return r || []; }, function (e) { return 'ERR:' + errKind(e); });
        return Promise.all([c, l]).then(function (x) { return { id: s.id, count: typeof x[1] === 'string' ? x[1] : x[0], rows: Array.isArray(x[1]) ? x[1] : [] }; });
      })).then(function (res) { var o = {}; res.forEach(function (x) { o[x.id] = x; }); return o; });
    });
  }
  /* client: {id: {rows, item}} for client specs, null while their sources load, or 'ERR:kind'. */
  function actModel(specs, key, client) {
    var counts = {}, items = [], A = D[key || 'act'], AE = D[(key || 'act') + 'Err'];
    specs.forEach(function (s) {
      if (s.client) {
        var c = client == null ? null : typeof client === 'string' ? client : client[s.id];
        if (typeof c === 'string') { counts[s.id] = c; }
        else if (c) { counts[s.id] = c.count != null ? c.count : c.rows.length; c.rows.slice(0, 6).forEach(function (r) { items.push(c.item(r)); }); }
        return;
      }
      if (AE) { counts[s.id] = 'ERR:' + AE; return; }
      var x = A && A[s.id]; if (!x) { return; }
      counts[s.id] = x.count;
      x.rows.forEach(function (r) { var it = s.it(r); it.dt = it.dt || s.dt; it.name = it.name || r.name; items.push(it); });
    });
    items.sort(function (a, b) { return b.score - a.score; });
    var seen = {}; items = items.filter(function (it) { var k = it.dt + '|' + it.name; if (seen[k]) { return false; } seen[k] = 1; return true; });   /* one row per record, under its most urgent category */
    return { specs: specs, counts: counts, items: items, ready: specs.every(function (s) { return counts[s.id] !== undefined; }) };
  }
  function pendingTotal(AM) {
    if (!AM) { return null; }
    var t = 0, any = false; Object.keys(AM.counts).forEach(function (k) { var c = AM.counts[k]; if (typeof c === 'number') { t += c; any = true; } });
    return any ? t : null;
  }
  function dtLabel(dt) { var L = APP.dtLabels && APP.dtLabels[dt]; return L ? tr(L[0], L[1]) : dt; }
  function arow(it) {
    return '<a class="dms-arow" href="' + esc(it.href || docUrl(it.dt, it.name)) + '" target="_blank" rel="noopener noreferrer">' +
      '<span class="dms-prio dms-prio-' + it.p + '">' + esc(tr(PRIO[it.p][0], PRIO[it.p][1])) + '</span>' +
      '<span class="dms-arow-main"><span class="dms-arow-t"><bdi>' + esc(it.title || it.name) + '</bdi><span class="dms-arow-dt">' + esc(dtLabel(it.dt)) + '</span></span><span class="dms-arow-d">' + bdi(it.desc || '') + '</span></span>' +
      '<span class="dms-arow-who">' + (it.who ? bdi(it.who) : '<span class="dms-sm">' + esc(NAtxt()) + '</span>') + '</span>' +
      '<span class="dms-arow-due dms-tone-' + (it.tone || 'n') + '">' + esc(it.due || '') + '</span><span class="dms-sr"> (' + esc(tr('opens in a new tab', 'يفتح في علامة تبويب جديدة')) + ')</span></a>';
  }
  function drillId(s) { return s.drill || ((s.client ? 'cli:' : 'srv:') + s.id); }
  function catBtn(s, c) {
    var err = typeof c === 'string', inner = '<span class="dms-acat-t">' + esc(s.short) + '</span><b class="dms-num">' + (err || c == null ? '—' : num(c)) + '</b>';
    return (!err && c) ? '<button type="button" class="dms-acat" data-act="kpi" data-v="' + esc(drillId(s)) + '" title="' + esc(s.title + ' — ' + tr('view all', 'عرض الكل')) + '">' + inner + '</button>'
      : '<div class="dms-acat dms-acat-off" title="' + esc(err ? (c === 'ERR:perm' ? tr('Permission denied', 'لا صلاحية') : tr('Unavailable', 'غير متاح')) : s.title) + '">' + inner + '</div>';
  }
  function actionsPanel(AM) {
    var tot = pendingTotal(AM);
    var h = '<section class="dms-panelbox dms-actpanel" id="dms-pending" tabindex="-1" aria-labelledby="dms-pending-h"><div class="dms-ph"><h3 class="dms-h3" id="dms-pending-h">' + esc(tr('Actions pending', 'الإجراءات المعلقة')) +
      (tot != null ? ' <span class="dms-h3-n dms-num">' + num(tot) + '</span>' : '') + '</h3><span class="dms-ph-meta">' + esc(tr('As of today · most urgent first', 'حتى اليوم · الأكثر إلحاحًا أولًا')) + '</span>' +
      (tab !== 'actions' && APP.tabs.some(function (x) { return x.id === 'actions'; }) ? '<button type="button" class="dms-linkbtn" data-act="kpi" data-v="goto:actions">' + esc(tr('View all', 'عرض الكل')) + '</button>' : '') + '</div>';
    if (!AM) { return h + '<div class="dms-arows" aria-busy="true">' + skel(6, 'dms-skel-row') + '</div></section>'; }
    var known = AM.specs.filter(function (s) { return AM.counts[s.id] !== undefined; });
    if (!known.length) { return h + '<div class="dms-arows" aria-busy="true">' + skel(6, 'dms-skel-row') + '</div></section>'; }
    var errs = known.filter(function (s) { return typeof AM.counts[s.id] === 'string'; });
    if (AM.ready && errs.length === AM.specs.length) { return h + alertBox('err', esc(tr('Pending actions could not be loaded.', 'تعذر تحميل الإجراءات المعلقة.')) + ' <button type="button" class="dms-linkbtn" data-act="refresh">' + esc(tr('Retry', 'إعادة المحاولة')) + '</button>') + '</section>'; }
    var items = AM.items.slice(0, CFG.actRows || 7);
    h += items.length ? '<div class="dms-arows">' + items.map(arow).join('') + '</div>' : (AM.ready ? '<div class="dms-empty dms-empty-sm">' + esc(tr('Nothing pending for this selection.', 'لا توجد إجراءات معلقة لهذا الاختيار.')) + '</div>' : '<div class="dms-arows" aria-busy="true">' + skel(4, 'dms-skel-row') + '</div>');
    h += '<div class="dms-acats">' + AM.specs.map(function (s) { return catBtn(s, AM.counts[s.id]); }).join('') + '</div>';
    if (errs.length) { h += note(esc(tr('Could not load: ', 'تعذر التحميل: ') + errs.map(function (s) { return s.short; }).join(', '))); }
    return h + '</section>';
  }
  function actionsTab(AM, info) {
    var h = alertBox('info', esc(info || tr('Action lists are as of today and not filtered by the period. They follow the filters where the source supports them.', 'قوائم الإجراءات حتى اليوم وغير مرتبطة بالفترة، وتتبع المرشحات حيثما يدعمها المصدر.')));
    h += kpis((AM ? AM.specs : []).map(function (s) {
      var c = AM.counts[s.id], err = typeof c === 'string';
      return kpi({ label: s.title, val: c === undefined ? '…' : err ? '—' : num(c), sub: esc(err ? (c === 'ERR:perm' ? tr('Permission denied', 'لا صلاحية') : tr('Unavailable', 'غير متاح')) : s.why), act: (!err && c) ? drillId(s) : null });
    }));
    return h + actionsPanel(AM);
  }

  /* ---------- live cards: the count (or sum) an old Number Card showed, with that card's own filters, read under the
     viewer's ERP permissions and linked to the ERP list with the same filters. Used to move number-card workspaces onto
     dashboards without changing their figures. groups: [{ en, ar, cards: [{ en, ar, dt, f: [[field, op, value]], sum? }] }].
     Loaded once per key (day + extra filters), cleared by Refresh. ---------- */
  var LC = {};
  function lcList(c, f) {
    var q = f.map(function (x) { var v = x[1] === '=' ? x[2] : JSON.stringify([x[1], x[2]]); return encodeURIComponent(x[0]) + '=' + encodeURIComponent(v); }).join('&');
    return '/app/' + String(c.dt).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + (q ? '?' + q : '');
  }
  function liveCards(id, groups, extra) {
    var k = TODAY + '|' + JSON.stringify(extra || []), st = LC[id];
    if (!st || st.key !== k) {
      st = LC[id] = { key: k, v: {}, url: {} };
      var mine = function () { return !destroyed && LC[id] === st; };
      groups.forEach(function (g, gi) { g.cards.forEach(function (c, ci) {
        var f = (c.f || []).concat(c.noExtra ? [] : (extra || [])), kk = gi + ':' + ci; st.url[kk] = lcList(c, f);
        var p = c.sum ? getList({ doctype: c.dt, fields: ['sum(' + c.sum + ') as v'], filters: f, limit_page_length: 1 }, mine).then(function (r) { return +one(r).v || 0; }) : getCount(c.dt, f, mine);
        p.then(function (n) { if (mine()) { st.v[kk] = n; soon(); } }, function (e) { if (mine()) { st.v[kk] = errKind(e) === 'perm' ? 'ERR:perm' : 'ERR'; soon(); } });
      }); });
    }
    return groups.map(function (g, gi) {
      return panel(tr(g.en, g.ar || g.en), '<div class="dms-grid dms-kpis dms-lc">' + g.cards.map(function (c, ci) {
        var v = st.v[gi + ':' + ci], err = typeof v === 'string';
        return kpi({ label: tr(c.en, c.ar || c.en), val: v === undefined ? '…' : err ? '—' : (c.sum ? cur$(v) : num(v)), sub: err ? esc(v === 'ERR:perm' ? tr('No permission', 'لا صلاحية') : tr('Unavailable', 'غير متاح')) : (c.sub ? esc(tr(c.sub[0], c.sub[1] || c.sub[0])) : ''),
          act: err || v === undefined ? null : 'lc:' + id + ':' + gi + ':' + ci, tip: tr('Open the ERP list with these filters', 'افتح القائمة في النظام بهذه المرشحات') });
      }).join('') + '</div>', 'dms-lc-g');
    }).join('');
  }

  /* ---------- drill-downs (overlay) ---------- */
  var OVL = null;
  function openDrill(id) {
    if (id.indexOf('goto:') === 0) { goTab(id.slice(5)); return; }
    if (id.indexOf('lc:') === 0) { var lp = id.split(':'), ls = LC[lp[1]], lu = ls && ls.url[lp[2] + ':' + lp[3]]; if (lu) { try { G.open(lu, '_blank', 'noopener'); } catch (e) { /* blocked */ } } return; }
    var r = null;
    if (id.indexOf('srv:') === 0 && APP.actSpecs) {
      var s = APP.actSpecs().filter(function (x) { return x.id === id.slice(4); })[0];
      if (s && s.table) { delete SS.drill; r = { title: s.title, sub: s.why, spec: Object.assign({ id: 'drill', server: true, dt: s.dt, filters: s.filters, order: s.order, file: s.id }, s.table()) }; }
    }
    if (!r && APP.drill) { r = APP.drill(id); }
    if (!r || (!r.spec && r.body == null)) { return; }
    if (r.spec) { r.spec.id = 'drill'; if (!r.spec.server && !r.spec.pageSize) { r.spec.pageSize = CFG.modalPage; } }
    delete SS.drill; delete TS.drill;
    var opener = OVL ? OVL.opener : activeEl();
    OVL = Object.assign(r, { id: id, prev: OVL && r.stack !== false ? OVL : null, opener: opener, openerKey: OVL ? OVL.openerKey : opener && opener.getAttribute && opener.getAttribute('data-v') }); renderOverlay();
  }
  function overlayHTML() {
    if (!OVL) { return ''; }
    var link = OVL.link ? ' ' + docLink(OVL.link[0], OVL.link[1], OVL.link[2]) : '';
    return '<div class="dms-overlay" data-act="ovbg"><div class="dms-modal" role="dialog" aria-modal="true" aria-labelledby="dms-dialog-title"><div class="dms-dhead"><div>' + (OVL.prev ? '<button type="button" class="dms-linkbtn" data-act="ovback">‹ ' + esc(tr('Back', 'رجوع')) + '</button>' : '') + '<h3 id="dms-dialog-title">' + esc(OVL.title) + '</h3>' + (OVL.sub || link ? '<p class="dms-sm">' + esc(OVL.sub || '') + link + '</p>' : '') + '</div><button type="button" class="dms-x" data-act="closeov" aria-label="' + esc(tr('Close', 'إغلاق')) + '">×</button></div>' + (OVL.body || '') + (OVL.spec ? regTable(OVL.spec) : '') + '</div></div>';
  }
  function renderOverlay() { var el = $('[data-ref="overlay"]'); if (!el) { return; } var app = $('.dms-app'); if (app) { app.inert = !!OVL; } if (!OVL) { Object.keys(TBL).forEach(function (k) { if (k.indexOf('drill') === 0) { delete TBL[k]; } }); } else { delete TBL.drill; } el.innerHTML = overlayHTML(); fillTables(el); pinOverlay(); var x = el.querySelector('.dms-x'); if (x) { x.focus({ preventScroll: true }); } }
  /* A transformed or contained ERP ancestor turns position:fixed into "fixed to that ancestor", which can be far
     taller than the screen and put the modal out of view. Measure and shift the overlay back onto the viewport. */
  function pinOverlay() {
    var o = HOST.querySelector('.dms-overlay'); if (!o) { return; }
    o.style.top = o.style.left = o.style.width = o.style.height = o.style.right = o.style.bottom = '';
    var r = o.getBoundingClientRect(), vw = document.documentElement.clientWidth || G.innerWidth, vh = G.innerHeight;
    var top = erpTop(); o.style.paddingTop = top ? (top + 12) + 'px' : '';
    if (Math.abs(r.top) < 1 && Math.abs(r.left) < 1 && Math.abs(r.height - vh) < 2 && Math.abs(r.width - vw) < 2) { return; }
    o.style.right = o.style.bottom = 'auto'; o.style.top = (-r.top) + 'px'; o.style.left = (-r.left) + 'px'; o.style.width = vw + 'px'; o.style.height = vh + 'px';
  }
  function closeOverlay() {
    var previous = OVL; OVL = null; renderOverlay(); delete SS.drill; delete TS.drill;
    if (!previous) { return; }
    var opener = previous.opener;
    if (!opener || !opener.isConnected) { opener = Array.prototype.find.call(HOST.querySelectorAll('[data-act="kpi"]'), function (el) { return el.getAttribute('data-v') === previous.openerKey; }); }
    if (opener) { opener.focus({ preventScroll: true }); }
  }

  /* ---------- filters, period, toolbar, tabs ---------- */
  var F = { period: APP.period || 'month', from: '', to: '', ap: APP.defaultApprovalStatus || '' }, PERIOD = [];
  (APP.filters || []).forEach(function (f) { F[f.k] = ''; });
  /* Tabs limited by role: a tab {id, en, ar, roles: [...]} is shown only to users holding one of those roles. This hides the
     tab only; whatever data the tab reads must be checked again on the server (Server Script role check or ERP permissions). */
  function hasRole(rs) { var ur = (G.frappe && frappe.user_roles) || []; return !rs || !rs.length || rs.some(function (r) { return ur.indexOf(r) >= 0; }); }
  APP.tabs = APP.tabs.filter(function (x) { return hasRole(x.roles); });
  if (!APP.tabs.length) { APP.tabs = [{ id: '__none', en: 'No access', ar: 'لا صلاحية' }]; }
  if (APP.defaultTab && !APP.tabs.some(function (x) { return x.id === APP.defaultTab; })) { APP.defaultTab = null; }
  APP.hasRole = hasRole;
  var tab = APP.defaultTab || APP.tabs[0].id, POP = null, FD = null, FS = {}, CAL = null, ANIM = false, built = false, AMC = null;
  var PERIODS = [['today', 'Today', 'اليوم'], ['yesterday', 'Yesterday', 'أمس'], ['week', 'This week', 'هذا الأسبوع'], ['lastWeek', 'Last week', 'الأسبوع الماضي'],
    ['month', 'This month', 'هذا الشهر'], ['lastMonth', 'Last month', 'الشهر الماضي'], ['quarter', 'This quarter', 'هذا الربع'], ['ytd', 'Year to date', 'السنة حتى اليوم'],
    ['year', 'This year', 'هذه السنة'], ['prevYear', 'Previous year', 'السنة الماضية'], ['custom', 'Custom range', 'نطاق مخصص']];
  var PGROUPS = [['today', 'yesterday'], ['week', 'lastWeek'], ['month', 'lastMonth'], ['quarter', 'ytd', 'year', 'prevYear'], ['custom']];
  function curPeriod() { return periodRange(F.period, F.from, F.to); }
  function periodName(k) { var p = PERIODS.filter(function (x) { return x[0] === k; })[0]; return p ? tr(p[1], p[2]) : k; }
  function filterCount() { return (APP.filters || []).filter(function (f) { return F[f.k]; }).length; }
  function optList(f, draft) { var l = f.options ? f.options(draft || F) : []; return (l || []).map(function (x) { return typeof x === 'string' ? { v: x, l: x } : x; }); }
  function optLabel(f, v) { var o = optList(f).filter(function (x) { return x.v === v; })[0]; return o ? o.l : (f.label ? f.label(v) : v); }
  function pendingBtnHTML() {
    var n = pendingTotal(AMC), lbl = n == null ? (AMC && AMC.ready ? '—' : '…') : num(n);
    return '<button type="button" class="dms-pend' + (n ? ' dms-pend-on' : '') + '" data-act="pending" data-fk="pending" title="' + esc(tr('Pending actions as of today — show the list', 'الإجراءات المعلقة حتى اليوم — عرض القائمة')) + '">' +
      '<i class="dms-pend-dot" aria-hidden="true"></i><b class="dms-num">' + lbl + '</b><span class="dms-pend-l">' + esc(tr('pending', 'معلّقة')) + '</span></button>';
  }
  function opt(v, label, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>'; }
  function ffield(f) {
    if (f.type === 'text' || f.type === 'date') { return '<div class="dms-ff"><label for="dms-fd-' + f.k + '">' + esc(tr(f.en, f.ar)) + '</label><input type="' + (f.type === 'date' ? 'date' : 'search') + '" id="dms-fd-' + f.k + '" class="dms-input" data-fd="' + f.k + '" data-fk="fd:' + f.k + '" value="' + esc(FD[f.k] || '') + '" placeholder="' + esc(f.ph ? tr(f.ph[0], f.ph[1]) : '') + '" autocomplete="off"></div>'; }
    var list = optList(f, FD), label = tr(f.en, f.ar), k = f.k;
    var q = clean(FS[k]).toLowerCase(), cur = FD[k], shown = list.filter(function (x) { return !q || String(x.l).toLowerCase().indexOf(q) >= 0 || String(x.v).toLowerCase().indexOf(q) >= 0; }), more = shown.length > 200;
    shown = shown.slice(0, 200);
    if (cur && !shown.some(function (x) { return x.v === cur; })) { shown.unshift({ v: cur, l: optLabel(f, cur) }); }
    var h = '<div class="dms-ff"><label for="dms-fd-' + k + '">' + esc(label) + '</label>';
    if (list.length > 8) { h += '<input type="search" class="dms-input" data-fs="' + k + '" data-fk="fs:' + k + '" value="' + esc(FS[k] || '') + '" placeholder="' + esc(tr('Search ' + num(list.length) + ' options', 'ابحث في ' + num(list.length) + ' خيار')) + '" aria-label="' + esc(tr('Search', 'بحث') + ' — ' + label) + '" autocomplete="off">'; }
    h += '<select id="dms-fd-' + k + '" class="dms-input" data-fd="' + k + '" data-fk="fd:' + k + '">' + opt('', f.none ? tr(f.none[0], f.none[1]) : tr('All', 'الكل'), cur) + shown.map(function (x) { return opt(x.v, x.l, cur); }).join('') + '</select>';
    if (q && !shown.length) { h += '<span class="dms-ff-hint">' + esc(tr('No matches', 'لا نتائج')) + '</span>'; }
    else if (more) { h += '<span class="dms-ff-hint">' + esc(tr('First 200 matches — type to narrow', 'أول 200 نتيجة — اكتب للتضييق')) + '</span>'; }
    return h + '</div>';
  }
  function filtersPopHTML() {
    var n = APP.filterNote ? APP.filterNote() : '';
    return '<div class="dms-pop dms-pop-filters" role="dialog" aria-label="' + esc(tr('Filters', 'المرشحات')) + '"><div class="dms-pop-b">' + APP.filters.map(ffield).join('') + '</div>' +
      (n ? '<p class="dms-pop-note">' + esc(n) + '</p>' : '') +
      '<div class="dms-pop-f"><button type="button" class="dms-btn" data-act="fclear" data-fk="fclear">' + esc(tr('Clear all', 'مسح الكل')) + '</button><button type="button" class="dms-btn dms-btn-primary" data-act="fapply" data-fk="fapply">' + esc(tr('Apply', 'تطبيق')) + '</button></div></div>';
  }
  function calendarHTML() {
    var v = CAL.view, first = weekStartOf(v), mon = v.slice(0, 7), fdy = CAL.focus && CAL.focus.slice(0, 7) === mon ? CAL.focus : (CAL.from && CAL.from.slice(0, 7) === mon ? CAL.from : v), wd = '', rows = '', r, c, d;
    for (c = 0; c < 7; c++) { try { wd += '<span role="columnheader">' + esc(new Intl.DateTimeFormat(locale(), { weekday: 'narrow', timeZone: 'UTC' }).format(new Date(parseISO(addDays(first, c))))) + '</span>'; } catch (e) { wd += '<span></span>'; } }
    for (r = 0; r < 6; r++) {
      rows += '<div role="row" class="dms-cal-row">';
      for (c = 0; c < 7; c++) {
        d = addDays(first, r * 7 + c);
        var end = d === CAL.from || d === CAL.to, inR = CAL.from && CAL.to && d > CAL.from && d < CAL.to;
        rows += '<button type="button" role="gridcell" class="dms-day' + (d.slice(0, 7) !== mon ? ' dms-out' : '') + (d === TODAY ? ' dms-today' : '') + (inR ? ' dms-in' : '') + (end ? ' dms-end' : '') +
          (CAL.from && CAL.to && d === CAL.from && d !== CAL.to ? ' dms-s' : '') + (CAL.from && CAL.to && d === CAL.to && d !== CAL.from ? ' dms-e' : '') + '" data-act="calday" data-v="' + d + '" data-fk="day:' + d + '" tabindex="' + (d === fdy ? 0 : -1) +
          '" aria-pressed="' + end + '" aria-label="' + esc(fmtDate(d, true)) + '"><bdi>' + (+d.slice(8, 10)) + '</bdi></button>';
      }
      rows += '</div>';
    }
    var ok = CAL.from && CAL.to, msg = ok ? '<bdi>' + esc(rangeLabel([CAL.from, CAL.to])) + '</bdi> · ' + esc(daysTxt(diffDays(CAL.from, CAL.to) + 1)) : esc(CAL.from ? tr('Select an end date', 'اختر تاريخ النهاية') : tr('Select a start date', 'اختر تاريخ البداية'));
    var title = v; try { title = new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(parseISO(v))); } catch (e) { /* ISO fallback */ }
    return '<div class="dms-cal"><div class="dms-cal-h"><button type="button" class="dms-btn dms-icobtn" data-act="calnav" data-v="-1" data-fk="calprev" aria-label="' + esc(tr('Previous month', 'الشهر السابق')) + '">' + ico('prev', 'dms-flip') + '</button>' +
      '<b aria-live="polite">' + esc(title) + '</b><button type="button" class="dms-btn dms-icobtn" data-act="calnav" data-v="1" data-fk="calnext" aria-label="' + esc(tr('Next month', 'الشهر التالي')) + '">' + ico('next', 'dms-flip') + '</button></div>' +
      '<div class="dms-cal-g" role="grid" aria-label="' + esc(title) + '"><div class="dms-cal-wd" role="row">' + wd + '</div>' + rows + '</div>' +
      '<div class="dms-cal-f"><span class="dms-cal-msg" aria-live="polite">' + msg + '</span><span class="dms-cal-btns"><button type="button" class="dms-btn" data-act="popclose" data-fk="calcancel">' + esc(tr('Cancel', 'إلغاء')) + '</button>' +
      '<button type="button" class="dms-btn dms-btn-primary" data-act="calapply" data-fk="calapply"' + (ok ? '' : ' disabled') + '>' + esc(tr('Apply', 'تطبيق')) + '</button></span></div></div>';
  }
  function periodPopHTML() {
    var n = APP.periodNote ? APP.periodNote() : '';
    return '<div class="dms-pop dms-pop-period' + (CAL ? ' dms-has-cal' : '') + '" role="dialog" aria-label="' + esc(tr('Select period', 'اختر الفترة')) + '"><div class="dms-presets">' +
      PGROUPS.map(function (g) {
        return '<div class="dms-pgroup">' + g.map(function (k) {
          var on = CAL ? k === 'custom' : F.period === k;
          return '<button type="button" class="dms-preset' + (on ? ' dms-on' : '') + '" aria-pressed="' + on + '" data-act="preset" data-v="' + k + '" data-fk="preset:' + k + '"><span>' + esc(periodName(k)) + '</span>' +
            (k !== 'custom' ? '<small><bdi>' + esc(rangeLabel(periodRange(k))) + '</bdi></small>' : '') + '</button>';
        }).join('') + '</div>';
      }).join('') + '</div>' + (CAL ? calendarHTML() : '') + (n ? '<p class="dms-pop-note dms-pop-note-p">' + esc(n) + '</p>' : '') + '</div>';
  }
  function toolbarHTML() {
    var ac = filterCount(), R = PERIOD, hasF = APP.filters && APP.filters.length;
    return '<div class="dms-topbar"><div class="dms-tb-title"><h2 class="dms-title">' + esc(APP.title()) + '</h2><p class="dms-sub" data-ref="stamp"></p></div>' +
      '<div class="dms-tb-ctrls"><div class="dms-pendwrap" data-ref="pendwrap">' + pendingBtnHTML() + '</div>' +
      (APP.period === false ? '' : '<div class="dms-anchor"><button type="button" class="dms-btn dms-period" data-act="pop" data-v="period" data-fk="pop:period" aria-haspopup="dialog" aria-expanded="' + (POP === 'period') + '" aria-label="' + esc(tr('Period', 'الفترة') + ': ' + periodName(F.period) + ' ' + rangeLabel(R)) + '">' + ico('cal') +
        '<span class="dms-period-t"><b>' + esc(periodName(F.period)) + '</b><span class="dms-period-r"><bdi>' + esc(rangeLabel(R)) + '</bdi></span></span>' + ico('down', 'dms-chev') + '</button>' + (POP === 'period' ? periodPopHTML() : '') + '</div>') +
      (hasF ? '<div class="dms-anchor"><button type="button" class="dms-btn' + (ac ? ' dms-btn-on' : '') + '" data-act="pop" data-v="filters" data-fk="pop:filters" aria-haspopup="dialog" aria-expanded="' + (POP === 'filters') + '">' + ico('filter') +
        '<span class="dms-btn-t">' + esc(tr('Filters', 'المرشحات')) + '</span>' + (ac ? '<span class="dms-count" aria-label="' + esc(ac + ' ' + tr('active', 'نشط')) + '">' + ac + '</span>' : '') + '</button>' + (POP === 'filters' ? filtersPopHTML() : '') + '</div>' : '') +
      '<button type="button" class="dms-btn dms-icobtn" data-act="refresh" data-ref="refresh" data-fk="refresh" aria-label="' + esc(tr('Refresh data', 'تحديث البيانات')) + '" title="' + esc(tr('Refresh data (keeps filters)', 'تحديث البيانات (مع الإبقاء على المرشحات)')) + '">' + ico('refresh') + '</button></div>' +
      '<div class="dms-lang" role="group" aria-label="Language / اللغة"><button type="button" data-act="lang" data-v="en" data-fk="lang:en" lang="en" aria-pressed="' + (LANG === 'en') + '"' + (LANG === 'en' ? ' class="dms-on"' : '') + '>English</button>' +
        '<button type="button" data-act="lang" data-v="ar" data-fk="lang:ar" lang="ar" aria-pressed="' + (LANG === 'ar') + '"' + (LANG === 'ar' ? ' class="dms-on"' : '') + '>العربية</button></div></div>';
  }
  function chipsHTML() {
    var a = (APP.filters || []).filter(function (f) { return F[f.k]; }); if (!a.length) { return ''; }
    return '<div class="dms-chips">' + a.map(function (f) {
      var v = optLabel(f, F[f.k]), lab = tr(f.en, f.ar);
      return '<span class="dms-chip"><span class="dms-chip-k">' + esc(lab) + '</span><bdi>' + esc(v) + '</bdi><button type="button" class="dms-chip-x" data-act="rmf" data-v="' + f.k + '" data-fk="rmf:' + f.k + '" aria-label="' + esc(tr('Remove filter', 'إزالة المرشح') + ' ' + lab + ': ' + v) + '">' + ico('x') + '</button></span>';
    }).join('') + (a.length > 1 ? '<button type="button" class="dms-linkbtn" data-act="fclear">' + esc(tr('Clear all', 'مسح الكل')) + '</button>' : '') + '</div>';
  }
  function tabsHTML() {
    var pend = pendingTotal(AMC);
    return '<div class="dms-tabs" role="tablist" aria-label="' + esc(tr('Sections', 'الأقسام')) + '">' + APP.tabs.map(function (x) {
      var on = x.id === tab, lbl = tr(x.en, x.ar), b = x.id === 'actions' && pend ? '<span class="dms-tab-n dms-num" title="' + esc(tr('Pending actions as of today', 'الإجراءات المعلقة حتى اليوم')) + '">' + num(pend) + '</span>' : '';
      return '<button class="dms-tab' + (on ? ' dms-on' : '') + '" role="tab" id="dms-tab-' + x.id + '" aria-selected="' + on + '" aria-controls="dms-panel" tabindex="' + (on ? 0 : -1) + '" data-act="tab" data-v="' + x.id + '" data-fk="tab:' + x.id + '" title="' + esc(lbl) + '" type="button"><span>' + esc(lbl) + '</span>' + b + '</button>';
    }).join('') + '</div>';
  }

  /* ---------- rendering: a fixed skeleton whose regions repaint independently (focus kept via data-fk) ---------- */
  function activeEl() { try { return ROOT.activeElement || null; } catch (e) { return null; } }
  function paint(el, html) {
    if (!el) { return; }
    var a = activeEl(), fk = a && el.contains(a) && a.getAttribute ? a.getAttribute('data-fk') : null, ss = null;
    if (fk && typeof a.selectionStart === 'number') { try { ss = [a.selectionStart, a.selectionEnd]; } catch (e) { /* not a text input */ } }
    el.innerHTML = html;
    if (fk) { focusFk(fk); if (ss) { var n = activeEl(); try { n.setSelectionRange(ss[0], ss[1]); } catch (e) { /* ignore */ } } }
  }
  function focusFk(k) { var n = HOST.querySelector('[data-fk="' + k + '"]'); if (n) { try { n.focus({ preventScroll: true }); } catch (e) { n.focus(); } } }
  function skeleton() {
    HOST.innerHTML = '<div class="dms-app"><div data-ref="tb"></div><div data-ref="chips"></div><div data-ref="tabs"></div><div class="dms-sheet" role="tabpanel" id="dms-panel" data-ref="sheet"><div data-ref="banner"></div><div class="dms-content" data-ref="content"></div></div>' +
      '<div class="dms-tip" data-ref="tip" role="tooltip" hidden></div></div><div data-ref="overlay"></div>';
    built = true;
  }
  function stampText(bz) {
    var now = Date.now(), w = Object.keys(PEND).map(function (k) { return PEND[k]; }).filter(function (p) { return now - p.t0 > 5000; });
    return (APP.stamp ? APP.stamp() : tr('Read-only', 'للقراءة فقط')) + (LOADED ? ' · ' + tr('Updated ', 'آخر تحديث ') + LOADED : '') + (bz ? ' · ' + tr('loading…', 'جارٍ التحميل…') : '') +
      (w.length ? ' · ' + tr('waiting for ', 'بانتظار ') + w.map(function (p) { return p.m + ' ' + Math.round((now - p.t0) / 1000) + 's'; }).join(', ') : '');
  }
  function renderHeaderState() {
    var b = $('[data-ref="refresh"]'), s = $('[data-ref="stamp"]'), bz = busy();
    if (b) { b.classList.toggle('dms-busy', bz); b.setAttribute('aria-busy', String(bz)); }
    if (s) { s.textContent = stampText(bz); }
    paint($('[data-ref="pendwrap"]'), pendingBtnHTML());
    paint($('[data-ref="tabs"]'), tabsHTML());
  }
  function renderToolbar() { paint($('[data-ref="tb"]'), toolbarHTML()); paint($('[data-ref="chips"]'), chipsHTML()); renderHeaderState(); if (POP) { fitPop(); } }
  /* Keep an open popover (period / filters) on screen: cap it to the visible height below the ERP top bar, scroll the page
     just enough to show it, then scroll inside it if the page cannot move further, and keep it inside the left/right edges. */
  /* Bottom edge of ERP's sticky top bar and page title bar. The Workspace editor is its own layer (z-index 1), so nothing this
     block draws can cover them: popups and dialogs have to start below this line. 0 outside ERP. */
  function erpTop() {
    var top = 0;
    try {
      ['.navbar', '.page-head'].forEach(function (s) {
        /* ERP keeps a hidden page head for every page visited: only the visible one counts */
        Array.prototype.forEach.call(document.querySelectorAll(s), function (e) {
          var ps = G.getComputedStyle(e).position; if (ps !== 'sticky' && ps !== 'fixed') { return; }
          var b = e.getBoundingClientRect(); if (b.height && b.width && b.top <= top + 2 && b.bottom > top) { top = b.bottom; }
        });
      });
    } catch (e) { /* not in Desk */ }
    return Math.round(top);
  }
  function fitPop() {
    var p = HOST.querySelector('.dms-pop'); if (!p) { return; }
    p.style.maxHeight = ''; p.style.translate = '';
    var vw = document.documentElement.clientWidth || G.innerWidth, vh = Math.min(G.innerHeight, (G.visualViewport && G.visualViewport.height) || G.innerHeight), nav = erpTop();
    var room = vh - nav - 16; p.style.maxHeight = Math.max(200, room) + 'px'; p.style.overflowY = 'auto';
    var r = p.getBoundingClientRect();
    if (r.bottom > vh - 8) { var by = Math.min(r.bottom - vh + 8, r.top - nav - 48); if (by > 0) { try { G.scrollBy(0, by); } catch (e) { /* ignore */ } r = p.getBoundingClientRect(); } }
    if (r.bottom > vh - 8) { p.style.maxHeight = Math.max(160, vh - 8 - r.top) + 'px'; }
    r = p.getBoundingClientRect();
    var dx = r.left < 8 ? 8 - r.left : (r.right > vw - 8 ? Math.max(8 - r.left, vw - 8 - r.right) : 0);
    if (dx) { p.style.translate = Math.round(dx) + 'px 0'; }
  }
  function contentHTML() {
    if (!BOOTED) {
      return '<div class="dms-grid dms-kpis dms-ov-kpis" aria-busy="true">' + skel(CFG.kpiCount || 6, 'dms-skel-kpi') + '</div><div class="dms-main2"><div class="dms-skel dms-skel-panel"></div><div class="dms-skel dms-skel-panel"></div></div>' +
        note(esc(tr('Loading from ERPNext…', 'جارٍ التحميل من ERPNext…')));
    }
    if (APP.period !== false && (!PERIOD[0] || PERIOD[0] > PERIOD[1])) { return alertBox('err', esc(tr('Choose a valid date range.', 'اختر نطاق تاريخ صحيحًا.'))); }
    if (tab === '__none') { return empty(tr('You do not have access to any section of this dashboard.', 'لا تملك صلاحية الوصول إلى أي قسم في هذه اللوحة.')); }
    return APP.content(tab, AMC);
  }
  function renderSoft() {
    PERIOD = curPeriod(); AMC = APP.actions ? APP.actions() : null;
    var keep = {}; Object.keys(TBL).forEach(function (k) { if (k.indexOf('drill') === 0) { keep[k] = TBL[k]; } }); TBL = keep;
    var b = $('[data-ref="banner"]'), c = $('[data-ref="content"]'), sh = $('[data-ref="sheet"]');
    if (b) { b.innerHTML = BOOTED && APP.banner ? APP.banner() : ''; }
    if (c) { paint(c, contentHTML()); c.classList.remove('dms-enter'); if (ANIM) { void c.offsetWidth; c.classList.add('dms-enter'); } ANIM = false; fillTables(c); fitChartLabels(); if (APP.afterRender) { APP.afterRender(c); } }
    if (sh) { sh.setAttribute('aria-labelledby', 'dms-tab-' + tab); }
    renderHeaderState();
  }
  function renderAll() {
    HOST.setAttribute('dir', LANG === 'ar' ? 'rtl' : 'ltr'); HOST.setAttribute('lang', LANG);
    if (!built) { skeleton(); }
    PERIOD = curPeriod(); renderToolbar(); renderSoft();
  }
  /* Full reload (filters, refresh): new generation, empty store, tables back to page 1. */
  function reload() {
    setToday(); PERIOD = curPeriod(); GEN++; D = {}; LC = {}; LOADED = STAMP;
    Object.keys(SS).forEach(function (k) { SS[k].dirty = true; SS[k].page = 1; }); Object.keys(TS).forEach(function (k) { TS[k].page = 1; });
    APP.load(); ANIM = true; renderAll();
  }

  /* ---------- navigation and popovers ---------- */
  function goTab(id, focusTab, force) {
    if (!APP.tabs.some(function (x) { return x.id === id; })) { return; }
    if (tab !== id || force) { tab = id; ANIM = true; if (APP.onTab) { APP.onTab(id); } renderAll(); }
    var t = $('#dms-tab-' + id); if (!t) { return; }
    try { t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ignore */ }
    if (focusTab) { t.focus(); }
  }
  function openPop(w) {
    POP = w; CAL = null;
    if (w === 'filters') { FD = {}; APP.filters.forEach(function (f) { FD[f.k] = F[f.k]; }); FS = {}; }
    else if (F.period === 'custom' && F.from && F.to) { CAL = { from: F.from, to: F.to, view: monthStart(F.from), focus: F.from }; }
    renderToolbar(); focusFk(w === 'filters' ? 'fd:' + APP.filters[0].k : CAL ? 'day:' + CAL.focus : 'preset:' + F.period);
  }
  function closePop(restore) { var w = POP; if (!w) { return; } POP = null; CAL = null; renderToolbar(); if (restore) { focusFk('pop:' + w); } }
  function applyFilters(next) {
    var prev = {}; APP.filters.forEach(function (f) { prev[f.k] = F[f.k]; F[f.k] = (next && next[f.k]) || ''; }); POP = null;
    if (APP.onFilters) { APP.onFilters(prev); }
    reload();
  }
  function applyPeriod(key, from, to) {
    F.period = key; if (key === 'custom') { F.from = from; F.to = to; }
    POP = null; CAL = null; setToday(); PERIOD = curPeriod();
    Object.keys(SS).forEach(function (k) { if (TBL[k] && TBL[k].period) { SS[k].dirty = true; SS[k].page = 1; } });
    if (APP.onPeriod) { APP.onPeriod(); } else { reload(); return; }
    ANIM = true; renderAll(); focusFk('pop:period');
  }
  function calPick(d) {
    if (!CAL.from || CAL.to) { CAL.from = d; CAL.to = null; } else if (d < CAL.from) { CAL.to = CAL.from; CAL.from = d; } else { CAL.to = d; }
    CAL.focus = d;
  }
  function calMove(d) { CAL.focus = d; if (d.slice(0, 7) !== CAL.view.slice(0, 7)) { CAL.view = monthStart(d); } renderToolbar(); focusFk('day:' + d); }

  /* ---------- tooltip (one shared element; positioned against the dashboard, clamped to its width) ---------- */
  function showTip(n) {
    var tip = $('[data-ref="tip"]'), app = $('.dms-app'); if (!tip || !app) { return; }
    tip.textContent = n.getAttribute('data-tip'); tip.hidden = false;
    var a = app.getBoundingClientRect(), r = n.getBoundingClientRect(), w = tip.offsetWidth, hgt = tip.offsetHeight;
    var x = Math.max(4, Math.min(r.left - a.left + r.width / 2 - w / 2, a.width - w - 4)), y = r.top - a.top - hgt - 8;
    if (y < 0) { y = r.bottom - a.top + 8; }
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function hideTip() { var tip = $('[data-ref="tip"]'); if (tip) { tip.hidden = true; } }
  function onOver(ev) { var n = ev.target.closest ? ev.target.closest('[data-tip]') : null; if (n && HOST.contains(n)) { showTip(n); } else { hideTip(); } }

  /* ---------- events (single delegated set, removed on destroy) ---------- */
  function onClick(ev) {
    var n = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (POP && !(ev.target.closest && ev.target.closest('.dms-anchor'))) { closePop(false); }
    if (!n || !HOST.contains(n)) { return; }
    var a = n.getAttribute('data-act'), v = n.getAttribute('data-v'), id = n.getAttribute('data-id');
    if (APP.onAct && APP.onAct(a, v, n, id) === true) { return; }
    if (a === 'ovbg') { if (ev.target === n) { closeOverlay(); } return; }
    if (a === 'closeov') { closeOverlay(); return; }
    if (a === 'ovback' && OVL && OVL.prev) { var pv = OVL.prev; delete SS.drill; delete TS.drill; OVL = pv; if (OVL.spec) { regTable(OVL.spec); } renderOverlay(); return; }
    if (a === 'tab') { goTab(v); return; }
    if (a === 'lang') { if (LANG !== v) { LANG = v; try { G.localStorage.setItem('dms_lang', LANG); } catch (e) { /* ignore */ } POP = null; CAL = null; renderAll(); if (OVL) { var o = OVL; OVL = null; renderOverlay(); openDrill(o.id); } focusFk('lang:' + v); } return; }
    if (a === 'refresh') { if (APP.onRefresh) { APP.onRefresh(); } reload(); return; }
    if (a === 'pop') { if (POP === v) { closePop(true); } else { openPop(v); } return; }
    if (a === 'popclose') { closePop(true); return; }
    if (a === 'preset') {
      if (v !== 'custom') { applyPeriod(v); return; }
      var r0 = PERIOD[0] || TODAY, r1 = PERIOD[1] || TODAY; CAL = { from: r0, to: r1, view: monthStart(r1 > TODAY ? TODAY : r1), focus: r1 > TODAY ? TODAY : r1 };
      renderToolbar(); focusFk('day:' + CAL.focus); return;
    }
    if (a === 'calnav' && CAL) { CAL.view = addMonths(CAL.view, +v); CAL.focus = CAL.view; renderToolbar(); return; }
    if (a === 'calday' && CAL) { calPick(v); renderToolbar(); focusFk('day:' + v); return; }
    if (a === 'calapply' && CAL && CAL.from && CAL.to) { applyPeriod('custom', CAL.from, CAL.to); return; }
    if (a === 'fapply') { applyFilters(FD); focusFk('pop:filters'); return; }
    if (a === 'fclear') { applyFilters(null); focusFk('pop:filters'); return; }
    if (a === 'rmf') { var nf = {}; APP.filters.forEach(function (f) { nf[f.k] = F[f.k]; }); nf[v] = ''; applyFilters(nf); focusFk('pop:filters'); return; }
    if (a === 'pending') {
      goTab(APP.defaultTab || APP.tabs[0].id); var p = $('#dms-pending');
      if (p) { var still = G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches; try { p.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }); } catch (e) { p.scrollIntoView(); } p.focus({ preventScroll: true }); }
      return;
    }
    if (a === 'kpi') { openDrill(v); return; }
    if (a === 'tpage') { TS[id].page = Math.max(1, TS[id].page + (+v)); fillTable(id); return; }
    if (a === 'tsort') { var st = TS[id]; if (st.sk === v) { st.dir = -st.dir; } else { st.sk = v; st.dir = 1; } st.page = 1; fillTable(id); focusHead(id, v); return; }
    if (a === 'spage') { var ss = SS[id]; ss.page = Math.max(1, ss.page + (+v)); ss.dirty = true; fillTable(id); return; }
    if (a === 'ssort') { var s2 = SS[id]; if (s2.sk === v) { s2.dir = -s2.dir; } else { s2.sk = v; s2.dir = 1; } s2.page = 1; s2.dirty = true; fillTable(id); focusHead(id, v); return; }
    if (a === 'sretry') { SS[id].dirty = true; fillTable(id); return; }
    if (a === 'pdf') { var sp = TBL[id]; download(sp.file || id, sp, clientRows(sp, TS[id]), id); return; }
    if (a === 'pdfall') { exportServer(id); return; }
  }
  function focusHead(id, v) { var th = HOST.querySelector('[data-tbl="' + id + '"] th[data-v="' + v + '"]'); if (th) { th.focus(); } }
  function onInput(ev) {
    var n = ev.target; if (!n || !n.getAttribute || !HOST.contains(n)) { return; }
    var fs = n.getAttribute('data-fs'), fd = n.getAttribute('data-fd'), tq = n.getAttribute('data-tq');
    if (APP.onInput && APP.onInput(n, ev) === true) { return; }
    var tf = n.getAttribute('data-tf');
    if (tf) {
      var spf = TBL[tf], tfk = n.getAttribute('data-tfk'); if (!spf) { return; }
      var stf = spf.server ? SS[tf] : (TS[tf] || (TS[tf] = { q: '', page: 1, sk: spf.sk || '', dir: spf.dir || 1 })); if (!stf) { return; }
      stf.fv = stf.fv || {}; if ((stf.fv[tfk] || '') === n.value) { return; }
      stf.fv[tfk] = n.value; stf.page = 1; if (spf.server) { stf.dirty = true; } focusId = null; fillTable(tf);
      var again = HOST.querySelector('[data-tf="' + tf + '"][data-tfk="' + tfk + '"]'); if (again) { again.focus(); }
      return;
    }
    if (fs) { if (FS[fs] === n.value) { return; } FS[fs] = n.value; renderToolbar(); return; }
    if (fd) { if (!FD || FD[fd] === n.value) { return; } FD[fd] = n.value; if (n.type === 'search') { return; } if (APP.filters.some(function (f) { return f.dependsOn === fd; })) { APP.filters.forEach(function (f) { if (f.dependsOn === fd && FD[f.k] && !optList(f, FD).some(function (x) { return x.v === FD[f.k]; })) { FD[f.k] = ''; } }); renderToolbar(); } return; }
    if (tq) {
      focusId = tq; var spx = TBL[tq]; if (!spx) { return; }
      if (spx.server) { var s2 = SS[tq]; if (s2.q === n.value) { return; } s2.q = n.value; s2.page = 1; clearTimeout(onInput.t); onInput.t = later(function () { s2.dirty = true; fillTable(tq); }, 350); }
      else { var s1 = TS[tq] || (TS[tq] = { q: '', page: 1, sk: spx.sk || '', dir: spx.dir || 1 }); if (s1.q === n.value) { return; } s1.q = n.value; s1.page = 1; fillTable(tq); }
    }
  }
  function onKey(ev) {
    var t = ev.target, act = t && t.getAttribute ? t.getAttribute('data-act') : null, rtl = LANG === 'ar', k = ev.key;
    if (k === 'Escape') {
      if (POP) { ev.preventDefault(); closePop(true); return; }
      if (OVL) { closeOverlay(); }
      return;
    }
    if ((k === 'Enter' || k === ' ') && (act === 'tsort' || act === 'ssort')) { ev.preventDefault(); t.click(); return; }
    if (k === 'Tab' && OVL) {
      var modal = $('.dms-modal'), controls = Array.prototype.filter.call(modal.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex="0"]'), function (el) { return el.getClientRects().length; });
      var first = controls[0], last = controls[controls.length - 1];
      if (ev.shiftKey && t === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && t === last) { ev.preventDefault(); first.focus(); }
    }
    if (act === 'tab' && /^(ArrowLeft|ArrowRight|Home|End)$/.test(k)) {
      var ids = APP.tabs.map(function (x) { return x.id; }), i = ids.indexOf(t.getAttribute('data-v')), L = ids.length;
      var d = k === 'Home' ? -i : k === 'End' ? L - 1 - i : ((k === 'ArrowRight') !== rtl ? 1 : -1);
      ev.preventDefault(); goTab(ids[(i + d + L) % L], true); return;
    }
    if (act === 'calday' && CAL) {
      var cur = t.getAttribute('data-v'), step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowUp: -7, ArrowDown: 7 }[k];
      if (step) { ev.preventDefault(); calMove(addDays(cur, step)); return; }
      if (k === 'PageUp' || k === 'PageDown') { ev.preventDefault(); calMove(shiftMonths(cur, k === 'PageUp' ? -1 : 1)); return; }
      if (k === 'Home' || k === 'End') { ev.preventDefault(); calMove(k === 'Home' ? weekStartOf(cur) : addDays(weekStartOf(cur), 6)); }
    }
  }
  /* Start: wire events, render the skeleton, run APP.boot (reference lists), then the first load. */
  function start() {
    HOST.addEventListener('click', onClick, SIG);
    HOST.addEventListener('input', onInput, SIG);
    HOST.addEventListener('change', onInput, SIG);
    HOST.addEventListener('keydown', onKey, SIG);
    /* Keys typed in a dashboard field stop here: past the shadow root Frappe sees the block, not the field, and its
       global shortcuts would send the keystrokes to the ERP search bar. */
    ['keydown', 'keypress', 'keyup'].forEach(function (type) {
      HOST.addEventListener(type, function (ev) { var n = ev.composedPath ? ev.composedPath()[0] : ev.target; if (n && (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) || n.isContentEditable)) { ev.stopPropagation(); } }, SIG);
    });
    G.addEventListener('scroll', function () { if (OVL) { pinOverlay(); } }, Object.assign({ capture: true, passive: true }, SIG || {}));
    G.addEventListener('resize', function () { if (OVL) { pinOverlay(); } if (POP) { fitPop(); } }, SIG);
    HOST.addEventListener('pointerover', onOver, SIG);
    HOST.addEventListener('pointerleave', hideTip, SIG);
    HOST.addEventListener('focusin', function (ev) { var n = ev.target.closest && ev.target.closest('[data-tip]'); if (n) { showTip(n); } }, SIG);
    HOST.addEventListener('focusout', hideTip, SIG);
    document.addEventListener('pointerdown', function (ev) {
      if (!POP) { return; } var p = ev.composedPath ? ev.composedPath() : [];
      for (var i = 0; i < p.length; i++) { if (p[i] === HOST) { return; } }
      closePop(false);
    }, SIG);
    if (!G.frappe || !frappe.call) { HOST.innerHTML = '<div class="dms-empty">Frappe client API not available.</div>'; return; }
    setToday(); PERIOD = curPeriod();
    var chartResize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fitChartLabels) : null;
    if (chartResize) { chartResize.observe(HOST); if (abort) { abort.signal.addEventListener('abort', function () { chartResize.disconnect(); }); } }
    if (document.fonts) { document.fonts.ready.then(function () { if (!destroyed) { fitChartLabels(); } }); }
    renderAll();
    var g = GEN, chk = function () { return g === GEN && !destroyed; };
    Promise.resolve(APP.boot ? APP.boot(chk) : null).catch(function (e) { if (G.console) { console.error(APP.key, 'boot', e); } }).then(function () { if (destroyed) { return; } BOOTED = true; reload(); });
  }
  /* ==== end DMS kit ==== */

  /* ============================================================ v1 definitions (unchanged) */
  var DT = 'Leads Generation List';
  var CAN_ALLOC = false;
  try { var ROLES = (G.frappe && (frappe.user_roles || (frappe.boot && frappe.boot.user && frappe.boot.user.roles))) || []; CAN_ALLOC = ROLES.indexOf('Lead Allocation Coordinator') > -1 || ROLES.indexOf('System Manager') > -1 || (G.frappe && frappe.session && frappe.session.user === 'Administrator'); } catch (e) { /* not in Desk */ }
  var DIG = '0123456789٠١٢٣٤٥٦٧٨٩'.split('');
  var LET = 'abcdefghijklmnopqrstuvwxyzابتثجحخدذرزسشصضطظعغفقكلمنهويةىءأإآؤئ'.split('');
  function noDigits(f) { return DIG.map(function (d) { return [DT, f, 'not like', '%' + d + '%']; }); }
  function noLetters(f) { return LET.map(function (d) { return [DT, f, 'not like', '%' + d + '%']; }); }
  var MISSING_CONTACT = [[DT, 'customer_email', 'not like', '%@%'], [DT, 'customer_email_2', 'not like', '%@%']].concat(noDigits('phone'), noDigits('telephone'));
  var MISSING_CITY = noLetters('city');
  var MISSING_PERSON = noLetters('contact_person');
  var PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
  var FU_STATUSES = ['Assigned', 'Contacted', 'Follow Up', 'Interested', 'Quotation Required', 'No Response', 'Not Interested', 'Converted', 'Closed'];
  var FU_ST = FU_STATUSES.slice(0, 7);
  var LEAD_FIELDS = ['name', 'date', 'customer_name', 'contact_person', 'designation', 'city', 'phone', 'telephone', 'customer_email', 'customer_email_2', 'source', 'action_taken', 'activities', 'catalogue_status', 'remarks', 'owner', 'creation', 'modified_by', 'modified'];
  /* key, en, ar, sort field, default */
  var RCOLS = [['name', 'Lead ID', 'رقم العميل', 'name', 1], ['customer_name', 'Customer / Company', 'العميل / الشركة', 'customer_name', 1], ['date', 'Lead date', 'تاريخ العميل', 'date', 1], ['contact_person', 'Contact person', 'جهة الاتصال', 'contact_person', 1],
    ['designation', 'Designation', 'المسمى', 'designation', 0], ['city', 'City', 'المدينة', 'city', 1], ['phone', 'Primary phone', 'الهاتف الأساسي', 'phone', 1], ['telephone', 'Telephone', 'الهاتف', 'telephone', 0],
    ['customer_email', 'Customer email', 'بريد العميل', 'customer_email', 1], ['customer_email_2', 'Email 2', 'البريد 2', 'customer_email_2', 0], ['source', 'Lead source', 'المصدر', 'source', 1], ['action_taken', 'Action taken', 'الإجراء المتخذ', 'action_taken', 0],
    ['activities', 'Activities', 'الأنشطة', '', 0], ['catalogue_status', 'Catalogue sent', 'الكتالوج', 'catalogue_status', 1], ['remarks', 'Remarks', 'ملاحظات', '', 0], ['a_status', 'Allocation status', 'حالة التوزيع', '', 1],
    ['a_sp', 'Assigned salesperson', 'المندوب', '', 1], ['a_sp_email', 'Salesperson email', 'بريد المندوب', '', 0], ['a_by', 'Allocated by', 'وزّع بواسطة', '', 1], ['a_date', 'Assignment date', 'تاريخ الإسناد', '', 1],
    ['a_priority', 'Priority', 'الأولوية', '', 0], ['a_next', 'Next follow-up', 'المتابعة القادمة', '', 1], ['a_fu', 'Follow-up status', 'حالة المتابعة', '', 1], ['a_last', 'Last contacted', 'آخر تواصل', '', 0],
    ['a_notes', 'Latest follow-up notes', 'آخر ملاحظات المتابعة', '', 0], ['f_date', 'Latest follow-up', 'آخر متابعة', '', 0], ['f_method', 'Follow-up method / result', 'وسيلة/نتيجة المتابعة', '', 0], ['f_outcome', 'Follow-up outcome', 'نتيجة المتابعة', '', 0],
    ['f_notes', 'Follow-up notes', 'ملاحظات المتابعة', '', 0], ['f_next', 'Follow-up next action', 'الإجراء التالي', '', 0], ['f_count', 'Follow-up entries', 'عدد المتابعات', '', 0], ['owner', 'Created by', 'أنشئ بواسطة', 'owner', 0],
    ['creation', 'Created on', 'تاريخ الإنشاء', 'creation', 0], ['modified_by', 'Last updated by', 'آخر تحديث بواسطة', 'modified_by', 0], ['modified', 'Last updated on', 'آخر تحديث', 'modified', 0]];
  function usable(v, kind) { if (!v) { return false; } v = String(v); return kind === 'email' ? v.indexOf('@') > -1 : /[0-9٠-٩]/.test(v); }
  function hasText(v) { return /[^\s\-.]/.test(v || ''); }
  function userName(u) { if (!u) { return ''; } try { return frappe.user.full_name(u) || u; } catch (e) { return u; } }
  function fdt(v, withTime) { return v ? String(v).slice(0, withTime ? 16 : 10).replace('T', ' ') : ''; }

  /* ============================================================ data access */
  function gl(args) { return guarded(null, 'frappe.client.get_list', Object.assign({ doctype: DT, limit_page_length: 0 }, args)).then(function (r) { return r || []; }); }
  /* bulk_allocate_leads takes a JSON body (as in v1) */
  function jpost(args) {
    return fetch('/api/method/bulk_allocate_leads', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-Frappe-CSRF-Token': (G.frappe && frappe.csrf_token) || '' }, body: JSON.stringify(args) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || j.exc) { var msg = ''; try { msg = j._server_messages ? JSON.parse(JSON.parse(j._server_messages)[0]).message : (j.exception || ''); } catch (x) { /* ignore */ } var e = new Error(String(msg || ('HTTP ' + r.status)).replace(/<[^>]+>/g, '')); e.status = r.status === 403 || /Permission/i.test(j.exc_type || '') || /not authorized|not permitted/i.test(msg) ? 403 : r.status; throw e; } return j.message; }); });
  }
  var REF = { cities: [], sources: [], sps: [], alloc: null, hist: [], allocErr: null, truncated: false }, EXTRA = null;
  function loadRef() {
    var o = [[DT, 'docstatus', '!=', 2]];
    var pc = gl({ fields: ['city as k', 'count(name) as c'], filters: o.concat([[DT, 'city', 'is', 'set']]), group_by: 'city', order_by: 'city asc' }).then(function (r) { REF.cities = r.map(function (x) { return x.k; }).filter(hasText).map(function (c) { return { v: c, l: c }; }); }, function () { /* options stay empty */ });
    var ps = gl({ fields: ['source as k', 'count(name) as c'], filters: o.concat([[DT, 'source', 'is', 'set']]), group_by: 'source', order_by: 'source asc' }).then(function (r) { REF.sources = r.map(function (x) { return { v: x.k, l: x.k }; }); }, function () { /* options stay empty */ });
    var pa = jpost({ action: 'report_lead_ids' }).then(function (ids) {
      var cur = ids.current || [], chunks = []; REF.hist = ids.history_only || []; REF.truncated = !!ids.truncated;
      for (var i = 0; i < cur.length; i += 500) { chunks.push(cur.slice(i, i + 500)); }
      return Promise.all(chunks.map(function (c) { return jpost({ action: 'report_allocations', leads: JSON.stringify(c) }); })).then(function (parts) {
        var m = {}, sps = {};
        cur.forEach(function (l) { m[l] = []; });
        parts.forEach(function (p) { Object.keys(p || {}).forEach(function (l) { (p[l] || []).forEach(function (al) { if (!al.current) { return; } (m[l] = m[l] || []).push(al); sps[al.sales_person] = al.sales_person_name || al.sales_person; }); }); });
        REF.alloc = m; REF.allocErr = null; REF.sps = Object.keys(sps).map(function (k) { return { v: k, l: sps[k] }; }).sort(function (a, b) { return a.l.localeCompare(b.l); });
      });
    }).catch(function (e) { REF.alloc = null; REF.hist = []; REF.sps = []; REF.allocErr = errKind(e); });
    return Promise.all([pc, ps, pa]);
  }
  function allocLeads() { return REF.alloc ? Object.keys(REF.alloc) : []; }
  function spLeads(sp) { var o = []; if (!REF.alloc) { return o; } Object.keys(REF.alloc).forEach(function (k) { if (REF.alloc[k].some(function (a) { return a.sales_person === sp; })) { o.push(k); } }); return o; }
  function noAlloc() { var e = new Error('Allocation data is restricted to Lead Allocation Coordinators and System Managers'); e.status = 403; return e; }
  /* v1 baseFilters: global filters → Leads Generation List filters (throws when allocation data is needed but unavailable) */
  function baseFilters(opts) {
    opts = opts || {};
    var f = [[DT, 'docstatus', '!=', 2]];
    if (F.from) { f.push([DT, 'date', '>=', F.from]); } if (F.to) { f.push([DT, 'date', '<=', F.to]); }
    if (F.city) { if (F.city === '__none__') { f = f.concat(MISSING_CITY); } else { f.push([DT, 'city', '=', F.city]); } }
    if (F.source) { f.push(F.source === '__none__' ? [DT, 'source', 'is', 'not set'] : [DT, 'source', '=', F.source]); }
    if (F.sp) { if (!REF.alloc) { throw noAlloc(); } var l = spLeads(F.sp); f.push([DT, 'name', 'in', l.length ? l : ['__none__']]); }
    var al = opts.alloc !== undefined ? opts.alloc : F.alloc;
    if (al) {
      if (!REF.alloc) { throw noAlloc(); }
      var a = allocLeads();
      if (al === 'assigned') { f.push([DT, 'name', 'in', a.length ? a : ['__none__']]); } else { var un = a.concat(REF.hist || []); if (un.length) { f.push([DT, 'name', 'not in', un]); } }
    }
    if (opts.withExtra !== false && EXTRA) { f = f.concat(EXTRA.filters); }
    return f;
  }
  function orFilters(q) { var s = String(q == null ? F.q || '' : q).trim(); if (!s) { return null; } var like = '%' + s + '%'; return ['name', 'customer_name', 'contact_person', 'customer_email', 'customer_email_2', 'phone', 'telephone'].map(function (x) { return [DT, x, 'like', like]; }); }
  function safe(fn) { try { return Promise.resolve(fn()); } catch (e) { return Promise.reject(e); } }
  function countWith(extra, opts) { return safe(function () { var a = { fields: ['count(name) as c'], filters: baseFilters(opts).concat(extra || []) }, o = orFilters(); if (o) { a.or_filters = o; } return gl(a).then(function (r) { return +((r[0] || {}).c) || 0; }); }); }
  function lmGroup(field, opts) { return safe(function () { var a = { fields: [field + ' as k', 'count(name) as c'], filters: baseFilters(opts), group_by: field, order_by: 'c desc' }, o = orFilters(); if (o) { a.or_filters = o; } return gl(a); }); }
  function settle(p) { return p.then(function (v) { return { v: v }; }, function (e) { return { e: errKind(e) }; }); }

  /* ============================================================ loading */
  var REFP = null;
  function loadAll() {
    REFP = loadRef(); RS.ids = null; FU.ver++;
    var o = { withExtra: false };
    run('ov', function () {
      return REFP.then(function () {
        var dupArgs = function (f, like) { return safe(function () { var a = { fields: [f + ' as k', 'count(name) as c'], filters: baseFilters(o).concat([[DT, f, 'like', like]]), group_by: f, order_by: 'c desc' }, x = orFilters(); if (x) { a.or_filters = x; } return gl(a); }); };
        var jobs = { tot: countWith([], o), cat: countWith([[DT, 'catalogue_status', '=', 1]], o), miss: countWith(MISSING_CONTACT, o), city0: countWith(MISSING_CITY, o), person0: countWith(MISSING_PERSON, o),
          as: countWith([], { withExtra: false, alloc: 'assigned' }), un: countWith([], { withExtra: false, alloc: 'unassigned' }), hist: REF.alloc && REF.hist.length ? countWith([[DT, 'name', 'in', REF.hist]], o) : Promise.resolve(REF.alloc ? 0 : Promise.reject(noAlloc())),
          src: lmGroup('source', o), city: lmGroup('city', o), dates: lmGroup('date', o), dupE: dupArgs('customer_email', '%@%'), dupP: dupArgs('phone', '%_____%') };
        var keys = Object.keys(jobs);
        return Promise.all(keys.map(function (k) { return settle(jobs[k]); })).then(function (r) { var out = {}; keys.forEach(function (k, i) { out[k] = r[i]; }); return out; });
      });
    });
    ['overdue', 'today', 'nofu'].forEach(function (d) { run('fu_' + d, function () { return jpost({ action: 'fu_monitor', f: JSON.stringify({ sp_user: '', alloc_by: '', status: '', priority: '', due: d, dbasis: 'next', dfrom: '', dto: '', q: '' }), sort: d === 'overdue' ? 'overdue_days' : 'next_follow_up', dir: d === 'overdue' ? 'desc' : 'asc', start: 0, page_len: 6 }); }); });
    run('una', function () { return REFP.then(function () { if (!REF.alloc) { throw noAlloc(); } var u = allocLeads().concat(REF.hist); return gl({ fields: ['name', 'customer_name', 'date', 'city', 'source', 'contact_person'], filters: [[DT, 'docstatus', '!=', 2]].concat(u.length ? [[DT, 'name', 'not in', u]] : []), order_by: 'date desc', limit_page_length: 6 }); }); });
    run('mis', function () { return gl({ fields: ['name', 'customer_name', 'date', 'city', 'source'], filters: [[DT, 'docstatus', '!=', 2]].concat(MISSING_CONTACT), order_by: 'date desc', limit_page_length: 6 }); });
    if (tab === 'report') { rApply(); }
  }

  /* ============================================================ actions pending */
  function actSpecs() {
    return [
      { id: 'a_over', client: true, short: tr('Overdue follow-ups', 'متابعات متأخرة'), title: tr('Allocated leads with an overdue follow-up', 'عملاء موزعون بمتابعة متأخرة'), why: tr('Next follow-up passed (Riyadh time). Most overdue first.', 'المتابعة القادمة مضت (بتوقيت الرياض). الأكثر تأخرًا أولًا.') },
      { id: 'a_today', client: true, short: tr('Due today', 'مستحقة اليوم'), title: tr('Follow-ups due today', 'متابعات مستحقة اليوم'), why: tr('Allocated leads whose next follow-up is today.', 'عملاء موزعون متابعتهم القادمة اليوم.') },
      { id: 'a_un', client: true, short: tr('Never allocated', 'لم توزع'), title: tr('Leads never allocated', 'عملاء لم يوزعوا مطلقًا'), why: tr('All dates. Newest first. Select them in the Leads tab and allocate.', 'كل التواريخ. الأحدث أولًا. حددها في تبويب العملاء ثم وزّعها.') },
      { id: 'a_nofu', client: true, short: tr('No follow-up scheduled', 'بلا متابعة مجدولة'), title: tr('Allocated leads with no follow-up scheduled', 'عملاء موزعون بلا متابعة مجدولة'), why: tr('None of the lead’s current allocations has a next follow-up.', 'لا يوجد لأي توزيع حالي متابعة قادمة.') },
      { id: 'a_miss', client: true, short: tr('Missing contact details', 'بيانات اتصال ناقصة'), title: tr('Leads with no usable email or phone', 'عملاء بلا بريد أو هاتف صالح'), why: tr('All dates. Complete the record before allocating.', 'كل التواريخ. أكمل السجل قبل التوزيع.') }
    ];
  }
  function fuItem(p, tone) { return function (r) { return { p: p, score: score(p, 0, +r.overdue_days || 0), dt: DT, name: r.lead, title: r.customer_name || r.lead, desc: r.lead + ' · ' + (r.status || '') + (r.priority ? ' · ' + r.priority : ''), who: r.salesperson || null, due: r.overdue_days ? tr(daysTxt(r.overdue_days) + ' overdue', 'متأخر ' + daysTxt(r.overdue_days)) : r.next_follow_up ? fdt(r.next_follow_up, true) : tr('Not scheduled', 'غير مجدولة'), tone: tone }; }; }
  function leadItem(p, tone, why) { return function (r) { return { p: p, score: score(p, 0, ageOf(r.date)), dt: DT, name: r.name, title: r.customer_name || r.name, desc: [r.name, r.city, r.source].filter(Boolean).join(' · '), who: null, due: why || (r.date ? tr('Lead date ', 'تاريخ العميل ') + fdt(r.date) : ''), tone: tone }; }; }
  function actClient() {
    var o = {};
    [['a_over', 'fu_overdue', 'overdue', 'high', 'bad'], ['a_today', 'fu_today', 'today', 'med', 'warn'], ['a_nofu', 'fu_nofu', 'nofu', 'low', 'n']].forEach(function (x) {
      if (D[x[1] + 'Err']) { o[x[0]] = 'ERR:' + D[x[1] + 'Err']; } else if (D[x[1]]) { o[x[0]] = { rows: D[x[1]].rows || [], count: +((D[x[1]].cards || {})[x[2]]) || 0, item: fuItem(x[3], x[4]) }; }
    });
    var ov = D.ov;
    if (D.unaErr) { o.a_un = 'ERR:' + D.unaErr; } else if (D.una && ov) { o.a_un = { rows: D.una, count: ov.un.v != null ? ov.un.v : D.una.length, item: leadItem('med', 'warn') }; }
    if (D.misErr) { o.a_miss = 'ERR:' + D.misErr; } else if (D.mis && ov) { o.a_miss = { rows: D.mis, count: ov.miss.v != null ? ov.miss.v : D.mis.length, item: leadItem('low', 'n') }; }
    return Object.keys(o).length ? o : null;
  }

  /* ============================================================ banner and overview */
  function banner() {
    var h = '';
    if (REF.allocErr === 'perm') { h += alertBox('info', esc(tr('Allocation details, the salesperson filter and follow-up monitoring are limited to Lead Allocation Coordinators and System Managers. Lead counts and data quality are shown.', 'تفاصيل التوزيع ومرشح المندوب ومتابعة المتابعات متاحة لمنسقي التوزيع ومديري النظام فقط. تظهر أعداد العملاء وجودة البيانات.'))); }
    if (REF.truncated) { h += alertBox('warn', esc(tr('Allocation data exceeded the reporting limit; allocation counts may be incomplete.', 'تجاوزت بيانات التوزيع الحد؛ قد تكون أعداد التوزيع غير مكتملة.'))); }
    if (EXTRA) { h += alertBox('info', esc(tr('Leads table filter: ', 'مرشح جدول العملاء: ') + EXTRA.label) + ' <button type="button" class="dms-linkbtn" data-act="clearx">' + esc(tr('Clear', 'مسح')) + '</button>'); }
    return h;
  }
  function vv(x, f) { return !x ? '…' : x.e ? '—' : (f || num)(x.v); }
  function tabOverview(AM) {
    if (D.ovErr) { return srcErr(D.ovErr, DT) + actionsPanel(AM); }
    var ov = D.ov;
    if (!ov) { return '<div class="dms-grid dms-kpis dms-ov-kpis" aria-busy="true">' + skel(6, 'dms-skel-kpi') + '</div><div class="dms-main2">' + actionsPanel(AM) + '<div class="dms-skel dms-skel-panel"></div></div>'; }
    var tot = ov.tot.v || 0, fo = D.fu_overdue, foE = D.fu_overdueErr;
    var h = kpis([
      kpi({ label: tr('Total leads', 'إجمالي العملاء'), val: vv(ov.tot), sub: esc(F.from || F.to ? (F.from || '…') + ' → ' + (F.to || '…') : tr('All lead dates', 'كل التواريخ')), act: 'xl:total' }),
      kpi({ label: tr('Assigned', 'موزعون'), dot: 'var(--dms-ok)', val: vv(ov.as), top: ov.as.v != null ? tagc(esc(pct(ov.as.v, tot, 0))) : '', sub: esc(ov.as.e ? tr('Coordinator access needed', 'تحتاج صلاحية منسق') : tr('At least one current allocation', 'توزيع حالي واحد على الأقل')),
        foot: ov.as.v != null && ov.un.v != null ? mixBar([{ label: tr('Assigned', 'موزع'), value: ov.as.v, color: 'var(--dms-ok)' }, { label: tr('Unassigned', 'غير موزع'), value: ov.un.v, color: 'var(--dms-age3)' }, { label: tr('Previously allocated', 'موزع سابقًا'), value: ov.hist.v || 0, color: '#8a97a8' }]) : null, act: ov.as.e ? null : 'xl:assigned' }),
      kpi({ label: tr('Unassigned', 'غير موزعين'), dot: 'var(--dms-age3)', val: vv(ov.un), top: ov.un.v != null ? tagc(esc(pct(ov.un.v, tot, 0))) : '', sub: esc(ov.hist.v ? tr('Not incl. ', 'لا يشمل ') + num(ov.hist.v) + ' ' + tr('previously allocated', 'موزعين سابقًا') : tr('Never allocated', 'لم يوزعوا مطلقًا')), act: ov.un.e ? null : 'xl:unassigned' }),
      kpi({ label: tr('Catalogue sent', 'تم إرسال الكتالوج'), val: vv(ov.cat), top: ov.cat.v != null ? tagc(esc(pct(ov.cat.v, tot, 0))) : '', sub: esc(tr('Catalogue status ticked', 'حالة الكتالوج مفعّلة')), act: 'xl:catalogue' }),
      kpi({ label: tr('Missing contact details', 'بيانات اتصال ناقصة'), dot: ov.miss.v ? 'var(--dms-bad)' : 'var(--dms-ok)', val: vv(ov.miss), sub: esc(tr('No usable email or phone', 'بلا بريد أو هاتف صالح')), act: 'xl:missing' }),
      kpi({ label: tr('Overdue follow-ups', 'متابعات متأخرة'), dot: 'var(--dms-bad)', val: foE ? '—' : !fo ? '…' : num((fo.cards || {}).overdue), sub: esc(foE ? tr('Coordinator access needed', 'تحتاج صلاحية منسق') : fo ? tr('Due today ', 'مستحقة اليوم ') + num((fo.cards || {}).today) + ' · ' + tr('active ', 'نشطة ') + num((fo.cards || {}).active) : ''), act: foE ? null : 'goto:followups' })
    ], true);
    var src = panel(tr('Leads by source', 'العملاء حسب المصدر'), ov.src.e ? srcErr(ov.src.e, DT) : hbars(ov.src.v.map(function (r) { var v = r.k == null || r.k === '' ? '__none__' : r.k; return { label: v === '__none__' ? tr('Not set', 'غير محدد') : r.k, value: r.c, act: 'xf:source:' + v }; }), num));
    h += '<div class="dms-main2">' + actionsPanel(AM) + '<div class="dms-stackcol">' + panel(tr('Leads generated over time', 'العملاء عبر الزمن'), timeChart(ov.dates), '', esc(tr('By lead date', 'حسب تاريخ العميل'))) + src + '</div></div>';
    h += '<div class="dms-cols-2 dms-grid">' + panel(tr('Leads by city', 'العملاء حسب المدينة'), ov.city.e ? srcErr(ov.city.e, DT) : cityBars(ov.city.v), '', esc(tr('Top 10 + other', 'أعلى 10 + أخرى'))) + panel(tr('Data quality', 'جودة البيانات'), dqHtml(ov)) + '</div>';
    return h;
  }
  function timeChart(x) {
    if (!x || x.e) { return x ? srcErr(x.e, DT) : skel(1, 'dms-skel-panel'); }
    var rows = x.v.filter(function (r) { return r.k; }).sort(function (a, b) { return a.k < b.k ? -1 : 1; });
    if (!rows.length) { return empty(tr('No leads match the current filters.', 'لا عملاء مطابقون.')); }
    var span = diffDays(String(rows[0].k).slice(0, 10), String(rows[rows.length - 1].k).slice(0, 10)), daily = span <= 62, b = {}, keys = [];
    if (daily) { var cur = String(rows[0].k).slice(0, 10), end = String(rows[rows.length - 1].k).slice(0, 10); while (cur <= end) { keys.push(cur); b[cur] = 0; cur = addDays(cur, 1); } }
    else { keys = monthList(String(rows[0].k).slice(0, 10), String(rows[rows.length - 1].k).slice(0, 10)); keys.forEach(function (k) { b[k] = 0; }); }
    rows.forEach(function (r) { var k = daily ? String(r.k).slice(0, 10) : String(r.k).slice(0, 7); b[k] = (b[k] || 0) + r.c; });
    return barChart(keys, daily ? 'day' : 'month', [{ label: tr('Leads', 'العملاء'), color: 'var(--dms-royal)', val: function (k) { return b[k] || 0; } }], num);
  }
  var TOPCITIES = [];
  function cityBars(rows) {
    var named = rows.filter(function (r) { return r.k != null && hasText(r.k); }), none = rows.filter(function (r) { return !(r.k != null && hasText(r.k)); }).reduce(function (a, r) { return a + r.c; }, 0);
    var top = named.slice(0, 10), rest = named.slice(10).reduce(function (a, r) { return a + r.c; }, 0); TOPCITIES = top.map(function (r) { return r.k; });
    var items = top.map(function (r) { return { label: r.k, value: r.c, act: 'xf:city:' + r.k }; });
    if (rest) { items.push({ label: tr('Other', 'أخرى'), value: rest, color: '#8a97a8', act: 'xl:cityother' }); }
    if (none) { items.push({ label: tr('Missing city', 'بدون مدينة'), value: none, color: 'var(--dms-age3)', act: 'xf:city:__none__' }); }
    return hbars(items, num);
  }
  function dqHtml(ov) {
    var e = (ov.dupE.v || []).filter(function (x) { return x.c > 1; }), p = (ov.dupP.v || []).filter(function (x) { return x.c > 1 && /\d{5}/.test(String(x.k).replace(/\D/g, '')); });
    var row = function (lab, x, act) { return '<div><span class="dms-sm">' + esc(lab) + '</span><b class="dms-num">' + (x.e ? '—' : act && x.v ? '<button type="button" class="dms-linkbtn" data-act="kpi" data-v="' + act + '">' + num(x.v) + '</button>' : num(x.v)) + '</b></div>'; };
    var dups = e.slice(0, 5).map(function (x) { return '<button type="button" class="dms-linkbtn" data-act="kpi" data-v="dup:customer_email:' + esc(x.k) + '">' + esc(x.k) + '</button> (' + num(x.c) + ')'; }).concat(p.slice(0, 5).map(function (x) { return '<button type="button" class="dms-linkbtn" data-act="kpi" data-v="dup:phone:' + esc(x.k) + '">' + esc(x.k) + '</button> (' + num(x.c) + ')'; }));
    return '<div class="dms-facts">' + row(tr('Missing phone and email', 'بلا هاتف وبريد'), ov.miss, 'xl:missing') + row(tr('Missing city', 'بلا مدينة'), ov.city0, 'xl:dqcity') + row(tr('Missing contact person', 'بلا جهة اتصال'), ov.person0, 'xl:dqperson') +
      '<div><span class="dms-sm">' + esc(tr('Potential duplicates', 'تكرارات محتملة')) + '</span><b class="dms-num">' + (ov.dupE.e || ov.dupP.e ? '—' : num(e.length + p.length) + ' ' + esc(e.length + p.length === 1 ? tr('group', 'مجموعة') : tr('groups', 'مجموعات'))) + '</b></div></div>' +
      (dups.length ? note(esc(tr('Same email (with @) or same phone (5+ digits): ', 'نفس البريد أو نفس الهاتف: ')) + dups.join(' · ')) : '');
  }

  /* ============================================================ leads table, selection, allocate, unassign */
  var LS = { sel: {}, page: [] };
  function leadUrl(n) { return docUrl(DT, n); }
  function allocCell(r) {
    if (!REF.alloc) { return '<span class="dms-sm">' + esc(tr('Restricted', 'مقيد')) + '</span>'; }
    var a = REF.alloc[r.name];
    var h = a && a.length ? bdi(a.map(function (x) { return x.sales_person_name || x.sales_person; }).join(', ')) : (REF.hist.indexOf(r.name) > -1 ? stat('n', tr('Previously allocated', 'موزع سابقًا')) : stat('warn', tr('Unassigned', 'غير موزع')));
    return h + (CAN_ALLOC && a && a.length ? ' <button type="button" class="dms-linkbtn dms-tone-bad" data-act="ua1" data-v="' + esc(r.name) + '">' + esc(tr('Unassign', 'إلغاء الإسناد')) + '</button>' : '');
  }
  function tabLeads() {
    var n = Object.keys(LS.sel).length;
    var add = '<a class="dms-btn dms-btn-sm" href="/app/leads-generation-list/new" target="_blank" rel="noopener noreferrer">+ ' + esc(tr('Add lead', 'إضافة عميل')) + ' ↗</a>';
    var tools = !CAN_ALLOC ? '<div class="lm-tools lm-tools-end">' + add + '</div>' : '<div class="lm-tools"><span class="dms-sm" aria-live="polite">' + esc(n ? num(n) + ' ' + tr('selected', 'محدد') : tr('Select leads to allocate or unassign them', 'حدد العملاء لتوزيعهم أو إلغاء إسنادهم')) + '</span>' +
      '<button type="button" class="dms-btn dms-btn-sm" data-act="lsel" data-v="page">' + esc(tr('Select page', 'تحديد الصفحة')) + '</button>' + (n ? '<button type="button" class="dms-btn dms-btn-sm" data-act="lsel" data-v="clear">' + esc(tr('Clear selection', 'مسح التحديد')) + '</button>' : '') +
      (CAN_ALLOC ? '<button type="button" class="dms-btn dms-btn-sm dms-btn-primary" data-act="alloc"' + (n ? '' : ' disabled') + '>' + esc(tr('Allocate', 'توزيع')) + (n ? ' (' + num(n) + ')' : '') + '</button><button type="button" class="dms-btn dms-btn-sm" data-act="uasel"' + (n ? '' : ' disabled') + '>' + esc(tr('Unassign selected', 'إلغاء إسناد المحدد')) + '</button>' : '') +
      '<a class="dms-btn dms-btn-sm" href="/app/leads-generation-list/new" target="_blank" rel="noopener noreferrer">+ ' + esc(tr('Add lead', 'إضافة عميل')) + ' ↗</a></div>';
    var key = JSON.stringify([F.from, F.to, F.city, F.source, F.sp, F.alloc, F.q, EXTRA && EXTRA.key, GEN]);
    return tools + panel(tr('Leads', 'العملاء المحتملون'), regTable({ id: 't_leads', server: true, filters: [key], pageSize: 20, file: 'leads', order: 'date desc', searchHint: tr('Lead ID, company, contact, email or phone', 'رقم العميل، الشركة، جهة الاتصال، البريد أو الهاتف'), empty: tr('No leads match the current filters.', 'لا عملاء مطابقون.'),
      loader: function (p, size, q, order) {
        return safe(function () {
          var f = baseFilters(), o = orFilters(q || F.q), ca = { fields: ['count(name) as c'], filters: f }, la = { fields: ['name', 'customer_name', 'date', 'city', 'source', 'contact_person', 'phone', 'telephone', 'customer_email', 'customer_email_2', 'catalogue_status'], filters: f, order_by: (order || 'date desc') + ', name desc', limit_start: p * size, limit_page_length: size };
          if (o) { ca.or_filters = o; la.or_filters = o; }
          return Promise.all([gl(ca), gl(la)]).then(function (r) { LS.page = r[1]; return { rows: r[1], total: +((r[0][0] || {}).c) || 0 }; });
        });
      },
      cols: (CAN_ALLOC ? [{ h: tr('Select', 'تحديد'), r: function (r) { return '<input type="checkbox" class="lm-chk" data-sel="' + esc(r.name) + '" aria-label="' + esc(tr('Select ', 'تحديد ') + r.name) + '"' + (LS.sel[r.name] ? ' checked' : '') + '>'; } }] : []).concat([
        { h: tr('Lead', 'العميل'), sf: 'name', r: function (r) { return docLink(DT, r.name) + '<span class="dms-sm lm-sub">' + esc(r.customer_name || '—') + '</span>'; }, c: function (r) { return r.name + ' ' + (r.customer_name || ''); } },
        { h: tr('Lead date', 'تاريخ العميل'), sf: 'date', r: function (r) { return r.date ? dtc(r.date) : '<span class="dms-sm">—</span>'; }, c: function (r) { return r.date; } },
        { h: tr('City', 'المدينة'), sf: 'city', r: function (r) { return hasText(r.city) ? bdi(r.city) : '<span class="dms-sm">—</span>'; }, c: function (r) { return r.city; } },
        { h: tr('Source', 'المصدر'), sf: 'source', r: function (r) { return bdi(r.source || '—'); }, c: function (r) { return r.source; } },
        { h: tr('Contact', 'جهة الاتصال'), r: function (r) { var em = [r.customer_email, r.customer_email_2].filter(function (e) { return usable(e, 'email'); }), ph = usable(r.phone, 'phone') ? r.phone : (usable(r.telephone, 'phone') ? r.telephone : ''); return (hasText(r.contact_person) ? bdi(r.contact_person) : '<span class="dms-sm">—</span>') + '<span class="dms-sm lm-sub"><bdi>' + esc(ph || '') + '</bdi>' + (ph && em.length ? ' · ' : '') + esc(em.join(', ')) + (!ph && !em.length ? stat('warn', tr('No email or phone', 'بلا بريد أو هاتف')) : '') + '</span>'; }, c: function (r) { return [r.contact_person, r.phone, r.customer_email].join(' '); } },
        { h: tr('Assigned salesperson', 'المندوب'), r: allocCell, c: function (r) { var a = REF.alloc && REF.alloc[r.name]; return a ? a.map(function (x) { return x.sales_person_name; }).join('; ') : ''; } },
        { h: tr('Catalogue', 'الكتالوج'), sf: 'catalogue_status', r: function (r) { return r.catalogue_status ? stat('ok', tr('Sent', 'مرسل')) : stat('n', tr('Not sent', 'غير مرسل')); }, c: function (r) { return r.catalogue_status ? 'Sent' : 'Not sent'; } }]) }), '', esc(EXTRA ? tr('Filtered: ', 'مُرشّح: ') + EXTRA.label : ''));
  }
  /* Allocate (v1 flow: salesperson search → details → review → bulk_allocate_leads) */
  var AL = null, UA = null, ALT = null;
  function alBody() {
    var names = AL.names, f = function (lab, inner, id) { return '<div class="dms-ff"><label for="' + id + '">' + esc(lab) + '</label>' + inner + '</div>'; };
    if (AL.step === 'done') { var m = AL.res || {}; return alertBox((m.skipped ? 'warn' : 'info'), '<b>' + esc(tr('Created: ', 'تم الإنشاء: ') + num(m.created || 0) + ' · ' + tr('Skipped: ', 'تم التخطي: ') + num(m.skipped || 0)) + '</b>' + ((m.skipped_leads || []).length ? '<br>' + esc(m.skipped_leads.join(', ')) : '')) + '<div class="dms-actions-row"><button type="button" class="dms-btn dms-btn-primary" data-act="closeov">' + esc(tr('Done', 'تم')) + '</button></div>'; }
    var already = REF.alloc ? names.filter(function (n) { return REF.alloc[n] && REF.alloc[n].length; }) : [];
    if (AL.step === 'review') {
      return '<div class="dms-facts"><div><span class="dms-sm">' + esc(tr('Selected leads', 'العملاء المحددون')) + '</span><b>' + num(names.length) + '</b></div><div><span class="dms-sm">' + esc(tr('Salesperson', 'المندوب')) + '</span><b>' + esc(AL.label) + '</b></div><div><span class="dms-sm">' + esc(tr('Assignment date', 'تاريخ الإسناد')) + '</span><b>' + esc(AL.date) + '</b></div><div><span class="dms-sm">' + esc(tr('Priority', 'الأولوية')) + '</span><b>' + esc(AL.prio) + '</b></div></div>' +
        (already.length ? alertBox('warn', esc(num(already.length) + ' ' + tr('already have an active allocation and will be skipped (no automatic reassignment).', 'لديها توزيع نشط وسيتم تخطيها (لا إعادة إسناد تلقائية).')) + '<br><span class="dms-sm">' + esc(already.slice(0, 10).join(', ')) + '</span>') : '') + (AL.err ? alertBox('err', esc(AL.err)) : '') +
        '<div class="dms-actions-row lm-end"><button type="button" class="dms-btn" data-act="al" data-v="back"' + (AL.busy ? ' disabled' : '') + '>' + esc(tr('Back', 'رجوع')) + '</button><button type="button" class="dms-btn dms-btn-primary" data-act="al" data-v="confirm"' + (AL.busy ? ' disabled' : '') + '>' + esc(AL.busy ? tr('Allocating…', 'جارٍ التوزيع…') : tr('Confirm allocation', 'تأكيد التوزيع')) + '</button></div>';
    }
    var res = AL.results || [];
    return '<p><b>' + num(names.length) + '</b> ' + esc(tr('selected leads', 'عملاء محددون')) + '</p>' +
      f(tr('Salesperson', 'المندوب'), '<input id="al-sp" type="search" class="dms-input" data-alq="1" autocomplete="off" value="' + esc(AL.user ? AL.label : AL.txt) + '" placeholder="' + esc(tr('Search salesperson by name or email', 'ابحث عن مندوب بالاسم أو البريد')) + '">', 'al-sp') +
      (AL.user ? '' : '<div class="lm-dd" role="listbox" aria-label="' + esc(tr('Salespeople', 'المندوبون')) + '">' + (AL.loading ? '<p class="dms-sm">' + esc(tr('Loading…', 'جارٍ التحميل…')) + '</p>' : AL.serr ? alertBox('err', esc(AL.serr)) : res.length ? res.map(function (x, i) { return '<button type="button" role="option" class="lm-dd-i" data-act="al" data-v="pick:' + i + '">' + esc((x.full_name || x.user) + ' — ' + (x.email || '')) + '</button>'; }).join('') : AL.searched ? '<p class="dms-sm">' + esc(tr('No matching salesperson', 'لا مندوب مطابق')) + '</p>' : '') + '</div>') +
      '<div class="lm-row">' + f(tr('Assignment date', 'تاريخ الإسناد'), '<input id="al-d" type="date" class="dms-input" data-al="date" value="' + esc(AL.date) + '">', 'al-d') +
      f(tr('Priority', 'الأولوية'), '<select id="al-p" class="dms-input" data-al="prio">' + PRIORITIES.map(function (p) { return '<option' + (AL.prio === p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select>', 'al-p') +
      f(tr('Next follow-up', 'المتابعة القادمة'), '<input id="al-n" type="datetime-local" class="dms-input" data-al="next" value="' + esc(AL.next) + '">', 'al-n') + '</div>' + (AL.err ? alertBox('err', esc(AL.err)) : '') +
      '<div class="dms-actions-row lm-end"><button type="button" class="dms-btn dms-btn-primary" data-act="al" data-v="review">' + esc(tr('Continue', 'متابعة')) + '</button></div>';
  }
  function alRedraw(sel) { if (OVL && OVL.lm === 'al') { OVL.body = alBody(); renderOverlay(); var el = sel && HOST.querySelector(sel); if (el) { el.focus(); if (el.setSelectionRange && el.type === 'search') { try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) { /* ignore */ } } } } }
  function alSearch() {
    var me = ++AL.req; AL.loading = true; AL.serr = ''; alRedraw('[data-alq]');
    callP('bulk_allocate_leads', { action: 'search_salespersons', txt: AL.txt, start: 0, page_len: 25 }).then(function (m) { if (!AL || me !== AL.req) { return; } AL.loading = false; AL.searched = true; AL.results = (m && m.results) || []; alRedraw('[data-alq]'); },
      function () { if (!AL || me !== AL.req) { return; } AL.loading = false; AL.serr = tr('Could not load salespersons (permission or server error).', 'تعذر تحميل المندوبين (صلاحية أو خطأ).'); alRedraw('[data-alq]'); });
  }
  function uaBody() {
    if (UA.done) { var m = UA.done; return alertBox(m.failed ? 'warn' : 'info', '<b>' + esc(tr('Unassigned: ', 'تم: ') + num(m.ok) + ' · ' + tr('Not changed: ', 'لم يتغير: ') + num(m.failed)) + '</b><br>' + (m.results || []).map(function (r) { return esc((r.ok ? '✔ ' : '✖ ') + (r.lead || '') + ' / ' + r.allocation + ' — ' + (r.message || '') + (r.ok && r.remaining_active ? ' (' + r.remaining_active + ' ' + tr('active remain', 'نشطة متبقية') + ')' : '')); }).join('<br>')) + '<div class="dms-actions-row"><button type="button" class="dms-btn dms-btn-primary" data-act="closeov">' + esc(tr('Done', 'تم')) + '</button></div>'; }
    var h = alertBox('warn', esc(tr('The selected allocations end with status “Unassigned”. They are not deleted: outcome, notes, next follow-up and history are kept. A lead is available for reallocation only when no active allocation is left.', 'تنتهي التوزيعات المحددة بالحالة "Unassigned" ولا تحذف: تبقى النتيجة والملاحظات والمتابعة والسجل. يصبح العميل متاحًا لإعادة التوزيع عند عدم وجود توزيع نشط.')));
    if (UA.loading) { return h + skel(1, 'dms-skel-panel'); }
    if (UA.lerr) { return h + alertBox('err', esc(UA.lerr)); }
    h += '<div class="lm-ua">' + UA.leads.map(function (l) {
      var cur = (UA.allocs[l] || []).filter(function (a) { return a.current; });
      return '<div class="lm-ua-l"><b>' + esc(l) + '</b>' + (cur.length > 1 ? ' <span class="dms-sm dms-tone-bad">' + esc(tr('several active allocations — tick the ones to end', 'عدة توزيعات نشطة — اختر ما يجب إنهاؤه')) + '</span>' : '') +
        (cur.length ? cur.map(function (a) { return '<label class="lm-opt"><input type="checkbox" data-ua="' + esc(a.allocation) + '" data-ul="' + esc(l) + '"' + (UA.picks[a.allocation] ? ' checked' : '') + '><span>' + esc((a.sales_person_name || a.sales_person) + ' · ' + a.allocation + ' · ' + (a.status || '') + ' · ' + fdt(a.assignment_date) + (a.fu_count ? ' · ' + a.fu_count + ' ' + tr('follow-ups', 'متابعة') : '')) + '</span></label>'; }).join('') : '<p class="dms-sm">' + esc(tr('No active allocation (skipped)', 'لا توزيع نشط (تخطي)')) + '</p>') + '</div>';
    }).join('') + '</div>';
    return h + '<label class="lm-note"><span>' + esc(tr('Unassignment reason (required)', 'سبب إلغاء الإسناد (مطلوب)')) + '</span><textarea class="dms-input dms-ta" data-uareason="1" maxlength="500">' + esc(UA.reason) + '</textarea></label>' + (UA.err ? alertBox('err', esc(UA.err)) : '') +
      '<div class="dms-actions-row lm-end"><button type="button" class="dms-btn dms-btn-primary lm-danger" data-act="ua" data-v="go"' + (UA.busy ? ' disabled' : '') + '>' + esc(UA.busy ? tr('Working…', 'جارٍ التنفيذ…') : tr('Unassign selected allocations', 'إلغاء إسناد التوزيعات المحددة')) + '</button></div>';
  }
  function uaRedraw(sel) { if (OVL && OVL.lm === 'ua') { OVL.body = uaBody(); renderOverlay(); var el = sel && HOST.querySelector(sel); if (el) { el.focus(); } } }
  function openUnassign(leads) {
    leads = leads.filter(function (l, i, a) { return l && a.indexOf(l) === i; });
    if (!leads.length) { toast(tr('Select at least one lead that has an active allocation.', 'حدد عميلًا لديه توزيع نشط.'), true); return; }
    UA = { leads: leads, allocs: {}, picks: {}, reason: '', loading: true }; openDrill('ua');
    var chunks = []; for (var i = 0; i < leads.length; i += 500) { chunks.push(leads.slice(i, i + 500)); }
    Promise.all(chunks.map(function (c) { return jpost({ action: 'report_allocations', leads: JSON.stringify(c) }); })).then(function (parts) {
      if (!UA) { return; } parts.forEach(function (p) { Object.assign(UA.allocs, p || {}); });
      leads.forEach(function (l) { var cur = (UA.allocs[l] || []).filter(function (a) { return a.current; }); if (cur.length === 1) { UA.picks[cur[0].allocation] = l; } });
      UA.loading = false; uaRedraw('[data-uareason]');
    }, function (e) { if (UA) { UA.loading = false; UA.lerr = tr('Could not load current allocations. ', 'تعذر تحميل التوزيعات الحالية. ') + (e.message || ''); uaRedraw(); } });
  }

  /* ============================================================ detailed report (v1 logic, kit table) */
  var RS = { f: { basis: 'lead', spUser: '', astat: '', allocBy: '', cat: '', priority: '', fu: '' }, ids: null, allocators: [], alloc: {}, cols: null };
  try { RS.cols = JSON.parse(G.localStorage.getItem('lm_report_cols_v1') || 'null'); } catch (e) { /* ignore */ }
  if (!Array.isArray(RS.cols) || !RS.cols.length) { RS.cols = RCOLS.filter(function (c) { return c[4]; }).map(function (c) { return c[0]; }); }
  function rBaseFilters() {
    var f = [[DT, 'docstatus', '!=', 2]];
    if (RS.f.basis === 'lead') { if (F.from) { f.push([DT, 'date', '>=', F.from]); } if (F.to) { f.push([DT, 'date', '<=', F.to]); } }
    if (F.city && F.city !== '__none__') { f.push([DT, 'city', '=', F.city]); } else if (F.city === '__none__') { f = f.concat(MISSING_CITY); }
    if (F.source) { f.push(F.source === '__none__' ? [DT, 'source', 'is', 'not set'] : [DT, 'source', '=', F.source]); }
    if (RS.f.cat !== '') { f.push([DT, 'catalogue_status', '=', parseInt(RS.f.cat, 10)]); }
    var I = RS.ids; if (I && I.matched) { f.push([DT, 'name', 'in', I.matched.length ? I.matched : ['__none__']]); }
    return f;
  }
  function rStatus(st) {
    var I = RS.ids, cur = I.current || [], his = I.history_only || [];
    if (st === 'assigned') { return [[DT, 'name', 'in', cur.length ? cur : ['__none__']]]; }
    if (st === 'history') { return [[DT, 'name', 'in', his.length ? his : ['__none__']]]; }
    if (st === 'unassigned') { var u = cur.concat(his); return u.length ? [[DT, 'name', 'not in', u]] : []; }
    return [];
  }
  function rCount(extra) { var a = { fields: ['count(name) as c'], filters: rBaseFilters().concat(extra) }, o = orFilters(); if (o) { a.or_filters = o; } return gl(a).then(function (r) { return +((r[0] || {}).c) || 0; }); }
  function allocArgs() { var a = { action: 'report_lead_ids' }, R = RS.f; if (R.spUser) { a.salesperson_user = R.spUser; } if (R.allocBy) { a.allocated_by = R.allocBy; } if (R.priority) { a.priority = R.priority; } if (R.fu) { a.fu_status = R.fu; } if (R.basis === 'asg') { if (F.from) { a.asg_from = F.from; } if (F.to) { a.asg_to = F.to; } } return a; }
  function rApply() {
    run('rids', function () { return jpost(allocArgs()).then(function (m) { RS.ids = m; if ((m.allocators || []).length) { RS.allocators = m.allocators; } return m; }); });
    run('rcnt', function () {
      var wait = function () { return D.rids ? Promise.resolve() : D.ridsErr ? Promise.reject(Object.assign(new Error('ids'), { status: D.ridsErr === 'perm' ? 403 : 500 })) : new Promise(function (r) { later(r, 120); }).then(wait); };
      return wait().then(function () { var st = rStatus(RS.f.astat); return Promise.all([rCount(st), rCount(st.concat(rStatus('assigned'))), rCount(st.concat(rStatus('unassigned'))), rCount(st.concat(rStatus('history'))), rCount(st.concat([[DT, 'catalogue_status', '=', 1]]))]); });
    });
  }
  function allocSummary(lead) { var all = (RS.alloc && RS.alloc[lead]) || [], cur = all.filter(function (a) { return a.current; }), hist = all.filter(function (a) { return !a.current; }), latest = all[0] || null; return { all: all, cur: cur, hist: hist, latest: latest, show: cur.length ? cur : (latest ? [latest] : []) }; }
  function cellText(key, r) {
    var A = allocSummary(r.name), sh = A.show, j = function (fn) { return sh.map(fn).filter(function (x) { return x; }).join('; '); };
    switch (key) {
      case 'date': return fdt(r.date);
      case 'catalogue_status': return r.catalogue_status ? tr('Sent', 'مرسل') : tr('Not sent', 'غير مرسل');
      case 'owner': return userName(r.owner); case 'modified_by': return userName(r.modified_by);
      case 'creation': return fdt(r.creation, 1); case 'modified': return fdt(r.modified, 1);
      case 'a_status': return A.cur.length ? tr('Assigned (current)', 'موزع (حالي)') + (A.cur.length > 1 ? ' (' + A.cur.length + ')' : '') : (A.hist.length ? tr('Previously allocated', 'موزع سابقًا') : tr('Unassigned', 'غير موزع'));
      case 'a_sp': return j(function (a) { return a.sales_person_name; }) + (A.cur.length ? '' : (A.latest ? ' (' + tr('history', 'سابق') + ')' : ''));
      case 'a_sp_email': return j(function (a) { return a.sales_person_email; });
      case 'a_by': return j(function (a) { return a.allocated_by; });
      case 'a_date': return j(function (a) { return fdt(a.assignment_date); });
      case 'a_priority': return j(function (a) { return a.priority; });
      case 'a_next': return j(function (a) { return fdt(a.next_follow_up, 1); });
      case 'a_fu': return j(function (a) { return [a.status, a.outcome].filter(function (x) { return x; }).join(' / '); });
      case 'a_last': return j(function (a) { return fdt(a.last_contacted, 1); });
      case 'a_notes': return A.latest ? (A.latest.remarks || '') : '';
      case 'f_date': case 'f_method': case 'f_outcome': case 'f_notes': case 'f_next': case 'f_count':
        var fl = null, fc = 0; A.all.forEach(function (a) { fc += a.fu_count || 0; if (a.fu_latest && (!fl || a.fu_latest.date > fl.date)) { fl = a.fu_latest; } });
        if (key === 'f_count') { return String(fc); } if (!fl) { return ''; }
        return key === 'f_date' ? fdt(fl.date, 1) : key === 'f_method' ? (fl.method || '') + ' / ' + (fl.result || '') : key === 'f_outcome' ? (fl.outcome || '') : key === 'f_notes' ? (fl.notes || '') : (fl.next_action || '');
      default: return r[key] == null ? '' : String(r[key]);
    }
  }
  function rLoader(p, size, q, order) {
    if (!RS.ids) { return Promise.resolve({ rows: [], total: 0 }); }
    var f = rBaseFilters().concat(rStatus(RS.f.astat)), o = orFilters(q || F.q), ca = { fields: ['count(name) as c'], filters: f }, la = { fields: LEAD_FIELDS, filters: f, order_by: (order || 'date desc') + ', name desc', limit_start: p * size, limit_page_length: size };
    if (o) { ca.or_filters = o; la.or_filters = o; }
    return Promise.all([gl(ca), gl(la)]).then(function (r) {
      var rows = r[1], names = rows.map(function (x) { return x.name; }), res = { rows: rows, total: +((r[0][0] || {}).c) || 0 };
      if (!names.length) { return res; }
      return jpost({ action: 'report_allocations', leads: JSON.stringify(names) }).then(function (m) { Object.assign(RS.alloc, m || {}); RS.allocErr = null; return res; }, function () { RS.allocErr = 'perm'; return res; });
    });
  }
  function rSelect(k, label, opts) { return '<div class="dms-ff lm-ff"><label for="rf-' + k + '">' + esc(label) + '</label><select id="rf-' + k + '" class="dms-input" data-rf="' + k + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (RS.f[k] === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></div>'; }
  function tabReport() {
    var A = [['', tr('All', 'الكل')]];
    var h = '<div class="lm-tools">' + rSelect('basis', tr('Date basis', 'أساس التاريخ'), [['lead', tr('Lead date', 'تاريخ العميل')], ['asg', tr('Assignment date', 'تاريخ الإسناد')]]) +
      rSelect('astat', tr('Allocation status', 'حالة التوزيع'), A.concat([['assigned', tr('Assigned (current)', 'موزع (حالي)')], ['unassigned', tr('Never allocated', 'لم يوزع')], ['history', tr('Previously allocated', 'موزع سابقًا')]])) +
      rSelect('spUser', tr('Salesperson', 'المندوب'), A.concat(fuSps().map(function (s) { return [s.user, s.name]; }))) + rSelect('allocBy', tr('Allocated by', 'وزّع بواسطة'), A.concat(RS.allocators.map(function (a) { return [a.user, a.full_name]; }))) +
      rSelect('cat', tr('Catalogue', 'الكتالوج'), A.concat([['1', tr('Sent', 'مرسل')], ['0', tr('Not sent', 'غير مرسل')]])) + rSelect('priority', tr('Priority', 'الأولوية'), A.concat(PRIORITIES.map(function (p) { return [p, p]; }))) +
      rSelect('fu', tr('Follow-up status', 'حالة المتابعة'), A.concat(FU_STATUSES.map(function (p) { return [p, p]; }))) + '</div>';
    if (D.ridsErr) { return h + (D.ridsErr === 'perm' ? alertBox('info', esc(tr('Allocation details are restricted to Lead Allocation Coordinators and System Managers.', 'تفاصيل التوزيع متاحة لمنسقي التوزيع ومديري النظام فقط.'))) : srcErr(D.ridsErr, 'bulk_allocate_leads')); }
    var c = D.rcnt, cv = function (i) { return D.rcntErr ? '—' : c ? num(c[i]) : '…'; };
    h += kpis([kpi({ label: tr('Matching leads', 'العملاء المطابقون'), val: cv(0) }), kpi({ label: tr('Assigned', 'موزعون'), dot: 'var(--dms-ok)', val: cv(1) }), kpi({ label: tr('Never allocated', 'لم يوزعوا'), dot: 'var(--dms-age3)', val: cv(2) }), kpi({ label: tr('Previously allocated', 'موزعون سابقًا'), val: cv(3) }), kpi({ label: tr('Catalogue sent', 'تم إرسال الكتالوج'), val: cv(4) })]);
    if (D.rids && D.rids.truncated) { h += alertBox('warn', esc(tr('Allocation data exceeded the reporting limit; allocation filters may be incomplete.', 'تجاوزت بيانات التوزيع الحد؛ قد تكون الفلاتر غير مكتملة.'))); }
    var cols = RCOLS.filter(function (x) { return RS.cols.indexOf(x[0]) > -1; });
    var chooser = '<details class="lm-cols"><summary>' + esc(tr('Columns', 'الأعمدة')) + ' (' + num(cols.length) + ')</summary><div class="lm-cols-g">' + RCOLS.map(function (x) { return '<label class="lm-opt"><input type="checkbox" data-rcol="' + x[0] + '"' + (RS.cols.indexOf(x[0]) > -1 ? ' checked' : '') + '><span>' + esc(tr(x[1], x[2])) + '</span></label>'; }).join('') + '</div><div class="dms-actions-row"><button type="button" class="dms-btn dms-btn-sm" data-act="rcols" data-v="all">' + esc(tr('Show all columns', 'كل الأعمدة')) + '</button><button type="button" class="dms-btn dms-btn-sm" data-act="rcols" data-v="reset">' + esc(tr('Reset columns', 'إعادة ضبط الأعمدة')) + '</button></div></details>';
    var key = JSON.stringify([RS.f, F.from, F.to, F.city, F.source, F.q, D.rids ? 1 : 0, GEN]);
    return h + panel(tr('Detailed report', 'التقرير التفصيلي'), '<div class="lm-tools">' + chooser + '<button type="button" class="dms-btn dms-btn-sm" data-act="rprint">' + esc(tr('Printable report', 'تقرير للطباعة')) + '</button></div>' +
      (D.rids ? regTable({ id: 't_rep', server: true, filters: [key], pageSize: 25, order: 'date desc', file: 'Lead_Detailed_Report', loader: rLoader, searchHint: tr('Lead ID, company, contact, phone or email', 'رقم العميل، الشركة، جهة الاتصال، الهاتف أو البريد'), empty: tr('No leads match the selected filters.', 'لا عملاء مطابقون.'),
        cols: cols.map(function (x) { var k = x[0]; return { h: tr(x[1], x[2]), sf: x[3] || undefined, r: function (r) { var v = cellText(k, r); if (k === 'name') { return docLink(DT, r.name); } if (k === 'customer_name') { return bdi(v || '—'); } if (v && /^(date|a_date|a_next|a_last|f_date|creation|modified)$/.test(k)) { return '<span class="lm-nw dms-num">' + esc(v).replace(/; /g, '<br>') + '</span>'; } if (k === 'catalogue_status') { return stat(r.catalogue_status ? 'ok' : 'n', v); } if (k === 'a_status') { var A = allocSummary(r.name); return RS.allocErr ? '<span class="dms-sm">' + esc(tr('Restricted', 'مقيد')) + '</span>' : stat(A.cur.length ? 'ok' : A.hist.length ? 'n' : 'warn', v); } return v ? '<span class="lm-clip" title="' + esc(v) + '">' + esc(v.length > 60 ? v.slice(0, 60) + '…' : v).replace(/; /g, '<br>') + '</span>' : '<span class="dms-sm">—</span>'; }, c: function (r) { return cellText(k, r); } }; }).concat([{ h: '', r: function (r) { return '<button type="button" class="dms-btn dms-btn-sm" data-act="rlead" data-v="' + esc(r.name) + '">' + esc(tr('Details', 'التفاصيل')) + '</button>'; } }]) }) : skel(1, 'dms-skel-panel')), '', esc(tr('Assigned: current allocation. Previously allocated: history only, no current allocation. Never allocated: no allocation at all.', 'موزع: توزيع حالي. موزع سابقًا: سجل فقط بلا توزيع حالي. لم يوزع: لا توزيع مطلقًا.')));
  }
  function rPrint() {
    var win = G.open('', '_blank'); if (!win) { toast(tr('Allow pop-ups to open the printable report.', 'اسمح بالنوافذ المنبثقة.'), true); return; }
    toast(tr('Preparing the report…', 'جارٍ تجهيز التقرير…'));
    var out = [], step = function (p) { return rLoader(p, 500, '', 'date desc').then(function (res) { out = out.concat(res.rows); return res.rows.length === 500 && out.length < 10000 ? step(p + 1) : res.total; }); };
    step(0).then(function (total) {
      var cols = RCOLS.filter(function (x) { return RS.cols.indexOf(x[0]) > -1; }), dir = LANG === 'ar' ? 'rtl' : 'ltr';
      win.document.open(); win.document.write('<!doctype html><html dir="' + dir + '"><head><meta charset="utf-8"><title>' + esc(tr('Lead Management — Detailed Report', 'إدارة العملاء — تقرير تفصيلي')) + '</title><style>body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;color:#1f2937;margin:18px;font-size:10.5px}h1{color:#14325c;font-size:16px;margin:0 0 4px}.m{color:#6b7280;margin:2px 0}table{border-collapse:collapse;width:100%;margin-top:10px}th{background:#14325c;color:#fff;text-align:start;padding:4px 5px}td{border-bottom:1px solid #e3e7ee;padding:4px 5px;vertical-align:top;white-space:pre-wrap}@page{size:A4 landscape;margin:10mm}thead{display:table-header-group}</style></head><body><h1>' + esc(tr('Lead Management — Detailed Report', 'إدارة العملاء — تقرير تفصيلي')) + '</h1><div class="m">' + esc(num(out.length) + ' / ' + num(total) + ' · ' + TODAY) + '</div><table><thead><tr>' + cols.map(function (x) { return '<th>' + esc(tr(x[1], x[2])) + '</th>'; }).join('') + '</tr></thead><tbody>' + out.map(function (r) { return '<tr>' + cols.map(function (x) { return '<td>' + esc(cellText(x[0], r)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></body></html>');
      win.document.close(); later(function () { win.print(); }, 400);
    }, function () { win.close(); toast(tr('Export failed.', 'تعذر التصدير.'), true); });
  }

  /* ============================================================ follow-up monitoring (fu_monitor / fu_history) */
  var FU = { f: { sp_user: '', alloc_by: '', status: '', priority: '', due: '', dbasis: 'next', dfrom: '', dto: '', q: '' }, ver: 0, cards: null, sps: [], allocators: [], err: null, hist: null };
  var FCARDS = [['active', 'Active leads', 'العملاء النشطون', 'var(--dms-ok)'], ['overdue', 'Overdue follow-ups', 'متابعات متأخرة', 'var(--dms-bad)'], ['today', 'Due today', 'مستحقة اليوم', 'var(--dms-age3)'], ['upcoming', 'Upcoming', 'قادمة', 'var(--dms-royal)'], ['nofu', 'No follow-up scheduled', 'بلا متابعة مجدولة', '#8a97a8'], ['nolog', 'No recorded follow-up', 'بلا متابعة مسجلة', '#8a97a8']];
  function fuLoader(p, size, q, order) {
    var o = String(order || 'next_follow_up asc').split(' '), f = Object.assign({}, FU.f, { q: q || FU.f.q });
    return jpost({ action: 'fu_monitor', f: JSON.stringify(f), sort: o[0], dir: o[1] || 'asc', start: p * size, page_len: size }).then(function (m) {
      var first = !FU.cards; FU.cards = m.cards || {}; FU.err = null; if ((m.salespersons || []).length) { FU.sps = m.salespersons; } if ((m.allocators || []).length) { FU.allocators = m.allocators; } FU.trunc = m.truncated;
      if (first) { soon(); } return { rows: m.rows || [], total: +m.total || 0 };
    }, function (e) { FU.err = errKind(e); soon(); throw e; });
  }
  function fuSps() { return FU.sps.length ? FU.sps : ((D.fu_overdue || {}).salespersons || []); }
  function fSelect(k, label, opts) { return '<div class="dms-ff lm-ff"><label for="ff-' + k + '">' + esc(label) + '</label><select id="ff-' + k + '" class="dms-input" data-ff="' + k + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (FU.f[k] === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></div>'; }
  function tabFu() {
    var A = [['', tr('All', 'الكل')]], due = { overdue: tr('Overdue', 'متأخرة'), today: tr('Due today', 'مستحقة اليوم'), upcoming: tr('Upcoming', 'قادمة'), nofu: tr('No follow-up scheduled', 'بلا متابعة مجدولة'), nolog: tr('No recorded follow-up', 'بلا متابعة مسجلة') };
    var h = '<div class="lm-tools">' + fSelect('sp_user', tr('Salesperson', 'المندوب'), A.concat(fuSps().map(function (x) { return [x.user, x.name]; }))) + fSelect('alloc_by', tr('Allocated by', 'وزّع بواسطة'), A.concat(FU.allocators.map(function (x) { return [x.user, x.name]; }))) +
      fSelect('status', tr('Status', 'الحالة'), A.concat(FU_ST.map(function (x) { return [x, x]; }))) + fSelect('priority', tr('Priority', 'الأولوية'), A.concat(PRIORITIES.map(function (x) { return [x, x]; }))) +
      fSelect('due', tr('Due category', 'فئة الاستحقاق'), A.concat(Object.keys(due).map(function (k) { return [k, due[k]]; }))) + fSelect('dbasis', tr('Date refers to', 'التاريخ يشير إلى'), [['next', tr('Scheduled next follow-up', 'المتابعة القادمة')], ['activity', tr('Latest recorded follow-up', 'آخر متابعة مسجلة')]]) +
      '<div class="dms-ff lm-ff"><label for="ff-dfrom">' + esc(tr('From', 'من')) + '</label><input id="ff-dfrom" type="date" class="dms-input" data-ff="dfrom" value="' + esc(FU.f.dfrom) + '"></div><div class="dms-ff lm-ff"><label for="ff-dto">' + esc(tr('To', 'إلى')) + '</label><input id="ff-dto" type="date" class="dms-input" data-ff="dto" value="' + esc(FU.f.dto) + '"></div></div>';
    if (FU.err === 'perm') { return h + alertBox('info', esc(tr('Follow-up monitoring is limited to Lead Allocation Coordinators and System Managers.', 'متابعة المتابعات متاحة لمنسقي التوزيع ومديري النظام فقط.'))); }
    var c = FU.cards;
    h += kpis(FCARDS.map(function (x) { var on = FU.f.due === x[0] || (!FU.f.due && x[0] === 'active'); return kpi({ label: tr(x[1], x[2]), dot: x[3], val: c ? num(c[x[0]]) : FU.err ? '—' : '…', top: on ? tagc(esc(tr('Shown', 'معروضة'))) : '', act: 'fdue:' + x[0] }); }));
    var key = JSON.stringify([FU.f, FU.ver, GEN]), dueTag = function (r) { return r.due === 'overdue' ? stat('bad', due.overdue) : r.due === 'today' ? stat('warn', due.today) : r.due === 'upcoming' ? stat('ok', due.upcoming) : r.due === 'nofu' ? stat('warn', due.nofu) : ''; };
    return h + panel(tr('Follow-up monitoring', 'متابعة المتابعات'), regTable({ id: 't_fu', server: true, filters: [key], pageSize: 25, order: 'next_follow_up asc', file: 'lead_followups', loader: fuLoader, searchHint: tr('Customer / lead', 'العميل / الرقم'), empty: tr('No allocations match.', 'لا توزيعات مطابقة.'), cols: [
      { h: tr('Lead', 'العميل'), sf: 'customer_name', r: function (r) { return docLink(DT, r.lead) + '<span class="dms-sm lm-sub">' + esc(r.customer_name || '') + '</span>' + (r.dup ? ' ' + stat('bad', tr('Duplicate current allocation', 'توزيع حالي مكرر')) : ''); }, c: function (r) { return r.lead + ' ' + (r.customer_name || ''); } },
      { h: tr('Salesperson', 'المندوب'), sf: 'salesperson', r: function (r) { return bdi(r.salesperson || '') + '<span class="dms-sm lm-sub">' + esc(r.allocated_by || '') + '</span>'; }, c: function (r) { return r.salesperson; } },
      { h: tr('Assigned', 'الإسناد'), sf: 'assignment_date', r: function (r) { return r.assignment_date ? dtc(String(r.assignment_date).slice(0, 10)) : '—'; }, c: function (r) { return r.assignment_date; } },
      { h: tr('Status / priority', 'الحالة / الأولوية'), sf: 'status', r: function (r) { return bdi(r.status || '') + '<span class="dms-sm lm-sub">' + esc(r.priority || '') + '</span>'; }, c: function (r) { return r.status + ' ' + (r.priority || ''); } },
      { h: tr('Latest follow-up', 'آخر متابعة'), sf: 'last_fu_date', r: function (r) { return r.last_fu_date ? esc(fdt(r.last_fu_date, 1)) + '<span class="dms-sm lm-sub">' + esc([r.last_fu_method, r.last_fu_result, r.last_fu_outcome].filter(Boolean).join(' · ')) + '</span>' : '<span class="dms-sm">—</span>'; }, c: function (r) { return r.last_fu_date; } },
      { h: tr('Latest notes', 'آخر الملاحظات'), r: function (r) { return r.last_notes ? '<span class="dms-sm" title="' + esc(r.last_notes) + '">' + esc(plain(r.last_notes, 90)) + '</span>' : '<span class="dms-sm">—</span>'; }, c: function (r) { return r.last_notes; } },
      { h: tr('Next action / follow-up', 'الإجراء / المتابعة القادمة'), sf: 'next_follow_up', r: function (r) { return (r.next_action ? bdi(r.next_action) + '<br>' : '') + (r.next_follow_up ? '<span class="dms-num">' + esc(fdt(r.next_follow_up, 1)) + '</span> ' : '') + dueTag(r); }, c: function (r) { return (r.next_action || '') + ' ' + (r.next_follow_up || ''); } },
      { h: tr('Overdue', 'التأخير'), sf: 'overdue_days', num: 1, r: function (r) { return r.overdue_days ? '<b class="dms-num dms-tone-bad">' + esc(daysTxt(r.overdue_days)) + '</b>' : '—'; }, c: function (r) { return r.overdue_days; } },
      { h: tr('Entries', 'الإدخالات'), sf: 'fu_count', num: 1, r: function (r) { return num(r.fu_count) + (r.lead_fu_count !== r.fu_count ? ' <span class="dms-sm">(' + num(r.lead_fu_count) + ')</span>' : ''); }, c: function (r) { return r.fu_count; } },
      { h: '', r: function (r) { return '<button type="button" class="dms-btn dms-btn-sm" data-act="fuh" data-v="' + esc(r.lead) + '" data-id="' + esc(r.customer_name || r.lead) + '">' + esc(tr('History', 'السجل')) + '</button>'; } }] }), '', esc(tr('Rows are allocations. Overdue / today / upcoming use the allocation’s next follow-up in Riyadh time. Follow-up log tracking started 09-11-2026.', 'الصفوف توزيعات. المتأخرة/اليوم/القادمة حسب المتابعة القادمة بتوقيت الرياض. بدأ سجل المتابعات في 09-11-2026.') + (c && c.activities != null ? ' · ' + tr('Recorded entries: ', 'الإدخالات المسجلة: ') + num(c.activities) : '')));
  }
  function histBody() {
    var H = FU.hist; if (H.loading) { return skel(1, 'dms-skel-panel'); } if (H.err) { return alertBox('err', esc(H.err)); }
    if (!H.rows.length) { return empty(tr('No follow-ups recorded for this lead.', 'لا متابعات مسجلة لهذا العميل.')); }
    return '<div class="lm-hist">' + H.rows.map(function (r) { var ok = r.contact_result !== 'Attempted - no response'; return '<div class="lm-hist-i' + (ok ? '' : ' lm-hist-no') + '"><b>' + esc(fdt(r.followup_datetime, 1)) + '</b> · ' + esc([r.contact_method, r.contact_result, r.outcome, r.contact_person].filter(Boolean).join(' · ')) + '<div class="lm-pre">' + esc(r.notes || '') + '</div>' + (r.next_action ? '<div class="dms-sm">→ ' + esc(r.next_action) + '</div>' : '') + '<div class="dms-sm">' + esc((r.status_before || '') + ' → ' + (r.status_after || '') + (r.next_follow_up ? ' · ' + fdt(r.next_follow_up, 1) : '') + ' · ' + tr('Recorded by ', 'سجّلها ') + (r.recorded_by || '') + ' · ' + (r.allocation || '')) + '</div></div>'; }).join('') + '</div>';
  }
  function tabActions(AM) { return actionsTab(AM, tr('Follow-up categories cover all allocated leads (coordinators only); never-allocated and missing-contact leads cover all dates. Not limited by the filters.', 'فئات المتابعة تشمل كل العملاء الموزعين (للمنسقين فقط)؛ وغير الموزعين وناقصو البيانات يشملون كل التواريخ. غير مقيدة بالمرشحات.')); }

  /* ============================================================ drill-downs and events */
  function drill(id) {
    if (id === 'al' && AL) { return { title: tr('Allocate leads', 'توزيع العملاء'), sub: tr('Leads that already have an active allocation are skipped; nothing is reassigned automatically.', 'العملاء الذين لديهم توزيع نشط يتم تخطيهم؛ لا إعادة إسناد تلقائية.'), body: alBody(), lm: 'al', stack: false }; }
    if (id === 'ua' && UA) { return { title: tr('Unassign leads', 'إلغاء إسناد العملاء'), sub: num(UA.leads.length) + ' ' + tr('leads', 'عملاء'), body: uaBody(), lm: 'ua', stack: false }; }
    if (id.indexOf('fuh:') === 0 && FU.hist) { return { title: tr('Follow-up history — ', 'سجل المتابعات — ') + FU.hist.name, sub: FU.hist.lead, body: histBody(), lm: 'fh', link: [DT, FU.hist.lead, FU.hist.lead] }; }
    if (id.indexOf('rlead:') === 0) {
      var nm = id.slice(6), r = null; Object.keys(SS).forEach(function (k) { (SS[k].rows || []).forEach(function (x) { if (x.name === nm) { r = x; } }); }); if (!r) { return null; }
      var A = allocSummary(nm);
      return { title: r.customer_name || nm, sub: nm, link: [DT, nm, nm], body: '<div class="dms-facts"><div><span class="dms-sm">' + esc(tr('Activities', 'الأنشطة')) + '</span><b class="lm-pre">' + esc(r.activities || '—') + '</b></div><div><span class="dms-sm">' + esc(tr('Remarks', 'ملاحظات')) + '</span><b class="lm-pre">' + esc(r.remarks || '—') + '</b></div><div><span class="dms-sm">' + esc(tr('Emails', 'البريد')) + '</span><b>' + esc([r.customer_email, r.customer_email_2].filter(Boolean).join(', ') || '—') + '</b></div></div>',
        spec: { rows: A.all, file: 'allocations_' + nm, empty: RS.allocErr ? tr('Allocation details are restricted.', 'تفاصيل التوزيع مقيدة.') : tr('No allocation records.', 'لا سجلات توزيع.'), cols: [
          { h: '', r: function (a) { return stat(a.current ? 'ok' : 'n', a.current ? tr('Current', 'حالي') : tr('History', 'سابق')); }, c: function (a) { return a.current ? 'Current' : 'History'; } },
          { h: tr('Salesperson', 'المندوب'), r: function (a) { return bdi(a.sales_person_name || '') + '<span class="dms-sm lm-sub">' + esc(a.sales_person_email || '') + '</span>'; }, c: function (a) { return a.sales_person_name; } },
          { h: tr('Allocated by', 'وزّع بواسطة'), r: function (a) { return bdi(a.allocated_by || ''); }, c: function (a) { return a.allocated_by; } },
          { h: tr('Assignment date', 'تاريخ الإسناد'), r: function (a) { return esc(fdt(a.assignment_date)); }, c: function (a) { return a.assignment_date; } },
          { h: tr('Status', 'الحالة'), r: function (a) { return esc([a.status, a.outcome].filter(Boolean).join(' / ')); }, c: function (a) { return a.status; } },
          { h: tr('Next follow-up', 'المتابعة القادمة'), r: function (a) { return esc(fdt(a.next_follow_up, 1)); }, c: function (a) { return a.next_follow_up; } },
          { h: tr('Remarks', 'ملاحظات'), r: function (a) { return '<span class="dms-sm lm-pre">' + esc(a.remarks || '') + '</span>'; }, c: function (a) { return a.remarks; } }] } };
    }
    if (id.indexOf('cli:') === 0) {
      var k = id.slice(4), cc = actClient(), x = cc && cc[k], sp = actSpecs().filter(function (y) { return y.id === k; })[0];
      if (!x || typeof x === 'string' || !sp) { return null; }
      return { title: sp.title, sub: sp.why, body: k === 'a_un' || k === 'a_miss' ? '<div class="dms-actions-row"><button type="button" class="dms-btn dms-btn-primary" data-act="kpi" data-v="xl:' + (k === 'a_un' ? 'unassigned' : 'missing') + '">' + esc(tr('Show all in the Leads tab', 'عرض الكل في تبويب العملاء')) + '</button></div>' : k === 'a_over' || k === 'a_today' || k === 'a_nofu' ? '<div class="dms-actions-row"><button type="button" class="dms-btn dms-btn-primary" data-act="kpi" data-v="fdue:' + { a_over: 'overdue', a_today: 'today', a_nofu: 'nofu' }[k] + '">' + esc(tr('Open in follow-up monitoring', 'فتح في متابعة المتابعات')) + '</button></div>' : '',
        spec: { rows: x.rows.map(x.item), file: k, text: function (it) { return [it.title, it.desc, it.who].join(' '); }, cols: [
          { h: tr('Lead', 'العميل'), r: function (it) { return docLink(it.dt, it.name, it.title); }, c: function (it) { return it.name; } },
          { h: tr('Details', 'التفاصيل'), r: function (it) { return '<span class="dms-sm">' + bdi(it.desc) + '</span>'; }, c: function (it) { return it.desc; } },
          { h: tr('Salesperson', 'المندوب'), r: function (it) { return bdi(it.who || '—'); }, c: function (it) { return it.who; } },
          { h: tr('When', 'متى'), r: function (it) { return '<span class="dms-tone-' + it.tone + '">' + esc(it.due) + '</span>'; }, c: function (it) { return it.due; } }] } };
    }
    return null;
  }
  function nextFilters(patch) { var nf = {}; APP.filters.forEach(function (f) { nf[f.k] = F[f.k]; }); return Object.assign(nf, patch); }
  function toLeads(extra) { EXTRA = extra || null; if (SS.t_leads) { SS.t_leads.page = 1; } closeOverlay(); goTab('leads', false, true); }
  function onAct(a, v, n, id) {
    if (a === 'kpi' && v.indexOf('xl:') === 0) {
      var k = v.slice(3);
      if (k === 'total') { toLeads(null); }
      else if (k === 'assigned' || k === 'unassigned') { closeOverlay(); applyFilters(nextFilters({ alloc: k })); goTab('leads'); }
      else if (k === 'catalogue') { toLeads({ key: k, label: tr('Catalogue sent', 'تم إرسال الكتالوج'), filters: [[DT, 'catalogue_status', '=', 1]] }); }
      else if (k === 'missing') { toLeads({ key: k, label: tr('Missing contact details', 'بيانات اتصال ناقصة'), filters: MISSING_CONTACT }); }
      else if (k === 'dqcity') { toLeads({ key: k, label: tr('Missing city', 'بلا مدينة'), filters: MISSING_CITY }); }
      else if (k === 'dqperson') { toLeads({ key: k, label: tr('Missing contact person', 'بلا جهة اتصال'), filters: MISSING_PERSON }); }
      else if (k === 'cityother') { toLeads({ key: k, label: tr('City: other', 'المدينة: أخرى'), filters: TOPCITIES.map(function (c) { return [DT, 'city', '!=', c]; }).concat([[DT, 'city', 'is', 'set']]) }); }
      return true;
    }
    if (a === 'kpi' && v.indexOf('xf:') === 0) { var p = v.slice(3), i = p.indexOf(':'), patch = {}; patch[p.slice(0, i)] = p.slice(i + 1); applyFilters(nextFilters(patch)); goTab('leads'); return true; }
    if (a === 'kpi' && v.indexOf('dup:') === 0) { var q = v.slice(4), j = q.indexOf(':'); toLeads({ key: 'dup', label: tr('Same ', 'نفس ') + q.slice(0, j) + ': ' + q.slice(j + 1), filters: [[DT, q.slice(0, j), '=', q.slice(j + 1)]] }); return true; }
    if (a === 'kpi' && v.indexOf('fdue:') === 0) { var d = v.slice(5); FU.f.due = d === 'active' ? '' : d; FU.ver++; closeOverlay(); goTab('followups', false, true); return true; }
    if (a === 'clearx') { EXTRA = null; if (SS.t_leads) { SS.t_leads.page = 1; } renderAll(); return true; }
    if (a === 'lsel') { if (v === 'clear') { LS.sel = {}; } else { LS.page.forEach(function (r) { LS.sel[r.name] = 1; }); } renderSoft(); return true; }
    if (a === 'alloc') { var names = Object.keys(LS.sel); if (!names.length) { return true; } AL = { names: names, step: 'form', txt: '', results: [], user: '', label: '', date: TODAY, prio: 'Medium', next: '', req: 0 }; openDrill('al'); alSearch(); return true; }
    if (a === 'al' && AL) {
      if (v.indexOf('pick:') === 0) { var x = AL.results[+v.slice(5)]; if (x) { AL.user = x.user; AL.label = (x.full_name || x.user) + ' — ' + (x.email || ''); AL.err = ''; alRedraw('[data-al="date"]'); } }
      else if (v === 'review') { if (!AL.user) { AL.err = tr('Select a salesperson from the suggestions.', 'اختر مندوبًا من الاقتراحات.'); alRedraw('[data-alq]'); } else if (!AL.date) { AL.err = tr('Choose the assignment date.', 'اختر تاريخ الإسناد.'); alRedraw('[data-al="date"]'); } else { AL.err = ''; AL.step = 'review'; alRedraw('[data-act="al"][data-v="confirm"]'); } }
      else if (v === 'back') { AL.step = 'form'; alRedraw('[data-alq]'); }
      else if (v === 'confirm' && !AL.busy) {
        AL.busy = true; AL.err = ''; alRedraw();
        callP('bulk_allocate_leads', { leads: JSON.stringify(AL.names), salesperson_user: AL.user, assignment_date: AL.date, priority: AL.prio, next_follow_up: AL.next ? AL.next.replace('T', ' ') + ':00' : '' }).then(function (m) {
          AL.busy = false; AL.res = m || {}; AL.step = 'done'; LS.sel = {}; alRedraw('[data-act="closeov"]'); reload();
        }, function (e) { AL.busy = false; AL.err = e && e.message ? e.message : tr('Allocation failed.', 'تعذر التوزيع.'); alRedraw(); });
      }
      return true;
    }
    if (a === 'uasel') { openUnassign(Object.keys(LS.sel)); return true; }
    if (a === 'ua1') { openUnassign([v]); return true; }
    if (a === 'ua' && UA && v === 'go' && !UA.busy) {
      var picks = Object.keys(UA.picks).map(function (al) { return { allocation: al, lead: UA.picks[al] }; });
      if (!picks.length) { UA.err = tr('Tick at least one allocation.', 'اختر توزيعًا واحدًا على الأقل.'); uaRedraw(); return true; }
      if (String(UA.reason || '').trim().length < 5) { UA.err = tr('Write the unassignment reason (at least 5 characters).', 'اكتب سبب إلغاء الإسناد (5 أحرف على الأقل).'); uaRedraw('[data-uareason]'); return true; }
      UA.busy = true; UA.err = ''; uaRedraw();
      jpost({ action: 'unassign_allocations', reason: UA.reason.trim(), allocations: JSON.stringify(picks) }).then(function (m) { UA.busy = false; UA.done = m || {}; LS.sel = {}; uaRedraw('[data-act="closeov"]'); reload(); }, function (e) { UA.busy = false; UA.err = e && e.message ? e.message : tr('Could not unassign.', 'تعذر إلغاء الإسناد.'); uaRedraw(); });
      return true;
    }
    if (a === 'rcols') { RS.cols = v === 'all' ? RCOLS.map(function (c) { return c[0]; }) : RCOLS.filter(function (c) { return c[4]; }).map(function (c) { return c[0]; }); try { G.localStorage.setItem('lm_report_cols_v1', JSON.stringify(RS.cols)); } catch (e) { /* ignore */ } renderSoft(); return true; }
    if (a === 'rprint') { rPrint(); return true; }
    if (a === 'rlead') { openDrill('rlead:' + v); return true; }
    if (a === 'fuh') {
      FU.hist = { lead: v, name: id || v, loading: true, rows: [] }; openDrill('fuh:' + v);
      jpost({ action: 'fu_history', lead: v }).then(function (rows) { if (FU.hist && FU.hist.lead === v) { FU.hist.loading = false; FU.hist.rows = rows || []; if (OVL && OVL.lm === 'fh') { OVL.body = histBody(); renderOverlay(); } } }, function (e) { if (FU.hist) { FU.hist.loading = false; FU.hist.err = errKind(e) === 'perm' ? tr('Follow-up history is limited to coordinators.', 'سجل المتابعات متاح للمنسقين فقط.') : tr('Could not load follow-up data.', 'تعذر تحميل بيانات المتابعة.'); if (OVL && OVL.lm === 'fh') { OVL.body = histBody(); renderOverlay(); } } });
      return true;
    }
    return false;
  }
  var ALQT = null;
  function onInputApp(n) {
    var g = function (k) { return n.getAttribute(k); };
    if (g('data-sel')) { if (n.checked) { LS.sel[g('data-sel')] = 1; } else { delete LS.sel[g('data-sel')]; } var t1 = HOST.querySelector('.lm-tools'); if (t1 && tab === 'leads') { renderSoft(); var el = HOST.querySelector('[data-sel="' + g('data-sel') + '"]'); if (el) { el.focus(); } } return true; }
    if (g('data-alq')) { if (AL && AL.txt !== n.value) { AL.txt = n.value; AL.user = ''; clearTimeout(ALQT); ALQT = later(alSearch, 250); } return true; }
    if (g('data-al')) { if (AL) { AL[g('data-al')] = n.value; } return true; }
    if (g('data-ua')) { if (UA) { if (n.checked) { UA.picks[g('data-ua')] = g('data-ul'); } else { delete UA.picks[g('data-ua')]; } } return true; }
    if (g('data-uareason')) { if (UA) { UA.reason = n.value; } return true; }
    if (g('data-rf')) { if (RS.f[g('data-rf')] !== n.value) { RS.f[g('data-rf')] = n.value; RS.alloc = {}; rApply(); renderSoft(); var r1 = HOST.querySelector('[data-rf="' + g('data-rf') + '"]'); if (r1) { r1.focus(); } } return true; }
    if (g('data-rcol')) { var k = g('data-rcol'); RS.cols = RCOLS.map(function (c) { return c[0]; }).filter(function (c) { return c === k ? n.checked : RS.cols.indexOf(c) > -1; }); if (!RS.cols.length) { RS.cols = ['name']; } try { G.localStorage.setItem('lm_report_cols_v1', JSON.stringify(RS.cols)); } catch (e) { /* ignore */ } renderSoft(); var dt = HOST.querySelector('.lm-cols'); if (dt) { dt.open = true; } var c1 = HOST.querySelector('[data-rcol="' + k + '"]'); if (c1) { c1.focus(); } return true; }
    if (g('data-ff')) { if (FU.f[g('data-ff')] !== n.value) { FU.f[g('data-ff')] = n.value; FU.ver++; renderSoft(); var f1 = HOST.querySelector('[data-ff="' + g('data-ff') + '"]'); if (f1) { f1.focus(); } } return true; }
    return false;
  }

  /* CRM pipeline: the figures of the former "CRM Dashboard" number-card workspace — each card's own filters, counted live under
     the viewer's ERP permissions; today / yesterday / this week are site dates, not the period. */
      var LCG_CRM = [
    { en: 'Lead', ar: 'العملاء المحتملون', cards: [
      /* All locations */
      { en: 'Open Leads', dt: 'Lead', f: [['status', '=', 'Lead']] },
      { en: 'Allocated Leads', dt: 'Lead', f: [['custom_allocation_status', '=', 'Allocated']] },
      { en: 'Lead To Quotation', dt: 'Lead', f: [['status', '=', 'Quotation']] },
      { en: 'Weekly Leads', dt: 'Lead', f: [['creation', 'Timespan', 'last week']] },
      /* CP */
      { en: 'Open Leads - CP', dt: 'Lead', f: [['status', '=', 'Lead'], ['custom_location', '=', 'CP']] },
      { en: 'Allocated Leads - CP', dt: 'Lead', f: [['custom_allocation_status', '=', 'Allocated'], ['custom_location', '=', 'CP']] },
      /* MP */
      { en: 'Open Leads - MP', dt: 'Lead', f: [['status', '=', 'Lead'], ['custom_location', '=', 'MP']] },
      { en: 'Allocated Leads - MP', dt: 'Lead', f: [['custom_allocation_status', '=', 'Allocated'], ['custom_location', '=', 'MP']] },
      { en: 'Lead To Quotation - MP', dt: 'Lead', f: [['status', '=', 'Quotation'], ['custom_location', '=', 'MP']] },
      /* EP */
      { en: 'Open Leads - EP', dt: 'Lead', f: [['status', '=', 'Lead'], ['custom_location', '=', 'EP']] },
      { en: 'Allocated Leads - EP', dt: 'Lead', f: [['custom_allocation_status', '=', 'Allocated'], ['custom_location', '=', 'EP']] },
      { en: 'Lead To Quotation - EP', dt: 'Lead', f: [['status', '=', 'Quotation'], ['custom_location', '=', 'EP']] }
    ] },
    { en: 'Customer', ar: 'العملاء', cards: [
      { en: 'Weekly New Customer', dt: 'Customer', f: [['creation', 'Timespan', 'last week']] },
      { en: 'New Customer 2026', dt: 'Customer', f: [['creation', 'Timespan', 'this year']] },
      { en: 'Customer 2025', dt: 'Customer', f: [['creation', 'between', ['2025-01-01', '2025-12-31']]] },
      { en: 'Customer 2024', dt: 'Customer', f: [['creation', 'between', ['2024-01-01', '2024-12-31']]] },
      { en: 'Total Customer', dt: 'Customer', f: [] }
    ] }
  ];
  function tabLCCrm() { return alertBox('info', esc(tr('Live counts under your ERP permissions, with the same rules as the former CRM Dashboard cards. Today / this week are site dates, not the period. Click a number to open the ERP list.', 'أعداد مباشرة حسب صلاحياتك في النظام بنفس قواعد بطاقات مسار العملاء السابقة. اليوم / هذا الأسبوع حسب تاريخ النظام وليس الفترة. انقر الرقم لفتح القائمة في النظام.'))) + liveCards('crm', LCG_CRM, []) + panel(tr('Reports behind the other cards', 'التقارير الخاصة بالبطاقات الأخرى'), '<div class="dms-lc-links">' + ["Approvals Report - CP", "Approvals Report - EP", "Approvals Report - MP", "Approvals Report - SP", "Sales Person Approval List", "Sales Person Approval List - CP", "Sales Person Approval List - EP", "Sales Person Approval List - MP", "Sales Person Project List", "Sales Person Project List - CP", "Sales Person Project List - EP", "Sales Person Project List - MP", "Submittal Report - CP", "Submittal Report - EP", "Submittal Report - MP", "Weekly Expected Quotation Revenue", "Weekly Expected Quotation Revenue - CP", "Weekly Expected Quotation Revenue - EP", "Weekly Expected Quotation Revenue - MP", "Weekly Sales Person Project List", "Weekly Submittal Report - SP"].map(function (n) { return '<a class="dms-link" href="/app/query-report/' + encodeURIComponent(n) + '" target="_blank" rel="noopener noreferrer">' + esc(n) + ' ↗</a>'; }).join('') + '</div>'); }

  start();
})();

/* ==== DM theme sync (same as tools/erp/shell/dark_theme.py output; maintained here since this block left the generated shell) ==== */
;(function () {
  var r = typeof root_element !== 'undefined' ? root_element : null, h = r && r.host;
  if (!h || h.__dmsTheme) return; h.__dmsTheme = 1;
  var s = function () { h.setAttribute('data-dms-theme', document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'); };
  s(); new MutationObserver(s).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
