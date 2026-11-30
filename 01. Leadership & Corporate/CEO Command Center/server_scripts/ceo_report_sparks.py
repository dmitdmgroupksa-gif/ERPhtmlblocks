# Server Script · type API · method: ceo_report_sparks        (CEO Command Centre v2 · "Reports" tab mini charts)
# Read-only. One small series per report card, read from the same DocTypes the report uses, so the Reports tab can show a
# preview without running 26 reports. Access: CFG["roles"] only (company-wide figures).
#
# Series (all as of today; weeks start on Sunday; values before VAT unless noted):
#   sales_m      Submitted Sales Invoices, base_net_total, per month, last 12 months
#   target_m     sales_m plus a flat line = CFG["ytd_target"] / 12 (the company target Management Insights uses)
#   sales_w      Submitted Sales Invoices, base_net_total, per week, last 12 weeks
#   si_w         Submitted Sales Invoices, count per week
#   receipts_w   Submitted Payment Entries (Receive), base_received_amount (VAT included), per week
#   receipts_m   the same per month
#   po_m         Submitted Purchase Orders, base_net_total, per month
#   mr_w         Material Requests (not cancelled), count per week
#   ar_age       Outstanding on submitted Sales Invoices (company currency) by days past due date
#   dept_ytd     Sales Invoice Item base_net_amount this year by custom_item_department (top 5 + other)
#   loc_ytd      This year's sales by Sales Person > location (Sales Team allocated share)
#   cr_exp       DM Companies Management (not cancelled): CR expired, then expiring per month for 6 months
#   fac_exp      Active DM Facilities Management expiry dates (all tracked kinds): expired, then per month for 6 months
#   approvals_w  Approvals created per week
#   submittals_w Submittal Request created per week
#   visits_w     Sales Staff Daily Task Management created per week
#   checkin_d    Employees with at least one Employee Checkin per day, last 14 days
# Sandbox rules (live Server Script): no tuple-unpacking assignment and no augmented assignment.

CFG = {"roles": ["CEO", "Finance Manager"], "ytd_target": 250000000}   # same yearly target as ceo_management_insights
U = frappe.utils
user = frappe.session.user
roles = [r.role for r in frappe.get_all("Has Role", filters={"parent": user, "parenttype": "User"}, fields=["role"])]
if user == "Guest" or len([r for r in roles if r in CFG["roles"]]) == 0:
    frappe.throw("Report previews are restricted to the CEO and the Finance Manager.", title="Not Permitted")

today = U.getdate(U.nowdate())
m_from = U.get_first_day(U.add_months(today, -11))
w_from = U.add_days(today, -((today.weekday() + 1) % 7) - 77)
y_from = U.getdate(str(today.year) + "-01-01")
MONTHS = [str(U.add_months(m_from, i))[:7] for i in range(12)]
WEEKS = [str(U.add_days(w_from, 7 * i)) for i in range(12)]
DAYS = [str(U.add_days(today, i - 13)) for i in range(14)]
P = {"mf": str(m_from), "wf": str(w_from), "yf": str(y_from), "t": str(today)}
OUT = {}
ERRORS = {}


def keyed(rows, labels):
    m = {}
    for r in rows:
        m[str(r.k)] = U.flt(r.v)
    return [round(m.get(l, 0), 2) for l in labels]


def month_sql(col):
    return "date_format(" + col + ", '%%Y-%%m')"


def week_sql(col):
    return "date_sub(date(" + col + "), interval dayofweek(" + col + ") - 1 day)"


def series(key, kind, unit, labels, values, caption, extra=None):
    o = {"kind": kind, "unit": unit, "labels": labels, "values": values, "caption": caption}
    if extra:
        o.update(extra)
    OUT[key] = o


def safe(key, fn):
    try:
        fn()
    except Exception as e:
        ERRORS[key] = str(e)[:200] or "Could not read this source."


def s_sales():
    rows = frappe.db.sql("select " + month_sql("posting_date") + " as k, sum(base_net_total) as v from `tabSales Invoice`"
                         " where docstatus = 1 and posting_date between %(mf)s and %(t)s group by k", P, as_dict=True)
    vals = keyed(rows, MONTHS)
    series("sales_m", "bars", "SAR", MONTHS, vals, "Sales per month, last 12 months (before VAT)")
    target = CFG["ytd_target"] / 12.0
    series("target_m", "bars", "SAR", MONTHS, vals, "Sales per month against the company target (250M a year)", {"target": round(target, 2)})


