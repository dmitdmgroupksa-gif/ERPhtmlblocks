# Server Script · type API · method: ceo_signals        (CEO Command Centre · "Signals" tab)
# Rule-based (no AI) risks, opportunities, anomalies, recommendations and financial comments (General Ledger, per company). Every signal stores the rule and the actual
# numbers behind it in "explanation", so the CEO can see why it fired.
#   action=list        signals to show (Open / Seen, plus Actioned / Dismissed in the last 30 days); recalculates first
#                      when the last run is older than CFG["stale_hours"]
#   action=refresh     recalculate now
#   action=set_status  name, status (Open / Seen / Actioned / Dismissed), note
#   action=preview     run the rules and return what they produce, without storing anything (for tuning thresholds)
#   action=auto_rules  the Auto-assign page: every signal type (RULES), who it goes to, open signals now, active employees
#   action=set_auto    rules (comma list), users (JSON list; empty = stop): saved in DocType "CEO Signal Auto Assign" and
#                      applied at once to the open signals of those types (CEO / System Manager / info@ only)
#   action=mine        any signed-in user: the open signals assigned to them (open ToDo on the CEO Signal), for the My Sales block
#   action=done        any signed-in user: name, note (required) - the assignee marks the signal Actioned and says how; their
#                      ToDo is closed, the others' ToDos are cancelled, and whoever assigned it gets an ERP notification
# Auto-assign: after each run, every Open / Seen signal whose rule has an Auto Assign row goes to those users through
# frappe.desk.form.assign_to.add (ERP ToDo, share, bell notification) unless they already have an open ToDo on it. Signals that
# are no longer detected (Resolved) get their open ToDos cancelled. A signal that comes back is assigned again.
# Every 15 minutes: Server Script "ceo_signals_scheduled" (Scheduler Event, Cron */15 * * * *) is this same file with SCHEDULED = True. It runs as the
# scheduler, skips the access check and only recalculates. Deploy both from this file.
# Storage: DocType "CEO Signal" (one row per signal_key = rule + subject). A signal not produced by a run is marked
# Resolved; a Dismissed one stays dismissed while the rule keeps producing it. An Actioned one comes back as Open when it
# is still produced 7 days after being marked Actioned, or when it is produced again after a day without it. Run bookkeeping: signal_key "system::run".
# Access: CFG["roles"] (or info@, the CEO's account). Reads use frappe.db.sql (company-wide figures for the CEO).
# Balances: outstanding_amount is in the party account currency; it is converted only when that is not SAR (all companies are SAR).
# Sandbox rules (live Server Script): no tuple unpacking, no augmented assignment, no attributes starting with "_".

SCHEDULED = False
CFG = {
    "roles": ["CEO", "System Manager", "Finance Manager", "CEO Command Center Viewer"],
    "users": ["info@dmgroupksa.com"],
    "stale_hours": 12,
    "yearly_target": 250000000,
}
# Signal types for the Auto-assign page: rule -> [label, kind, department]. Keep in step with the emit() calls below.
RULES = {
    "target_pace": ["Company sales behind the monthly target", "Risk", "sales"],
    "location_pace": ["Location behind its monthly target", "Risk", "sales"],
    "salesperson_slump": ["Salesperson's sales down on their normal", "Risk", "sales"],
    "customer_payment_risk": ["Customer overdue (payment risk)", "Risk", "finance"],
    "cash_outlook": ["Cash outlook for 13 weeks", "Risk", "finance"],
    "supplier_delay": ["Supplier late on ordered goods", "Risk", "procurement"],
    "stockout": ["Item about to run out of stock", "Risk", "operations"],
    "hr_documents": ["Employee documents expiring", "Risk", "people"],
    "vacation_overdue": ["Employee late back from vacation", "Risk", "people"],
    "reentry_before_return": ["Re-entry visa expires before return", "Risk", "people"],
    "attrition_up": ["More employees leaving than usual", "Risk", "people"],
    "attrition_department": ["Department losing people", "Risk", "people"],
    "wo_late": ["Work orders past their planned finish", "Risk", "production"],
    "wo_late_customer": ["Customer order waiting on a late work order", "Risk", "production"],
    "production_output_down": ["Production output down", "Risk", "production"],
    "late_delivery": ["Customer delivery late", "Risk", "logistics"],
    "vehicle_documents": ["Vehicle documents expiring", "Risk", "logistics"],
    "repeat_accidents": ["Driver with repeat accidents", "Risk", "logistics"],
    "dormant_customer": ["Customer with no recent order", "Opportunity", "sales"],
    "quote_to_chase": ["Quotation about to expire", "Opportunity", "sales"],
    "cross_sell": ["Cross-sell to a customer", "Opportunity", "sales"],
    "credit_increase": ["Good payer near its credit limit", "Opportunity", "finance"],
    "slow_stock": ["Slow-moving stock to sell", "Opportunity", "operations"],
    "daily_sales": ["Daily sales outside the normal range", "Anomaly", "sales"],
    "price_leak": ["Invoice below cost or the usual price", "Anomaly", "sales"],
    "credit_note_spike": ["Credit notes above normal", "Anomaly", "sales"],
    "daily_receipts": ["Daily collections outside the normal range", "Anomaly", "finance"],
    "duplicate_bill": ["Supplier bill entered twice", "Anomaly", "finance"],
    "manual_journal": ["Large manual journal", "Anomaly", "finance"],
    "expense_spike": ["Employee expense claims spike", "Anomaly", "people"],
    "payroll_total": ["Payroll total off the usual month", "Anomaly", "people"],
    "payroll_jump": ["Employees paid well above their usual", "Anomaly", "people"],
    "production_cost_jump": ["Unit production cost jump", "Anomaly", "production"],
    "delivery_volume": ["Weekly deliveries outside normal", "Anomaly", "logistics"],
    "collection_calls": ["Weekly collection call list", "Recommendation", "finance"],
    "credit_hold": ["Customer to put on credit hold", "Recommendation", "finance"],
    "expense_growth": ["Expense account growing on last year", "Recommendation", "finance"],
    "quote_followup": ["Quotations lapsing without an order", "Recommendation", "sales"],
    "supplier_price_gap": ["Paid above the best supplier price", "Recommendation", "procurement"],
    "reorder_list": ["Reorder list of fast movers", "Recommendation", "operations"],
    "todo_backlog": ["ToDo backlog for a user", "Recommendation", "it"],
    "hr_decisions": ["Probation / contract decisions due", "Recommendation", "people"],
    "leave_unapproved": ["Leave started but never approved", "Recommendation", "people"],
    "ticket_refunds": ["Air-ticket refunds not received", "Recommendation", "people"],
    "wo_stale": ["Work orders open long after their finish", "Recommendation", "production"],
    "wo_no_material": ["Work orders waiting for material", "Recommendation", "production"],
    "unbilled_deliveries": ["Delivered but not invoiced", "Recommendation", "logistics"],
    "insurance_claims": ["Insurance claims still pending", "Recommendation", "logistics"],
    "underused_vehicles": ["Goods vehicles almost unused", "Recommendation", "logistics"],
    "fin_margin_drop": ["Gross margin fell", "Financial Comment", "finance"],
    "fin_net_loss": ["Net loss in the month", "Financial Comment", "finance"],
    "fin_net_margin_ytd": ["Net margin this year vs last", "Financial Comment", "finance"],
    "fin_cogs_vs_revenue": ["Cost of sales growing faster than revenue", "Financial Comment", "finance"],
    "fin_expense_jump": ["Monthly expenses jump", "Financial Comment", "finance"],
    "fin_revenue_ytd": ["Revenue this year vs last", "Financial Comment", "finance"],
    "fin_cash_drop": ["Cash & bank down", "Financial Comment", "finance"],
    "fin_dso_up": ["Customers taking longer to pay", "Financial Comment", "finance"],
    "fin_inventory_build": ["Inventory building up", "Financial Comment", "finance"],
    "fin_leverage": ["Liabilities high against equity", "Financial Comment", "finance"],
}
AUTO_DT = "CEO Signal Auto Assign"
U = frappe.utils
user = frappe.session.user
roles = [r.role for r in frappe.get_all("Has Role", filters={"parent": user, "parenttype": "User"}, fields=["role"])]
fd = frappe.form_dict or {}
action = "scheduled" if SCHEDULED else (fd.get("action") or "list")
# "mine" and "done" are for whoever a signal was assigned to (salespeople, BDMs ...): they only ever see or change their own.
if not SCHEDULED and (user == "Guest" or action not in ["mine", "done"] and user not in CFG["users"] and len([r for r in roles if r in CFG["roles"]]) == 0):
    frappe.throw("CEO signals are restricted to the CEO's team.", title="Not Permitted")
if action not in ["list", "refresh", "set_status", "preview", "scheduled", "auto_rules", "set_auto", "mine", "done"]:
    frappe.throw("Unsupported action.")

now = U.now_datetime()
today = U.getdate(U.nowdate())
T = str(today)
EMIT = []
ERRS = {}


def d(n):
    return str(U.add_days(today, n))


def sql(q, p=None):
    return frappe.db.sql(q, p or {}, as_dict=True)


def num(v):
    return U.flt(v)


def sar(v):
    v = num(v)
    a = abs(v)
    if a >= 1000000:
        return "SAR " + str(round(v / 1000000.0, 2)) + "M"
    if a >= 10000:
        return "SAR " + str(round(v / 1000.0, 1)) + "K"
    return "SAR " + str(int(round(v)))


def clamp(v):
    return max(0.0, min(100.0, round(num(v), 1)))


def emit(key, kind, rule, dept, title, why, score, action_hint="", owner="", dt=None, name=None, value=None, baseline=None, company=None):
    EMIT.append({"signal_key": (rule + "::" + str(key))[:140], "kind": kind, "rule": rule, "department": dept, "title": title[:140],
                 "explanation": why, "score": clamp(score), "action_hint": action_hint, "owner_hint": (owner or "")[:140],
                 "subject_doctype": dt, "subject_name": name, "value": value, "baseline": baseline, "company": company})


def safe(rule, fn):
    try:
        fn()
    except Exception as e:
        ERRS[rule] = str(e)[:300] or "failed"


SP_OF = {}


def sales_people():
    for r in sql("select name, custom_sales_person as sp from `tabCustomer` where ifnull(custom_sales_person, '') != ''"):
        SP_OF[r.name] = r.sp


# ------------------------------------------------------------------ risks
def r_target_pace():
    elapsed = today.day - 1
    if elapsed < 5:
        return
    mf = str(U.get_first_day(today))
    dim = U.get_last_day(today).day
    mtd = num(sql("select sum(base_net_total) v from `tabSales Invoice` where docstatus=1 and posting_date between %(f)s and %(t)s", {"f": mf, "t": d(-1)})[0].v)
    proj = mtd / elapsed * dim
    target = CFG["yearly_target"] / 12.0
    if proj < 0.9 * target:
        emit("company", "Risk", "target_pace", "sales", "Sales on pace for " + str(int(round(100 * proj / target))) + "% of this month's target",
             "Month to date " + sar(mtd) + " over " + str(elapsed) + " full days → projected " + sar(proj) + " for " + str(dim) + " days, against the company target of " + sar(target) + " a month (250M a year).",
             100 * (1 - proj / target), "Review the location plan and the largest open quotations with the sales heads.", "Sales management", value=proj, baseline=target)
    locs = sql("""select sp.location loc, sum(si.base_net_total * st.allocated_percentage / 100) v
        from `tabSales Invoice` si join `tabSales Team` st on st.parent = si.name and st.parenttype = 'Sales Invoice'
        join `tabSales Person` sp on sp.name = st.sales_person
        where si.docstatus = 1 and si.posting_date between %(f)s and %(t)s group by sp.location""", {"f": mf, "t": d(-1)})
    tg = sql("select location loc, sum(custom__sales_monthly_target) t from `tabSales Person` where is_group = 0 group by location")
    have = {}
    for r in locs:
        have[r.loc or ""] = num(r.v)
    for r in tg:
        t = num(r.t)
        if not r.loc or t <= 0:
            continue
        p = have.get(r.loc, 0) / elapsed * dim
        if p < 0.8 * t:
            emit(r.loc, "Risk", "location_pace", "sales", r.loc + ": on pace for " + str(int(round(100 * p / t))) + "% of its monthly target",
                 "Sales so far " + sar(have.get(r.loc, 0)) + " → projected " + sar(p) + " against the location target " + sar(t) + " (sum of its salespeople's monthly targets).",
                 100 * (1 - p / t) * 0.8, "Ask the " + r.loc + " sales head for the recovery plan this week.", r.loc, value=p, baseline=t)


AR = []


def load_ar():
    rows = sql("""select customer, max(customer_name) cname, company,
        sum((case when party_account_currency = 'SAR' then outstanding_amount else outstanding_amount * conversion_rate end)) outst,
        sum(case when due_date < %(t)s then (case when party_account_currency = 'SAR' then outstanding_amount else outstanding_amount * conversion_rate end) else 0 end) overdue,
        sum(case when datediff(%(t)s, due_date) > 90 then (case when party_account_currency = 'SAR' then outstanding_amount else outstanding_amount * conversion_rate end) else 0 end) over90,
        sum(case when datediff(%(t)s, due_date) > 30 then (case when party_account_currency = 'SAR' then outstanding_amount else outstanding_amount * conversion_rate end) else 0 end) over30,
        min(case when due_date < %(t)s then due_date end) oldest
        from `tabSales Invoice` where docstatus = 1 and outstanding_amount > 0 group by customer, company""", {"t": T})
    for r in rows:
        r.oldest_days = U.date_diff(T, r.oldest) if r.oldest else 0
        r.sp = SP_OF.get(r.customer, "")
        AR.append(r)


