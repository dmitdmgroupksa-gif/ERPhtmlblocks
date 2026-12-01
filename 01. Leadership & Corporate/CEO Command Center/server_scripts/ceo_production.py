# Server Script · type API · method: ceo_production        (CEO Command Centre v2 · "Production" tab)
# Monthly production report: a reporting month against a comparison month. Read-only. Filters: company (toolbar),
# location (Work Order finished-goods warehouse) and item group (of the finished item).
#   Target    : Manufacturing Production Target (submitted, target_date in the month) when the month has any;
#               otherwise the quantity of the Work Orders planned to start in the month (target_source says which).
#   Actual    : finished items of submitted Manufacture Stock Entries posted in the month (stock qty).
#   Achievement: average over items with a target of min(actual / target, 100%), so different units are never added.
#   Completed : Work Orders completed (actual_end_date) in the month.
#   Pending   : Work Orders planned in the month that are still Not Started / In Process.
#   Overdue   : pending ones whose due date (expected delivery, else planned end, else planned start) has passed.
#   Rejections: process loss recorded on Work Orders completed in the month.
#   Scrap     : scrap lines of Manufacture Stock Entries posted in the month (qty and value).
#   Shortages : open Work Orders where a material still to transfer is more than the stock in its source warehouse (now).
#   Downtime  : Downtime Entry hours in the month; None while ERP has no Downtime Entry at all.
#   Overdue list: every open Work Order past its due date (any month), with responsible person (assigned user, else creator),
#               issue, and the "Assigned to" / "Justification requested from" comments the block leaves on it.
# Sandbox rules (live Server Script): no tuple unpacking, no augmented assignment, no names or keys starting with "_".

CFG = {"roles": ["CEO", "Finance Manager", "System Manager"], "users": ["info@dmgroupksa.com"], "overdue_limit": 300, "items_limit": 300}
U = frappe.utils
user = frappe.session.user
roles = [r.role for r in frappe.get_all("Has Role", filters={"parent": user, "parenttype": "User"}, fields=["role"])]
if user == "Guest" or (user not in CFG["users"] and len([r for r in roles if r in CFG["roles"]]) == 0):
    frappe.throw("The production report is restricted to the CEO's team.", title="Not Permitted")
fd = frappe.form_dict
today = U.getdate(U.nowdate())
now = U.now_datetime()


def month_arg(v, fallback):
    v = (v or "").strip()
    if len(v) != 7 or v[4] != "-" or not (v[:4] + v[5:]).isdigit():
        return fallback
    return U.getdate(v + "-01")


rep_from = month_arg(fd.get("month"), U.get_first_day(today))
cmp_from = month_arg(fd.get("compare"), U.get_first_day(U.add_months(rep_from, -1)))
company = fd.get("company") or ""
location = fd.get("location") or ""
group = fd.get("item_group") or ""
if company and not frappe.db.exists("Company", company):
    frappe.throw("Company is not accessible.")

P = {"co": company, "loc": location, "grp": group, "now": now, "today": str(today)}
WOF = " and wo.docstatus = 1 and wo.status != 'Cancelled'"
if company:
    WOF = WOF + " and wo.company = %(co)s"
if location:
    WOF = WOF + " and wo.fg_warehouse = %(loc)s"
if group:
    WOF = WOF + " and it.item_group = %(grp)s"
WOJ = " from `tabWork Order` wo left join `tabItem` it on it.name = wo.production_item "
SEJ = """ from `tabStock Entry` se join `tabStock Entry Detail` sed on sed.parent = se.name
    left join `tabWork Order` wo on wo.name = se.work_order left join `tabItem` it on it.name = coalesce(wo.production_item, sed.item_code) """
SEF = " and se.docstatus = 1 and se.purpose = 'Manufacture'"
if company:
    SEF = SEF + " and se.company = %(co)s"
if location:
    SEF = SEF + " and wo.fg_warehouse = %(loc)s"
if group:
    SEF = SEF + " and it.item_group = %(grp)s"
DUE = "coalesce(wo.expected_delivery_date, wo.planned_end_date, wo.planned_start_date)"


def sql(q, p=None):
    return frappe.db.sql(q, p or P, as_dict=True)


def flt(v):
    return U.flt(v)


def params(mf, mt):
    p = dict(P)
    p["f"] = str(mf)
    p["t"] = str(mt)
    p["tn"] = str(U.add_days(mt, 1))
    return p


HAS_DOWNTIME = (frappe.db.count("Downtime Entry") or 0) > 0