def s_sales_w():
    rows = frappe.db.sql("select " + week_sql("posting_date") + " as k, sum(base_net_total) as v, count(*) as n from `tabSales Invoice`"
                         " where docstatus = 1 and posting_date between %(wf)s and %(t)s group by k", P, as_dict=True)
    series("sales_w", "bars", "SAR", WEEKS, keyed(rows, WEEKS), "Sales per week, last 12 weeks (before VAT)")
    cnt = {}
    for r in rows:
        cnt[str(r.k)] = r.n
    series("si_w", "bars", "count", WEEKS, [U.cint(cnt.get(w, 0)) for w in WEEKS], "Invoices submitted per week, last 12 weeks")


def s_receipts():
    base = " from `tabPayment Entry` where docstatus = 1 and payment_type = 'Receive' and posting_date between %(wf)s and %(t)s"
    rows = frappe.db.sql("select " + week_sql("posting_date") + " as k, sum(base_received_amount) as v" + base + " group by k", P, as_dict=True)
    series("receipts_w", "bars", "SAR", WEEKS, keyed(rows, WEEKS), "Customer receipts per week, last 12 weeks (VAT included)")
    rows = frappe.db.sql("select " + month_sql("posting_date") + " as k, sum(base_received_amount) as v from `tabPayment Entry`"
                         " where docstatus = 1 and payment_type = 'Receive' and posting_date between %(mf)s and %(t)s group by k", P, as_dict=True)
    series("receipts_m", "bars", "SAR", MONTHS, keyed(rows, MONTHS), "Customer receipts per month, last 12 months (VAT included)")


def s_po():
    rows = frappe.db.sql("select " + month_sql("transaction_date") + " as k, sum(base_net_total) as v from `tabPurchase Order`"
                         " where docstatus = 1 and transaction_date between %(mf)s and %(t)s group by k", P, as_dict=True)
    series("po_m", "bars", "SAR", MONTHS, keyed(rows, MONTHS), "Purchase orders placed per month, last 12 months (before VAT)")


def s_mr():
    rows = frappe.db.sql("select " + week_sql("transaction_date") + " as k, count(*) as v from `tabMaterial Request`"
                         " where docstatus < 2 and transaction_date between %(wf)s and %(t)s group by k", P, as_dict=True)
    series("mr_w", "bars", "count", WEEKS, keyed(rows, WEEKS), "Purchase requests raised per week, last 12 weeks")


def s_ar():
    rows = frappe.db.sql("""select
        sum(case when datediff(%(t)s, due_date) <= 0 then (case when party_account_currency = 'SAR' then outstanding_amount else outstanding_amount * conversion_rate end) else 0 end) as b0,
        sum(case when datediff(%(t)s, due_date) between 1 and 30 then (case when party_account_currency = 'SAR' then outstanding_amount else outstanding_amount * conversion_rate end) else 0 end) as b1,
        sum(case when datediff(%(t)s, due_date) between 31 and 60 then (case when party_account_currency = 'SAR' then outstanding_amount else outstanding_amount * conversion_rate end) else 0 end) as b2,
        sum(case when datediff(%(t)s, due_date) between 61 and 90 then (case when party_account_currency = 'SAR' then outstanding_amount else outstanding_amount * conversion_rate end) else 0 end) as b3,
        sum(case when datediff(%(t)s, due_date) > 90 then (case when party_account_currency = 'SAR' then outstanding_amount else outstanding_amount * conversion_rate end) else 0 end) as b4
        from `tabSales Invoice` where docstatus = 1 and outstanding_amount > 0""", P, as_dict=True)
    r = rows[0] if rows else {}
    series("ar_age", "cats", "SAR", ["Not due", "1–30", "31–60", "61–90", "90+"],
           [round(U.flt(r.get(k)), 2) for k in ["b0", "b1", "b2", "b3", "b4"]], "Receivables by days past due date", {"bad_from": 3})


def top_cats(rows, n):
    rows = sorted(rows, key=lambda x: -U.flt(x.v))
    labels = [str(r.k or "Not set") for r in rows[:n]]
    vals = [round(U.flt(r.v), 2) for r in rows[:n]]
    rest = sum([U.flt(r.v) for r in rows[n:]])
    if rest:
        labels.append("Other")
        vals.append(round(rest, 2))
    return [labels, vals]


