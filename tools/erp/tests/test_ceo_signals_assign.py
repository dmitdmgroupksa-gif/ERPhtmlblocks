"""Run the ceo_signals Server Script against an in-memory frappe double: auto-assign rules, the assignee's own list
("mine") and their "Actioned with a note" ("done"), and ToDos closing when a signal is handled or no longer detected.

The double answers only the queries these actions make; the rule queries of a full run get nothing back (each rule then
emits nothing or fails inside safe(), as on an empty site).
"""
import ast
import datetime
import json
import pathlib
import re
from types import SimpleNamespace

import pytest

SCRIPT = pathlib.Path(__file__).resolve().parents[3] / "01. Leadership & Corporate/CEO Command Center/server_scripts/ceo_signals.py"
NOW = datetime.datetime(2026, 12, 5, 10, 0, 0)


class R(dict):
    __getattr__ = dict.get

    def __setattr__(self, k, v):
        self[k] = v


class Doc(R):
    """frappe.get_doc(...) result: insert() / save() write it to the store."""

    def __init__(self, db, data):
        super().__init__(data)
        dict.__setitem__(self, "flags", SimpleNamespace())
        dict.__setitem__(self, "_db", db)

    def insert(self, ignore_permissions=False):
        db = self["_db"]
        n = db.seq = db.seq + 1
        row = R({k: v for k, v in self.items() if k not in ("_db", "flags")})
        row.setdefault("name", row["doctype"][:3].lower() + str(n))
        row.setdefault("creation", NOW + datetime.timedelta(seconds=n))
        db.tables.setdefault(row["doctype"], []).append(row)
        return row

    def save(self, ignore_permissions=False):
        db = self["_db"]
        for row in db.tables[self["doctype"]]:
            if row["name"] == self["name"]:
                row.update({k: v for k, v in self.items() if k not in ("_db", "flags")})


