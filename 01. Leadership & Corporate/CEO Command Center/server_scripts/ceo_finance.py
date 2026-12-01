# Server Script · type API · method: ceo_finance        (CEO Command Centre v2 · "Finance" tab)
# Finance dashboard from the General Ledger: a reporting month against a comparison month, or (period=range) any reporting
# date range against a comparison range (years, quarters, last 6 months, custom: worked out by the block). Read-only.
# Filters: company (toolbar; all companies when empty, every company is SAR, intercompany not eliminated), cost centre
# (Profit & Loss only, with its sub cost centres). Amounts are returned in SAR; the block converts with the rates returned.
#   Revenue      : Income accounts, credit - debit.
#   Cost of sales: Expense accounts of type Cost of Goods Sold or under a group named "Cost of Sale(s)" / "Cost of Goods".
#   Tax & Zakat  : Expense accounts under a group named like "Zakat" / "Tax or Zakath" / "Tax on profit", or so named.
#   Expenses     : every other Expense account.  Gross profit = revenue - cost of sales; net = gross - expenses - tax & zakat.
#   Period Closing Vouchers are left out of the P&L (they only move the year's result into equity).
#   Balance sheet at the end of each period (GL Entries up to that date, cancelled ones excluded):
#     Cash & bank (account type Bank / Cash), Receivables (Receivable), Inventory (Stock), Total assets (root Asset),
#     Payables (Payable), Total liabilities (root Liability), Total equity (root Equity + income - expense not yet closed).
# Sandbox rules (live Server Script): no tuple unpacking, no augmented assignment, no names or keys starting with "_".

CFG = {"roles": ["CEO", "Finance Manager", "System Manager"], "users": ["info@dmgroupksa.com"]}
U = frappe.utils
user = frappe.session.user
roles = [r.role for r in frappe.get_all("Has Role", filters={"parent": user, "parenttype": "User"}, fields=["role"])]
if user == "Guest" or (user not in CFG["users"] and len([r for r in roles if r in CFG["roles"]]) == 0):
    frappe.throw("The finance dashboard is restricted to the CEO and the Finance Manager.", title="Not Permitted")
fd = frappe.form_dict
today = U.getdate(U.nowdate())


def month_arg(v, fallback):
    v = (v or "").strip()
    if len(v) != 7 or v[4] != "-" or not (v[:4] + v[5:]).isdigit():
        return fallback
    return U.getdate(v + "-01")


def date_arg(v):
    try:
        return U.getdate(v) if v else None
    except Exception:
        return None


period = "range" if fd.get("period") == "range" else "month"
if period == "range":
    # any two date ranges (the block works out years, quarters, the last 6 months and custom ranges)
    rf = date_arg(fd.get("from_date"))
    rt = date_arg(fd.get("to_date"))
    cf = date_arg(fd.get("compare_from"))
    ct = date_arg(fd.get("compare_to"))
    if not (rf and rt and cf and ct) or rf > rt or cf > ct:
        frappe.throw("Choose a start and an end date for both periods.")
    if rt > today:
        rt = today
    if ct > today:
        ct = today
    if U.date_diff(rt, rf) > 3700 or U.date_diff(ct, cf) > 3700:
        frappe.throw("A period can be at most 10 years.")
else:
    last_full = U.get_first_day(U.add_months(today, -1))
    rf = month_arg(fd.get("month"), last_full)
    cf = month_arg(fd.get("compare"), U.get_first_day(U.add_months(rf, -1)))
    rt = U.get_last_day(rf)
    ct = U.get_last_day(cf)
company = fd.get("company") or ""
cost_center = fd.get("cost_center") or ""
if company and not frappe.db.exists("Company", company):
    frappe.throw("Company is not accessible.")
cc_range = None
if cost_center:
    c = frappe.db.get_value("Cost Center", cost_center, ["lft", "rgt", "company"], as_dict=True)
    if not c or (company and c.company != company):
        frappe.throw("Cost centre not found for this company.")
    cc_range = [c.lft, c.rgt]


def sql(q, p):
    return frappe.db.sql(q, p, as_dict=True)


P = {"co": company, "cf": str(cf), "ct": str(ct), "rf": str(rf), "rt": str(rt), "lo": str(min(cf, rf)), "hi": str(max(ct, rt))}
COF = " and company = %(co)s" if company else ""

# accounts: root / type and the P&L line of each leaf
AF = " and a.company = %(co)s" if company else ""
groups = sql("select a.company, a.lft, a.rgt, lower(a.account_name) as n from `tabAccount` a where a.is_group = 1 and a.root_type = 'Expense'" + AF, P)
cogs_g = [g for g in groups if "cost of sale" in g.n or "cost of goods" in g.n]
tax_g = [g for g in groups if "zak" in g.n or "tax on profit" in g.n or "tax or zak" in g.n]


def inside(a, gs):
    for g in gs:
        if g.company == a.company and a.lft > g.lft and a.rgt < g.rgt:
            return True
    return False