def s_dept():
    rows = frappe.db.sql("""select sii.custom_item_department as k, sum(sii.base_net_amount) as v
        from `tabSales Invoice Item` sii join `tabSales Invoice` si on si.name = sii.parent
        where si.docstatus = 1 and si.posting_date between %(yf)s and %(t)s group by sii.custom_item_department""", P, as_dict=True)
    tc = top_cats(rows, 5)
    series("dept_ytd", "cats", "SAR", tc[0], tc[1], "Sales this year by item department")


def s_loc():
    rows = frappe.db.sql("""select sp.location as k, sum(si.base_net_total * st.allocated_percentage / 100) as v
        from `tabSales Invoice` si join `tabSales Team` st on st.parent = si.name and st.parenttype = 'Sales Invoice'
        left join `tabSales Person` sp on sp.name = st.sales_person
        where si.docstatus = 1 and si.posting_date between %(yf)s and %(t)s group by sp.location""", P, as_dict=True)
    tc = top_cats(rows, 5)
    series("loc_ytd", "cats", "SAR", tc[0], tc[1], "Sales this year by salesperson location")


def expiry_buckets(dates):
    labels = ["Expired"] + [str(U.add_months(U.get_first_day(today), i))[:7] for i in range(6)]
    vals = [0, 0, 0, 0, 0, 0, 0]
    for d in dates:
        if not d:
            continue
        ds = str(d)[:10]
        if ds < str(today):
            vals[0] = vals[0] + 1
        elif ds[:7] in labels:
            i = labels.index(ds[:7])
            vals[i] = vals[i] + 1
    return [labels, vals]


def s_cr():
    rows = frappe.get_all("DM Companies Management", filters={"cr_cancelled": 0}, fields=["cr_expiry"], limit_page_length=0)
    b = expiry_buckets([r.cr_expiry for r in rows])
    series("cr_exp", "cats", "count", b[0], b[1], "Commercial registrations: expired, then expiring per month", {"bad_from": 0, "bad_to": 0, "months": 1})


FAC_FIELDS = ["rentdate_to", "lease_end", "cr_date_to", "com_lic_exp", "cd_date_to", "industrial_expiry", "operational_environmental_permit_expiry",
              "construction_environmental_permit_expiry", "fire_expiry", "cleanig_exp_date", "camera_expiry", "national_adress_expiry"]


def s_fac():
    have = [f.fieldname for f in frappe.get_meta("DM Facilities Management").fields]
    flds = [f for f in FAC_FIELDS if f in have]
    rows = frappe.get_all("DM Facilities Management", filters={"docstatus": ["<", 2], "facility_contract_status": "Active"}, fields=flds, limit_page_length=0)
    dates = []
    for r in rows:
        for f in flds:
            dates.append(r.get(f))
    b = expiry_buckets(dates)
    series("fac_exp", "cats", "count", b[0], b[1], "Facility contracts and licences: expired, then expiring per month", {"bad_from": 0, "bad_to": 0, "months": 1})


def weekly_count(key, dt, caption):
    rows = frappe.db.sql("select " + week_sql("creation") + " as k, count(*) as v from `tab" + dt + "`"
                         " where creation >= %(wf)s group by k", P, as_dict=True)
    series(key, "bars", "count", WEEKS, keyed(rows, WEEKS), caption)


def s_checkin():
    rows = frappe.db.sql("select date(time) as k, count(distinct employee) as v from `tabEmployee Checkin`"
                         " where time >= %(d0)s group by date(time)", {"d0": DAYS[0]}, as_dict=True)
    series("checkin_d", "bars", "count", DAYS, keyed(rows, DAYS), "Employees who checked in per day, last 14 days")


safe("sales_m", s_sales)
safe("sales_w", s_sales_w)
safe("receipts_w", s_receipts)
safe("po_m", s_po)
safe("mr_w", s_mr)
safe("ar_age", s_ar)
safe("dept_ytd", s_dept)
safe("loc_ytd", s_loc)
safe("cr_exp", s_cr)
safe("fac_exp", s_fac)
safe("approvals_w", lambda: weekly_count("approvals_w", "Approvals", "Approval requests raised per week, last 12 weeks"))
safe("submittals_w", lambda: weekly_count("submittals_w", "Submittal Request", "Submittal requests raised per week, last 12 weeks"))
safe("visits_w", lambda: weekly_count("visits_w", "Sales Staff Daily Task Management", "Daily visit tasks recorded per week, last 12 weeks"))
safe("checkin_d", s_checkin)

frappe.response["message"] = {"asof": str(today), "series": OUT, "errors": ERRORS}