class Site:
    def __init__(self, user="info@dmgroupksa.com", roles=("CEO", "System Manager")):
        self.seq = 0
        self.user = user
        self.roles = roles
        self.tables = {
            "Employee": [R(employee_name="Ahmed Hadid", user_id="bdm@dmgroupksa.com", designation="Business Development Manager", department="BMD", status="Active"),
                         R(employee_name="Zuber Jafrullah", user_id="zubair@dmgroupksa.com", designation="BDM - Rental Division", department="SRD", status="Active"),
                         R(employee_name="Sara Omar", user_id="sara@dmgroupksa.com", designation="Accountant", department="Finance", status="Active")],
            "User": [R(name="info@dmgroupksa.com", full_name="Samiulla Nakwa", enabled=1), R(name="bdm@dmgroupksa.com", full_name="Ahmed Hadid", enabled=1),
                     R(name="zubair@dmgroupksa.com", full_name="Zuber Jafrullah", enabled=1), R(name="sara@dmgroupksa.com", full_name="Sara Omar", enabled=1)],
            "CEO Signal": [
                R(name="s1", signal_key="dormant_customer::C1", rule="dormant_customer", kind="Opportunity", department="sales", title="Najd: no order for 120 days",
                  status="Open", score=60, explanation="No order since July", action_hint="Call them", first_seen=NOW),
                R(name="s2", signal_key="dormant_customer::C2", rule="dormant_customer", kind="Opportunity", department="sales", title="Gulf: no order for 90 days",
                  status="Seen", score=50, explanation="No order since August", action_hint="", first_seen=NOW),
                R(name="s3", signal_key="stockout::I1", rule="stockout", kind="Risk", department="operations", title="Pipe: 3 days left",
                  status="Open", score=70, explanation="Cover 3 days", action_hint="Reorder", first_seen=NOW),
                R(name="s4", signal_key="dormant_customer::C3", rule="dormant_customer", kind="Opportunity", department="sales", title="Old one",
                  status="Dismissed", score=40, explanation="", action_hint="", first_seen=NOW)],
            "ToDo": [], "Comment": [], "Notification Log": [], "DocShare": [], "CEO Signal Auto Assign": []}

    # ---- frappe double
    def where(self, rows, filters):
        out = []
        for r in rows:
            ok = True
            for k, v in (filters or {}).items():
                if isinstance(v, list) and v and v[0] == "in":
                    ok = ok and r.get(k) in v[1]
                else:
                    ok = ok and r.get(k) == v
            if ok:
                out.append(r)
        return out

    def get_all(self, dt, filters=None, fields=None, limit_page_length=None, **k):
        if dt == "Has Role":
            return [R(role=x) for x in self.roles] if filters["parent"] == self.user else []
        return [R(x) for x in self.where(self.tables.get(dt, []), filters)]

    def get_doc(self, a, b=None):
        if isinstance(a, dict):
            return Doc(self, a)
        row = [r for r in self.tables[a] if r["name"] == b][0]
        return Doc(self, dict(row, doctype=a))

    def set_value(self, dt, name, field, value=None, update_modified=True):
        vals = field if isinstance(field, dict) else {field: value}
        for r in self.tables[dt]:
            if r["name"] == name:
                r.update(vals)

    def get_value(self, dt, filters, fields, as_dict=False):
        rows = self.where(self.tables[dt], filters if isinstance(filters, dict) else {"name": filters})
        if not rows:
            return None
        if as_dict:
            return R({f: rows[0].get(f) for f in fields})
        return rows[0].get(fields)

    def exists(self, dt, filters):
        return bool(self.where(self.tables[dt], filters if isinstance(filters, dict) else {"name": filters}))

    def assign_to_add(self, method, doctype=None, name=None, assign_to=None, description=None, priority=None):
        assert method == "frappe.desk.form.assign_to.add"
        for u in json.loads(assign_to):
            if not self.where(self.tables["ToDo"], {"reference_name": name, "allocated_to": u, "status": "Open"}):
                Doc(self, {"doctype": "ToDo", "reference_type": doctype, "reference_name": name, "allocated_to": u, "assigned_by": self.user,
                           "description": description, "priority": priority, "status": "Open"}).insert()

    def sql(self, q, p=None, as_dict=False):
        p = p or {}
        sig, todo = self.tables["CEO Signal"], self.tables["ToDo"]
        if "from `tabEmployee` e join `tabUser`" in q:
            on = {u.name for u in self.tables["User"] if u.enabled}
            return [R(e) for e in sorted(self.tables["Employee"], key=lambda e: e.employee_name) if e.status == "Active" and e.user_id in on]
        if "select name, full_name from `tabUser`" in q:
            return [R(name=u.name, full_name=u.full_name) for u in self.tables["User"] if u.name in p["u"]]
        if "from `tabToDo` t join `tabCEO Signal` s" in q:
            out = []
            for t in sorted(todo, key=lambda t: t.creation, reverse=True):
                s = [x for x in sig if x.name == t.reference_name]
                if t.reference_type == "CEO Signal" and t.allocated_to == p["u"] and t.status == "Open" and s and s[0].status in ("Open", "Seen"):
                    by = [u.full_name for u in self.tables["User"] if u.name == t.assigned_by]
                    out.append(R(s[0], description=t.description, assigned_by=t.assigned_by, assigned_on=t.creation, assigned_by_name=by[0] if by else t.assigned_by))
            return out
        if "from `tabToDo` where reference_type = 'CEO Signal' and status = 'Open' and reference_name in" in q:
            return [R(t) for t in todo if t.reference_type == "CEO Signal" and t.status == "Open" and t.reference_name in p["n"]]
        if "from `tabCEO Signal` where status in ('Open', 'Seen') and rule in" in q:
            return [R(s) for s in sig if s.status in ("Open", "Seen") and s.rule in p["r"]]
        if "select rule, count(*) as n from `tabCEO Signal`" in q:
            c = {}
            for s in sig:
                if s.status in ("Open", "Seen"):
                    c[s.rule] = c.get(s.rule, 0) + 1
            return [R(rule=k, n=v) for k, v in c.items()]
        if "from `tabComment`" in q:
            return [R(reference_name=c.reference_name, content=c.content, creation=c.creation, owner=c.comment_email) for c in self.tables["Comment"]
                    if c.reference_name in p["n"] and ("Assigned to " in c.content or "Justification requested from " in c.content)]
        if "select count(*) as n from `tabCEO Signal` where status = 'Actioned'" in q:
            return [R(n=len([s for s in sig if s.status == "Actioned" and s.status_by == p["u"]]))]
        if "signal_key = 'system::run'" in q:
            return [R(s) for s in sig if s.signal_key == "system::run"]
        if "from `tabCEO Signal`" in q and "order by score desc" in q:
            return [R(s) for s in sig if s.kind != "System"]
        return []

    def run(self, form, scheduled=False):
        out = {}

        def throw(m, title=None):
            raise Exception(m)

        frappe = SimpleNamespace(
            session=SimpleNamespace(user=self.user), form_dict=form, response=out, throw=throw,
            db=SimpleNamespace(sql=self.sql, set_value=self.set_value, get_value=self.get_value, exists=self.exists),
            get_all=self.get_all, get_doc=self.get_doc, call=self.assign_to_add,
            utils=SimpleNamespace(now_datetime=lambda: NOW, nowdate=lambda: "2026-12-05", getdate=lambda v: datetime.date.fromisoformat(str(v)[:10]),
                                  add_days=lambda v, n: v + datetime.timedelta(days=n), flt=lambda v, p=None: float(v or 0),
                                  get_datetime=lambda v: v, time_diff_in_hours=lambda a, b: (a - b).total_seconds() / 3600,
                                  strip_html=lambda s: re.sub(r"<[^>]*>", "", s or "")))
        src = SCRIPT.read_text(encoding="utf-8")
        if scheduled:
            src = src.replace("SCHEDULED = False", "SCHEDULED = True", 1)
        exec(compile(src, str(SCRIPT), "exec"), {"frappe": frappe, "json": json})
        return out.get("message")

    def todos(self, **f):
        return self.where(self.tables["ToDo"], f)


