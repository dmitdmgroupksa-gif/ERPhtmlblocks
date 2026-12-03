# Server Script · type API · method: my_sales_dashboard_data            (My Sales Dashboard, replaces "Sales Person Dashboard")
#
# Who sees what (decided on the server from the logged-in user; nothing the page sends can widen it):
#   own  : a salesperson sees only the Sales Person(s) linked to them (Sales Person > Employee > User ID).
#   team : a user with a MANAGER_ROLES role sees the salespeople whose Employee is in their own department(s), plus any
#          departments granted in CFG["extra_departments"].
#   all  : a user with an ALL_ROLES role (or listed in CFG["full_access_users"]) sees every salesperson.
#   A user with none of these gets "not linked" and no data.
#   The optional sales_person argument can only narrow the scope, never widen it.
#   A salesperson (own scope) gets quotations, sales orders and sales vs target ONLY: invoices, outstanding, overdue,
#   collections and draft invoices are never queried or returned for them. Team / all scopes get everything.
#
# Attribution and values (same rule as the CEO Command Centre sales tabs):
#   Sales Order / Sales Invoice: standard Sales Team rows x allocated_percentage, base_net_total (company currency, before VAT).
#   Quotation: Quotation.sales_person (custom link) in scope, OR created (owner) by a user in scope, base_net_total.
#   Follow-ups & tasks (snapshot, not period), for the users / employees behind the salespeople in scope:
#     Lead Allocation (assigned_user, not Converted / Closed / Unassigned), DMS Project (sales_person = Employee, not Won /
#     Lost, with a next follow-up date) and open ToDo tasks (allocated_to). Each source is read on its own: one that is
#     missing or unreadable is reported in meta.followup_errors and never stops the rest.
#   Invoiced = submitted Sales Invoices by posting date, returns net. Booked = submitted Sales Orders by transaction date.
#   Outstanding / overdue = submitted invoices with outstanding_amount > 0 today (overdue: due_date before today), x share.
#   Collected = submitted Payment Entries posted in the period, allocated to the salesperson's invoices, x share
#   (invoices settled by Journal Entry are not counted).
#   Open orders = submitted, not Closed / Completed, less than 100% delivered (snapshot, not period).
#   Target = Sales Person > Targets (Target Detail): yearly amount per brand and fiscal year, spread over the months by the
#   row's Monthly Distribution (percentage per month), or evenly (1/12) when it has none. The period target is the sum of
#   every calendar month the period touches, full-month amounts (not prorated). Not company-specific. Achieved = Booked.
# Read-only. No document numbers outside the scope are ever returned.

CFG = {
    "all_roles": ["CEO", "Executive Manager", "Sales Master Manager", "Finance Manager"],
    "manager_roles": ["Sales Manager", "Section Manager"],
    "full_access_users": [],
    "extra_departments": {},      # {"user@dmgroupksa.com": ["BMD - BUILDING - DMG", ...]}
    "row_limit": 500,
}

U = frappe.utils
user = frappe.session.user
if user == "Guest":
    frappe.throw("Not permitted.", title="Not Permitted")
fd = frappe.form_dict
roles = [r.role for r in frappe.get_all("Has Role", filters={"parent": user, "parenttype": "User"}, fields=["role"])]
today = U.getdate(U.nowdate())
today_s = str(today)

# ---------------- period
try:
    p_from = U.getdate(fd.get("from_date")) if fd.get("from_date") else U.get_first_day(today)
    p_to = U.getdate(fd.get("to_date")) if fd.get("to_date") else today
except Exception:
    frappe.throw("Invalid date.")
if p_from > p_to:
    frappe.throw("Invalid date range.")
f_s = str(p_from)
t_s = str(p_to)
trend_from = str(U.get_first_day(U.add_months(p_to, -11)))
q_from = min(f_s, trend_from)

company = fd.get("company") or ""
companies = [c.name for c in frappe.get_all("Company", fields=["name"], order_by="name asc")]
if company and company not in companies:
    frappe.throw("Company not found.")

# ---------------- scope
sp_all = frappe.get_all("Sales Person", filters={"is_group": 0}, fields=["name", "employee", "enabled"], order_by="name asc", limit_page_length=0)
emp_ids = [s.employee for s in sp_all if s.employee]
emp_rows = frappe.get_all("Employee", filters={"name": ["in", emp_ids or ["-"]]}, fields=["name", "employee_name", "department", "user_id"], limit_page_length=0)
EMP = {}
for e in emp_rows:
    EMP[e.name] = e