def month_stats(mf):
    mt = U.get_last_day(mf)
    p = params(mf, mt)
    # targets: Manufacturing Production Target for the month, else planned Work Orders
    tf = " and t.docstatus = 1 and t.target_date between %(f)s and %(t)s"
    if company:
        tf = tf + " and t.company = %(co)s"
    if location:
        tf = tf + " and exists (select 1 from `tabManufacturing Factory Warehouse` w where w.parent = t.factory and w.warehouse = %(loc)s)"
    if group:
        tf = tf + " and it.item_group = %(grp)s"
    rows = sql("select t.item_code as item, sum(t.target_qty) as qty from `tabManufacturing Production Target` t left join `tabItem` it on it.name = t.item_code where 1=1" + tf + " group by t.item_code", p)
    source = "production_target"
    if not rows:
        source = "work_orders"
        rows = sql("select wo.production_item as item, sum(wo.qty) as qty" + WOJ + "where wo.planned_start_date >= %(f)s and wo.planned_start_date < %(tn)s" + WOF + " group by wo.production_item", p)
    target = {}
    for r in rows:
        target[r.item] = flt(r.qty)
    actual = {}
    for r in sql("select sed.item_code as item, sum(sed.transfer_qty) as qty" + SEJ + "where sed.is_finished_item = 1 and se.posting_date between %(f)s and %(t)s" + SEF + " group by sed.item_code", p):
        actual[r.item] = flt(r.qty)
    rates = []
    for k in target:
        if target[k] > 0:
            rates.append(min(1.0, actual.get(k, 0) / target[k]))
    achievement = round(100.0 * sum(rates) / len(rates), 1) if rates else None
    cut = min(now, U.get_datetime(p["tn"]))
    p["cut"] = cut
    one = lambda q: sql(q, p)[0]
    completed = one("select count(*) as n" + WOJ + "where wo.status = 'Completed' and wo.actual_end_date >= %(f)s and wo.actual_end_date < %(tn)s" + WOF).n
    pend = one("select count(*) as n, sum(case when " + DUE + " < %(cut)s then 1 else 0 end) as late" + WOJ
               + "where wo.status in ('Not Started', 'In Process') and wo.planned_start_date >= %(f)s and wo.planned_start_date < %(tn)s" + WOF)
    loss = one("select count(*) as n, sum(wo.process_loss_qty) as qty" + WOJ + "where wo.status = 'Completed' and wo.process_loss_qty > 0 and wo.actual_end_date >= %(f)s and wo.actual_end_date < %(tn)s" + WOF)
    scrap = one("select count(distinct se.name) as n, sum(sed.transfer_qty) as qty, sum(sed.basic_amount) as value" + SEJ + "where sed.is_scrap_item = 1 and se.posting_date between %(f)s and %(t)s" + SEF)
    downtime = None
    if HAS_DOWNTIME:
        downtime = round(flt(one("select sum(downtime) as m from `tabDowntime Entry` where from_time >= %(f)s and from_time < %(tn)s").m) / 60.0, 1)
    return {"month": str(mf)[:7], "from": str(mf), "to": str(mt), "target_source": source, "target": target, "actual": actual, "achievement": achievement,
            "completed": int(completed or 0), "pending": int(pend.n or 0), "overdue": int(pend.late or 0),
            "rejections": {"orders": int(loss.n or 0), "qty": flt(loss.qty)}, "scrap": {"entries": int(scrap.n or 0), "qty": flt(scrap.qty), "value": flt(scrap.value)},
            "downtime_hours": downtime}


rep = month_stats(rep_from)
cmp = month_stats(cmp_from)

# material shortages on open Work Orders (current stock)
short = {}
for r in sql("""select woi.parent as wo, woi.item_code as item, woi.required_qty as req, woi.transferred_qty as tr, woi.consumed_qty as used, coalesce(b.actual_qty, 0) as avail
        from `tabWork Order Item` woi join `tabWork Order` wo on wo.name = woi.parent left join `tabItem` it on it.name = wo.production_item
        left join `tabBin` b on b.item_code = woi.item_code and b.warehouse = woi.source_warehouse
        where wo.status in ('Not Started', 'In Process') and woi.source_warehouse is not null and woi.source_warehouse != ''""" + WOF):
    left = flt(r.req) - max(flt(r.tr), flt(r.used))
    if left > 0.000001 and left > flt(r.avail) + 0.000001:
        if r.wo not in short:
            short[r.wo] = []
        short[r.wo].append(r.item)


def shortages_in(mf):
    p = params(mf, U.get_last_day(mf))
    names = [r.name for r in sql("select wo.name" + WOJ + "where wo.status in ('Not Started', 'In Process') and wo.planned_start_date >= %(f)s and wo.planned_start_date < %(tn)s" + WOF, p)]
    return len([n for n in names if n in short])


rep["shortages"] = shortages_in(rep_from)
cmp["shortages"] = shortages_in(cmp_from)

# target vs actual by item (reporting month), with the comparison month's achievement
keys = list(set(list(rep["target"].keys()) + list(rep["actual"].keys())))
info = {}
if keys:
    for r in sql("select name, item_name, stock_uom from `tabItem` where name in %(k)s", {"k": keys}):
        info[r.name] = r
items = []
for k in keys:
    tq = rep["target"].get(k, 0)
    aq = rep["actual"].get(k, 0)
    ct = cmp["target"].get(k, 0)
    row = info.get(k) or {}
    items.append({"item": k, "item_name": row.get("item_name") or k, "uom": row.get("stock_uom") or "", "target": tq, "actual": aq, "variance": aq - tq,
                  "pct": round(100.0 * aq / tq, 1) if tq > 0 else None, "cmp_pct": round(100.0 * cmp["actual"].get(k, 0) / ct, 1) if ct > 0 else None})