def r_customer_risk():
    risky = [r for r in AR if num(r.overdue) >= 100000 and r.oldest_days >= 90]
    for r in risky:
        r.score = min(60, num(r.overdue) / 1000000.0 * 30) + min(40, r.oldest_days / 365.0 * 40)
    risky = sorted(risky, key=lambda x: -x.score)[:15]
    for r in risky:
        emit(r.customer + "|" + r.company, "Risk", "customer_payment_risk", "finance", (r.cname or r.customer) + ": " + sar(r.overdue) + " overdue, oldest " + str(r.oldest_days) + " days",
             "Outstanding " + sar(r.outst) + ", of which " + sar(r.overdue) + " is past due and " + sar(r.over90) + " is more than 90 days past due. Score = overdue size (up to 60) + age of the oldest overdue invoice (up to 40).",
             r.score, "Agree a payment plan; consider a credit hold if nothing is received within 14 days.", r.sp, "Customer", r.customer, num(r.overdue), None, r.company)


def r_cash():
    bal = num(sql("""select sum(g.debit - g.credit) v from `tabGL Entry` g join `tabAccount` a on a.name = g.account
        where a.account_type in ('Bank', 'Cash') and g.is_cancelled = 0""")[0].v)
    ar_due = num(sql("select sum((case when party_account_currency = 'SAR' then outstanding_amount else outstanding_amount * conversion_rate end)) v from `tabSales Invoice` where docstatus=1 and outstanding_amount > 0 and due_date <= %(h)s", {"h": d(91)})[0].v)
    rec = num(sql("select sum(base_received_amount) v from `tabPayment Entry` where docstatus=1 and payment_type='Receive' and posting_date between %(f)s and %(t)s", {"f": d(-90), "t": T})[0].v)
    sal = num(sql("select sum(base_grand_total) v from `tabSales Invoice` where docstatus=1 and posting_date between %(f)s and %(t)s", {"f": d(-90), "t": T})[0].v)
    ratio = max(0.3, min(1.0, rec / sal)) if sal else 0.5
    ap_due = num(sql("select sum((case when party_account_currency = 'SAR' then outstanding_amount else outstanding_amount * conversion_rate end)) v from `tabPurchase Invoice` where docstatus=1 and outstanding_amount > 0 and due_date <= %(h)s", {"h": d(91)})[0].v)
    pay3 = num(sql("select sum(base_net_pay) v from `tabSalary Slip` where docstatus=1 and posting_date between %(f)s and %(t)s", {"f": str(U.add_months(U.get_first_day(today), -3)), "t": d(-1 - today.day + 1)})[0].v)
    pay_m = pay3 / 3.0
    proj = bal + ar_due * ratio - ap_due - 3 * pay_m
    why = ("Cash & bank now " + sar(bal) + " + receivables due in 13 weeks " + sar(ar_due) + " × collection rate " + str(int(round(ratio * 100))) + "% (receipts ÷ invoiced, last 90 days) − supplier invoices due " + sar(ap_due)
           + " − 3 months of payroll " + sar(3 * pay_m) + " = " + sar(proj) + " projected in 13 weeks.")
    if proj < pay_m:
        emit("13w", "Risk", "cash_outlook", "finance", "Cash outlook: " + sar(proj) + " in 13 weeks" + (" (shortfall)" if proj < 0 else " (under one month of payroll)"), why,
             90 if proj < 0 else 60, "Prioritise collections from the largest overdue customers and phase supplier payments.", "Finance Manager", value=proj, baseline=pay_m)


def r_supplier_delay():
    rows = sql("""select po.supplier, max(po.supplier_name) sname, count(distinct po.name) orders,
        sum(poi.base_net_amount * (poi.qty - poi.received_qty) / poi.qty) late_value, min(poi.schedule_date) oldest
        from `tabPurchase Order Item` poi join `tabPurchase Order` po on po.name = poi.parent
        where po.docstatus = 1 and po.status not in ('Closed', 'Completed', 'On Hold') and poi.qty > poi.received_qty and poi.qty > 0 and poi.schedule_date < %(t)s
        group by po.supplier having late_value >= 100000 order by late_value desc limit 10""", {"t": T})
    for r in rows:
        days = U.date_diff(T, r.oldest)
        emit(r.supplier, "Risk", "supplier_delay", "procurement", (r.sname or r.supplier) + ": " + sar(r.late_value) + " not received after the required date",
             str(r.orders) + " open purchase orders have quantities past their required date; the oldest is " + str(days) + " days late. Value = undelivered share of each line.",
             min(60, num(r.late_value) / 2000000.0 * 60) + min(40, days / 180.0 * 40), "Ask procurement for confirmed delivery dates or alternative suppliers.", "Procurement", "Supplier", r.supplier, num(r.late_value))


REORDER = []


def r_stockout():
    out = sql("""select item_code, sum(-actual_qty) q, sum(-stock_value_difference) v from `tabStock Ledger Entry`
        where is_cancelled = 0 and actual_qty < 0 and voucher_type in ('Delivery Note', 'Sales Invoice') and posting_date >= %(f)s
        group by item_code""", {"f": d(-90)})
    bins = {}
    for b in sql("select item_code, sum(actual_qty) a, sum(ordered_qty) o from `tabBin` group by item_code"):
        bins[b.item_code] = b
    cands = []
    for r in out:
        q = num(r.q)
        if q <= 0:
            continue
        daily = q / 90.0
        monthly_value = num(r.v) / 3.0
        if monthly_value < 20000:
            continue
        b = bins.get(r.item_code)
        have = (num(b.a) + num(b.o)) if b else 0
        cover = have / daily
        if cover < 14:
            cands.append({"item": r.item_code, "daily": daily, "cover": cover, "mv": monthly_value, "have": have, "unit": num(r.v) / q})
    cands = sorted(cands, key=lambda x: -x["mv"])[:15]
    names = {}
    if cands:
        for i in sql("select name, item_name, stock_uom from `tabItem` where name in %(n)s", {"n": [c["item"] for c in cands]}):
            names[i.name] = {"item_name": i.item_name or i.name, "stock_uom": i.stock_uom or ""}
    for c in cands:
        it = names.get(c["item"]) or {"item_name": c["item"], "stock_uom": ""}
        need = max(0, round(c["daily"] * 37 - c["have"]))
        REORDER.append(it["item_name"] + " ~" + str(need) + " " + it["stock_uom"])
        emit(c["item"], "Risk", "stockout", "operations", it["item_name"] + ": " + str(int(c["cover"])) + " days of stock left",
             "Sold " + str(round(c["daily"], 1)) + " " + it["stock_uom"] + " a day over the last 90 days (delivery notes and invoices); on hand + on order = " + str(round(c["have"], 1)) + ", so cover is " + str(round(c["cover"], 1)) + " days. Monthly sales value " + sar(c["mv"]) + ".",
             min(100, (14 - c["cover"]) / 14.0 * 60 + min(40, c["mv"] / 500000.0 * 40)), "Order about " + str(need) + " " + it["stock_uom"] + " (30 days lead time + 7 days safety − on hand − on order).", "Purchasing", "Item", c["item"], c["cover"], 14)


def r_slump():
    start = U.add_days(today, -((today.weekday() + 1) % 7) - 112)
    rows = sql("""select st.sales_person sp, si.posting_date dt, sum(si.base_net_total * st.allocated_percentage / 100) v
        from `tabSales Invoice` si join `tabSales Team` st on st.parent = si.name and st.parenttype = 'Sales Invoice'
        where si.docstatus = 1 and si.posting_date >= %(f)s and si.posting_date < %(t)s group by st.sales_person, si.posting_date""",
               {"f": str(start), "t": str(U.add_days(start, 112))})
    per = {}
    for r in rows:
        w = int(U.date_diff(r.dt, start) / 7)
        if r.sp not in per:
            per[r.sp] = [0.0] * 16
        per[r.sp][w] = per[r.sp][w] + num(r.v)
    for sp in per:
        wk = per[sp]
        base = sum(wk[:12]) / 12.0
        recent = sum(wk[12:]) / 4.0
        if base >= 30000 and recent < 0.6 * base:
            emit(sp, "Risk", "salesperson_slump", "sales", sp + ": sales down " + str(int(round(100 * (1 - recent / base)))) + "% vs their normal",
                 "Average of the last 4 full weeks " + sar(recent) + " a week against " + sar(base) + " a week over the 12 weeks before (own invoiced share via Sales Team).",
                 min(100, (1 - recent / base) * 100 * 0.7 + min(30, base / 200000.0 * 30)), "Check pipeline and customer issues with " + sp + ".", sp, value=recent, baseline=base)


# ------------------------------------------------------------------ opportunities
def o_dormant():
    rows = sql("""select customer, max(customer_name) cname, count(name) n, sum(base_net_total) v, max(posting_date) last,
        count(distinct date_format(posting_date, '%%Y-%%m')) months
        from `tabSales Invoice` where docstatus = 1 and is_return = 0 and posting_date >= %(f)s group by customer""", {"f": d(-425)})
    c = []
    for r in rows:
        gap = 425.0 / max(1, r.n)
        since = U.date_diff(T, r.last)
        avg_m = num(r.v) / 14.0
        if r.months >= 5 and avg_m >= 20000 and since > max(45, 2 * gap):
            r.since = since
            r.avg_m = avg_m
            r.gap = gap
            c.append(r)
    for r in sorted(c, key=lambda x: -x.avg_m)[:15]:
        emit(r.customer, "Opportunity", "dormant_customer", "sales", (r.cname or r.customer) + ": no order for " + str(r.since) + " days",
             "Bought in " + str(r.months) + " of the last 14 months (about " + sar(r.avg_m) + " a month, " + str(r.n) + " invoices, usually every " + str(int(r.gap)) + " days); last invoice " + str(r.last) + ".",
             min(100, r.avg_m / 200000.0 * 60 + min(40, r.since / 180.0 * 40)), "Salesperson visit or call to win the customer back.", SP_OF.get(r.customer, ""), "Customer", r.customer, r.avg_m)


def o_quotes():
    q = sql("""select name, party_name, customer_name, base_net_total, valid_till, owner from `tabQuotation`
        where docstatus = 1 and status in ('Open', 'Replied') and quotation_to = 'Customer' and valid_till between %(t)s and %(h)s and base_net_total >= 50000""", {"t": T, "h": d(7)})
    if not q:
        return
    conv = {}
    for r in sql("""select party_name, sum(case when status in ('Ordered', 'Partially Ordered') then 1 else 0 end) won, count(*) n from `tabQuotation`
        where docstatus = 1 and transaction_date >= %(f)s and quotation_to = 'Customer' group by party_name""", {"f": d(-365)}):
        conv[r.party_name] = r
    for r in q:
        c = conv.get(r.party_name)
        rate = (num(c.won) / c.n) if c and c.n else 0
        if rate < 0.3 and num(r.base_net_total) < 200000:
            continue
        emit(r.name, "Opportunity", "quote_to_chase", "sales", (r.customer_name or r.party_name) + ": " + sar(r.base_net_total) + " quotation expires " + str(r.valid_till),
             "This customer turned " + str(int(round(rate * 100))) + "% of its quotations into orders in the last 12 months" + ((" (" + str(int(c.won)) + " of " + str(c.n) + ")") if c else "") + "; the quotation is still open.",
             min(100, num(r.base_net_total) / 1000000.0 * 60 + rate * 40), "Follow up before it expires; extend validity if needed.", r.owner, "Quotation", r.name, num(r.base_net_total))


MAIN = {"BMD": "Building Materials", "Building Materials": "Building Materials", "CS": "Commercial Steel", "Commercial Steel": "Commercial Steel", "SCF": "Scaffolding", "Scaffolding": "Scaffolding"}


def o_cross_sell():
    rows = sql("""select si.customer, max(si.customer_name) cname, sii.custom_item_department dep, sum(sii.base_net_amount) v
        from `tabSales Invoice Item` sii join `tabSales Invoice` si on si.name = sii.parent
        where si.docstatus = 1 and si.is_return = 0 and si.posting_date >= %(f)s group by si.customer, sii.custom_item_department""", {"f": d(-365)})
    per = {}
    for r in rows:
        if r.customer not in per:
            per[r.customer] = {"name": r.cname, "tot": 0.0, "main": {}}
        p = per[r.customer]
        p["tot"] = p["tot"] + num(r.v)
        m = MAIN.get(r.dep or "")
        if m:
            p["main"][m] = p["main"].get(m, 0) + num(r.v)
    out = []
    for cu in per:
        p = per[cu]
        if p["tot"] < 300000:
            continue
        top = sorted([[k, p["main"][k]] for k in p["main"]], key=lambda x: -x[1])
        if not top or top[0][1] < 0.8 * p["tot"]:
            continue
        missing = [k for k in ["Building Materials", "Commercial Steel", "Scaffolding"] if p["main"].get(k, 0) < 0.01 * p["tot"]]
        if missing:
            out.append([cu, p, top[0][0], missing])
    for x in sorted(out, key=lambda y: -y[1]["tot"])[:10]:
        emit(x[0], "Opportunity", "cross_sell", "sales", (x[1]["name"] or x[0]) + ": buys " + x[2] + " only — offer " + " / ".join(x[3]),
             "Last 12 months " + sar(x[1]["tot"]) + ", at least 80% in " + x[2] + " and under 1% in " + ", ".join(x[3]) + " (item department on invoice lines).",
             min(100, x[1]["tot"] / 3000000.0 * 100), "Introduce the other divisions' products through the account salesperson.", SP_OF.get(x[0], ""), "Customer", x[0], x[1]["tot"])