my_emps = frappe.get_all("Employee", filters={"user_id": user}, fields=["name", "employee_name", "department"], limit_page_length=0)
my_emp_ids = [e.name for e in my_emps]
own_sp = [s.name for s in sp_all if s.employee and s.employee in my_emp_ids]

is_all = user in CFG["full_access_users"] or len([r for r in roles if r in CFG["all_roles"]]) > 0
is_mgr = len([r for r in roles if r in CFG["manager_roles"]]) > 0
my_depts = [e.department for e in my_emps if e.department] + (CFG["extra_departments"].get(user) or [])

if is_all:
    scope = "all"
    allowed = [s.name for s in sp_all]
elif is_mgr and my_depts:
    scope = "team"
    allowed = [s.name for s in sp_all if s.name in own_sp or (s.employee and EMP.get(s.employee) and EMP[s.employee].department in my_depts)]
elif own_sp:
    scope = "own"
    allowed = own_sp
else:
    frappe.throw("Your user is not linked to a Sales Person. HR or IT must set Employee > User ID and Sales Person > Employee.", title="Not linked")

pick = fd.get("sales_person") or ""
if pick and pick not in allowed:
    frappe.throw("That salesperson is outside your access.", title="Not Permitted")
sp_scope = [pick] if pick else allowed
# "all" without a narrowing pick needs no salesperson condition (every document has a Sales Team / sales_person);
# a list is still used so the rule is the same everywhere.
SP = tuple(sp_scope or ["-"])
V = {"f": f_s, "t": t_s, "qf": q_from, "sp": SP, "co": company, "today": today_s}
CO_SI = " and si.company = %(co)s" if company else ""
CO_SO = " and so.company = %(co)s" if company else ""
CO_Q = " and q.company = %(co)s" if company else ""
# users and employees behind the salespeople in scope (quotations they created, their follow-ups and tasks)
SP_EMP = {}
for s_ in sp_all:
    if s_.name in sp_scope and s_.employee:
        SP_EMP[s_.employee] = s_.name
SP_USER = {}
for e_ in SP_EMP:
    if EMP.get(e_) and EMP[e_].user_id:
        SP_USER[EMP[e_].user_id] = SP_EMP[e_]
if scope == "own" and user not in SP_USER and own_sp:
    SP_USER[user] = own_sp[0]
V["users"] = tuple(list(SP_USER.keys()) or ["-"])
LIM = CFG["row_limit"]


def flt(v):
    return U.flt(v)


def ds(v):
    return str(v) if v else ""


def sp_info(name):
    s = [x for x in sp_all if x.name == name]
    e = EMP.get(s[0].employee) if s and s[0].employee else None
    return {"sales_person": name, "employee_name": e.employee_name if e else "", "department": e.department if e else ""}


# ---------------- invoices (period + 12-month trend)
FIN = scope != "own"   # invoices / receivables / collections are for managers only
inv = [] if not FIN else frappe.db.sql("""select si.name, si.posting_date, si.customer, si.customer_name, si.company, si.is_return, si.status,
        si.due_date, si.base_net_total * st.allocated_percentage / 100 as val, st.sales_person as sp
    from `tabSales Invoice` si join `tabSales Team` st on st.parent = si.name and st.parenttype = 'Sales Invoice'
    where si.docstatus = 1 and si.posting_date between %(qf)s and %(t)s and st.sales_person in %(sp)s""" + CO_SI
    + " order by si.posting_date desc, si.name desc", V, as_dict=True)
orders = frappe.db.sql("""select so.name, so.transaction_date, so.customer, so.customer_name, so.company, so.status, so.delivery_date,
        so.per_delivered, so.per_billed, so.base_net_total * st.allocated_percentage / 100 as val, st.sales_person as sp
    from `tabSales Order` so join `tabSales Team` st on st.parent = so.name and st.parenttype = 'Sales Order'
    where so.docstatus = 1 and so.transaction_date between %(qf)s and %(t)s and st.sales_person in %(sp)s""" + CO_SO
    + " order by so.transaction_date desc, so.name desc", V, as_dict=True)
