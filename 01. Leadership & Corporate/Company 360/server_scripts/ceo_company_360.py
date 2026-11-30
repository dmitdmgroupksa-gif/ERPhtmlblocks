# Server Script · type API · method: ceo_company_360        (Company 360 dashboards + CEO Navigator company cards)
# Read-only. One company's whole picture for the CEO: sales, pipeline, collections, receivables, payables, cash, purchasing,
# stock, manufacturing, deliveries, people, projects, registrations and open signals.
#   action=cards                         headline figures for the five group companies (CEO Navigator)
#   action=summary  company, from_date, to_date
# Every section runs on its own; a failing section is returned as {"state": "unavailable", "message": ...} and the rest still
# shows. Values are company currency (SAR) before VAT unless a label says otherwise. Balances: outstanding_amount is in the
# party account currency and is converted only when that is not SAR.
# Access: CFG["roles"] or the CEO's account. Reads use frappe.db.sql (company-wide figures for the CEO).
# Sandbox rules (live Server Script): no tuple unpacking, no augmented assignment, no names or keys starting with "_".

CFG = {
    "roles": ["CEO", "System Manager", "Finance Manager", "CEO Command Center Viewer"],
    "users": ["info@dmgroupksa.com"],
    "companies": [
        {"key": "dmg", "company": "Durar Masagh Trading Company", "short": "DMG", "registrations": ["Durar Masagh Company For Trading", "Durar Masagh Company For Trading - Dammam", "Durar Masagh For Trading Company - Jeddah", "Durar Masagh Factory For Manufacturing"]},
        {"key": "bss", "company": "AlDam AlAfdal for Building Materials Co", "short": "AlDam AlAfdal", "registrations": ["Aldam Alafdal For Building Materials Company"]},
        {"key": "aadrec", "company": "Asas Al Daam Rental Equipment Co.", "short": "Asas Al Daam", "registrations": ["Asas Al-Dam Equipment Rental Company"]},
        {"key": "dmcc", "company": "Durar Masagh Contracting Co.", "short": "DMCC", "registrations": ["Durar Masagh For Contracting Company"]},
        {"key": "qdcc", "company": "Qimmah Dynamic Contracting Company", "short": "Qimmah", "registrations": ["Qimmah Dynamic Contracting"]},
    ],
}
U = frappe.utils
user = frappe.session.user
roles = [r.role for r in frappe.get_all("Has Role", filters={"parent": user, "parenttype": "User"}, fields=["role"])]
if user == "Guest" or (user not in CFG["users"] and len([r for r in roles if r in CFG["roles"]]) == 0):
    frappe.throw("Company dashboards are restricted to the CEO's team.", title="Not Permitted")
fd = frappe.form_dict
action = fd.get("action") or "summary"
if action not in ["cards", "summary"]:
    frappe.throw("Unsupported action.")
today = U.getdate(U.nowdate())
T = str(today)
OUT_SQL = "(case when party_account_currency = 'SAR' then outstanding_amount else outstanding_amount * conversion_rate end)"


def sql(q, p):
    return frappe.db.sql(q, p, as_dict=True)


def one(q, p):
    r = sql(q, p)
    return U.flt(r[0].v) if r and r[0].v is not None else 0.0


def section(out, key, fn):
    try:
        out[key] = fn()
    except Exception as e:
        out[key] = {"state": "unavailable", "message": str(e)[:240] or "Could not read this section."}


def months12(end):
    first = U.get_first_day(U.add_months(end, -11))
    return [str(U.add_months(first, i))[:7] for i in range(12)]


def keyed(rows, labels):
    m = {}
    for r in rows:
        m[str(r.k)] = U.flt(r.v)
    return [round(m.get(l, 0), 2) for l in labels]