def o_credit():
    lim = sql("select parent customer, company, credit_limit from `tabCustomer Credit Limit` where credit_limit > 0 and parenttype = 'Customer'")
    arx = {}
    for r in AR:
        arx[r.customer + "|" + r.company] = r
    c = []
    for l in lim:
        a = arx.get(l.customer + "|" + l.company)
        if not a:
            continue
        use = num(a.outst) / num(l.credit_limit)
        if use >= 0.85 and num(a.over30) <= 0:
            c.append([l, a, use])
    for x in sorted(c, key=lambda y: -num(y[1].outst))[:10]:
        emit(x[0].customer + "|" + x[0].company, "Opportunity", "credit_increase", "finance", (x[1].cname or x[0].customer) + ": using " + str(int(round(x[2] * 100))) + "% of the credit limit, nothing 30+ days late",
             "Outstanding " + sar(x[1].outst) + " against a limit of " + sar(x[0].credit_limit) + " with " + x[0].company + "; no invoice is more than 30 days past due.",
             min(100, num(x[1].outst) / 2000000.0 * 60 + 40), "Consider raising the limit so orders are not blocked.", "Credit Controller", "Customer", x[0].customer, num(x[1].outst), num(x[0].credit_limit), x[0].company)


def money2(v):
    c = int(round(num(v) * 100))
    return str(int(c / 100)) + "." + str(c % 100 + 100)[1:]


def o_old_stock():
    last = {}
    for r in sql("select item_code, max(posting_date) last from `tabStock Ledger Entry` where is_cancelled = 0 and actual_qty < 0 and posting_date >= %(f)s group by item_code", {"f": d(-400)}):
        last[r.item_code] = r.last
    rows = sql("select b.item_code, sum(b.stock_value) v, sum(b.actual_qty) q, max(i.item_name) iname, max(i.stock_uom) uom from `tabBin` b join `tabItem` i on i.name = b.item_code where b.actual_qty > 0 group by b.item_code having v >= 20000")
    c = []
    for r in rows:
        l = last.get(r.item_code)
        if (not l) or U.date_diff(T, l) > 180:
            r.since = U.date_diff(T, l) if l else None
            c.append(r)
    # The CEO assigns these to salespeople, so the card shows quantity and the SELLING price (default selling price list),
    # never the stock value at cost. Cost value only ranks the items and sets the score.
    top = sorted(c, key=lambda x: -num(x.v))[:15]
    plist = frappe.db.get_single_value("Selling Settings", "selling_price_list") or ""
    price = {}
    if top and plist:
        for p in sql("select item_code, price_list_rate, uom from `tabItem Price` where selling = 1 and price_list = %(l)s and item_code in %(i)s order by modified",
                     {"l": plist, "i": [r.item_code for r in top]}):
            price[p.item_code] = p
    for r in top:
        qty = num(r.q)
        qtxt = (str(int(round(qty))) if abs(qty - round(qty)) < 0.05 else str(round(qty, 1))) + " " + (r.uom or "")
        p = price.get(r.item_code)
        ptxt = ("selling price SAR " + money2(p.price_list_rate) + " per " + (p.uom or r.uom or "unit") + " (" + plist + ")") if p else "no selling price in " + (plist or "the default price list")
        emit(r.item_code, "Opportunity", "slow_stock", "operations", (r.iname or r.item_code) + ": " + qtxt + " in stock, " + ("no issue for " + str(r.since) + " days" if r.since else "no issue in over a year"),
             qtxt + " on hand, " + ptxt + "; last stock issue " + (str(last.get(r.item_code)) if last.get(r.item_code) else "before " + d(-400)) + ".",
             min(100, num(r.v) / 500000.0 * 100), "Offer to customers who buy this item group, or plan a clearance price.", "Sales & Inventory", "Item", r.item_code, qty)


# ------------------------------------------------------------------ anomalies
def median(xs):
    s = sorted(xs)
    n = len(s)
    if not n:
        return 0
    return s[int(n / 2)] if n % 2 else (s[int(n / 2) - 1] + s[int(n / 2)]) / 2.0


def a_daily():
    day = U.add_days(today, -1)
    if day.weekday() == 4:   # Friday: weekend
        return
    for spec in [["sales", "Sales", "select posting_date dt, sum(base_net_total) v from `tabSales Invoice` where docstatus=1 and posting_date >= %(f)s group by posting_date", "sales"],
                 ["receipts", "Collections", "select posting_date dt, sum(base_received_amount) v from `tabPayment Entry` where docstatus=1 and payment_type='Receive' and posting_date >= %(f)s group by posting_date", "finance"]]:
        m = {}
        for r in sql(spec[2], {"f": str(U.add_days(day, -84))}):
            m[str(r.dt)] = num(r.v)
        hist = [m.get(str(U.add_days(day, -7 * k)), 0) for k in range(1, 13)]
        x = m.get(str(day), 0)
        med = median(hist)
        mad = median([abs(h - med) for h in hist]) * 1.4826
        if med <= 0:
            continue
        if abs(x - med) > max(3 * mad, 0.35 * med):
            emit(spec[0] + "|" + str(day), "Anomaly", "daily_" + spec[0], spec[3], spec[1] + " on " + str(day) + " " + ("below" if x < med else "above") + " the normal range: " + sar(x),
                 "Same weekday over the previous 12 weeks: median " + sar(med) + ", typical spread " + sar(mad) + ". The day is outside median ± max(3 × spread, 35%).",
                 min(100, abs(x - med) / med * 60), "Check whether postings are missing or a large one-off happened.", "Finance", value=x, baseline=med)


def a_prices():
    rows = sql("""select sii.parent, si.customer_name, si.posting_date, sii.item_code, sii.item_name, sii.stock_qty, sii.base_net_amount, sii.incoming_rate,
        sii.base_net_rate / ifnull(nullif(sii.conversion_factor, 0), 1) unit
        from `tabSales Invoice Item` sii join `tabSales Invoice` si on si.name = sii.parent
        where si.docstatus = 1 and si.is_return = 0 and si.posting_date >= %(f)s and sii.stock_qty > 0""", {"f": d(-90)})
    hist = {}
    for r in rows:
        if str(r.posting_date) < d(-7):
            if r.item_code not in hist:
                hist[r.item_code] = []
            hist[r.item_code].append(num(r.unit))
    bad = {}
    for r in rows:
        if str(r.posting_date) < d(-7):
            continue
        unit = num(r.unit)
        if unit <= 0:
            continue   # free-of-charge / bundled lines are deliberate
        loss_cost = (num(r.incoming_rate) - unit) * num(r.stock_qty) if num(r.incoming_rate) > 0 else 0
        h = hist.get(r.item_code) or []
        med = median(h) if len(h) >= 5 else 0
        gap = (med - unit) * num(r.stock_qty) if med and unit < 0.8 * med else 0
        if loss_cost >= 1000 or gap >= 2000:
            b = bad.get(r.parent) or {"cust": r.customer_name, "date": r.posting_date, "below_cost": 0.0, "below_band": 0.0, "lines": []}
            b["below_cost"] = b["below_cost"] + max(0, loss_cost)
            b["below_band"] = b["below_band"] + gap
            b["lines"].append((r.item_name or r.item_code) + " at " + str(round(unit, 2)) + (" (cost " + str(round(num(r.incoming_rate), 2)) + ")" if loss_cost >= 1000 else "") + (" (usual " + str(round(med, 2)) + ")" if gap else ""))
            bad[r.parent] = b
    for inv in sorted(bad.keys(), key=lambda k: -(bad[k]["below_cost"] + bad[k]["below_band"]))[:10]:
        b = bad[inv]
        tot = b["below_cost"] + b["below_band"]
        emit(inv, "Anomaly", "price_leak", "sales", inv + " (" + (b["cust"] or "") + "): " + sar(tot) + " below cost or the usual price",
             "Lines in the last 7 days below valuation cost or below 80% of the item's median unit price over the previous 83 days: " + "; ".join(b["lines"][:4]) + ".",
             min(100, tot / 50000.0 * 100), "Check the discount approval on this invoice.", "Sales management", "Sales Invoice", inv, tot)


def a_dup_bills():
    for r in sql("""select supplier, max(supplier_name) sname, bill_no, count(*) n, group_concat(name) names, sum(base_grand_total) v from `tabPurchase Invoice`
            where docstatus = 1 and is_return = 0 and posting_date >= %(f)s and length(trim(ifnull(bill_no, ''))) > 2 and upper(trim(bill_no)) not in ('N/A', 'NIL', 'NONE', '---') group by supplier, bill_no having n > 1 order by v desc limit 15""", {"f": d(-120)}):
        emit(r.supplier + "|" + r.bill_no, "Anomaly", "duplicate_bill", "finance", (r.sname or r.supplier) + ": supplier bill " + r.bill_no + " entered " + str(r.n) + " times",
             "Submitted purchase invoices " + r.names + " (last 120 days) carry the same supplier bill number; total " + sar(r.v) + ".",
             min(100, 50 + num(r.v) / 200000.0 * 50), "Confirm with accounts payable that this is not a double payment.", "Accounts Payable", "Supplier", r.supplier, num(r.v))


def a_expenses():
    for r in sql("""select employee, max(employee_name) ename,
            sum(case when posting_date >= %(r)s then total_claimed_amount else 0 end) recent,
            sum(case when posting_date < %(r)s then total_claimed_amount else 0 end) / 6 base
            from `tabExpense Claim` where docstatus < 2 and posting_date >= %(f)s group by employee""", {"r": d(-30), "f": d(-210)}):
        if num(r.recent) >= 5000 and num(r.recent) > 3 * max(num(r.base), 1000):
            emit(r.employee, "Anomaly", "expense_spike", "people", (r.ename or r.employee) + ": expense claims " + sar(r.recent) + " in 30 days",
                 "Against a normal " + sar(r.base) + " a month over the previous 6 months (" + str(round(num(r.recent) / max(num(r.base), 1), 1)) + "×).",
                 min(100, num(r.recent) / 50000.0 * 100), "Ask the line manager to confirm the claims.", "HR / line manager", "Employee", r.employee, num(r.recent), num(r.base))


def a_credit_notes():
    r = sql("""select sum(case when posting_date >= %(r)s then -base_net_total else 0 end) recent, sum(case when posting_date < %(r)s then -base_net_total else 0 end) / 6 base,
        sum(case when posting_date >= %(r)s then 1 else 0 end) n from `tabSales Invoice` where docstatus = 1 and is_return = 1 and posting_date >= %(f)s""", {"r": d(-30), "f": d(-210)})[0]
    if num(r.recent) >= 100000 and num(r.recent) > 2 * num(r.base):
        emit("30d", "Anomaly", "credit_note_spike", "sales", "Credit notes " + sar(r.recent) + " in 30 days (" + str(round(num(r.recent) / max(num(r.base), 1), 1)) + "× normal)",
             str(int(num(r.n))) + " sales returns / credit notes in the last 30 days against a normal " + sar(r.base) + " a month over the previous 6 months.",
             min(100, num(r.recent) / 1000000.0 * 100), "Review the reasons (quality, pricing, wrong delivery) with sales and logistics.", "Sales management", value=num(r.recent), baseline=num(r.base))


def a_journals():
    for r in sql("""select name, posting_date, total_debit, owner, company, ifnull(user_remark, '') remark from `tabJournal Entry`
            where docstatus = 1 and voucher_type = 'Journal Entry' and posting_date >= %(f)s and (total_debit >= 500000 or (dayofweek(posting_date) = 6 and total_debit >= 50000))
            order by total_debit desc limit 10""", {"f": d(-14)}):
        fri = U.getdate(r.posting_date).weekday() == 4
        emit(r.name, "Anomaly", "manual_journal", "finance", r.name + ": manual journal " + sar(r.total_debit) + (" posted on a Friday" if fri else ""),
             "Journal Entry (not created from an invoice or payment) by " + r.owner + " on " + str(r.posting_date) + ". Remark: " + (r.remark[:160] or "none") + ". Rule: ≥ SAR 500K, or ≥ SAR 50K on a Friday.",
             min(100, num(r.total_debit) / 5000000.0 * 100), "Ask finance for the supporting documents.", "Finance Manager", "Journal Entry", r.name, num(r.total_debit), None, r.company)


# ------------------------------------------------------------------ recommendations
def c_call_list():
    top = sorted([r for r in AR if num(r.overdue) > 0], key=lambda x: -(num(x.overdue) * min(365, max(1, x.oldest_days))))[:10]
    if not top:
        return
    tot = sum([num(r.overdue) for r in top])
    emit("week", "Recommendation", "collection_calls", "finance", "Collection calls this week: 10 customers, " + sar(tot) + " overdue",
         "Ranked by overdue amount × days past due: " + "; ".join([(r.cname or r.customer) + " " + sar(r.overdue) + ", " + str(r.oldest_days) + " d" + ((" (" + r.sp + ")") if r.sp else "") for r in top]) + ".",
         min(100, tot / 5000000.0 * 100), "Salespeople call these customers this week; finance follows up the promises.", "Sales & Collections", value=tot)