quotes = frappe.db.sql("""select q.name, q.transaction_date, q.party_name, q.customer_name, q.company, q.status, q.workflow_state,
        q.valid_till, q.base_net_total as val, q.sales_person as sp, q.docstatus, q.owner
    from `tabQuotation` q where q.docstatus < 2 and q.transaction_date between %(f)s and %(t)s
      and (q.sales_person in %(sp)s or q.owner in %(users)s)""" + CO_Q
    + " order by q.transaction_date desc, q.name desc", V, as_dict=True)
outst = [] if not FIN else frappe.db.sql("""select si.name, si.posting_date, si.due_date, si.customer, si.customer_name, si.company, si.status,
        si.outstanding_amount * st.allocated_percentage / 100 as val, st.sales_person as sp
    from `tabSales Invoice` si join `tabSales Team` st on st.parent = si.name and st.parenttype = 'Sales Invoice'
    where si.docstatus = 1 and si.outstanding_amount > 0 and st.sales_person in %(sp)s""" + CO_SI
    + " order by si.due_date asc, si.name asc", V, as_dict=True)
open_so = frappe.db.sql("""select so.name, so.transaction_date, so.customer, so.customer_name, so.company, so.status, so.delivery_date,
        so.per_delivered, so.per_billed, so.base_net_total * st.allocated_percentage / 100 as val, st.sales_person as sp
    from `tabSales Order` so join `tabSales Team` st on st.parent = so.name and st.parenttype = 'Sales Order'
    where so.docstatus = 1 and so.status not in ('Closed', 'Completed') and so.per_delivered < 100 and st.sales_person in %(sp)s""" + CO_SO
    + " order by so.delivery_date asc, so.name asc", V, as_dict=True)
coll = [] if not FIN else frappe.db.sql("""select pe.name, pe.posting_date, si.name as invoice, si.customer_name, si.company,
        per.allocated_amount * st.allocated_percentage / 100 as val, st.sales_person as sp
    from `tabPayment Entry Reference` per join `tabPayment Entry` pe on pe.name = per.parent
    join `tabSales Invoice` si on si.name = per.reference_name
    join `tabSales Team` st on st.parent = si.name and st.parenttype = 'Sales Invoice'
    where per.reference_doctype = 'Sales Invoice' and pe.docstatus = 1 and pe.posting_date between %(f)s and %(t)s
      and st.sales_person in %(sp)s""" + CO_SI, V, as_dict=True)
drafts = [] if not FIN else frappe.db.sql("""select count(distinct si.name) as n from `tabSales Invoice` si
    join `tabSales Team` st on st.parent = si.name and st.parenttype = 'Sales Invoice'
    where si.docstatus = 0 and st.sales_person in %(sp)s""" + CO_SI, V, as_dict=True)

inv_p = [r for r in inv if ds(r.posting_date) >= f_s]
so_p = [r for r in orders if ds(r.transaction_date) >= f_s]
WON = ["Accepted By Customer"]
WON_STATUS = ["Ordered", "Partially Ordered"]


def qwon(r):
    return r.workflow_state in WON or r.status in WON_STATUS


def qopen(r):
    return (not qwon(r)) and r.status in ["Draft", "Open"] and r.workflow_state not in ["Lost", "Rejected By Customer", "Closed", "cancelled"]


overdue = [r for r in outst if r.due_date and ds(r.due_date) < today_s]


# ---------------- targets (Sales Person > Targets, yearly per brand, spread by Monthly Distribution)
def month_keys(a, b):
    out = []
    y = U.cint(a[:4])
    m = U.cint(a[5:7])
    while y * 100 + m <= U.cint(b[:4]) * 100 + U.cint(b[5:7]):
        out.append(str(y) + "-" + ("%02d" % m))
        m = m + 1
        if m > 12:
            m = 1
            y = y + 1
    return out


MONTH_NO = {"January": 1, "February": 2, "March": 3, "April": 4, "May": 5, "June": 6, "July": 7, "August": 8,
            "September": 9, "October": 10, "November": 11, "December": 12}