if action == "cards":
    y0 = str(today.year) + "-01-01"
    m0 = str(U.get_first_day(today))
    cards = []
    for c in CFG["companies"]:
        P = {"co": c["company"], "y0": y0, "m0": m0, "t": T}
        row = {"key": c["key"], "company": c["company"], "short": c["short"]}
        try:
            row["sales_ytd"] = one("select sum(base_net_total) v from `tabSales Invoice` where docstatus=1 and company=%(co)s and posting_date between %(y0)s and %(t)s", P)
            row["sales_mtd"] = one("select sum(base_net_total) v from `tabSales Invoice` where docstatus=1 and company=%(co)s and posting_date between %(m0)s and %(t)s", P)
            row["receivables"] = one("select sum(" + OUT_SQL + ") v from `tabSales Invoice` where docstatus=1 and company=%(co)s and outstanding_amount != 0", P)
            row["overdue"] = one("select sum(" + OUT_SQL + ") v from `tabSales Invoice` where docstatus=1 and company=%(co)s and outstanding_amount > 0 and due_date < %(t)s", P)
            row["payables"] = one("select sum(" + OUT_SQL + ") v from `tabPurchase Invoice` where docstatus=1 and company=%(co)s and outstanding_amount != 0", P)
            row["employees"] = one("select count(*) v from `tabEmployee` where status='Active' and company=%(co)s", P)
            row["signals"] = one("select count(*) v from `tabCEO Signal` where company=%(co)s and status in ('Open','Seen')", P)
            la = sql("select max(posting_date) v from `tabGL Entry` where company=%(co)s and is_cancelled=0", P)
            row["last_activity"] = str(la[0].v) if la and la[0].v else ""
            row["state"] = "complete"
        except Exception as e:
            row["state"] = "unavailable"
            row["message"] = str(e)[:200]
        cards.append(row)
    frappe.response["message"] = {"asof": T, "cards": cards}