def c_credit_hold():
    recent = {}
    for r in sql("select customer, sum(base_net_total) v from `tabSales Invoice` where docstatus = 1 and is_return = 0 and posting_date >= %(f)s group by customer", {"f": d(-14)}):
        recent[r.customer] = num(r.v)
    for r in sorted([x for x in AR if num(x.over90) >= 100000 and recent.get(x.customer)], key=lambda y: -num(y.over90))[:10]:
        emit(r.customer + "|" + r.company, "Recommendation", "credit_hold", "finance", (r.cname or r.customer) + ": still invoiced while " + sar(r.over90) + " is 90+ days late",
             "Invoiced " + sar(recent.get(r.customer)) + " in the last 14 days although " + sar(r.over90) + " is more than 90 days past due (total overdue " + sar(r.overdue) + ").",
             min(100, num(r.over90) / 1000000.0 * 100), "Consider a credit hold until a payment plan is agreed.", "Credit Controller", "Customer", r.customer, num(r.over90), None, r.company)


def c_reorder():
    if REORDER:
        emit("list", "Recommendation", "reorder_list", "operations", "Reorder " + str(len(REORDER)) + " fast-moving items running out",
             "Suggested quantities (30 days lead time + 7 days safety − on hand − on order): " + "; ".join(REORDER) + ".", min(100, 40 + 4 * len(REORDER)), "Raise purchase requests for these items.", "Purchasing")


def c_todo():
    for r in sql("select allocated_to, count(*) n, sum(case when reference_type = 'Quotation' then 1 else 0 end) q from `tabToDo` where status = 'Open' group by allocated_to having n >= 300 order by n desc limit 5"):
        emit(r.allocated_to, "Recommendation", "todo_backlog", "it", r.allocated_to + ": " + str(r.n) + " open ToDos",
             str(r.n) + " assignments are open for this user (" + str(r.q) + " on quotations). Assignment rules that never close their ToDos hide the real pending work.",
             min(100, r.n / 5000.0 * 100), "Close finished assignments in bulk and add an unassign condition to the assignment rule.", "IT / ERP admin", "User", r.allocated_to, r.n)


def c_supplier_prices():
    rows = sql("""select poi.item_code, max(poi.item_name) iname, po.supplier, sum(poi.base_net_amount) v, sum(poi.stock_qty) q
        from `tabPurchase Order Item` poi join `tabPurchase Order` po on po.name = poi.parent
        where po.docstatus = 1 and po.transaction_date >= %(f)s and poi.stock_qty > 0 group by poi.item_code, po.supplier""", {"f": d(-90)})
    per = {}
    for r in rows:
        if r.item_code not in per:
            per[r.item_code] = []
        per[r.item_code].append(r)
    out = []
    for it in per:
        lst = per[it]
        if len(lst) < 2:
            continue
        best = min([num(x.v) / num(x.q) for x in lst])
        save = 0.0
        hi = []
        for x in lst:
            u = num(x.v) / num(x.q)
            if u > 1.15 * best:
                save = save + (u - best) * num(x.q)
                hi.append(x.supplier + " " + str(round(u, 2)))
        if save >= 5000:
            out.append([it, lst[0].iname, best, save, hi])
    for x in sorted(out, key=lambda y: -y[3])[:10]:
        emit(x[0], "Recommendation", "supplier_price_gap", "procurement", (x[1] or x[0]) + ": " + sar(x[3]) + " paid above the best supplier price",
             "Last 90 days, best unit price " + str(round(x[2], 2)) + "; bought for more than 15% above it from " + ", ".join(x[4][:4]) + ".",
             min(100, x[3] / 100000.0 * 100), "Negotiate with the higher-priced suppliers or move volume to the cheapest one.", "Procurement", "Item", x[0], x[3])


def c_expense_growth():
    q = """select g.account, sum(g.debit - g.credit) v from `tabGL Entry` g join `tabAccount` a on a.name = g.account
        where a.root_type = 'Expense' and g.is_cancelled = 0 and g.posting_date between %(f)s and %(t)s group by g.account"""
    cur = {}
    for r in sql(q, {"f": d(-90), "t": T}):
        cur[r.account] = num(r.v)
    ly = {}
    for r in sql(q, {"f": str(U.add_days(U.add_months(today, -12), -90)), "t": str(U.add_months(today, -12))}):
        ly[r.account] = num(r.v)
    out = [[a, cur[a], ly.get(a, 0)] for a in cur if cur[a] - ly.get(a, 0) >= 100000 and cur[a] >= 1.3 * max(ly.get(a, 0), 1)]
    for x in sorted(out, key=lambda y: -(y[1] - y[2]))[:8]:
        emit(x[0], "Recommendation", "expense_growth", "finance", x[0] + ": up " + sar(x[1] - x[2]) + " on last year",
             "Last 90 days " + sar(x[1]) + " against " + sar(x[2]) + " in the same 90 days last year (General Ledger, expense accounts).",
             min(100, (x[1] - x[2]) / 1000000.0 * 100), "Ask the budget owner to explain the increase and cap it if it is not planned.", "Finance Manager", "Account", x[0], x[1], x[2])


def c_quote_discipline():
    for r in sql("""select owner, count(*) n, sum(case when status = 'Expired' or (status in ('Open', 'Replied') and valid_till < %(t)s) then 1 else 0 end) lapsed
            from `tabQuotation` where docstatus = 1 and transaction_date >= %(f)s group by owner having n >= 20""", {"t": T, "f": d(-90)}):
        share = num(r.lapsed) / r.n
        if share >= 0.5:
            emit(r.owner, "Recommendation", "quote_followup", "sales", r.owner + ": " + str(int(round(share * 100))) + "% of quotations lapse without an order",
                 str(int(num(r.lapsed))) + " of " + str(r.n) + " submitted quotations in the last 90 days expired or passed validity while still open.",
                 min(100, share * 60 + min(40, r.n / 200.0 * 40)), "Set a follow-up routine for open quotations (call before validity ends).", r.owner, "User", r.owner, share)


# ------------------------------------------------------------------ Admin & HR (department "people")
# Document fields as the Admin HR Dashboard reads them; a Saudi national needs no passport. "days" = how far ahead a coming
# expiry is shown (Iqama renewals take longest).
HR_DOCS = [["iqama", "Iqama / Saudi ID", "expiry_date", 60, 50], ["passport", "Passport", "passport_expiry_date", 60, 25],
           ["insurance", "Medical insurance", "insurance_expiry_date", 30, 40], ["contract", "Employment contract", "agreement_expiry_date", 60, 25]]
SAUDI = ["saudi", "saudi arabia", "saudi arabian", "المملكة العربية السعودية", "السعودية", "سعودي"]


def names_list(rows, limit):
    out = "; ".join(rows[:limit])
    return out + ("; and " + str(len(rows) - limit) + " more" if len(rows) > limit else "")


def hr_documents():
    emps = sql("""select name, employee_name, custom_nationality nat, expiry_date, passport_expiry_date, insurance_expiry_date, agreement_expiry_date
        from `tabEmployee` where status = 'Active'""")
    for dd in HR_DOCS:
        gone = []
        due = []
        for e in emps:
            v = e.get(dd[2])
            if not v or (dd[0] == "passport" and str(e.nat or "").strip().lower() in SAUDI):
                continue
            left = U.date_diff(v, today)
            if left < 0:
                gone.append([e.employee_name or e.name, left])
            elif left <= dd[3]:
                due.append([e.employee_name or e.name, left])
        if not gone and not due:
            continue
        gone = sorted(gone, key=lambda x: x[1])
        due = sorted(due, key=lambda x: x[1])
        head = []
        if gone:
            head.append(str(len(gone)) + " expired")
        if due:
            head.append(str(len(due)) + " expire within " + str(dd[3]) + " days")
        why = []
        if gone:
            why.append("Expired: " + names_list([x[0] + " (" + str(-x[1]) + " d ago)" for x in gone], 8) + ".")
        if due:
            why.append("Coming: " + names_list([x[0] + " (in " + str(x[1]) + " d)" for x in due], 8) + ".")
        emit(dd[0], "Risk", "hr_documents", "people", dd[1] + ": " + ", ".join(head),
             " ".join(why) + " Active employees only (Employee record, field " + dd[2] + ").",
             dd[4] + min(50, 6 * len(gone) + 1.5 * len(due)), "Renew them, or update the Employee records if they were already renewed.", "HR / Government Relations", value=len(gone), baseline=len(due))


def hr_vacation():
    for r in sql("""select name, employee, employee_name, vacation_status vs, expected_rejoin_date er, revised_rejoin_date rr, reentry_expiry_date rx, days_overdue
            from `tabEmployee Vacation Record` where vacation_status in ('Overdue', 'On Vacation')"""):
        back = r.rr or r.er
        who = r.employee_name or r.employee or r.name
        if r.vs == "Overdue":
            late = U.date_diff(T, back) if back else int(num(r.days_overdue))
            if late < 3:
                continue
            emit(r.name, "Risk", "vacation_overdue", "people", who + ": " + str(late) + " days late back from vacation",
                 "Was due back on " + str(back or "?") + "; the Employee Vacation Record still shows Overdue." + (" Re-entry visa expires " + str(r.rx) + "." if r.rx else ""),
                 min(100, 40 + late), "Contact the employee; with no answer, start the absence procedure with Government Relations.", "HR", "Employee Vacation Record", r.name, late)
        elif r.rx and back and U.date_diff(back, r.rx) > 0:
            emit(r.name, "Risk", "reentry_before_return", "people", who + ": re-entry visa expires before the planned return",
                 "On vacation; re-entry visa expires " + str(r.rx) + " but the return is planned for " + str(back) + " (" + str(U.date_diff(back, r.rx)) + " days later).",
                 min(100, 60 + U.date_diff(back, r.rx)), "Extend the re-entry visa or bring the return date forward.", "Government Relations", "Employee Vacation Record", r.name, U.date_diff(back, r.rx))


def hr_attrition():
    rows = sql("select relieving_date, department from `tabEmployee` where relieving_date between %(f)s and %(t)s", {"f": d(-365), "t": T})
    recent = [r for r in rows if str(r.relieving_date) >= d(-90)]
    base = (len(rows) - len(recent)) / 3.0
    if len(recent) >= 5 and len(recent) >= 1.5 * max(base, 1):
        emit("90d", "Risk", "attrition_up", "people", str(len(recent)) + " employees left in 90 days (" + str(round(len(recent) / max(base, 1), 1)) + "× the usual quarter)",
             "Relieving dates in the last 90 days against an average of " + str(round(base, 1)) + " a quarter over the 9 months before.",
             min(100, 40 + (len(recent) / max(base, 1) - 1) * 40), "Ask HR for the exit reasons and the departments affected.", "HR Manager", value=len(recent), baseline=base)
    head = {}
    for r in sql("select department, count(*) n from `tabEmployee` where status = 'Active' group by department"):
        head[r.department or ""] = r.n
    gone = {}
    for r in recent:
        gone[r.department or ""] = gone.get(r.department or "", 0) + 1
    for dep in gone:
        size = head.get(dep, 0) + gone[dep]
        if dep and gone[dep] >= 3 and gone[dep] >= 0.2 * size:
            emit(dep, "Risk", "attrition_department", "people", dep + ": " + str(gone[dep]) + " of " + str(size) + " people left in 90 days",
                 str(int(round(100.0 * gone[dep] / size))) + "% of the department (active now + left) has relieving dates in the last 90 days.",
                 min(100, 40 + 100.0 * gone[dep] / size), "Talk to the department head about workload and why people leave.", "HR Manager", "Department", dep, gone[dep], size)


def hr_payroll():
    m0 = U.get_first_day(U.add_months(today, -1))
    rows = sql("""select employee, max(employee_name) ename,
        sum(case when start_date >= %(m0)s then base_gross_pay else 0 end) cur,
        sum(case when start_date < %(m0)s then base_gross_pay else 0 end) / 3 base,
        sum(case when start_date < %(m0)s then 1 else 0 end) n, sum(case when start_date >= %(m0)s then 1 else 0 end) n0
        from `tabSalary Slip` where docstatus = 1 and start_date between %(f)s and %(t)s group by employee""",
               {"m0": str(m0), "f": str(U.add_months(m0, -3)), "t": str(U.get_last_day(m0))})
    cur = sum([num(r.cur) for r in rows])
    base = sum([num(r.base) for r in rows])
    slips = len([r for r in rows if r.n0])
    before = sum([num(r.n) for r in rows]) / 3.0   # slips a month, on average, in the 3 months before
    mon = mlabel(m0)
    if not cur or (before and slips < 0.7 * before):
        return   # payroll for the month not run (or only partly) yet
    if base and abs(cur - base) >= 0.08 * base:
        emit(str(m0), "Anomaly", "payroll_total", "people", "Payroll " + mon + " " + sar(cur) + ", " + pct_txt(100.0 * (cur - base) / base) + " on the usual month",
             "Gross pay on submitted salary slips for " + mon + " (" + str(slips) + " slips) against an average of " + sar(base) + " over the 3 months before.",
             min(100, 40 + abs(cur - base) / base * 200), "Ask HR which allowances, overtime or joiners explain the change.", "HR / Payroll", value=cur, baseline=base)
    jumps = [r for r in rows if r.n == 3 and r.n0 and num(r.base) > 0 and num(r.cur) >= 1.3 * num(r.base) and num(r.cur) - num(r.base) >= 3000]
    if jumps:
        jumps = sorted(jumps, key=lambda x: -(num(x.cur) - num(x.base)))
        extra = sum([num(r.cur) - num(r.base) for r in jumps])
        emit(str(m0), "Anomaly", "payroll_jump", "people", str(len(jumps)) + " employees paid 30%+ above their usual in " + mon + " (" + sar(extra) + " extra)",
             names_list([(r.ename or r.employee) + " " + sar(r.cur) + " vs " + sar(r.base) for r in jumps], 8) + ". Gross pay against the employee's own average over the 3 months before; only those with all 3 months.",
             min(100, 30 + extra / 50000.0 * 70), "Check the overtime and one-off additions behind each one.", "HR / Payroll", value=extra)