items.sort(key=lambda x: (-x["target"], -x["actual"]))
items_total = len(items)
items = items[:CFG["items_limit"]]
for m in [rep, cmp]:
    m.pop("target")
    m.pop("actual")

# overdue work orders now (any month)
od = sql("select wo.name as wo, wo.production_item as item, wo.item_name, wo.qty, wo.produced_qty, wo.stock_uom as uom, wo.status, wo.fg_warehouse as location, wo.owner,"
         + " wo.`_assign` as assigned_json, " + DUE + " as due, wo.planned_start_date as start" + WOJ
         + "where wo.status in ('Not Started', 'In Process') and " + DUE + " < %(now)s" + WOF + " order by " + DUE + " asc limit " + str(CFG["overdue_limit"] + 1))
od_more = len(od) > CFG["overdue_limit"]
od = od[:CFG["overdue_limit"]]
people = set()
for r in od:
    who = r.owner
    try:
        a = json.loads(r.assigned_json or "[]")
        if a:
            who = a[0]
    except Exception:
        pass
    r["responsible"] = who
    people.add(who)
names = {}
if people:
    for u in sql("select name, full_name from `tabUser` where name in %(u)s", {"u": list(people)}):
        names[u.name] = u.full_name or u.name
    for e in sql("select user_id, employee_name from `tabEmployee` where status = 'Active' and user_id in %(u)s", {"u": list(people)}):
        names[e.user_id] = e.employee_name or names.get(e.user_id)


def unescape(s):
    for pair in [["&lt;", "<"], ["&gt;", ">"], ["&quot;", '"'], ["&#39;", "'"], ["&#x27;", "'"], ["&nbsp;", " "], ["&amp;", "&"]]:
        s = s.replace(pair[0], pair[1])
    return s


sent = {}
if od:
    for c in sql("""select reference_name, content, creation, owner from `tabComment` where reference_doctype = 'Work Order' and comment_type = 'Comment'
            and reference_name in %(n)s and (content like %(a)s or content like %(j)s) order by creation""", {"n": [r.wo for r in od], "a": "%Assigned to %", "j": "%Justification requested from %"}):
        text = unescape(U.strip_html(c.content or "")).strip()
        end = text.find(" in Durar Messenger")
        kind = "assign"
        at = text.find("Assigned to ")
        size = 12
        if at < 0:
            kind = "justify"
            at = text.find("Justification requested from ")
            size = 29
        if at < 0 or end < 0 or end < at:
            continue
        who = text[at + size:end]
        cut = who.rfind(" (")
        rest = text[end + 19:]
        item = {"type": kind, "to": who[:cut] if cut > 0 else who, "user": who[cut + 2:-1] if cut > 0 and who.endswith(")") else "", "on": str(c.creation)[:16],
                "by": c.owner, "note": rest[2:].strip()[:500] if rest.startswith(": ") else ""}
        if c.reference_name not in sent:
            sent[c.reference_name] = []
        sent[c.reference_name].append(item)

overdue = []
for r in od:
    s = short.get(r.wo) or []
    issue = "Material shortage" if s else ("Not started" if r.status == "Not Started" else "Partly produced")
    overdue.append({"wo": r.wo, "item": r.item, "item_name": r.item_name or r.item, "qty": flt(r.qty), "produced": flt(r.produced_qty), "pending": max(0, flt(r.qty) - flt(r.produced_qty)),
                    "uom": r.uom or "", "status": r.status, "location": r.location or "", "due": str(r.due)[:10] if r.due else "", "start": str(r.start)[:10] if r.start else "",
                    "days_late": U.date_diff(today, U.getdate(r.due)) if r.due else None, "responsible": r.responsible, "responsible_name": names.get(r.responsible) or r.responsible,
                    "issue": issue, "short_items": s[:5], "assignments": sent.get(r.wo) or []})

since = str(U.add_months(today, -24))
locs = [r.l for r in sql("select distinct wo.fg_warehouse as l" + WOJ + "where wo.docstatus = 1 and wo.creation >= %(s)s and wo.fg_warehouse is not null" + (" and wo.company = %(co)s" if company else "") + " order by l", {"s": since, "co": company})]
grps = [r.g for r in sql("select distinct it.item_group as g" + WOJ + "where wo.docstatus = 1 and wo.creation >= %(s)s and it.item_group is not null" + (" and wo.company = %(co)s" if company else "") + " order by g", {"s": since, "co": company})]

frappe.response["message"] = {"asof": str(today), "company": company, "location": location, "item_group": group, "report": rep, "compare": cmp,
                              "items": items, "items_total": items_total, "overdue": overdue, "overdue_more": od_more,
                              "downtime_recorded": HAS_DOWNTIME, "locations": locs, "item_groups": grps}