def test_set_auto_saves_the_rule_and_assigns_open_signals_at_once():
    site = Site()
    m = site.run({"action": "set_auto", "rules": "dormant_customer", "users": json.dumps(["bdm@dmgroupksa.com", "zubair@dmgroupksa.com"])})
    assert m["assigned"] == 4 and m["errors"] == {}
    # s1 (Open) and s2 (Seen) to both BDMs; the Dismissed s4 and the other rule's s3 untouched
    assert sorted((t.reference_name, t.allocated_to) for t in site.todos(status="Open")) == [
        ("s1", "bdm@dmgroupksa.com"), ("s1", "zubair@dmgroupksa.com"), ("s2", "bdm@dmgroupksa.com"), ("s2", "zubair@dmgroupksa.com")]
    assert "Najd: no order for 120 days" in site.todos(reference_name="s1")[0].description
    assert [c.content for c in site.tables["Comment"]][0] == "Assigned to Ahmed Hadid (bdm@dmgroupksa.com) automatically"
    row = [t for t in m["types"] if t["rule"] == "dormant_customer"][0]
    assert row["users"] == ["bdm@dmgroupksa.com", "zubair@dmgroupksa.com"] and row["open"] == 2 and row["kind"] == "Opportunity"
    assert [p["user"] for p in m["people"] if p["bdm"]] == ["bdm@dmgroupksa.com", "zubair@dmgroupksa.com"]
    # saving again assigns nothing twice
    assert site.run({"action": "set_auto", "rules": "dormant_customer", "users": json.dumps(["bdm@dmgroupksa.com", "zubair@dmgroupksa.com"])})["assigned"] == 0
    assert len(site.tables["CEO Signal Auto Assign"]) == 1


def test_set_auto_for_a_whole_kind_and_clearing_it():
    site = Site()
    site.run({"action": "set_auto", "rules": "stockout,supplier_delay", "users": json.dumps(["sara@dmgroupksa.com"])})
    assert [(t.reference_name, t.allocated_to) for t in site.todos()] == [("s3", "sara@dmgroupksa.com")]
    m = site.run({"action": "set_auto", "rules": "stockout,supplier_delay", "users": "[]"})
    assert [t["users"] for t in m["types"] if t["rule"] in ("stockout", "supplier_delay")] == [[], []]
    assert m["assigned"] == 0 and len(site.todos(status="Open")) == 1   # already assigned signals stay with their people