def hr_decisions():
    rows = sql("""select name, employee_name, custom_probational_period_to pend, agreement_expiry_date cend from `tabEmployee` where status = 'Active'
        and (custom_probational_period_to between %(t)s and %(p)s or agreement_expiry_date between %(t)s and %(c)s)""", {"t": T, "p": d(21), "c": d(60)})
    if not rows:
        return
    prob = [r for r in rows if r.pend and T <= str(r.pend) <= d(21)]
    cont = [r for r in rows if r.cend and T <= str(r.cend) <= d(60)]
    parts = []
    if prob:
        parts.append("Probation ends: " + names_list([(r.employee_name or r.name) + " " + str(r.pend) for r in sorted(prob, key=lambda x: str(x.pend))], 6) + ".")
    if cont:
        parts.append("Contract ends: " + names_list([(r.employee_name or r.name) + " " + str(r.cend) for r in sorted(cont, key=lambda x: str(x.cend))], 6) + ".")
    emit("upcoming", "Recommendation", "hr_decisions", "people", str(len(prob) + len(cont)) + " probation / contract decisions due",
         " ".join(parts) + " Probation within 21 days, contracts within 60 days.", min(100, 30 + 8 * len(prob) + 5 * len(cont)),
         "Line managers confirm, extend or end each one before the date.", "HR / line managers", value=len(prob) + len(cont))


def hr_leave_unapproved():
    rows = sql("""select name, employee_name, from_date, leave_approver_name ap from `tabLeave Application`
        where docstatus = 0 and status = 'Open' and from_date between %(f)s and %(t)s order by from_date""", {"f": d(-60), "t": d(-1)})
    if len(rows) < 5:
        return
    by = {}
    for r in rows:
        by[r.ap or "no approver"] = by.get(r.ap or "no approver", 0) + 1
    top = sorted([[k, by[k]] for k in by], key=lambda x: -x[1])[:4]
    emit("60d", "Recommendation", "leave_unapproved", "people", str(len(rows)) + " leave requests started but never approved",
         "Leave Applications still open (not submitted) whose leave began in the last 60 days. Waiting most: " + ", ".join([x[0] + " (" + str(x[1]) + ")" for x in top]) + ".",
         min(100, 30 + len(rows) / 2.0), "Approvers approve or reject them, so leave balances and payroll are right.", "HR / approvers", value=len(rows))


def hr_ticket_refunds():
    r = sql("select count(*) n, sum(refund_pending) v from `tabEmployee Vacation Record` where refund_pending > 0")[0]
    if num(r.v) >= 1000:
        emit("pending", "Recommendation", "ticket_refunds", "people", sar(r.v) + " in air-ticket refunds not yet received",
             str(r.n) + " Employee Vacation Records show a refund pending from the airline.", min(100, 20 + num(r.v) / 20000.0 * 80),
             "Claim the refunds from the airlines or the travel agent.", "HR / Admin", value=num(r.v))


# ------------------------------------------------------------------ Production (department "production"): Work Orders and Manufacture entries
def p_work_orders():
    rows = sql("""select name, production_item, item_name, qty, produced_qty, status, planned_start_date ps, planned_end_date pe,
        material_transferred_for_manufacturing mt, sales_order, company, stock_uom from `tabWork Order`
        where docstatus = 1 and status in ('Not Started', 'In Process')""")
    late = []
    stale = []
    waiting = []
    for r in rows:
        r.left = max(0, num(r.qty) - num(r.produced_qty))
        if r.pe and str(r.pe)[:10] < T:
            r.days = U.date_diff(T, r.pe)
            if r.days > 60:
                stale.append(r)
            else:
                late.append(r)
        elif r.status == "Not Started" and num(r.mt) <= 0 and r.ps and str(r.ps)[:10] < d(-7):
            r.days = U.date_diff(T, r.ps)
            waiting.append(r)

    def line(r):
        return (r.item_name or r.production_item) + " " + str(round(r.left, 1)) + " " + (r.stock_uom or "") + " (" + r.name + ", " + str(r.days) + " d" + (", no material issued" if num(r.mt) <= 0 else "") + ")"
    byco = {}
    for r in late:
        if r.company not in byco:
            byco[r.company] = []
        byco[r.company].append(r)
    for c in byco:
        xs = sorted(byco[c], key=lambda x: -x.days)
        emit(c, "Risk", "wo_late", "production", str(len(xs)) + " work orders past their planned finish",
             "Open work orders (not started or in process) whose planned end date passed in the last 60 days: " + names_list([line(r) for r in xs], 6) + ".",
             min(100, 30 + 3 * len(xs) + sum([r.days for r in xs]) / len(xs)), "Ask the production manager for new finish dates and what is blocking each one.", "Production Manager", value=len(xs), company=c)
    for r in sorted([x for x in late if x.sales_order], key=lambda x: -x.days)[:8]:
        emit(r.name, "Risk", "wo_late_customer", "production", (r.item_name or r.production_item) + ": customer order " + r.sales_order + " waits on a late work order",
             r.name + " planned to finish " + str(r.pe)[:10] + " (" + str(r.days) + " days ago); " + str(round(r.left, 1)) + " of " + str(round(num(r.qty), 1)) + " " + (r.stock_uom or "") + " still to make.",
             min(100, 50 + r.days), "Agree a new date with the customer and expedite this work order.", "Production Manager / Sales", "Work Order", r.name, r.days, None, r.company)
    if stale:
        emit("stale", "Recommendation", "wo_stale", "production", str(len(stale)) + " work orders still open 60+ days after their planned finish",
             "Most likely finished or abandoned but never closed, which overstates the production backlog and reserved material: " + names_list([line(r) for r in sorted(stale, key=lambda x: -x.days)], 6) + ".",
             min(100, 20 + len(stale)), "Complete, stop or reschedule each one in ERP.", "Production Manager", value=len(stale))
    if waiting:
        emit("waiting", "Recommendation", "wo_no_material", "production", str(len(waiting)) + " work orders not started: no material issued",
             "Planned to start more than 7 days ago, still Not Started and no material transferred for manufacturing: " + names_list([line(r) for r in sorted(waiting, key=lambda x: -x.days)], 6) + ".",
             min(100, 30 + 3 * len(waiting)), "Issue the material or move the planned start date.", "Production / Stores", value=len(waiting))


def p_output():
    start = U.add_days(today, -((today.weekday() + 1) % 7) - 112)
    rows = sql("""select se.company, se.posting_date dt, sum(sed.amount) v from `tabStock Entry Detail` sed join `tabStock Entry` se on se.name = sed.parent
        where se.docstatus = 1 and se.purpose = 'Manufacture' and sed.is_finished_item = 1 and se.posting_date >= %(f)s and se.posting_date < %(t)s
        group by se.company, se.posting_date""", {"f": str(start), "t": str(U.add_days(start, 112))})
    per = {}
    for r in rows:
        w = int(U.date_diff(r.dt, start) / 7)
        if r.company not in per:
            per[r.company] = [0.0] * 16
        per[r.company][w] = per[r.company][w] + num(r.v)
    for c in per:
        wk = per[c]
        base = sum(wk[:12]) / 12.0
        recent = sum(wk[12:]) / 4.0
        if base >= 50000 and recent < 0.7 * base:
            emit(c, "Risk", "production_output_down", "production", "Production output down " + str(int(round(100 * (1 - recent / base)))) + "% on the usual week",
                 "Finished goods from Manufacture entries: " + sar(recent) + " a week over the last 4 full weeks against " + sar(base) + " a week over the 12 weeks before (" + c + ").",
                 min(100, (1 - recent / base) * 120), "Ask the factory about orders, material and staff behind the drop.", "Production Manager", value=recent, baseline=base, company=c)


def p_unit_cost():
    rows = sql("""select sed.item_code, sed.item_name, se.posting_date, sed.valuation_rate rate, sed.transfer_qty q from `tabStock Entry Detail` sed
        join `tabStock Entry` se on se.name = sed.parent where se.docstatus = 1 and se.purpose = 'Manufacture' and sed.is_finished_item = 1
        and se.posting_date >= %(f)s and sed.transfer_qty > 0 and sed.valuation_rate > 0""", {"f": d(-210)})
    hist = {}
    now30 = {}
    names = {}
    for r in rows:
        names[r.item_code] = r.item_name or r.item_code
        if str(r.posting_date) < d(-30):
            if r.item_code not in hist:
                hist[r.item_code] = []
            hist[r.item_code].append(num(r.rate))
        else:
            x = now30.get(r.item_code) or [0.0, 0.0]
            now30[r.item_code] = [x[0] + num(r.rate) * num(r.q), x[1] + num(r.q)]
    out = []
    for it in now30:
        h = hist.get(it) or []
        if len(h) < 5 or not now30[it][1]:
            continue
        med = median(h)
        unit = now30[it][0] / now30[it][1]
        extra = (unit - med) * now30[it][1]
        if med > 0 and unit >= 1.2 * med and extra >= 5000:
            out.append([it, unit, med, extra, now30[it][1]])
    for x in sorted(out, key=lambda y: -y[3])[:8]:
        emit(x[0], "Anomaly", "production_cost_jump", "production", names[x[0]] + ": unit cost " + pct_txt(100.0 * (x[1] - x[2]) / x[2]) + " on its usual",
             "Made in the last 30 days at " + str(round(x[1], 2)) + " a unit (" + str(round(x[4], 1)) + " units) against a median of " + str(round(x[2], 2)) + " over the 6 months before: " + sar(x[3]) + " more.",
             min(100, 30 + x[3] / 50000.0 * 70), "Check the material prices, scrap and labour booked on these Manufacture entries.", "Production Manager / Costing", "Item", x[0], x[1], x[2])


# ------------------------------------------------------------------ Logistics (department "logistics"): deliveries and fleet
def l_late_orders():
    rows = sql("""select name, customer, customer_name, delivery_date, base_net_total, per_delivered, company from `tabSales Order`
        where docstatus = 1 and status in ('To Deliver and Bill', 'To Deliver') and delivery_date between %(f)s and %(t)s""", {"f": d(-180), "t": d(-3)})
    out = []
    for r in rows:
        r.left = num(r.base_net_total) * (100 - num(r.per_delivered)) / 100.0
        r.days = U.date_diff(T, r.delivery_date)
        if r.left >= 20000:
            out.append(r)
    for r in sorted(out, key=lambda x: -(x.left * min(90, x.days)))[:10]:
        emit(r.name, "Risk", "late_delivery", "logistics", (r.customer_name or r.customer) + ": " + sar(r.left) + " not delivered, " + str(r.days) + " days after the promised date",
             "Sales order " + r.name + " was due for delivery on " + str(r.delivery_date) + "; " + str(int(round(num(r.per_delivered)))) + "% delivered so far.",
             min(100, r.left / 500000.0 * 50 + min(50, r.days)), "Confirm stock and a delivery slot, and tell the customer the new date.", SP_OF.get(r.customer, "") or "Logistics", "Sales Order", r.name, r.left, None, r.company)


def l_unbilled():
    rows = sql("""select name, customer_name, posting_date, base_net_total * (100 - per_billed) / 100 v, company from `tabDelivery Note`
        where docstatus = 1 and status = 'To Bill' and is_return = 0 and posting_date between %(f)s and %(t)s order by posting_date""", {"f": d(-365), "t": d(-7)})
    tot = sum([num(r.v) for r in rows])
    if tot >= 50000:
        top = sorted(rows, key=lambda x: -num(x.v))
        emit("to_bill", "Recommendation", "unbilled_deliveries", "logistics", str(len(rows)) + " delivered notes not invoiced: " + sar(tot),
             "Delivery notes older than 7 days still To Bill: " + names_list([r.name + " " + (r.customer_name or "") + " " + sar(r.v) + " (" + str(r.posting_date) + ")" for r in top], 6) + ".",
             min(100, 30 + tot / 500000.0 * 70), "Raise the sales invoices (or close the notes that will not be billed).", "Accounts / Sales coordinators", value=tot)


def l_vehicle_docs():
    docs = [["registration", "Vehicle registration (Istimara)", "registration_expiry"], ["insurance", "Vehicle insurance", "end_date"], ["mvpi", "Vehicle inspection (MVPI)", "mvpi_date"]]
    cars = sql("""select name, license_plate, model, registration_expiry, end_date, mvpi_date from `tabVehicle`
        where ifnull(custom_vehicle_status, '') in ('', 'Active') and ifnull(custom_for_sale, 0) = 0""")
    for dd in docs:
        gone = []
        due = []
        for c in cars:
            v = c.get(dd[2])
            if not v:
                continue
            left = U.date_diff(v, today)
            label = (c.license_plate or c.name) + ((" " + c.model) if c.model else "")
            if left < 0:
                gone.append([label, left])
            elif left <= 30:
                due.append([label, left])
        if not gone and not due:
            continue
        head = ([str(len(gone)) + " expired"] if gone else []) + ([str(len(due)) + " expire within 30 days"] if due else [])
        emit(dd[0], "Risk", "vehicle_documents", "logistics", dd[1] + ": " + ", ".join(head),
             ("Expired: " + names_list([x[0] + " (" + str(-x[1]) + " d ago)" for x in sorted(gone, key=lambda y: y[1])], 8) + ". " if gone else "")
             + ("Coming: " + names_list([x[0] + " (in " + str(x[1]) + " d)" for x in sorted(due, key=lambda y: y[1])], 8) + ". " if due else "")
             + "Active vehicles not for sale (Vehicle record, field " + dd[2] + ").",
             min(100, 40 + 6 * len(gone) + 3 * len(due)), "Renew them before the vehicles are stopped, or update the Vehicle records.", "Fleet / Admin", value=len(gone), baseline=len(due))