ACC = {}
for a in sql("select a.name, a.company, a.lft, a.rgt, a.root_type, a.account_type, lower(a.account_name) as n from `tabAccount` a where a.is_group = 0" + AF, P):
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
    ACC[a.name] = {"root": a.root_type, "type": a.account_type or "", "line": line}

# Profit & Loss, both months in one pass
pf = " where g.is_cancelled = 0 and g.voucher_type != 'Period Closing Voucher' and g.posting_date between %(lo)s and %(hi)s" + (" and g.company = %(co)s" if company else "")
pj = ""
if cc_range:
    pj = " join `tabCost Center` cc on cc.name = g.cost_center and cc.lft >= %(cl)s and cc.rgt <= %(cr)s"
    P["cl"] = cc_range[0]
    P["cr"] = cc_range[1]
pl = {"revenue": [0.0, 0.0], "cogs": [0.0, 0.0], "expenses": [0.0, 0.0], "tax": [0.0, 0.0]}
for r in sql("""select g.account, sum(case when g.posting_date between %(cf)s and %(ct)s then g.debit - g.credit else 0 end) as c,
        sum(case when g.posting_date between %(rf)s and %(rt)s then g.debit - g.credit else 0 end) as r
        from `tabGL Entry` g""" + pj + pf + " group by g.account", P):
    a = ACC.get(r.account)
    if not a or not a["line"]:
        continue
    sign = -1.0 if a["line"] == "revenue" else 1.0
    pl[a["line"]][0] = pl[a["line"]][0] + sign * U.flt(r.c)
    pl[a["line"]][1] = pl[a["line"]][1] + sign * U.flt(r.r)

# Balance sheet at both month ends, one pass (company-wide: balance sheet entries mostly carry no cost centre)
bs = {"cash": [0.0, 0.0], "receivables": [0.0, 0.0], "inventory": [0.0, 0.0], "assets": [0.0, 0.0], "payables": [0.0, 0.0], "liabilities": [0.0, 0.0], "equity": [0.0, 0.0]}
BP = {"co": company, "ce": str(ct), "re": str(rt), "hi": str(max(ct, rt))}


def add(k, i, v):
    bs[k][i] = bs[k][i] + v


for r in sql("""select g.account, sum(case when g.posting_date <= %(ce)s then g.debit - g.credit else 0 end) as c,
        sum(case when g.posting_date <= %(re)s then g.debit - g.credit else 0 end) as r
        from `tabGL Entry` g where g.is_cancelled = 0 and g.posting_date <= %(hi)s""" + (" and g.company = %(co)s" if company else "") + " group by g.account", BP):
    a = ACC.get(r.account)
    if not a:
        a = frappe.db.get_value("Account", r.account, ["root_type", "account_type"], as_dict=True)
        if not a:
            continue
        a = {"root": a.root_type, "type": a.account_type or ""}
    vals = [U.flt(r.c), U.flt(r.r)]
    for i in [0, 1]:
        v = vals[i]
        if a["root"] == "Asset":
            add("assets", i, v)
            if a["type"] in ["Bank", "Cash"]:
                add("cash", i, v)
            elif a["type"] == "Receivable":
                add("receivables", i, v)
            elif a["type"] == "Stock":
                add("inventory", i, v)
        elif a["root"] == "Liability":
            add("liabilities", i, -v)
            if a["type"] == "Payable":
                add("payables", i, -v)
        elif a["root"] in ["Equity", "Income", "Expense"]:
            add("equity", i, -v)

# other currencies: the latest Currency Exchange with SAR. This ERP records them as SAR per 1 unit in both directions
# (SAR -> USD 3.755 = 1 USD is 3.755 SAR), so the rate is read as "sar_per" and shown with its date under the figures.
rates = {}
for x in sql("""select from_currency as f, to_currency as t, exchange_rate as r, date from `tabCurrency Exchange`
        where (from_currency = 'SAR' or to_currency = 'SAR') and from_currency != to_currency and exchange_rate > 0 order by date asc""", {}):
    rates[x.t if x.f == "SAR" else x.f] = {"sar_per": U.flt(x.r), "date": str(x.date)}
currencies = [{"code": "SAR", "sar_per": 1.0, "date": ""}]
for k in sorted(rates.keys()):
    currencies.append({"code": k, "sar_per": rates[k]["sar_per"], "date": rates[k]["date"]})

ccs = [r.name for r in sql("select name from `tabCost Center` where is_group = 0 and disabled = 0" + (" and company = %(co)s" if company else "") + " order by name", P)]

KEY = 10 if period == "range" else 7
frappe.response["message"] = {"asof": str(today), "period": period, "company": company, "cost_center": cost_center,
                              "report": {"month": str(rf)[:KEY], "from": str(rf), "to": str(rt)},
                              "compare": {"month": str(cf)[:KEY], "from": str(cf), "to": str(ct)}, "pl": pl, "bs": bs, "currencies": currencies, "cost_centers": ccs}