p_months = month_keys(f_s, t_s)
t_months = month_keys(trend_from, t_s)
TGT = {}           # "YYYY-MM" -> amount (all salespeople in scope)
TGT_SP = {}        # sales_person -> amount for the period months
target_set = False
try:
    trows = frappe.db.sql("""select td.parent as sp, td.target_amount as amt, td.distribution_id as dist, fy.year_start_date as ys, fy.year_end_date as ye
        from `tabTarget Detail` td join `tabFiscal Year` fy on fy.name = td.fiscal_year
        where td.parenttype = 'Sales Person' and td.parentfield = 'targets' and td.parent in %(sp)s
          and ifnull(td.target_amount, 0) > 0 and fy.year_end_date >= %(qf)s and fy.year_start_date <= %(t)s""",
        {"sp": SP, "qf": min(q_from, trend_from), "t": t_s}, as_dict=True)
    dists = list(set([r.dist for r in trows if r.dist]))
    DIST = {}
    if dists:
        for d_ in frappe.db.sql("""select parent, month, percentage_allocation as pct from `tabMonthly Distribution Percentage`
                where parent in %(d)s""", {"d": tuple(dists)}, as_dict=True):
            DIST.setdefault(d_.parent, {})[MONTH_NO.get(d_.month, 0)] = flt(d_.pct)
    for r in trows:
        months_fy = month_keys(ds(r.ys), ds(r.ye))
        pct = DIST.get(r.dist) if r.dist else None
        if pct and sum(pct.values()) <= 0:
            pct = None
        for mk in months_fy:
            share = (pct.get(U.cint(mk[5:7]), 0.0) / 100.0) if pct else (1.0 / len(months_fy))
            amt = flt(r.amt) * share
            TGT[mk] = TGT.get(mk, 0.0) + amt
            if mk in p_months:
                TGT_SP[r.sp] = TGT_SP.get(r.sp, 0.0) + amt
        target_set = True
except Exception:
    target_set = False
p_target = sum([TGT.get(mk, 0.0) for mk in p_months])
booked_p = sum([flt(r.val) for r in so_p])
target = {
    "set": target_set and p_target > 0,
    "amount": p_target,
    "achieved": booked_p,
    "achievement": (booked_p / p_target * 100.0) if p_target > 0 else None,
    "remaining": max(p_target - booked_p, 0.0),
    "months": p_months,
    "basis": "Target: Sales Person > Targets (yearly, per brand) spread by month with each row's Monthly Distribution (evenly if none), for every calendar month the period touches, not prorated. Achieved: Sales Orders booked in the period (your share, before VAT), all companies.",
}
kpi = {
    "booked": booked_p,
    "target": p_target,
    "orders": len(set([r.name for r in so_p])),
    "quotations": len(quotes),
    "quoted": sum([flt(r.val) for r in quotes]),
    "quotations_won": len([r for r in quotes if qwon(r)]),
    "quotations_open": len([r for r in quotes if qopen(r)]),
    "open_orders": len(set([r.name for r in open_so])),
    "open_value": sum([flt(r.val) * (100 - flt(r.per_delivered)) / 100 for r in open_so]),
    "on_hold": len(set([r.name for r in open_so if r.status == "On Hold"])),
}
if FIN:
    kpi["invoiced"] = sum([flt(r.val) for r in inv_p])
    kpi["invoices"] = len(set([r.name for r in inv_p if not r.is_return]))
    kpi["returns"] = sum([flt(r.val) for r in inv_p if r.is_return])
    kpi["collected"] = sum([flt(r.val) for r in coll])
    kpi["outstanding"] = sum([flt(r.val) for r in outst])
    kpi["outstanding_invoices"] = len(set([r.name for r in outst]))
    kpi["overdue"] = sum([flt(r.val) for r in overdue])
    kpi["overdue_invoices"] = len(set([r.name for r in overdue]))
    kpi["draft_invoices"] = (drafts[0].n if drafts else 0) or 0

# ---------------- breakdowns
qs = {}
for r in quotes:
    k = r.workflow_state or r.status or "Draft"
    cur = qs.get(k) or {"state": k, "count": 0, "value": 0.0}
    cur["count"] = cur["count"] + 1
    cur["value"] = cur["value"] + flt(r.val)
    qs[k] = cur
quote_states = sorted(qs.values(), key=lambda x: -x["count"])

months = []
m0 = U.getdate(trend_from)
i = 0
while i < 12:
    months.append(str(U.add_months(m0, i))[:7])
    i = i + 1