def l_accidents():
    rows = sql("""select va.name, va.employee, e.employee_name, va.vehicle_name, va.liability, va.date, va.amount_status, va.insurance_amount, va.repair_cost
        from `tabVehicle Accident` va left join `tabEmployee` e on e.name = va.employee where va.docstatus < 2 and va.date >= %(f)s""", {"f": d(-365)})
    per = {}
    for r in rows:
        if r.liability == "Ours" and r.employee:
            if r.employee not in per:
                per[r.employee] = []
            per[r.employee].append(r)
    for emp in per:
        xs = per[emp]
        if len(xs) >= 2:
            emit(emp, "Risk", "repeat_accidents", "logistics", (xs[0].employee_name or emp) + ": " + str(len(xs)) + " at-fault accidents in 12 months",
                 "Vehicle Accident records with liability Ours: " + ", ".join([str(x.date) + " " + (x.vehicle_name or "") for x in xs]) + ".",
                 min(100, 40 + 15 * len(xs)), "Driver review and refresher training; consider another role until then.", "Fleet / HR", "Employee", emp, len(xs))
    pend = [r for r in rows if r.amount_status == "Pending" and num(r.insurance_amount) > 0]
    tot = sum([num(r.insurance_amount) for r in pend])
    if tot >= 10000:
        emit("pending", "Recommendation", "insurance_claims", "logistics", sar(tot) + " in accident insurance claims still pending",
             str(len(pend)) + " accidents in the last 12 months with the insurance amount not received: " + names_list([r.name + " " + str(r.date) + " " + sar(r.insurance_amount) for r in sorted(pend, key=lambda x: str(x.date))], 6) + ".",
             min(100, 30 + tot / 100000.0 * 70), "Follow up the claims with the insurer (Najm / Taqdeer reports).", "Fleet / Admin", value=tot)


def l_underused():
    km = {}
    for r in sql("select vehicle, sum(distance_km) km, count(*) n from `tabVehicle Daily Report` where report_date >= %(f)s group by vehicle", {"f": d(-30)}):
        km[r.vehicle] = r
    trips = {}
    for r in sql("select vehicle, count(*) n from `tabDelivery Trip` where docstatus < 2 and departure_time >= %(f)s group by vehicle", {"f": d(-30)}):
        trips[r.vehicle] = r.n
    idle = []
    for v in sql("""select name, license_plate, model, vehicle_service_type st from `tabVehicle` where ifnull(custom_vehicle_status, '') in ('', 'Active')
            and ifnull(custom_for_sale, 0) = 0 and vehicle_service_type = 'Goods Carriage Vehicle'"""):
        k = km.get(v.name)
        if k and k.n >= 10 and num(k.km) < 300 and not trips.get(v.name):
            idle.append([(v.license_plate or v.name) + ((" " + v.model) if v.model else ""), num(k.km)])
    if len(idle) >= 2:
        emit("30d", "Recommendation", "underused_vehicles", "logistics", str(len(idle)) + " goods vehicles almost unused for 30 days",
             "Tracked (Vehicle Daily Report) but under 300 km and no delivery trip in the last 30 days: " + names_list([x[0] + " " + str(int(x[1])) + " km" for x in sorted(idle, key=lambda y: y[1])], 8) + ".",
             min(100, 30 + 8 * len(idle)), "Move them to busier sites, or sell or return them.", "Fleet Manager", value=len(idle))


def l_delivery_volume():
    start = U.add_days(today, -((today.weekday() + 1) % 7) - 91)
    rows = sql("select posting_date dt, count(*) n from `tabDelivery Note` where docstatus = 1 and is_return = 0 and posting_date >= %(f)s and posting_date < %(t)s group by posting_date",
               {"f": str(start), "t": str(U.add_days(start, 91))})
    wk = [0] * 13
    for r in rows:
        w = int(U.date_diff(r.dt, start) / 7)
        wk[w] = wk[w] + r.n
    med = median(wk[:12])
    x = wk[12]
    if med >= 20 and abs(x - med) > 0.35 * med:
        last = str(U.add_days(start, 84))
        emit("week|" + last, "Anomaly", "delivery_volume", "logistics", "Deliveries in the week of " + last + " " + ("below" if x < med else "above") + " normal: " + str(x) + " notes",
             "Median of the 12 weeks before: " + str(int(med)) + " delivery notes a week. The week is outside ± 35%.",
             min(100, abs(x - med) / med * 80), "Check whether trucks, drivers or stock held deliveries back." if x < med else "Check the fleet and drivers can keep up.", "Logistics Manager", value=x, baseline=med)


# ------------------------------------------------------------------ run and store
# ── Financial comments: General Ledger per company, the same figures as the "BS - P&L compare" tab (server script ceo_finance).
# The last complete month against the month before, and the year to date against the same period last year.
# Revenue = Income; cost of sales = Cost of Goods Sold accounts / "Cost of Sale" groups; tax & zakat = zakat / tax-on-profit
# expense accounts; expenses = the rest. Balance sheet = ledger balances at each month end.
FIN = {"min_revenue": 100000, "margin_drop_pts": 3, "revenue_ytd_down": -10, "revenue_ytd_up": 15, "cogs_gap_pts": 5,
       "expense_jump": 1.25, "expense_jump_min": 100000, "cash_drop": -15, "cash_drop_min": 500000, "dso_up_days": 10, "dso_min": 45,
       "inventory_up": 10, "inventory_up_min": 1000000, "leverage": 1.0, "net_margin_drop_pts": 3}


def fin_months():
    mf = U.get_first_day(U.add_months(today, -1))
    out = [mf]
    for i in range(1, 4):
        out.append(U.get_first_day(U.add_months(mf, -i)))
    return out


MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


# date.strftime imports a module inside, which the Server Script sandbox refuses
def mlabel(dt):
    return MON[dt.month - 1] + " " + str(dt.year)


def pct_txt(v):
    return ("+" if v > 0 else "") + str(round(v, 1)) + "%"


def c_financial():
    ms = fin_months()
    mf = ms[0]
    mt = U.get_last_day(mf)
    pt = U.get_last_day(ms[1])
    yf = U.getdate(str(mf.year) + "-01-01")
    lyf = U.getdate(str(mf.year - 1) + "-01-01")
    lyt = U.add_years(mt, -1)
    mon = mlabel(mf)
    pmon = mlabel(ms[1])
    P = {"m0": str(mf), "mt": str(mt), "m1": str(ms[1]), "m2": str(ms[2]), "m3": str(ms[3]), "pt": str(pt), "yf": str(yf), "lyf": str(lyf), "lyt": str(lyt)}
    groups = sql("select company, lft, rgt, lower(account_name) as n from `tabAccount` where is_group = 1 and root_type = 'Expense'")
    cogs_g = [g for g in groups if "cost of sale" in g.n or "cost of goods" in g.n]
    tax_g = [g for g in groups if "zak" in g.n or "tax on profit" in g.n or "tax or zak" in g.n]

    def inside(a, gs):
        for g in gs:
            if g.company == a.company and a.lft > g.lft and a.rgt < g.rgt:
                return True
        return False

    acc = {}
    for a in sql("select name, company, lft, rgt, root_type, account_type, lower(account_name) as n from `tabAccount` where is_group = 0"):
        line = ""
        if a.root_type == "Income":
            line = "revenue"
        elif a.root_type == "Expense":
            if a.account_type == "Cost of Goods Sold" or inside(a, cogs_g):
                line = "cogs"
            elif inside(a, tax_g) or "zak" in a.n or "tax on profit" in a.n:
                line = "tax"
            else:
                line = "expenses"
        acc[a.name] = {"root": a.root_type, "type": a.account_type or "", "line": line}
    cos = {}

    def co(c):
        if c not in cos:
            z = {}
            for k in ["m", "p", "q", "r3", "y", "ly"]:
                z[k] = {"revenue": 0.0, "cogs": 0.0, "expenses": 0.0, "tax": 0.0}
            for k in ["bm", "bp"]:
                z[k] = {"cash": 0.0, "receivables": 0.0, "inventory": 0.0, "liabilities": 0.0, "equity": 0.0}
            cos[c] = z
        return cos[c]

    # P&L: m = last month, p = month before, q = the 3 months before last month, r3 = the last 3 months, y = YTD, ly = same period last year
    for r in sql("""select company, account,
            sum(case when posting_date between %(m0)s and %(mt)s then debit - credit else 0 end) as m,
            sum(case when posting_date between %(m1)s and %(pt)s then debit - credit else 0 end) as p,
            sum(case when posting_date >= %(m3)s and posting_date < %(m0)s then debit - credit else 0 end) as q,
            sum(case when posting_date >= %(m2)s and posting_date <= %(mt)s then debit - credit else 0 end) as r3,
            sum(case when posting_date between %(yf)s and %(mt)s then debit - credit else 0 end) as y,
            sum(case when posting_date between %(lyf)s and %(lyt)s then debit - credit else 0 end) as ly
            from `tabGL Entry` where is_cancelled = 0 and voucher_type != 'Period Closing Voucher' and posting_date between %(lyf)s and %(mt)s
            group by company, account""", P):
        a = acc.get(r.account)
        if not a or not a["line"]:
            continue
        z = co(r.company)
        sign = -1.0 if a["line"] == "revenue" else 1.0
        for k in ["m", "p", "q", "r3", "y", "ly"]:
            z[k][a["line"]] = z[k][a["line"]] + sign * num(r.get(k))
    # balance sheet at the two month ends
    for r in sql("""select company, account, sum(debit - credit) as bm, sum(case when posting_date <= %(pt)s then debit - credit else 0 end) as bp
            from `tabGL Entry` where is_cancelled = 0 and posting_date <= %(mt)s group by company, account""", P):
        a = acc.get(r.account)
        if not a:
            continue
        z = co(r.company)
        for k in ["bm", "bp"]:
            v = num(r.get(k))
            b = z[k]
            if a["root"] == "Asset":
                if a["type"] in ["Bank", "Cash"]:
                    b["cash"] = b["cash"] + v
                elif a["type"] == "Receivable":
                    b["receivables"] = b["receivables"] + v
                elif a["type"] == "Stock":
                    b["inventory"] = b["inventory"] + v
            elif a["root"] == "Liability":
                b["liabilities"] = b["liabilities"] - v
            elif a["root"] in ["Equity", "Income", "Expense"]:
                b["equity"] = b["equity"] - v
    abbr = {}
    for c in frappe.get_all("Company", fields=["name", "abbr"]):
        abbr[c.name] = c.abbr or c.name

    def gp(x):
        return x["revenue"] - x["cogs"]

    def net(x):
        return gp(x) - x["expenses"] - x["tax"]

    def margin(v, x):
        return 100.0 * v / x["revenue"] if x["revenue"] else None

    def growth(a, b):
        return 100.0 * (b - a) / abs(a) if a else None

    for c in cos:
        z = cos[c]
        m = z["m"]
        p = z["p"]
        y = z["y"]
        ly = z["ly"]
        bm = z["bm"]
        bp = z["bp"]
        n = abbr.get(c) or c
        if m["revenue"] < FIN["min_revenue"] and y["revenue"] < FIN["min_revenue"]:
            continue
        # profitability
        gm = margin(gp(m), m)
        gpv = margin(gp(p), p)
        if gm is not None and gpv is not None and p["revenue"] >= FIN["min_revenue"] and m["revenue"] >= FIN["min_revenue"] and gpv - gm >= FIN["margin_drop_pts"]:
            emit(c, "Financial Comment", "fin_margin_drop", "finance", n + ": gross margin fell to " + str(round(gm, 1)) + "% in " + mon,
                 "Gross margin " + str(round(gm, 1)) + "% in " + mon + " against " + str(round(gpv, 1)) + "% in " + pmon + " (revenue " + sar(m["revenue"]) + ", cost of sales " + sar(m["cogs"]) + ").",
                 40 + (gpv - gm) * 5, "Review selling prices and purchase costs of the largest items sold this month.", "Finance Manager / Sales", "Company", c, gm, gpv, c)
        if m["revenue"] >= FIN["min_revenue"] and net(m) < 0:
            emit(c, "Financial Comment", "fin_net_loss", "finance", n + ": net loss of " + sar(-net(m)) + " in " + mon,
                 "Revenue " + sar(m["revenue"]) + ", cost of sales " + sar(m["cogs"]) + ", expenses " + sar(m["expenses"]) + ", tax & zakat " + sar(m["tax"]) + ". " + pmon + " result: " + sar(net(p)) + ".",
                 60 + min(40, -net(m) / max(m["revenue"], 1) * 100), "Find which cost line moved: compare the month in BS - P&L compare.", "Finance Manager", "Company", c, net(m), net(p), c)
        ny = margin(net(y), y)
        nly = margin(net(ly), ly)
        if ny is not None and nly is not None and ly["revenue"] >= FIN["min_revenue"] and nly - ny >= FIN["net_margin_drop_pts"]:
            emit(c, "Financial Comment", "fin_net_margin_ytd", "finance", n + ": net margin " + str(round(ny, 1)) + "% this year, " + str(round(nly, 1)) + "% last year",
                 "Year to date " + mon + ": net profit " + sar(net(y)) + " on revenue " + sar(y["revenue"]) + "; same period last year " + sar(net(ly)) + " on " + sar(ly["revenue"]) + ".",
                 40 + (nly - ny) * 4, "Look at which costs grew faster than revenue this year.", "Finance Manager", "Company", c, ny, nly, c)
        rg = growth(ly["revenue"], y["revenue"])
        cg = growth(ly["cogs"], y["cogs"])
        if rg is not None and cg is not None and ly["revenue"] >= FIN["min_revenue"] and cg - rg >= FIN["cogs_gap_pts"]:
            emit(c, "Financial Comment", "fin_cogs_vs_revenue", "finance", n + ": cost of sales up " + pct_txt(cg) + ", revenue " + pct_txt(rg) + " this year",
                 "Year to date " + mon + " against the same period last year: cost of sales " + sar(ly["cogs"]) + " → " + sar(y["cogs"]) + ", revenue " + sar(ly["revenue"]) + " → " + sar(y["revenue"]) + ".",
                 40 + (cg - rg) * 2, "Check supplier prices and discounts given; margins are being squeezed.", "Procurement / Sales", "Company", c, cg, rg, c)
        base = z["q"]["expenses"] / 3.0
        if base > 0 and m["expenses"] >= FIN["expense_jump"] * base and m["expenses"] - base >= FIN["expense_jump_min"]:
            emit(c, "Financial Comment", "fin_expense_jump", "finance", n + ": expenses " + sar(m["expenses"]) + " in " + mon + ", " + str(round(m["expenses"] / base, 1)) + "× the usual",
                 "Operating expenses (excluding cost of sales and tax) against an average of " + sar(base) + " a month over the 3 months before.",
                 35 + min(60, (m["expenses"] / base - 1) * 60), "Open the expense accounts that grew in the General Ledger.", "Finance Manager", "Company", c, m["expenses"], base, c)
        # growth
        if rg is not None and ly["revenue"] >= FIN["min_revenue"]:
            if rg <= FIN["revenue_ytd_down"]:
                emit(c, "Financial Comment", "fin_revenue_ytd", "finance", n + ": revenue " + pct_txt(rg) + " this year",
                     "Year to date " + mon + ": " + sar(y["revenue"]) + " against " + sar(ly["revenue"]) + " in the same period last year.",
                     40 + min(60, -rg * 1.5), "Review the customers and divisions behind the drop.", "Sales Manager", "Company", c, y["revenue"], ly["revenue"], c)
            elif rg >= FIN["revenue_ytd_up"]:
                emit(c, "Financial Comment", "fin_revenue_ytd", "finance", n + ": revenue " + pct_txt(rg) + " this year",
                     "Year to date " + mon + ": " + sar(y["revenue"]) + " against " + sar(ly["revenue"]) + " in the same period last year. Gross margin " + str(round(margin(gp(y), y) or 0, 1)) + "%.",
                     30 + min(50, rg), "Keep stock and collections in step with the growth.", "Sales / Finance", "Company", c, y["revenue"], ly["revenue"], c)
        # cash and balance sheet
        cgr = growth(bp["cash"], bm["cash"])
        if cgr is not None and bp["cash"] > 0 and cgr <= FIN["cash_drop"] and bp["cash"] - bm["cash"] >= FIN["cash_drop_min"]:
            emit(c, "Financial Comment", "fin_cash_drop", "finance", n + ": cash & bank down " + pct_txt(cgr) + " in " + mon,
                 sar(bp["cash"]) + " at the end of " + pmon + " → " + sar(bm["cash"]) + " at the end of " + mon + ". Receivables " + sar(bm["receivables"]) + ".",
                 45 + min(55, -cgr), "Plan collections and payments for the coming weeks.", "Finance Manager", "Company", c, bm["cash"], bp["cash"], c)
        r3 = z["r3"]["revenue"]
        q3 = z["q"]["revenue"]
        if r3 > 0 and q3 > 0:
            dso = bm["receivables"] / (r3 / 91.0)
            dso_p = bp["receivables"] / (q3 / 91.0)
            if dso >= FIN["dso_min"] and dso - dso_p >= FIN["dso_up_days"]:
                emit(c, "Financial Comment", "fin_dso_up", "finance", n + ": customers take " + str(int(round(dso))) + " days to pay (" + str(int(round(dso_p))) + " a month ago)",
                     "Receivables " + sar(bm["receivables"]) + " against revenue of " + sar(z["r3"]["revenue"]) + " in the last 3 months; a month earlier " + sar(bp["receivables"]) + " against " + sar(q3) + ".",
                     40 + min(60, (dso - dso_p) * 2), "Chase the oldest invoices and review credit limits.", "Credit Controller", "Company", c, dso, dso_p, c)
        ig = growth(bp["inventory"], bm["inventory"])
        rmg = growth(p["revenue"], m["revenue"])
        if ig is not None and bp["inventory"] > 0 and ig >= FIN["inventory_up"] and bm["inventory"] - bp["inventory"] >= FIN["inventory_up_min"] and (rmg is None or rmg <= 0):
            emit(c, "Financial Comment", "fin_inventory_build", "finance", n + ": inventory up " + pct_txt(ig) + " while revenue " + (pct_txt(rmg) if rmg is not None else "is flat"),
                 "Stock " + sar(bp["inventory"]) + " → " + sar(bm["inventory"]) + " (" + pmon + " → " + mon + "); revenue " + sar(p["revenue"]) + " → " + sar(m["revenue"]) + ".",
                 40 + min(60, ig * 2), "Slow purchasing of slow-moving items until sales catch up.", "Procurement / Stores", "Company", c, bm["inventory"], bp["inventory"], c)
        if bm["equity"] <= 0 or bm["liabilities"] / bm["equity"] >= FIN["leverage"]:
            lev = bm["liabilities"] / bm["equity"] if bm["equity"] > 0 else None
            emit(c, "Financial Comment", "fin_leverage", "finance", n + ": " + ("equity is negative" if lev is None else "liabilities " + str(round(lev, 2)) + "× equity"),
                 "At the end of " + mon + ": total liabilities " + sar(bm["liabilities"]) + ", total equity " + sar(bm["equity"]) + " (a month earlier " + sar(bp["liabilities"]) + " / " + sar(bp["equity"]) + ").",
                 90 if lev is None else 40 + min(50, (lev - 1) * 40), "Review borrowing, supplier credit and amounts due to group companies.", "Finance Manager / CEO", "Company", c, lev, None, c)