else:
    co = fd.get("company") or ""
    spec = [c for c in CFG["companies"] if c["company"] == co]
    if not spec:
        frappe.throw("Unknown company.")
    spec = spec[0]
    try:
        f = U.getdate(fd.get("from_date") or str(U.get_first_day(today)))
        t = U.getdate(fd.get("to_date") or T)
    except Exception:
        frappe.throw("Invalid date.")
    if t > today:
        t = today
    days = U.date_diff(t, f) + 1
    if days < 1 or days > 400:
        frappe.throw("Select a period of 400 days or less.")
    pf = U.add_days(f, -days)
    pt = U.add_days(f, -1)
    P = {"co": co, "f": str(f), "t": str(t), "pf": str(pf), "pt": str(pt), "lf": str(U.add_months(f, -12)), "lt": str(U.add_months(t, -12)), "today": T,
         "m12": str(U.get_first_day(U.add_months(t, -11)))}
    M12 = months12(t)
    OUT = {"company": co, "key": spec["key"], "from_date": str(f), "to_date": str(t), "prev": [str(pf), str(pt)], "last_year": [P["lf"], P["lt"]], "asof": T}

    def s_company():
        c = frappe.db.get_value("Company", co, ["abbr", "parent_company", "default_currency", "default_letter_head"], as_dict=True)
        first = sql("select min(posting_date) v from `tabGL Entry` where company=%(co)s and is_cancelled=0", P)
        last = sql("select max(posting_date) v from `tabGL Entry` where company=%(co)s and is_cancelled=0", P)
        return {"abbr": c.abbr, "parent": c.parent_company or "", "currency": c.default_currency, "letter_head": c.default_letter_head or "",
                "first_entry": str(first[0].v) if first and first[0].v else "", "last_entry": str(last[0].v) if last and last[0].v else ""}

    def s_sales():
        base = "select sum(base_net_total) v from `tabSales Invoice` where docstatus=1 and company=%(co)s and posting_date between "
        cur = one(base + "%(f)s and %(t)s", P)
        n = one("select count(*) v from `tabSales Invoice` where docstatus=1 and is_return=0 and company=%(co)s and posting_date between %(f)s and %(t)s", P)
        rows = sql("select date_format(posting_date, '%%Y-%%m') k, sum(base_net_total) v from `tabSales Invoice` where docstatus=1 and company=%(co)s and posting_date between %(m12)s and %(t)s group by k", P)
        cust = sql("""select customer k, max(customer_name) label, sum(base_net_total) v from `tabSales Invoice` where docstatus=1 and company=%(co)s and posting_date between %(f)s and %(t)s
            group by customer order by v desc limit 8""", P)
        dept = sql("""select ifnull(sii.custom_item_department, 'Not set') k, sum(sii.base_net_amount) v from `tabSales Invoice Item` sii join `tabSales Invoice` si on si.name = sii.parent
            where si.docstatus=1 and si.company=%(co)s and si.posting_date between %(f)s and %(t)s group by k order by v desc limit 8""", P)
        loc = sql("""select ifnull(sp.location, 'Not set') k, sum(si.base_net_total * st.allocated_percentage / 100) v from `tabSales Invoice` si
            join `tabSales Team` st on st.parent = si.name and st.parenttype = 'Sales Invoice' left join `tabSales Person` sp on sp.name = st.sales_person
            where si.docstatus=1 and si.company=%(co)s and si.posting_date between %(f)s and %(t)s group by k order by v desc limit 8""", P)
        return {"state": "complete", "net": cur, "invoices": n, "prev": one(base + "%(pf)s and %(pt)s", P), "last_year": one(base + "%(lf)s and %(lt)s", P),
                "months": M12, "monthly": keyed(rows, M12),
                "customers": [{"key": r.k, "label": r.label or r.k, "value": U.flt(r.v)} for r in cust],
                "departments": [{"label": r.k, "value": U.flt(r.v)} for r in dept], "locations": [{"label": r.k, "value": U.flt(r.v)} for r in loc]}

    def s_pipeline():
        q = sql("""select count(*) n, sum(base_net_total) v, sum(case when status in ('Ordered', 'Partially Ordered') then 1 else 0 end) won from `tabQuotation`
            where docstatus=1 and company=%(co)s and transaction_date between %(f)s and %(t)s""", P)[0]
        oq = sql("select count(*) n, sum(base_net_total) v from `tabQuotation` where docstatus=1 and company=%(co)s and status in ('Open','Replied') and ifnull(valid_till, %(today)s) >= %(today)s", P)[0]
        so = sql("select count(*) n, sum(base_net_total) v from `tabSales Order` where docstatus=1 and company=%(co)s and transaction_date between %(f)s and %(t)s", P)[0]
        od = sql("""select sum(case when status in ('To Deliver and Bill', 'To Deliver') then base_net_total * (100 - per_delivered) / 100 else 0 end) deliver,
            sum(case when status in ('To Deliver and Bill', 'To Bill') then base_net_total * (100 - per_billed) / 100 else 0 end) bill,
            sum(case when status in ('To Deliver and Bill', 'To Deliver') and delivery_date < %(today)s then 1 else 0 end) late
            from `tabSales Order` where docstatus=1 and company=%(co)s""", P)[0]
        return {"state": "complete", "quotes": U.cint(q.n), "quotes_value": U.flt(q.v), "quotes_won": U.cint(q.won), "open_quotes": U.cint(oq.n), "open_quotes_value": U.flt(oq.v),
                "orders": U.cint(so.n), "orders_value": U.flt(so.v), "to_deliver": U.flt(od.deliver), "to_bill": U.flt(od.bill), "late_orders": U.cint(od.late)}

    def s_cash():
        rec = one("select sum(base_received_amount) v from `tabPayment Entry` where docstatus=1 and payment_type='Receive' and company=%(co)s and posting_date between %(f)s and %(t)s", P)
        paid = one("select sum(base_paid_amount) v from `tabPayment Entry` where docstatus=1 and payment_type='Pay' and company=%(co)s and posting_date between %(f)s and %(t)s", P)
        rows = sql("select date_format(posting_date, '%%Y-%%m') k, sum(base_received_amount) v from `tabPayment Entry` where docstatus=1 and payment_type='Receive' and company=%(co)s and posting_date between %(m12)s and %(t)s group by k", P)
        acc = sql("""select a.account_name label, a.account_type kind, sum(g.debit - g.credit) v from `tabGL Entry` g join `tabAccount` a on a.name = g.account
            where g.company=%(co)s and g.is_cancelled=0 and a.account_type in ('Bank', 'Cash') group by a.name having abs(v) >= 1 order by v desc""", P)
        return {"state": "complete", "received": rec, "paid": paid, "months": M12, "monthly": keyed(rows, M12),
                "balance": sum([U.flt(r.v) for r in acc]), "bank": sum([U.flt(r.v) for r in acc if r.kind == "Bank"]), "cash": sum([U.flt(r.v) for r in acc if r.kind == "Cash"]),
                "accounts": [{"label": r.label, "value": U.flt(r.v)} for r in acc[:8]]}

    def ageing(dt):
        r = sql("""select sum(case when datediff(%(today)s, due_date) <= 0 then """ + OUT_SQL + """ else 0 end) b0,
            sum(case when datediff(%(today)s, due_date) between 1 and 30 then """ + OUT_SQL + """ else 0 end) b1,
            sum(case when datediff(%(today)s, due_date) between 31 and 90 then """ + OUT_SQL + """ else 0 end) b2,
            sum(case when datediff(%(today)s, due_date) between 91 and 180 then """ + OUT_SQL + """ else 0 end) b3,
            sum(case when datediff(%(today)s, due_date) > 180 then """ + OUT_SQL + """ else 0 end) b4,
            sum(""" + OUT_SQL + """) total, count(*) n
            from `tab""" + dt + """` where docstatus=1 and company=%(co)s and outstanding_amount != 0""", P)[0]
        return {"total": U.flt(r.total), "count": U.cint(r.n), "overdue": U.flt(r.b1) + U.flt(r.b2) + U.flt(r.b3) + U.flt(r.b4),
                "ageing": [{"label": "Not due", "value": U.flt(r.b0)}, {"label": "1–30 days", "value": U.flt(r.b1)}, {"label": "31–90 days", "value": U.flt(r.b2)},
                           {"label": "91–180 days", "value": U.flt(r.b3)}, {"label": "Over 180 days", "value": U.flt(r.b4)}]}

    def s_receivables():
        a = ageing("Sales Invoice")
        top = sql("""select customer k, max(customer_name) label, sum(""" + OUT_SQL + """) v, min(due_date) oldest from `tabSales Invoice`
            where docstatus=1 and company=%(co)s and outstanding_amount > 0 and due_date < %(today)s group by customer order by v desc limit 8""", P)
        a["state"] = "complete"
        a["top"] = [{"key": r.k, "label": r.label or r.k, "value": U.flt(r.v), "days": U.date_diff(T, r.oldest)} for r in top]
        return a

    def s_payables():
        a = ageing("Purchase Invoice")
        top = sql("""select supplier k, max(supplier_name) label, sum(""" + OUT_SQL + """) v from `tabPurchase Invoice`
            where docstatus=1 and company=%(co)s and outstanding_amount > 0 group by supplier order by v desc limit 8""", P)
        a["state"] = "complete"
        a["top"] = [{"key": r.k, "label": r.label or r.k, "value": U.flt(r.v)} for r in top]
        return a

    def s_purchasing():
        po = sql("select count(*) n, sum(base_net_total) v from `tabPurchase Order` where docstatus=1 and company=%(co)s and transaction_date between %(f)s and %(t)s", P)[0]
        op = sql("""select sum(poi.base_net_amount * (poi.qty - poi.received_qty) / poi.qty) v,
            sum(case when poi.schedule_date < %(today)s then poi.base_net_amount * (poi.qty - poi.received_qty) / poi.qty else 0 end) late
            from `tabPurchase Order Item` poi join `tabPurchase Order` po on po.name = poi.parent
            where po.docstatus=1 and po.company=%(co)s and po.status not in ('Closed', 'Completed') and poi.qty > poi.received_qty and poi.qty > 0""", P)[0]
        pi = one("select sum(base_net_total) v from `tabPurchase Invoice` where docstatus=1 and company=%(co)s and posting_date between %(f)s and %(t)s", P)
        mr = one("select count(*) v from `tabMaterial Request` where docstatus=1 and company=%(co)s and status in ('Pending', 'Partially Ordered')", P)
        return {"state": "complete", "orders": U.cint(po.n), "orders_value": U.flt(po.v), "open_value": U.flt(op.v), "late_value": U.flt(op.late), "invoiced": pi, "open_requests": U.cint(mr)}

    def s_stock():
        wh = sql("""select w.name k, w.warehouse_name label, sum(b.stock_value) v, count(distinct case when b.actual_qty > 0 then b.item_code end) items
            from `tabBin` b join `tabWarehouse` w on w.name = b.warehouse where w.company=%(co)s group by w.name having abs(v) >= 1 order by v desc""", P)
        neg = one("select count(*) v from `tabBin` b join `tabWarehouse` w on w.name = b.warehouse where w.company=%(co)s and b.actual_qty < 0", P)
        return {"state": "complete", "value": sum([U.flt(r.v) for r in wh]), "warehouses": len(wh), "negative": U.cint(neg),
                "items": sum([U.cint(r.items) for r in wh]), "top": [{"label": r.label or r.k, "value": U.flt(r.v), "items": U.cint(r.items)} for r in wh[:6]]}

    def s_manufacturing():
        rows = sql("select status k, count(*) n, sum(qty) q, sum(produced_qty) pq from `tabWork Order` where docstatus < 2 and company=%(co)s and creation between %(f)s and %(t)s + interval 1 day group by status", P)
        open_late = one("""select count(*) v from `tabWork Order` where docstatus=1 and company=%(co)s and status in ('Not Started', 'In Process')
            and ifnull(expected_delivery_date, planned_end_date) < %(today)s""", P)
        return {"state": "complete", "statuses": [{"label": r.k or "Draft", "value": U.cint(r.n)} for r in rows], "orders": sum([U.cint(r.n) for r in rows]),
                "qty": sum([U.flt(r.q) for r in rows]), "produced": sum([U.flt(r.pq) for r in rows]), "late": U.cint(open_late)}

    def s_deliveries():
        rows = sql("select status k, count(*) n from `tabDelivery Trip` where docstatus < 2 and company=%(co)s and departure_time between %(f)s and %(t)s + interval 1 day group by status", P)
        dn = sql("select count(*) n, sum(base_net_total) v from `tabDelivery Note` where docstatus=1 and company=%(co)s and is_return=0 and posting_date between %(f)s and %(t)s", P)[0]
        return {"state": "complete", "trips": [{"label": r.k, "value": U.cint(r.n)} for r in rows], "trip_count": sum([U.cint(r.n) for r in rows]),
                "notes": U.cint(dn.n), "delivered": U.flt(dn.v)}

    def s_people():
        act = one("select count(*) v from `tabEmployee` where status='Active' and company=%(co)s", P)
        jn = one("select count(*) v from `tabEmployee` where company=%(co)s and date_of_joining between %(f)s and %(t)s", P)
        lv = one("select count(*) v from `tabEmployee` where company=%(co)s and relieving_date between %(f)s and %(t)s", P)
        pay = one("select sum(base_net_pay) v from `tabSalary Slip` where docstatus=1 and company=%(co)s and posting_date between %(f)s and %(t)s", P)
        la = one("select count(*) v from `tabLeave Application` where docstatus < 2 and company=%(co)s and status='Open'", P)
        exp = one("select sum(total_claimed_amount) v from `tabExpense Claim` where docstatus < 2 and company=%(co)s and posting_date between %(f)s and %(t)s", P)
        dep = sql("select ifnull(department, 'Not set') k, count(*) v from `tabEmployee` where status='Active' and company=%(co)s group by k order by v desc limit 8", P)
        return {"state": "complete", "active": U.cint(act), "joined": U.cint(jn), "left": U.cint(lv), "payroll": pay, "open_leave": U.cint(la), "expenses": exp,
                "departments": [{"label": r.k, "value": U.cint(r.v)} for r in dep]}

    def s_projects():
        pr = sql("select status k, count(*) v from `tabProject` where company=%(co)s group by status", P)
        late = one("select count(*) v from `tabTask` where company=%(co)s and status not in ('Completed', 'Cancelled', 'Template') and exp_end_date < %(today)s", P)
        return {"state": "complete", "statuses": [{"label": r.k, "value": U.cint(r.v)} for r in pr], "open": sum([U.cint(r.v) for r in pr if r.k == "Open"]), "late_tasks": U.cint(late)}

    def s_compliance():
        regs = sql("""select name, company_name, cr_expiry, national_address_expiry, misa_expiry from `tabDM Companies Management`
            where ifnull(cr_cancelled, 0) = 0 and name in %(n)s""", {"n": spec["registrations"] or ["-"]})
        items = []
        for r in regs:
            for k in [["cr_expiry", "Commercial registration"], ["national_address_expiry", "National address"], ["misa_expiry", "MISA licence"]]:
                d = r.get(k[0])
                if d:
                    items.append({"name": r.name, "kind": k[1], "date": str(d), "days": U.date_diff(str(d), T)})
        fac = sql("select count(*) v from `tabDM Facilities Management` where company=%(co)s and facility_contract_status='Active'", P)
        items = sorted(items, key=lambda x: x["days"])
        return {"state": "complete", "items": items, "expired": len([i for i in items if i["days"] < 0]), "within_90": len([i for i in items if 0 <= i["days"] <= 90]),
                "facilities": U.cint(fac[0].v) if fac else 0}

    def s_signals():
        rows = sql("""select name, kind, title, score, rule from `tabCEO Signal` where company=%(co)s and status in ('Open', 'Seen') order by score desc limit 8""", P)
        return {"state": "complete", "items": [{"name": r.name, "kind": r.kind, "title": r.title, "score": U.flt(r.score)} for r in rows]}

    for spec2 in [["company_info", s_company], ["sales", s_sales], ["pipeline", s_pipeline], ["cash", s_cash], ["receivables", s_receivables], ["payables", s_payables],
                  ["purchasing", s_purchasing], ["stock", s_stock], ["manufacturing", s_manufacturing], ["deliveries", s_deliveries], ["people", s_people],
                  ["projects", s_projects], ["compliance", s_compliance], ["signals", s_signals]]:
        section(OUT, spec2[0], spec2[1])
    frappe.response["message"] = OUT