trend = []
for mk in months:
    tr_row = {"month": mk, "booked": sum([flt(r.val) for r in orders if ds(r.transaction_date)[:7] == mk]), "target": TGT.get(mk, 0.0)}
    if FIN:
        tr_row["invoiced"] = sum([flt(r.val) for r in inv if ds(r.posting_date)[:7] == mk])
    trend.append(tr_row)

team = []
if scope != "own":
    T = {}
    for sp in sp_scope:
        T[sp] = sp_info(sp)
        for k in ["invoiced", "booked", "quoted", "collected", "outstanding", "overdue"]:
            T[sp][k] = 0.0
        T[sp]["quotations"] = 0
        T[sp]["target"] = TGT_SP.get(sp, 0.0)
    for r in inv_p:
        if r.sp in T:
            T[r.sp]["invoiced"] = T[r.sp]["invoiced"] + flt(r.val)
    for r in so_p:
        if r.sp in T:
            T[r.sp]["booked"] = T[r.sp]["booked"] + flt(r.val)
    for r in quotes:
        if r.sp in T:
            T[r.sp]["quoted"] = T[r.sp]["quoted"] + flt(r.val)
            T[r.sp]["quotations"] = T[r.sp]["quotations"] + 1
    for r in coll:
        if r.sp in T:
            T[r.sp]["collected"] = T[r.sp]["collected"] + flt(r.val)
    for r in outst:
        if r.sp in T:
            T[r.sp]["outstanding"] = T[r.sp]["outstanding"] + flt(r.val)
            if r.due_date and ds(r.due_date) < today_s:
                T[r.sp]["overdue"] = T[r.sp]["overdue"] + flt(r.val)
    for k in T:
        T[k]["achievement"] = (T[k]["booked"] / T[k]["target"] * 100.0) if T[k]["target"] > 0 else None
    team = [T[k] for k in T if T[k]["invoiced"] or T[k]["booked"] or T[k]["quotations"] or T[k]["outstanding"] or T[k]["collected"] or T[k]["target"]]
    team = sorted(team, key=lambda x: -x["invoiced"])


# ---------------- follow-ups & tasks
FU = []
FU_ERR = []
FU_LIM = 300
CLOSED_LA = ["Converted", "Closed", "Unassigned"]
try:
    for a in frappe.get_all("Lead Allocation", filters={"assigned_user": ["in", list(V["users"])], "status": ["not in", CLOSED_LA]},
                            fields=["name", "lead", "customer_name", "contact_person", "priority", "status", "outcome", "next_follow_up", "last_contacted", "assigned_user"],
                            order_by="next_follow_up asc", limit_page_length=FU_LIM):
        FU.append({"src": "lead", "doctype": "Lead Allocation", "name": a.name, "title": a.customer_name or a.lead or a.name,
                   "detail": " · ".join([x for x in [a.contact_person, a.outcome] if x]), "priority": a.priority or "Medium",
                   "status": a.status or "", "due": ds(a.next_follow_up)[:10], "due_time": ds(a.next_follow_up)[11:16],
                   "sales_person": SP_USER.get(a.assigned_user, "")})
except Exception:
    FU_ERR.append("Lead Allocation")
try:
    if SP_EMP:
        for d_ in frappe.get_all("DMS Project", filters={"sales_person": ["in", list(SP_EMP.keys())], "follow_up_status": ["not in", ["Won", "Lost"]]},
                                 fields=["name", "project_code", "project_name", "follow_up_status", "next_follow_up_date", "sales_person"],
                                 order_by="next_follow_up_date asc", limit_page_length=FU_LIM):
            FU.append({"src": "dms", "doctype": "DMS Project", "name": d_.name, "title": d_.project_name or d_.project_code or d_.name,
                       "detail": d_.project_code or "", "priority": "Medium", "status": d_.follow_up_status or "Not Contacted",
                       "due": ds(d_.next_follow_up_date)[:10], "due_time": "", "sales_person": SP_EMP.get(d_.sales_person, "")})
except Exception:
    FU_ERR.append("DMS Project")
