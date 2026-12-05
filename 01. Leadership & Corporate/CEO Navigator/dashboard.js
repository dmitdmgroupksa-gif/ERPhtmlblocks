/* CEO Navigator — Frappe Custom HTML Block (Script field).
   The group at a glance: five company KPI cards (each opens its Company 360 workspace), quick links, and every department's
   dashboards in a hierarchy built from the workspaces the viewer may open (frappe.boot.allowed_workspaces, so ERP roles apply).
   Data: `ceo_company_360` (action=cards) for the company cards, `ceo_signals` (action=list) for open-signal badges. Both are
   optional: the navigation still works if either is refused. Favourites and recent pages are kept per viewer in localStorage. */
(function () {
  'use strict';
  const root = typeof root_element !== 'undefined' ? root_element : document;
  const host = root.querySelector('#ceo-navigator');
  if (!host) return;
  if (host.nvDispose) host.nvDispose();
  const controller = new AbortController();
  let disposed = false;
  host.nvDispose = () => { disposed = true; controller.abort(); };
  /* Keys typed in a field stop here: past the shadow root Frappe sees the block, not the field, and its global
     shortcuts would send the keystrokes to the ERP search bar (same guard as the DM kit). */
  ['keydown', 'keypress', 'keyup'].forEach(type => host.addEventListener(type, ev => { const n = ev.composedPath ? ev.composedPath()[0] : ev.target; if (n && (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) || n.isContentEditable)) ev.stopPropagation(); }));

  const COS = [
    { key: 'dmg', short: 'DMG', name: 'Durar Masagh Trading', slug: 'company-dmg', color: '#1030a0' },
    { key: 'bss', short: 'AlDam AlAfdal', name: 'AlDam AlAfdal Building Materials', slug: 'company-aldam-alafdal', color: '#741219' },
    { key: 'aadrec', short: 'Asas Al Daam', name: 'Asas Al-Daam Rental Equipment', slug: 'company-asas-al-daam', color: '#e08030' },
    { key: 'dmcc', short: 'DMCC', name: 'Durar Masagh Contracting', slug: 'company-dmcc', color: '#1747b0' },
    { key: 'qdcc', short: 'Qimmah', name: 'Qimmah Dynamic Contracting', slug: 'company-qimmah', color: '#f0c000' }
  ];
  /* department workspaces (parents) in the order the CEO reads them; sig = department key used by CEO signals */
  const DEPTS = [['Leadership & Corporate', ''], ['Sales & CRM', 'sales'], ['Finance & Credit Control', 'finance'], ['Procurement & Supply Chain', 'procurement'],
    ['Operations & Logistics', 'operations'], ['HR & Administration', 'people'], ['Technical & Projects', 'projects'], ['Legal & Documentation', 'legal'], ['IT & Digital System', 'it']];
  const QUICK = [['CEO Command Centre', 'Command Centre'], ['CEO Command Centre', 'Signals', '?tab=signals'], ['CEO Command Centre', 'Approvals', '?tab=approvals'], ['DMCC Dashboard', 'DMCC system'], ['CEO Agent', 'CEO Agent'], ['Air Tickets', 'Air Tickets', '', ['CEO']]];
  /* 4th item: roles that see the link even when the workspace is not in their sidebar. The CEO's sidebar (info@) hides the department
     folders and Air Tickets (those workspaces have module "ERPNext Support", blocked for that user only); a blocked module only leaves the sidebar, the page still opens. */
  const SKIP = /backup|\btest\b|^company /i;
  const S = { q: '', cards: null, cardsErr: '', sig: null, fav: [], recent: [] };
  try { S.fav = JSON.parse(localStorage.getItem('nv-fav') || '[]'); S.recent = JSON.parse(localStorage.getItem('nv-recent') || '[]'); } catch (e) { /* optional */ }
  const save = () => { try { localStorage.setItem('nv-fav', JSON.stringify(S.fav)); localStorage.setItem('nv-recent', JSON.stringify(S.recent.slice(0, 8))); } catch (e) { /* optional */ } };
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const sar = v => { if (v == null || isNaN(v)) return '—'; const a = Math.abs(v); return 'SAR ' + (a >= 1e6 ? (v / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M' : a >= 1e4 ? (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : Math.round(v).toLocaleString('en')); };
  const slug = n => (window.frappe && frappe.router && frappe.router.slug ? frappe.router.slug(n) : String(n).toLowerCase().replace(/ /g, '-'));
  const href = n => '/app/' + slug(n);

  function workspaces() {
    let list = (window.frappe && frappe.boot && frappe.boot.allowed_workspaces) || [];
    list = list.filter(w => w && w.name && (w.public === undefined || w.public) && !w.is_hidden && !SKIP.test(w.name) && !SKIP.test(w.title || ''));
    return list;
  }
  function tree() {
    const ws = workspaces(), names = new Set(ws.map(w => w.name)), kids = {};
    ws.forEach(w => { if (w.parent_page) (kids[w.parent_page] = kids[w.parent_page] || []).push(w); });
    const depts = DEPTS.filter(d => names.has(d[0]) || (kids[d[0]] || []).length).map(d => ({ name: d[0], sig: d[1], items: (kids[d[0]] || []).map(w => w.name) }));
    const used = new Set(DEPTS.map(d => d[0]).concat(['CEO Navigator']));
    const other = ws.filter(w => !w.parent_page && !used.has(w.name)).map(w => ({ name: w.name, items: (kids[w.name] || []).map(x => x.name) }));
    return { depts, other, all: ws.map(w => w.name) };
  }
  async function post(method, params) {
    const res = await fetch('/api/method/' + method, { method: 'POST', body: new URLSearchParams(params), credentials: 'same-origin', signal: controller.signal, headers: { 'X-Frappe-CSRF-Token': (window.frappe && frappe.csrf_token) || '', Accept: 'application/json' } });
    let d = null; try { d = await res.json(); } catch (e) { /* non-JSON */ }
    if (!res.ok || !d || d.exc) { let m = 'HTTP ' + res.status; try { const sm = JSON.parse((d && d._server_messages) || '[]'); if (sm.length) m = JSON.parse(sm[sm.length - 1]).message || m; } catch (e) { /* keep */ } throw new Error(String(m).replace(/<[^>]+>/g, '')); }
    return d.message;
  }

  const mark = s => { const q = S.q.trim(); if (!q) return esc(s); const i = s.toLowerCase().indexOf(q.toLowerCase()); return i < 0 ? esc(s) : esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + q.length)) + '</mark>' + esc(s.slice(i + q.length)); };
  const match = n => !S.q.trim() || n.toLowerCase().includes(S.q.trim().toLowerCase());
  function item(n) { const f = S.fav.includes(n); return '<li class="nv-item"><a href="' + esc(href(n)) + '" data-go="' + esc(n) + '">' + mark(n) + '</a><button type="button" class="nv-fav" data-fav="' + esc(n) + '" aria-pressed="' + f + '" aria-label="' + esc((f ? 'Remove ' : 'Add ') + n + (f ? ' from' : ' to') + ' favourites') + '">' + (f ? '★' : '☆') + '</button></li>'; }
  function companies() {
    if (S.q.trim()) return '';
    const byKey = {}; (S.cards || []).forEach(c => { byKey[c.key] = c; });
    return '<h3 class="nv-h">Group companies</h3><div class="nv-cos">' + COS.map(c => {
      const d = byKey[c.key];
      const k = d && d.state === 'complete' ? '<div class="nv-co-k"><div><span>Sales this year</span><strong>' + sar(d.sales_ytd) + '</strong></div><div><span>This month</span><strong>' + sar(d.sales_mtd) + '</strong></div>'
        + '<div><span>Receivables</span><strong>' + sar(d.receivables) + '</strong></div><div><span>Overdue</span><strong' + (d.overdue ? ' style="color:var(--bad)"' : '') + '>' + sar(d.overdue) + '</strong></div></div>'
        : S.cardsErr || (d && d.state !== 'complete') ? '<p class="muted">Figures unavailable' + (S.cardsErr ? ': ' + esc(S.cardsErr) : '') + '</p>' : '<div class="nv-co-sk" style="height:64px"></div>';
      const foot = d && d.state === 'complete' ? '<div class="nv-co-f"><span>' + (d.employees ? Math.round(d.employees) + ' employees · ' : '') + 'last entry <span class="nv-nw">' + esc(d.last_activity || '—') + '</span>' + '</span>' + (d.signals ? '<span class="nv-pill bad">' + Math.round(d.signals) + (Math.round(d.signals) === 1 ? ' signal' : ' signals') + '</span>' : '') + '</div>' : '';
      return '<a class="nv-co" style="--c:' + c.color + '" href="/app/' + c.slug + '" data-go="Company ' + esc(c.short) + '"><div class="nv-co-h"><img src="/files/ceo-logo-' + c.key + '.png" alt=""><div><b>' + esc(c.short) + '</b><small>' + esc(c.name) + '</small></div></div>' + k + foot + '</a>';
    }).join('') + '</div>';
  }
  function render() {
    if (disposed) return;
    const tr = tree(), allowed = new Set(tr.all), sig = {};
    ((S.sig && S.sig.signals) || []).forEach(s => { if (s.status === 'Open' || s.status === 'Seen') sig[s.department] = (sig[s.department] || 0) + 1; });
    let h = '<div class="nv-top"><div><h2>CEO Navigator</h2><p>Companies, departments and every dashboard you can open</p></div><label class="nv-search"><span class="sr-only">Search dashboards</span>'
      + '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2" fill="none"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
      + '<input type="search" data-q placeholder="Search dashboards" value="' + esc(S.q) + '"></label></div>';
    h += companies();
    if (!S.q.trim()) {
      const myRoles = (window.frappe && frappe.user_roles) || [];
      const quick = QUICK.filter(q => allowed.has(q[0]) || (q[3] || []).some(r => myRoles.includes(r)));
      if (quick.length) h += '<h3 class="nv-h">Quick links</h3><div class="nv-quick">' + quick.map(q => '<a class="nv-q" href="' + esc(href(q[0])) + (q[2] || '') + '" data-go="' + esc(q[0]) + '">' + esc(q[1]) + '</a>').join('') + '</div>';
      const fav = S.fav.filter(n => allowed.has(n)), rec = S.recent.filter(n => allowed.has(n) && !fav.includes(n)).slice(0, 6);
      if (fav.length || rec.length) h += '<div class="nv-depts" style="margin-top:12px">' + (fav.length ? '<section class="nv-dept"><header><b>★ Favourites</b></header><ul class="nv-items">' + fav.map(item).join('') + '</ul></section>' : '')
        + (rec.length ? '<section class="nv-dept"><header><b>Recently opened</b></header><ul class="nv-items">' + rec.map(item).join('') + '</ul></section>' : '') + '</div>';
    }
    const depts = tr.depts.map(d => ({ d, items: d.items.filter(match), head: match(d.name) })).filter(x => x.items.length || x.head);
    h += '<h3 class="nv-h">Departments</h3>' + (depts.length ? '<div class="nv-depts">' + depts.map(x => '<section class="nv-dept"><header>' + (allowed.has(x.d.name) ? '<a href="' + esc(href(x.d.name)) + '" data-go="' + esc(x.d.name) + '">' + mark(x.d.name) + '</a>' : '<b>' + mark(x.d.name) + '</b>')
      + (x.d.sig && sig[x.d.sig] ? '<span class="nv-pill bad" title="Open CEO signals for this department">' + sig[x.d.sig] + (sig[x.d.sig] === 1 ? ' signal' : ' signals') + '</span>' : '') + '</header>'
      + (x.items.length ? '<ul class="nv-items">' + (x.head && !S.q.trim() ? x.d.items : x.items).map(item).join('') + '</ul>' : '') + '</section>').join('') + '</div>' : '<p class="nv-empty">No department dashboards match.</p>');
    const other = tr.other.map(o => ({ o, items: o.items.filter(match), head: match(o.name) })).filter(x => x.items.length || x.head);
    if (other.length) h += '<details class="nv-more"' + (S.q.trim() ? ' open' : '') + '><summary>Other ERP areas (' + other.length + ')</summary><div class="nv-depts" style="margin-top:8px">'
      + other.map(x => '<section class="nv-dept"><header><a href="' + esc(href(x.o.name)) + '" data-go="' + esc(x.o.name) + '">' + mark(x.o.name) + '</a></header>' + (x.items.length ? '<ul class="nv-items">' + x.items.map(item).join('') + '</ul>' : '') + '</section>').join('') + '</div></details>';
    h += '<p class="nv-foot">Only pages your ERP roles can open are listed. Company figures: SAR before VAT; balances as of today.</p>';
    const active = root.activeElement, wasQ = active && active.hasAttribute && active.hasAttribute('data-q'), pos = wasQ ? active.selectionStart : 0;
    host.innerHTML = h;
    if (wasQ) { const i = host.querySelector('[data-q]'); i.focus(); try { i.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } }
  }
  host.addEventListener('input', ev => { if (ev.target.matches('[data-q]')) { S.q = ev.target.value; render(); } });
  host.addEventListener('click', ev => {
    const f = ev.target.closest('[data-fav]');
    if (f) { const n = f.dataset.fav; S.fav = S.fav.includes(n) ? S.fav.filter(x => x !== n) : [n].concat(S.fav); save(); render(); host.querySelector('[data-fav="' + CSS.escape(n) + '"]')?.focus(); return; }
    const a = ev.target.closest('[data-go]');
    if (a) { const n = a.dataset.go; S.recent = [n].concat(S.recent.filter(x => x !== n)).slice(0, 8); save(); }
  });
  const syncTheme = () => host.classList.toggle('nv-dark', document.documentElement.getAttribute('data-theme') === 'dark');
  syncTheme();
  const mo = new MutationObserver(syncTheme); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const d0 = host.nvDispose; host.nvDispose = () => { d0(); mo.disconnect(); };
  render();
  post('ceo_company_360', { action: 'cards' }).then(d => { S.cards = d.cards || []; render(); }, e => { if (!disposed && e.name !== 'AbortError') { S.cardsErr = e.message; render(); } });
  post('ceo_signals', { action: 'list' }).then(d => { S.sig = d; render(); }, () => { /* badges are optional */ });
})();