def run_rules():
    safe("customers", sales_people)
    safe("ar", load_ar)
    for spec in [["target_pace", r_target_pace], ["customer_payment_risk", r_customer_risk], ["cash_outlook", r_cash], ["supplier_delay", r_supplier_delay],
                 ["stockout", r_stockout], ["salesperson_slump", r_slump], ["dormant_customer", o_dormant], ["quote_to_chase", o_quotes], ["cross_sell", o_cross_sell],
                 ["credit_increase", o_credit], ["slow_stock", o_old_stock], ["daily_band", a_daily], ["price_leak", a_prices], ["duplicate_bill", a_dup_bills],
                 ["expense_spike", a_expenses], ["credit_note_spike", a_credit_notes], ["manual_journal", a_journals], ["collection_calls", c_call_list],
                 ["credit_hold", c_credit_hold], ["reorder_list", c_reorder], ["todo_backlog", c_todo], ["supplier_price_gap", c_supplier_prices],
                 ["expense_growth", c_expense_growth], ["quote_followup", c_quote_discipline], ["financial", c_financial],
                 ["hr_documents", hr_documents], ["vacation", hr_vacation], ["attrition", hr_attrition], ["payroll", hr_payroll], ["hr_decisions", hr_decisions],
                 ["leave_unapproved", hr_leave_unapproved], ["ticket_refunds", hr_ticket_refunds],
                 ["work_orders", p_work_orders], ["production_output", p_output], ["production_cost", p_unit_cost],
                 ["late_delivery", l_late_orders], ["unbilled_deliveries", l_unbilled], ["vehicle_documents", l_vehicle_docs], ["accidents", l_accidents],
                 ["underused_vehicles", l_underused], ["delivery_volume", l_delivery_volume]]:
        safe(spec[0], spec[1])


def run_all():
    run_rules()
    existing = {}
    for r in frappe.get_all("CEO Signal", fields=["name", "signal_key", "status", "status_on", "last_seen"], limit_page_length=0):
        existing[r.signal_key] = r
    # An Actioned signal comes back as Open when the same problem is still detected 7 days after it was marked
    # Actioned, or when it had cleared (not detected for a day) and is detected again.
    week_ago = U.add_days(now, -7)
    day_ago = U.add_days(now, -1)
    reopened = 0
    seen = {}
    for s in EMIT:
        if s["signal_key"] in seen:
            continue
        seen[s["signal_key"]] = 1
        ex = existing.get(s["signal_key"])
        vals = {"title": s["title"], "kind": s["kind"], "rule": s["rule"], "department": s["department"], "explanation": s["explanation"], "score": s["score"],
                "action_hint": s["action_hint"], "owner_hint": s["owner_hint"], "subject_doctype": s["subject_doctype"], "subject_name": s["subject_name"],
                "value": num(s["value"]), "baseline": num(s["baseline"]), "company": s["company"], "last_seen": now}
        if ex:
            if ex.status == "Resolved":
                vals["status"] = "Open"
            elif ex.status == "Actioned":
                still = ex.status_on and U.get_datetime(ex.status_on) <= week_ago
                recurred = ex.last_seen and U.get_datetime(ex.last_seen) <= day_ago
                if still or recurred:
                    vals["status"] = "Open"
                    vals["status_on"] = now
                    vals["status_note"] = "Back: still detected 7 days after it was marked Actioned" if still else "Back: detected again after it had cleared"
                    reopened = reopened + 1
            frappe.db.set_value("CEO Signal", ex.name, vals, update_modified=False)
        else:
            vals["doctype"] = "CEO Signal"
            vals["signal_key"] = s["signal_key"]
            vals["status"] = "Open"
            vals["first_seen"] = now
            frappe.get_doc(vals).insert(ignore_permissions=True)
    resolved = []
    for k in existing:
        r = existing[k]
        if k != "system::run" and k not in seen and r.status in ["Open", "Seen"]:
            frappe.db.set_value("CEO Signal", r.name, {"status": "Resolved", "status_on": now}, update_modified=False)
            resolved.append(r.name)
    # no longer detected: nothing left for the assignees to do
    try:
        close_todos(resolved, "Cancelled", None)
    except Exception as e:
        ERRS["auto_assign"] = ("closing ToDos: " + str(e))[:300]
    auto = auto_assign(None)
    info = {"title": "Signals run", "kind": "System", "rule": "system::run", "department": "", "explanation": json.dumps({"errors": ERRS, "emitted": len(seen), "resolved": len(resolved), "reopened": reopened, "auto_assigned": auto}),
            "score": 0, "last_seen": now, "status": "Resolved"}
    if existing.get("system::run"):
        frappe.db.set_value("CEO Signal", existing["system::run"].name, info, update_modified=False)
    else:
        info["doctype"] = "CEO Signal"
        info["signal_key"] = "system::run"
        info["first_seen"] = now
        frappe.get_doc(info).insert(ignore_permissions=True)


# ------------------------------------------------------------------ auto-assign and the assignee's "Actioned"
def html_esc(s):
    return str(s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def users_of(raw):
    try:
        v = json.loads(raw or "[]")
    except Exception:
        v = []
    return [u for u in v if u] if isinstance(v, list) else []


def can_edit_auto():
    return user in CFG["users"] or len([r for r in roles if r in ["CEO", "System Manager"]]) > 0


def is_bdm(designation):
    x = (designation or "").lower()
    return "business development" in x or x.startswith("bdm")


# active employees with an enabled ERP user: who signals can be assigned to
def people_list():
    out = []
    for e in sql("""select e.employee_name, e.user_id, e.designation, e.department from `tabEmployee` e join `tabUser` u on u.name = e.user_id
            where e.status = 'Active' and u.enabled = 1 order by e.employee_name"""):
        out.append({"user": e.user_id, "name": (e.employee_name or e.user_id).strip(), "designation": e.designation or "", "department": e.department or "",
                    "bdm": 1 if is_bdm(e.designation) else 0})
    return out


def full_names(us):
    m = {}
    if us:
        for r in sql("select name, full_name from `tabUser` where name in %(u)s", {"u": us}):
            m[r.name] = r.full_name or r.name
    return m


# rule -> users, for the enabled Auto Assign rows (only: limit to these rules)
def auto_cfg(only):
    out = {}
    for r in frappe.get_all(AUTO_DT, fields=["signal_rule", "assign_to", "enabled"], limit_page_length=0):
        us = users_of(r.assign_to)
        if r.enabled and us and r.signal_rule in RULES and (not only or r.signal_rule in only):
            out[r.signal_rule] = us
    return out


# Open ToDos on these signals: the assignee's own one becomes "Closed" (keep = that user), everyone else's gets `status`.
def close_todos(names, status, keep):
    if not names:
        return
    for t in sql("""select name, allocated_to from `tabToDo` where reference_type = 'CEO Signal' and status = 'Open' and reference_name in %(n)s""", {"n": names}):
        d = frappe.get_doc("ToDo", t.name)
        d.status = "Closed" if keep and t.allocated_to == keep else status
        d.save(ignore_permissions=True)


def assign_one(s, u, who):
    desc = ("Assigned automatically (CEO auto-assign) · " + html_esc(s.kind) + ": " + html_esc(s.title) + "<br>Why: " + html_esc(s.explanation)
            + ("<br>Suggested action: " + html_esc(s.action_hint) if s.action_hint else "") + "<br>Open My Sales to mark it Actioned and write what you did.")
    if frappe.call:
        # the ERP's own Assign: ToDo, share with the assignee, bell notification (same call as the Assign button)
        frappe.call("frappe.desk.form.assign_to.add", doctype="CEO Signal", name=s.name, assign_to=json.dumps([u]), description=desc, priority="High")
    else:
        frappe.get_doc({"doctype": "ToDo", "allocated_to": u, "reference_type": "CEO Signal", "reference_name": s.name, "description": desc,
                        "priority": "High", "status": "Open", "date": T}).insert(ignore_permissions=True)
        if not frappe.db.exists("DocShare", {"user": u, "share_doctype": "CEO Signal", "share_name": s.name}):
            sh = frappe.get_doc({"doctype": "DocShare", "user": u, "share_doctype": "CEO Signal", "share_name": s.name, "read": 1})
            sh.flags.ignore_share_permission = True
            sh.insert(ignore_permissions=True)
        frappe.get_doc({"doctype": "Notification Log", "for_user": u, "type": "Assignment", "document_type": "CEO Signal", "document_name": s.name,
                        "subject": "CEO signal assigned to you: " + html_esc(s.title), "email_content": desc}).insert(ignore_permissions=True)
    # from the scheduler the ToDo says "assigned by Administrator": show the CEO instead, who also gets the "Actioned" notice
    for t in frappe.get_all("ToDo", filters={"reference_type": "CEO Signal", "reference_name": s.name, "allocated_to": u, "status": "Open", "assigned_by": ["in", ["Administrator", ""]]}, fields=["name"]):
        frappe.db.set_value("ToDo", t.name, "assigned_by", CFG["users"][0], update_modified=False)
    frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "CEO Signal", "reference_name": s.name,
                    "content": html_esc("Assigned to " + who + " (" + u + ") automatically"), "comment_email": CFG["users"][0], "comment_by": "Auto-assign"}).insert(ignore_permissions=True)