try:
    for t_ in frappe.get_all("ToDo", filters={"allocated_to": ["in", list(V["users"])], "status": "Open"},
                             fields=["name", "description", "priority", "date", "reference_type", "reference_name", "allocated_to", "assigned_by"],
                             order_by="date asc", limit_page_length=FU_LIM):
        FU.append({"src": "todo", "doctype": "ToDo", "name": t_.name, "title": (t_.reference_type + " " + t_.reference_name) if t_.reference_name else "Task",
                   "ref_doctype": t_.reference_type or "", "ref_name": t_.reference_name or "",
                   "detail": (t_.description or "")[:400], "priority": t_.priority or "Medium", "status": "Open",
                   "due": ds(t_.date)[:10], "due_time": "", "sales_person": SP_USER.get(t_.allocated_to, "")})
except Exception:
    FU_ERR.append("ToDo")
for f_ in FU:
    f_["days"] = U.date_diff(today, U.getdate(f_["due"])) if f_["due"] else None   # >0 overdue, 0 today, <0 upcoming
kpi["followups_overdue"] = len([f_ for f_ in FU if f_["days"] is not None and f_["days"] > 0])
kpi["followups_today"] = len([f_ for f_ in FU if f_["days"] == 0])
kpi["followups_open"] = len(FU)
kpi["tasks_open"] = len([f_ for f_ in FU if f_["src"] == "todo"])


# ---------------- rows (one row per document; the salesperson's share as value)
def merge(rows, key_fields):
    out = {}
    order = []
    for r in rows:
        o = out.get(r.name)
        if not o:
            o = {"name": r.name, "value": 0.0, "sales_person": []}
            for k in key_fields:
                v = r.get(k)
                o[k] = ds(v) if k.endswith("date") or k in ["valid_till"] else v
            out[r.name] = o
            order.append(r.name)
        o["value"] = o["value"] + flt(r.val)
        if r.sp and r.sp not in o["sales_person"]:
            o["sales_person"].append(r.sp)
    res = []
    for n in order:
        o = out[n]
        o["sales_person"] = ", ".join(o["sales_person"])
        res.append(o)
    return res


R = {
    "quotations": merge(quotes, ["transaction_date", "customer_name", "party_name", "company", "status", "workflow_state", "valid_till", "owner"]),
    "orders": merge(so_p, ["transaction_date", "customer_name", "company", "status", "delivery_date", "per_delivered", "per_billed"]),
    "open_orders": merge(open_so, ["transaction_date", "customer_name", "company", "status", "delivery_date", "per_delivered", "per_billed"]),
}
if FIN:
    R["invoices"] = merge(inv_p, ["posting_date", "customer_name", "company", "status", "is_return", "due_date"])
    R["outstanding"] = merge(outst, ["posting_date", "due_date", "customer_name", "company", "status"])
for r in R["quotations"]:
    r["mine"] = 1 if r.get("owner") in SP_USER else 0
    r["owner"] = ""   # no e-mail addresses on the page
    r["days_to_expiry"] = U.date_diff(U.getdate(r["valid_till"]), today) if r["valid_till"] else None
for r in R.get("outstanding") or []:
    r["days_overdue"] = U.date_diff(today, U.getdate(r["due_date"])) if r["due_date"] and r["due_date"] < today_s else 0
for r in R["open_orders"]:
    r["days_late"] = U.date_diff(today, U.getdate(r["delivery_date"])) if r["delivery_date"] and r["delivery_date"] < today_s else 0
truncated = {}
for k in R:
    truncated[k] = len(R[k])
    R[k] = R[k][:LIM]

opts = [sp_info(s) for s in allowed] if scope != "own" else []
frappe.response["message"] = {
    "meta": {"scope": scope, "user": user, "from": f_s, "to": t_s, "today": today_s, "company": company, "companies": companies,
             "sales_persons": [sp_info(s) for s in (own_sp if scope == "own" else sp_scope)], "options": opts,
             "departments": my_depts if scope == "team" else [], "row_limit": LIM, "totals": truncated,
             "finance": FIN, "followup_errors": FU_ERR,
             "basis": ("Values are base_net_total (company currency, before VAT) x the Sales Team share. Invoiced nets returns. Outstanding and open orders are as of today; collected counts Payment Entries only."
                       if FIN else "Values are base_net_total (company currency, before VAT) x your Sales Team share. Open orders are as of today.")},
    "kpi": kpi, "target": target, "quote_states": quote_states, "trend": trend, "team": team, "rows": R, "followups": FU,
}