@pytest.mark.parametrize("form, msg", [
    ({"action": "set_auto", "rules": "nope", "users": "[]"}, "Unknown signal type"),
    ({"action": "set_auto", "rules": "stockout", "users": json.dumps(["ghost@x.com"])}, "Not an active employee"),
])
def test_set_auto_refuses_bad_input(form, msg):
    with pytest.raises(Exception, match=msg):
        Site().run(form)


def test_only_the_ceo_or_a_system_manager_changes_auto_assign():
    with pytest.raises(Exception, match="Only the CEO or a System Manager"):
        Site(user="fm@dmgroupksa.com", roles=("Finance Manager",)).run({"action": "set_auto", "rules": "stockout", "users": "[]"})
    assert Site(user="fm@dmgroupksa.com", roles=("Finance Manager",)).run({"action": "auto_rules"})["can_edit"] == 0


def test_a_salesperson_cannot_read_the_ceo_signals_list():
    with pytest.raises(Exception, match="restricted to the CEO's team"):
        Site(user="bdm@dmgroupksa.com", roles=("Salesman",)).run({"action": "list"})
    with pytest.raises(Exception, match="restricted to the CEO's team"):
        Site(user="bdm@dmgroupksa.com", roles=("Salesman",)).run({"action": "auto_rules"})


def test_assignee_sees_only_their_open_signals_with_the_ceo_note():
    site = Site()
    site.run({"action": "set_auto", "rules": "dormant_customer", "users": json.dumps(["bdm@dmgroupksa.com"])})
    # a manual assignment from the block with a note, as the CEO's Assign popup leaves it
    Doc(site, {"doctype": "ToDo", "reference_type": "CEO Signal", "reference_name": "s3", "allocated_to": "bdm@dmgroupksa.com", "assigned_by": "info@dmgroupksa.com",
               "description": "Check the PO<br><br>Assigned to you by Samiulla Nakwa · Risk: Pipe: 3 days left", "status": "Open"}).insert()
    Doc(site, {"doctype": "Comment", "reference_name": "s3", "comment_email": "info@dmgroupksa.com",
               "content": "Assigned to Ahmed Hadid (bdm@dmgroupksa.com) in Durar Messenger: Check the PO"}).insert()
    Doc(site, {"doctype": "ToDo", "reference_type": "CEO Signal", "reference_name": "s3", "allocated_to": "sara@dmgroupksa.com", "status": "Open"}).insert()
    site.user, site.roles = "bdm@dmgroupksa.com", ("Salesman",)
    m = site.run({"action": "mine"})
    assert [s["name"] for s in m["signals"]] == ["s3", "s2", "s1"]
    s3 = m["signals"][0]
    assert s3["note"] == "Check the PO" and s3["auto"] == 0 and s3["assigned_by_name"] == "Samiulla Nakwa"
    assert s3["description"].startswith("Check the PO\n\nAssigned to you by")
    assert m["signals"][2]["auto"] == 1 and m["signals"][2]["assigned_by"] == "info@dmgroupksa.com"
    assert m["done_30d"] == 0


def test_done_needs_a_note_and_an_assignment():
    site = Site()
    site.run({"action": "set_auto", "rules": "dormant_customer", "users": json.dumps(["bdm@dmgroupksa.com"])})
    site.user, site.roles = "bdm@dmgroupksa.com", ("Salesman",)
    with pytest.raises(Exception, match="at least 10 characters"):
        site.run({"action": "done", "name": "s1", "note": "  done   "})
    with pytest.raises(Exception, match="not assigned to you"):
        site.run({"action": "done", "name": "s3", "note": "Called the warehouse, stock arrives Sunday."})