# Assign every Open / Seen signal of the configured types to its users, unless they already have an open ToDo on it.
def auto_assign(only):
    try:
        cfg = auto_cfg(only)
    except Exception as e:
        ERRS["auto_assign"] = str(e)[:300]
        return 0
    if not cfg:
        return 0
    sigs = sql("""select name, rule, title, kind, explanation, action_hint from `tabCEO Signal` where status in ('Open', 'Seen') and rule in %(r)s""", {"r": list(cfg.keys())})
    have = {}
    if sigs:
        for t in sql("""select reference_name, allocated_to from `tabToDo` where reference_type = 'CEO Signal' and status = 'Open' and reference_name in %(n)s""", {"n": [s.name for s in sigs]}):
            have[t.reference_name + "|" + t.allocated_to] = 1
    allu = []
    for k in cfg:
        allu = allu + cfg[k]
    names = full_names(list(set(allu)))
    n = 0
    for s in sigs:
        for u in cfg[s.rule]:
            if have.get(s.name + "|" + u):
                continue
            try:
                assign_one(s, u, names.get(u) or u)
                have[s.name + "|" + u] = 1
                n = n + 1
            except Exception as e:
                ERRS["auto_assign"] = (u + ": " + str(e))[:300]
    return n


def auto_payload():
    rows = {}
    for r in frappe.get_all(AUTO_DT, fields=["signal_rule", "assign_to", "enabled", "modified", "modified_by"], limit_page_length=0):
        rows[r.signal_rule] = r
    counts = {}
    for r in sql("select rule, count(*) as n from `tabCEO Signal` where status in ('Open', 'Seen') group by rule"):
        counts[r.rule] = r.n
    types = []
    for k in RULES:
        x = RULES[k]
        c = rows.get(k)
        types.append({"rule": k, "label": x[0], "kind": x[1], "department": x[2], "open": counts.get(k) or 0, "users": users_of(c.assign_to) if c and c.enabled else [],
                      "changed": str(c.modified)[:16] if c else "", "changed_by": c.modified_by if c else ""})
    return {"types": types, "people": people_list(), "can_edit": 1 if can_edit_auto() else 0}


def last_run():
    r = sql("select last_seen, explanation from `tabCEO Signal` where signal_key = 'system::run' limit 1")
    return r[0] if r else None


def unescape(s):
    for pair in [["&lt;", "<"], ["&gt;", ">"], ["&quot;", '"'], ["&#39;", "'"], ["&#x27;", "'"], ["&nbsp;", " "], ["&amp;", "&"]]:
        s = s.replace(pair[0], pair[1])
    return s


# Who each signal was sent to: the block writes one Comment per employee, "Assigned to <name> (<user>) in Durar Messenger[: <note>]"
# or "Justification requested from <name> (<user>) in Durar Messenger[: <note>]", on the CEO Signal after the message is delivered;
# auto-assign writes "Assigned to <name> (<user>) automatically".
# Oldest first, so the last one is the latest.
def attach_assignments(rows):
    names = [r.name for r in rows]
    if not names:
        return
    by = {}
    for c in sql("""select reference_name, content, creation, owner from `tabComment` where reference_doctype = 'CEO Signal'
            and comment_type = 'Comment' and reference_name in %(n)s and (content like %(p)s or content like %(j)s) order by creation""",
                 {"n": names, "p": "%Assigned to %", "j": "%Justification requested from %"}):
        text = unescape(U.strip_html(c.content or "")).strip()
        kind = "assign"
        lead = "Assigned to "
        at = text.find(lead)
        if at < 0:
            kind = "justify"
            lead = "Justification requested from "
            at = text.find(lead)
        end = text.find(" in Durar Messenger")
        tail = 19
        if end < 0:
            end = text.find(" automatically")
            tail = 14
        if at < 0 or end < 0:
            continue
        who = text[at + len(lead):end]
        cut = who.rfind(" (")
        to_user = who[cut + 2:-1] if cut > 0 and who.endswith(")") else ""
        rest = text[end + tail:]
        item = {"type": kind, "to": who[:cut] if cut > 0 else who, "user": to_user, "on": str(c.creation)[:16], "by": c.owner, "auto": 1 if tail == 14 else 0,
                "note": rest[2:].strip()[:500] if rest.startswith(": ") else ""}
        if c.reference_name not in by:
            by[c.reference_name] = []
        by[c.reference_name].append(item)
    for r in rows:
        r["assignments"] = by.get(r.name) or []


if action == "scheduled":
    run_all()
elif action == "preview":
    if user not in CFG["users"] and len([r for r in roles if r in ["CEO", "System Manager"]]) == 0:
        frappe.throw("Only the CEO or a System Manager can preview the rules.", title="Not Permitted")
    run_rules()
    only = fd.get("rules") or ""
    keep = [s for s in EMIT if not only or s["rule"] in only.split(",")]
    frappe.response["message"] = {"signals": keep, "errors": ERRS, "count": len(EMIT)}
elif action == "set_status":
    if user not in CFG["users"] and len([r for r in roles if r in ["CEO", "System Manager", "Finance Manager"]]) == 0:
        frappe.throw("Only the CEO, the Finance Manager or a System Manager can change a signal's status.", title="Not Permitted")
    name = fd.get("name") or ""
    st = fd.get("status") or ""
    if st not in ["Open", "Seen", "Actioned", "Dismissed"]:
        frappe.throw("Invalid status.")
    if not frappe.db.exists("CEO Signal", name):
        frappe.throw("Signal not found.")
    frappe.db.set_value("CEO Signal", name, {"status": st, "status_by": user, "status_on": now, "status_note": (fd.get("note") or "")[:500]})
    # handled by the CEO: the assignees' open ToDos are closed (Actioned) or cancelled (Dismissed)
    if st in ["Actioned", "Dismissed"]:
        close_todos([name], "Closed" if st == "Actioned" else "Cancelled", None)
    frappe.response["message"] = {"name": name, "status": st}
elif action == "auto_rules":
    frappe.response["message"] = auto_payload()
elif action == "set_auto":
    if not can_edit_auto():
        frappe.throw("Only the CEO or a System Manager can change auto-assignment.", title="Not Permitted")
    rules = [r.strip() for r in (fd.get("rules") or "").split(",") if r.strip()]
    if not rules or len([r for r in rules if r not in RULES]):
        frappe.throw("Unknown signal type.")
    try:
        picked = json.loads(fd.get("users") or "[]")
    except Exception:
        picked = None
    if not isinstance(picked, list):
        frappe.throw("Invalid list of employees.")
    valid = {}
    for p in people_list():
        valid[p["user"]] = 1
    us = []
    for u in picked:
        if not valid.get(u):
            frappe.throw("Not an active employee with an ERP user: " + str(u))
        if u not in us:
            us.append(u)
    for r in rules:
        vals = {"assign_to": json.dumps(us), "enabled": 1 if us else 0, "label": RULES[r][0], "kind": RULES[r][1], "department": RULES[r][2]}
        ex = frappe.db.get_value(AUTO_DT, {"signal_rule": r}, "name")
        if ex:
            frappe.db.set_value(AUTO_DT, ex, vals)
        else:
            vals["doctype"] = AUTO_DT
            vals["signal_rule"] = r
            frappe.get_doc(vals).insert(ignore_permissions=True)
    n = auto_assign(rules) if us else 0
    out = auto_payload()
    out["assigned"] = n
    out["errors"] = ERRS
    frappe.response["message"] = out
elif action == "mine":
    rows = sql("""select s.name, s.title, s.kind, s.rule, s.department, s.status, s.score, s.explanation, s.action_hint, s.subject_doctype, s.subject_name,
        s.first_seen, t.description, t.assigned_by, t.creation as assigned_on, ifnull(u.full_name, t.assigned_by) as assigned_by_name
        from `tabToDo` t join `tabCEO Signal` s on s.name = t.reference_name left join `tabUser` u on u.name = t.assigned_by
        where t.reference_type = 'CEO Signal' and t.allocated_to = %(u)s and t.status = 'Open' and s.status in ('Open', 'Seen')
        order by t.creation desc limit 200""", {"u": user})
    out = []
    got = {}
    for r in rows:
        if not got.get(r.name):
            got[r.name] = 1
            out.append(r)
    attach_assignments(out)
    for r in out:
        own = [a for a in r.assignments if a["user"] == user]
        r["note"] = own[-1]["note"] if own else ""
        r["auto"] = own[-1]["auto"] if own else 0
        r["description"] = unescape(U.strip_html((r.description or "").replace("<br>", "\n")))[:1500]
        r["assignments"] = []
    cnt = sql("select count(*) as n from `tabCEO Signal` where status = 'Actioned' and status_by = %(u)s and status_on >= %(c)s", {"u": user, "c": U.add_days(now, -30)})
    frappe.response["message"] = {"signals": out, "done_30d": cnt[0].n if cnt else 0, "asof": T}
elif action == "done":
    name = fd.get("name") or ""
    note = (fd.get("note") or "").strip()
    if len(note) < 10:
        frappe.throw("Write what you did (at least 10 characters).")
    s = frappe.db.get_value("CEO Signal", name, ["name", "title", "status"], as_dict=True)
    if not s:
        frappe.throw("Signal not found.")
    todos = frappe.get_all("ToDo", filters={"reference_type": "CEO Signal", "reference_name": name, "status": "Open"}, fields=["name", "allocated_to", "assigned_by"])
    if not len([t for t in todos if t.allocated_to == user]) and not can_edit_auto():
        frappe.throw("This signal is not assigned to you.", title="Not Permitted")
    who = full_names([user]).get(user) or user
    st = s.status
    if st in ["Open", "Seen"]:
        st = "Actioned"
        frappe.db.set_value("CEO Signal", name, {"status": st, "status_by": user, "status_on": now, "status_note": note[:1000]})
    close_todos([name], "Cancelled", user)
    frappe.get_doc({"doctype": "Comment", "comment_type": "Comment", "reference_doctype": "CEO Signal", "reference_name": name,
                    "content": html_esc("Actioned by " + who + " (" + user + "): " + note[:1500]), "comment_email": user, "comment_by": who}).insert(ignore_permissions=True)
    # tell whoever assigned it (and the CEO's account) what was done
    tell = []
    for x in [t.assigned_by for t in todos] + CFG["users"]:
        if x and x not in tell and x not in [user, "Administrator", "Guest"]:
            tell.append(x)
    for x in tell:
        try:
            frappe.get_doc({"doctype": "Notification Log", "for_user": x, "from_user": user, "type": "Alert", "document_type": "CEO Signal", "document_name": name,
                            "subject": html_esc(who + " actioned: " + s.title), "email_content": html_esc(note[:1500])}).insert(ignore_permissions=True)
        except Exception:
            pass
    frappe.response["message"] = {"name": name, "status": st}
else:
    lr = last_run()
    ran = 0
    if action == "refresh" or (not lr) or (not lr.last_seen) or U.time_diff_in_hours(now, lr.last_seen) >= CFG["stale_hours"]:
        run_all()
        ran = 1
        lr = last_run()
    rows = sql("""select name, title, kind, rule, department, company, status, score, explanation, action_hint, owner_hint, subject_doctype, subject_name,
        value, baseline, first_seen, last_seen, status_by, status_on, status_note,
        ifnull((select full_name from `tabUser` where name = status_by), status_by) as status_by_name from `tabCEO Signal`
        where kind != 'System' and status in ('Open', 'Seen', 'Actioned', 'Dismissed') order by score desc limit 500""")
    cutoff = U.add_days(now, -30)
    rows = [r for r in rows if r.status in ["Open", "Seen"] or (r.status_on and r.status_on >= cutoff)]
    attach_assignments(rows)
    meta = json.loads(lr.explanation) if lr and lr.explanation else {}
    frappe.response["message"] = {"signals": rows, "last_run": str(lr.last_seen) if lr else "", "ran_now": ran, "errors": meta.get("errors") or {}, "asof": T}