def test_done_marks_actioned_closes_todos_and_tells_the_ceo():
    site = Site()
    site.run({"action": "set_auto", "rules": "dormant_customer", "users": json.dumps(["bdm@dmgroupksa.com", "zubair@dmgroupksa.com"])})
    site.user, site.roles = "bdm@dmgroupksa.com", ("Salesman",)
    m = site.run({"action": "done", "name": "s1", "note": "Visited the site, they ordered 200 pcs on SO-1234."})
    assert m == {"name": "s1", "status": "Actioned"}
    s1 = site.tables["CEO Signal"][0]
    assert (s1.status, s1.status_by, s1.status_note) == ("Actioned", "bdm@dmgroupksa.com", "Visited the site, they ordered 200 pcs on SO-1234.")
    assert sorted((t.allocated_to, t.status) for t in site.todos(reference_name="s1")) == [("bdm@dmgroupksa.com", "Closed"), ("zubair@dmgroupksa.com", "Cancelled")]
    assert site.tables["Comment"][-1].content == "Actioned by Ahmed Hadid (bdm@dmgroupksa.com): Visited the site, they ordered 200 pcs on SO-1234."
    n = site.tables["Notification Log"]
    assert [(x.for_user, x.subject) for x in n] == [("info@dmgroupksa.com", "Ahmed Hadid actioned: Najd: no order for 120 days")]
    assert [s["name"] for s in site.run({"action": "mine"})["signals"]] == ["s2"]
    assert site.run({"action": "mine"})["done_30d"] == 1


def test_ceo_actioned_or_dismissed_closes_the_assignees_todos():
    site = Site()
    site.run({"action": "set_auto", "rules": "dormant_customer", "users": json.dumps(["bdm@dmgroupksa.com"])})
    site.run({"action": "set_status", "name": "s1", "status": "Actioned"})
    site.run({"action": "set_status", "name": "s2", "status": "Dismissed"})
    assert sorted((t.reference_name, t.status) for t in site.todos()) == [("s1", "Closed"), ("s2", "Cancelled")]


def test_scheduled_run_cancels_todos_of_signals_no_longer_detected():
    site = Site()
    site.run({"action": "set_auto", "rules": "dormant_customer", "users": json.dumps(["bdm@dmgroupksa.com"])})
    site.run({}, scheduled=True)   # the double's rules find nothing: every open signal is Resolved
    assert {s.name: s.status for s in site.tables["CEO Signal"] if s.name != "s4" and s.kind != "System"} == {"s1": "Resolved", "s2": "Resolved", "s3": "Resolved"}
    assert {t.status for t in site.todos()} == {"Cancelled"}
    run = [s for s in site.tables["CEO Signal"] if s.signal_key == "system::run"][0]
    assert json.loads(run.explanation)["auto_assigned"] == 0


def test_list_shows_auto_assignments_on_the_card():
    site = Site()
    site.run({"action": "set_auto", "rules": "stockout", "users": json.dumps(["sara@dmgroupksa.com"])})
    site.tables["CEO Signal"].append(R(name="run", signal_key="system::run", kind="System", status="Resolved", last_seen=NOW, explanation="{}"))
    m = site.run({"action": "list"})
    s3 = [s for s in m["signals"] if s["name"] == "s3"][0]
    assert s3["assignments"] == [{"type": "assign", "to": "Sara Omar", "user": "sara@dmgroupksa.com", "on": str(s3["assignments"][0]["on"]), "by": "info@dmgroupksa.com", "auto": 1, "note": ""}]


def test_every_emitted_rule_has_an_auto_assign_type():
    src = SCRIPT.read_text(encoding="utf-8")
    kinds = "Risk|Opportunity|Anomaly|Recommendation|Financial Comment"
    emitted = set(re.findall(r'\n\s+emit\([^\n]*?, "(?:' + kinds + r')", "([a-z_]+)", ', src)) | {"daily_sales", "daily_receipts"}
    tree = ast.parse(src)
    rules = [n for n in ast.walk(tree) if isinstance(n, ast.Assign) and getattr(n.targets[0], "id", "") == "RULES"][0]
    keys = {k.value for k in rules.value.keys}
    assert emitted - keys == set() and keys - emitted == set()


def test_sandbox_rules():
    tree = ast.parse(SCRIPT.read_text(encoding="utf-8"))
    assert [n.lineno for n in ast.walk(tree) if isinstance(n, ast.AugAssign)] == []
    assert [n.lineno for n in ast.walk(tree) if isinstance(n, ast.Assign) and any(isinstance(t, (ast.Tuple, ast.List)) for t in n.targets)] == []
    assert [n.lineno for n in ast.walk(tree) if isinstance(n, ast.Attribute) and n.attr.startswith("_")] == []
    assert [n.lineno for n in ast.walk(tree) if isinstance(n, (ast.Import, ast.ImportFrom))] == []
