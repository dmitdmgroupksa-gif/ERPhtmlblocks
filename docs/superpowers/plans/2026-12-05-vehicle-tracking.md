# Vehicle Tracking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Arabitra GPS feed into stored stops and trips, misuse alerts sent to Ismath in Durar Messenger as "Fleet Alerts", and a Vehicle Tracking dashboard for the CEO and Ismath.

**Architecture:** A Scheduler Server Script (`fleet_tracking_scheduled`, cron `*/5`) reads new `Vehicle Arabitra Logs` rows. It turns them into `Fleet Segment` rows, raises `Fleet Alert` rows from rules, and sends one grouped Messenger message per run through the signed relay. An API Server Script (`fleet_tracking`) serves a Custom HTML Block, "Vehicle Tracking". Everything is installed by one deploy script after the user's explicit OK.

**Tech Stack:** Frappe v14 Server Scripts (RestrictedPython sandbox), custom DocTypes (JSON), a Custom HTML Block on the DM kit, pytest with an in-memory frappe double, and Playwright browser tests.

**Spec:** [docs/superpowers/specs/2026-12-05-vehicle-tracking-design.md](../specs/2026-12-05-vehicle-tracking-design.md). Read it before any task.

## Global Constraints

- **Working window:** working days are Saturday–Thursday, 07:00–18:00. Friday is always off. Holidays come from `Employee.holiday_list`, then the company's `default_holiday_list`, and are Fridays only if neither is set. A per-vehicle rule can set its own start and end, or exempt the vehicle from out-of-duty.
- **Thresholds** (all editable in Fleet Tracking Settings):

  | Setting | Default |
  |---|---|
  | Idle | 10 min |
  | Engine off | 30 min |
  | Tracker silent | 45 min |
  | Overspeed | 120 km/h |
  | Drive threshold | 1 km |
  | Place radius | 150 m |
  | Stale point | older than 6 h |
  | Retention | 180 days |

- **Classification:** Driving = ignition 1 and (speed ≥ 5 or moved > 100 m since the last kept point). Idle = ignition 1, speed < 5 and moved ≤ 100 m. Parked = ignition 0.
- **Clock:** `track_date_time` is KSA local time, the same clock as `frappe.utils.now_datetime()`.
- **Distance:** never use `math` (it may not exist in the sandbox). `dist_m(a_lat, a_lng, b_lat, b_lng)` uses an equirectangular approximation:
  - `dx = (b_lng - a_lng) * 111320 * 0.91`
  - `dy = (b_lat - a_lat) * 110574`
  - Compare the squared distance `dx*dx + dy*dy` with `r*r`, so no square root is needed. Where metres must be shown, use `(dx*dx+dy*dy) ** 0.5`.
- **Sender:** `fleet-alerts@dmgroupksa.com`, full name "Fleet Alerts", a plain ERP User with no Employee record, no roles beyond those needed, and login disabled (not a real mailbox).
- **Recipient:** `dispatch@dmgroupksa.com` (Employee `100130-Mohammed Ismath`). Dashboard users: `info@dmgroupksa.com` and `dispatch@dmgroupksa.com`, through the role **Fleet Monitor**.
- **Engine-off alerts fire at every place.** The volume is accepted. In each grouped message, Home and unlabeled spots are listed first.
- **One alert per event:** `Fleet Alert.dedup_key` is unique.
- **Server Script sandbox:**
  - no `import`, `frappe._dict`, `frappe.as_json`, dict keys starting with `_`, or `strftime`;
  - read Datetime fields with `frappe.db.sql`;
  - after creating an API script, save it once more (it can 404 until then).
- **Deploys:** nothing touches live ERP until the user gives an explicit OK. Back up to `.local/erp_backups/<stamp>-fleet/` first. The deploy script is a dry run unless `--apply` is given.
- **Git:** commit with `-c user.name="dmitdmgroupksa-gif" -c user.email="dmit.dmgroupksa@gmail.com"`, and end messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Stage only this feature's files: the working tree has unrelated changes.

## Review Focus

1. **A vehicle with no assigned employee** (`Vehicle.employee` empty) still gets segments, idle, engine-off, out-of-duty, overspeed and silent alerts. The driver is shown as "Unassigned". The absent and check-in rules are skipped. *Test:* `test_unassigned_vehicle` in Task 3.
2. **The first run, or a vehicle seen for the first time,** must not flood alerts from history. Points older than 6 hours are dropped. A segment opened from the first kept point uses that point's time as its start, so an engine-off alert can only come 30 minutes after we first saw the vehicle. *Test:* `test_first_run_no_flood` in Task 2.
3. **Segments that cross 07:00, 18:00 or midnight:**
   - A trip 17:50→18:30 raises one out-of-duty alert, at the first point at or after 18:00.
   - A vehicle parked from 17:45 raises no engine-off alert, because its 30th minute is 18:15.
   - A vehicle parked from 06:40 raises one, because its 30th minute is 07:10, which is inside the window.
   
   *Test:* `test_window_boundaries` in Task 3.
4. **The Messenger relay is down for an hour:** alerts stay unsent with `send_error` set. The next successful run sends them in one batch, split at 3,500 characters, and never sends an already-sent alert again. *Test:* `test_send_retry_and_split` in Task 4.
5. **Duplicate and out-of-order rows across runs** (the same `track_date_time` pulled again 4 minutes later, or a 2023 timestamp) change nothing: no new segment, no alert. *Test:* `test_duplicates_and_stale` in Task 2.

---

## File Structure

New folder `08. Operations & Logistics/Vehicle Tracking/`:

| File | Responsibility |
|---|---|
| `doctypes/fleet_tracking_settings.json`, `fleet_vehicle_rule.json` (child), `fleet_place.json`, `fleet_segment.json`, `fleet_vehicle_state.json`, `fleet_alert.json` | DocType definitions (module `Custom`, `custom: 1`), the same format as `01. Leadership & Corporate/CEO Command Center/doctypes/ceo_signal.json` |
| `server_scripts/fleet_tracking_scheduled.py` | Scheduler: read points → segments → alerts → send. Pure helpers at the top, `run()` at the bottom. |
| `server_scripts/fleet_tracking.py` | API for the block |
| `dashboard.html`, `dashboard.css`, `dashboard.js` | The block |
| `README.md` | What it is, setup, settings, how to deploy |

Tests and tooling:

| File | Responsibility |
|---|---|
| `tools/erp/tests/fleet_double.py` | In-memory frappe double shared by the fleet tests (pattern: `tools/erp/tests/test_ceo_signals_assign.py`), including `exec` of a script into a namespace |
| `tools/erp/tests/test_fleet_doctypes.py` | DocType JSON checks |
| `tools/erp/tests/test_fleet_segments.py` | Task 2 |
| `tools/erp/tests/test_fleet_rules.py` | Task 3 |
| `tools/erp/tests/test_fleet_send.py` | Task 4 |
| `tools/erp/tests/test_fleet_api.py` | Task 5 |
| `tools/erp/tests/vehicle-tracking-browser.cjs` | Task 6 (pattern: `logistics-browser.cjs` / `dms-harness.cjs`); npm script `test:vehicle-tracking` |
| `tools/erp/deploy_vehicle_tracking.py` | Task 7 |

---

### Task 1: DocTypes and role

**Files:**
- Create: the six `doctypes/*.json` listed above and `tools/erp/tests/test_fleet_doctypes.py`

**Interfaces:**
- **Produces** (exact fieldnames used by every later task):
  - **Fleet Tracking Settings** (issingle):
    - `enabled` Check
    - `work_start`, `work_end` Time (07:00:00, 18:00:00)
    - `idle_minutes` Int 10, `off_minutes` Int 30, `silent_minutes` Int 45, `overspeed_kmh` Int 120, `drive_km` Float 1
    - `place_radius_m` Int 150, `retention_days` Int 180
    - `recipients` Small Text (newline-separated users; default `dispatch@dmgroupksa.com`)
    - `sender_user` Data (`fleet-alerts@dmgroupksa.com`)
    - `last_creation` Datetime (global read cursor), `last_purge` Date
    - `vehicle_rules` Table → Fleet Vehicle Rule
  - **Fleet Vehicle Rule** (istable): `vehicle` Link Vehicle, `work_start` Time, `work_end` Time, `exempt_out_of_duty` Check.
  - **Fleet Place** (autoname hash):
    - `place_name` Data reqd
    - `place_type` Select `Home\nOffice\nWarehouse\nSite\nOther`
    - `latitude`, `longitude` Float (precision 7), `radius_m` Int
    - `employee` Link Employee (mandatory_depends_on `eval:doc.place_type=='Home'`)
    - `active` Check 1, `notes` Small Text
  - **Fleet Segment** (autoname hash):
    - `vehicle` Link, `employee` Link, `kind` Select `Driving\nIdle\nParked\nNo signal`
    - `start`, `end` Datetime, `minutes` Float
    - `start_lat`, `start_lng`, `end_lat`, `end_lng` Float
    - `address` Small Text, `place` Link Fleet Place, `km` Float, `max_speed` Float
    - `in_work_hours` Check, `overnight` Check
    - index on (`vehicle`, `start`)
  - **Fleet Vehicle State** (autoname `field:vehicle`):
    - `vehicle` Link unique
    - `last_point_time` Datetime, `last_lat`, `last_lng` Float, `last_odometer` Float, `last_speed` Float, `last_ignition` Check, `last_address` Small Text
    - `segment` Link Fleet Segment (the open one)
    - `first_seen` Datetime
  - **Fleet Alert** (autoname hash):
    - `vehicle`, `employee`
    - `alert_type` Select `Idle\nEngine off\nOut of duty\nAbsent but driving\nBefore check-in\nAfter check-out\nOverspeed\nTracker silent`
    - `event_start`, `detected_at` Datetime, `minutes` Float
    - `latitude`, `longitude` Float, `address` Small Text, `place` Link Fleet Place, `place_type` Data
    - `details` Small Text, `segment` Link Fleet Segment
    - `dedup_key` Data unique
    - `sent` Check, `sent_at` Datetime, `send_error` Small Text, `followup_sent` Check
    - `review_status` Select `Open\nReviewed\nExcused` (default Open), `review_note` Small Text
  - **Permissions** on every DocType: System Manager full, and Fleet Monitor read/write (no delete) on Place, Alert and Settings, read on Segment and State.

- [ ] **Step 1: Write the failing test.** `test_fleet_doctypes.py` loads every JSON and asserts:
  - each fieldname listed above exists with the stated fieldtype;
  - `Fleet Alert.dedup_key` has `unique: 1`;
  - every DocType's permissions include `System Manager` and `Fleet Monitor` as above;
  - `Fleet Tracking Settings.issingle == 1`;
  - the defaults are `idle_minutes == "10"`, `off_minutes == "30"`, `silent_minutes == "45"`, `overspeed_kmh == "120"`, `work_start == "07:00:00"`, `work_end == "18:00:00"`.
- [ ] **Step 2: Run** `python -m pytest tools/erp/tests/test_fleet_doctypes.py -q`. Expected: FAIL (files missing).
- [ ] **Step 3: Write the six JSON files.**
- [ ] **Step 4: Run** the test again. Expected: PASS.
- [ ] **Step 5: Commit** "Vehicle Tracking: DocTypes".

### Task 2: Points to segments (scheduler, part 1)

**Files:**
- Create: `server_scripts/fleet_tracking_scheduled.py` (helpers plus `ingest()`), `tools/erp/tests/fleet_double.py`, `tools/erp/tests/test_fleet_segments.py`

**Interfaces:**
- **Consumes:** the Task 1 fieldnames.
- **Produces** (top-level functions in the script namespace, which later tasks and tests call):
  - `dist_m(lat1, lng1, lat2, lng2) -> float`
  - `classify(point: dict, prev: dict | None) -> "Driving" | "Idle" | "Parked"`. `point` has keys `t, lat, lng, speed, ignition, odo, address`.
  - `match_place(lat, lng, employee, places: list[dict]) -> dict | None`. Picks the nearest active place within its `radius_m` (or the settings default). A Home matches only when `place.employee == employee`.
  - `new_points(rows, state, now) -> list[dict]`. Drops rows with `t <= state.last_point_time`, `t < now - 6h`, `t > now + 5 min`, and repeats of the same `t`. Sorted by `t`.
  - `ingest(now) -> dict[vehicle, list[event]]`. Reads `Vehicle Arabitra Logs` where `creation > settings.last_creation` (one `frappe.db.sql`), groups rows by vehicle, and updates segments and state. It returns, per vehicle, the segments it opened, extended or closed (dicts with the Fleet Segment fields plus `points`, the kept points) for Task 3. It advances `last_creation` to the max creation it read.
- **Segment rules:**
  - A change of kind closes the open segment (`end` = the new point's `t`, `minutes`, `km` = odometer difference, `max_speed`, `end_lat/lng`) and opens a new one at that point.
  - `place` is matched at the segment's start point and re-matched for Parked and Idle at close.
  - `employee` = `Vehicle.employee` (empty means unassigned).
  - `overnight` = a Parked segment that covers 00:00–05:00.
  - `in_work_hours` = whether the start is inside the window (helper from Task 3; until then use 07:00–18:00 and not Friday).
  - **No signal:** if a vehicle's last kind is Driving or Idle and `now - last_point_time > silent_minutes`, close that segment at `last_point_time` and open a "No signal" segment from `last_point_time`. The next real point closes it.
  - **Open-segment duration** (used by Task 3): Parked = `now - start`; Driving and Idle = `last kept point t - start`.
- **Concurrency:** take `select ... from tabSingles where doctype='Fleet Tracking Settings' for update` at the start of `run()`, so overlapping runs serialize.

- [ ] **Step 1: Write the double.** `fleet_double.py`: `Site(tables, now)` with `sql()` answering the handful of queries the scripts make (match on a marker comment in each query, as `test_ceo_signals_assign.py` does), `get_doc`/`insert`/`save`, `get_all`, `db.get_value`, `db.set_value`, `utils.now_datetime`, `utils.add_to_date`, and `load(script_path, site) -> dict` namespace.
- [ ] **Step 2: Write the failing tests** in `test_fleet_segments.py`:
  - `test_dist_m`: `dist_m(24.6438066, 46.7675433, 24.6447483, 46.7642416)` is between 330 and 370 m.
  - `test_classify`: speed 61, ignition 1 → Driving; speed 0, ignition 1, moved 30 m → Idle; speed 0, ignition 1, moved 400 m → Driving; ignition 0 → Parked.
  - `test_match_place_home_only_for_driver`: a Home of employee A at the point → matched for A, `None` for B. An Office covers everyone. Of two overlapping places, the nearer wins.
  - `test_duplicates_and_stale`: the 06:38:52 parked row repeated three times, then a row dated 2023-05-27 → one Parked segment, `last_point_time == 06:38:52`. A second `ingest` with the same rows creates nothing.
  - `test_first_run_no_flood`: a vehicle whose earliest row is 9 h before now and latest 2 h before → no segment starts earlier than now − 6 h.
  - `test_drive_then_park_segments`: the 2215 BKB sequence from the spec (06:38 parked, 06:51 driving at 61, 06:52 parked at "DM HO/…", 06:57 driving, 06:59 parked) → segments Parked, Driving, Parked, Driving, Parked, with `km` from the odometer (20017−20014 = 3 on the first drive).
  - `test_no_signal_segment`: last point Driving at 09:00, now 09:50 → a "No signal" segment open from 09:00. A new point at 10:05 closes it.
- [ ] **Step 3: Run** `python -m pytest tools/erp/tests/test_fleet_segments.py -q`. Expected: FAIL.
- [ ] **Step 4: Implement** the helpers and `ingest()` with the signatures above.
- [ ] **Step 5: Run** again. Expected: PASS.
- [ ] **Step 6: Commit** "Vehicle Tracking: GPS points to segments".

### Task 3: Detection rules (scheduler, part 2)

**Files:**
- Modify: `server_scripts/fleet_tracking_scheduled.py`
- Test: `tools/erp/tests/test_fleet_rules.py`

**Interfaces:**
- **Consumes:** `ingest()` output and `match_place`.
- **Produces:**
  - `window(vehicle, employee, day) -> (start_dt, end_dt) | None`. `None` means an off day (Friday or holiday) or an exempt vehicle.
  - `detect(events, now) -> list[Fleet Alert dict]`. Inserts each alert unless `dedup_key` already exists.
  - Every alert copies the lat/lng, address, place and place_type of the point it fired on.
- **Rules and dedup keys** (`|`-joined):

  | Alert | Dedup key | Fires when |
  |---|---|---|
  | Idle | `idle|veh|seg.start` | Open or closed Idle segment, duration ≥ `idle_minutes`. Any hour. |
  | Engine off | `off|veh|seg.start` | Parked, duration ≥ `off_minutes`, and `start + off_minutes` falls inside the window. |
  | Out of duty | `ood|veh|seg.start` | A Driving segment has a kept point outside the window (or the day has no window and the vehicle isn't exempt). Fires at the first such point. When the segment closes, update `minutes`, `km` and `details`. If `minutes > 30`, mark the alert for a follow-up line (`followup_sent` = 0 → Task 4 sends it once). |
  | Absent but driving | `absent|veh|date` | Sum of Driving `km` on that date > `drive_km`, and there is an Attendance with docstatus 1 and status in (`Absent`, `On Leave`) for the employee on that date. Checked for today and yesterday every run. |
  | Before check-in | `beforein|veh|date` | Inside the window, Driving km > `drive_km` before the employee's first IN `Employee Checkin` of the day, or with no IN yet. |
  | After check-out | `afterout|veh|date` | Inside the window, Driving km > `drive_km` after the last OUT of the day. Both check-in rules are skipped for employees with no Employee Checkin in the last 30 days. |
  | Overspeed | `speed|veh|seg.start` | Any point with speed > `overspeed_kmh` in a Driving segment. The alert keeps the max speed. |
  | Tracker silent | `silent|veh|seg.start` | When a "No signal" segment opens. |

- **Unassigned vehicles:** absent, before check-in and after check-out need an employee and are skipped without one.

- [ ] **Step 1: Write the failing tests:**
  - `test_window_boundaries`:
    - a trip 17:50→18:30 on a Thursday gives exactly one Out of duty alert, event at the first point ≥ 18:00;
    - parked from 17:45 to 19:00 gives no Engine off alert;
    - parked from 06:40 gives one at the run after 07:10.
  - `test_friday_and_holiday`: any drive on Friday 2026-12-04 → Out of duty. A drive on a Holiday-list date → Out of duty. An exempt vehicle → none.
  - `test_vehicle_rule_window`: a rule of 07:00–19:30 → a drive at 19:00 raises no alert.
  - `test_idle_once`: an Idle segment seen across three runs (8, 12, 16 min) → one alert, raised at the 12-minute run.
  - `test_engine_off_labels`: off for 35 min at a Home place → `place_type == "Home"`. At an Office → "Office". Elsewhere → empty, with the address.
  - `test_absent_but_driving`: Attendance On Leave for the driver, 3 km driven → one alert. 0.5 km → none. Attendance posted the next day → alert on the next run (yesterday's pass).
  - `test_checkin_rules`: first IN at 08:10 and 4 km driven 07:20–07:50 → Before check-in. Last OUT at 15:00 and 2 km at 16:00 → After check-out. An employee with no check-ins in 30 days → neither.
  - `test_overspeed_once`: points at 125 and 131 in one trip → one alert, details mention 131.
  - `test_unassigned_vehicle`: empty `Vehicle.employee` → idle, engine-off and out-of-duty alerts still fire. No absent or check-in queries are made.
- [ ] **Step 2: Run** `python -m pytest tools/erp/tests/test_fleet_rules.py -q`. Expected: FAIL.
- [ ] **Step 3: Implement** `window()` and `detect()`.
- [ ] **Step 4: Run** again. Expected: PASS. Then run `test_fleet_segments.py`, which should still pass.
- [ ] **Step 5: Commit** "Vehicle Tracking: misuse rules".

### Task 4: Grouped Messenger alerts and housekeeping (scheduler, part 3)

**Files:**
- Modify: `server_scripts/fleet_tracking_scheduled.py`
- Test: `tools/erp/tests/test_fleet_send.py`

**Interfaces:**
- **Consumes:** unsent `Fleet Alert` rows, Fleet Tracking Settings, `Durar Messenger Settings.relay_secret`.
- **Produces:**
  - `format_batch(alerts, now) -> list[str]` (messages of at most 3,500 characters).
  - `relay(operation, data, user, profile) -> dict`, which builds the signed request.
  - `send_pending(now)`.
  - `run()`, the script entry: lock → `ingest` → `detect` → `send_pending` → `purge`.
- **Signing:** copy `rotate`, `sha256`, `hmac_sha256_hex` and the envelope exactly from `10. Communication & Productivity/Durar Messenger/server_scripts/durar_messenger_8e3641f3.py`:
  - envelope fields: `site`, `user`, `timestamp`, `nonce`, `operation`, `dataSha256`;
  - prefix `durar.messenger.v1:`, header `X-Durar-Signature`;
  - body `signed + "\n" + data_json`;
  - ENDPOINT `https://panel.durar.ai/api/messenger/v1/relay`, SITE `https://dmgroup.frappe.cloud`.
  - `data.verified.me = {"user": sender, "employee": sender, "name": "Fleet Alerts"}`. For `conversations.direct`, also set `verified.users = [profile(recipient Employee row)]`, using the same profile shape as `durar_ai_execute`'s `profile()`.
- **Send flow, per recipient:**
  1. `conversations.direct {user}` → `conversation.id`.
  2. For each message part, `messages.send {conversationId, clientId, body}`. `clientId` = `"fleet-" + first alert name + "-" + str(part index)`, the same on a retry.
  3. On success, set `sent=1` and `sent_at`.
  4. On any exception, set `send_error` (at most 300 characters) on those alerts and stop. They go out on the next run.
  5. After a successful send, insert one Notification Log (type Alert, `for_user` recipient, subject `"Fleet Alerts: N new alerts"`).
- **Message format:** copy the spec's "Messenger alert format".
  - Header `Fleet alerts · HH:MM (N)`.
  - Order: Engine off at Home or unlabeled first; then Absent / Before check-in / After check-out / Out of duty; then Overspeed and Tracker silent; then Idle; then Engine off at a labeled non-Home place.
  - Each alert gets three lines: `TYPE minutes · plate · driver` / `place label or address · since HH:MM` / `https://maps.google.com/?q=lat,lng`.
  - Follow-up line for a long out-of-duty trip: `OUT OF DUTY ended · plate · km · HH:MM–HH:MM`. Set `followup_sent=1` once it is sent.
- **Purge:** once per day (`last_purge` < today), delete Fleet Segment and Fleet Alert rows older than `retention_days`.
- If `enabled` is 0, `run()` returns immediately.

- [ ] **Step 1: Write the failing tests:**
  - `test_signature_matches_hmac`: `hmac_sha256_hex(b"k"*32, b"msg")` equals Python's `hmac.new(b"k"*32, b"msg", hashlib.sha256).hexdigest()` (computed in the test).
  - `test_batch_order_and_format`: alerts of mixed types → the first block is the Home engine-off, Idle comes after Out of duty, and each block has a `maps.google.com/?q=` line.
  - `test_send_retry_and_split`:
    - 60 alerts and a relay stub that raises → all unsent, with `send_error` set;
    - next run with the stub OK → more than one `messages.send` call, each body ≤ 3,500 characters, all alerts sent;
    - a third run → zero relay calls.
  - `test_sender_profile`: the `conversations.direct` payload has `verified.me.name == "Fleet Alerts"` and `verified.users[0].user == "dispatch@dmgroupksa.com"`.
  - `test_disabled_noop`: `enabled=0` → no SQL reads of the logs and no relay calls.
  - `test_purge_daily`: segments 181 days old are deleted once, and not again the same day.
- [ ] **Step 2: Run** `python -m pytest tools/erp/tests/test_fleet_send.py -q`. Expected: FAIL.
- [ ] **Step 3: Implement.** The relay is reached only through `frappe.make_post_request`, so the double can stub it.
- [ ] **Step 4: Run** all `tools/erp/tests/test_fleet_*.py`. Expected: PASS.
- [ ] **Step 5: Commit** "Vehicle Tracking: grouped Messenger alerts".

### Task 5: API script `fleet_tracking`

**Files:**
- Create: `server_scripts/fleet_tracking.py`
- Test: `tools/erp/tests/test_fleet_api.py`

**Interfaces:**
- **Consumes:** the Task 1 DocTypes and the same `dist_m` and `match_place` helpers, copied verbatim. Server Scripts can't import each other, so a test asserts that the two copies are identical text.
- **Produces:** `frappe.form_dict.action` → `frappe.response["message"]`:

  | Action | Response |
  |---|---|
  | `live` | `{vehicles: [{vehicle, plate, driver, employee, kind, since, minutes, lat, lng, address, place, place_type, speed, ignition, last_point, stale}], counts: {driving, idle, parked, no_signal}, today: {alerts, km}}`. `stale` = no point for more than `silent_minutes`. |
  | `alerts` | args `from`, `to`, `types[]`, `vehicle`, `status`, `page` (50 per page) → `{rows, total}` |
  | `review` | args `name`, `status` in (Reviewed, Excused), `note`. Note ≥ 3 characters for Excused. Returns the row. |
  | `vehicle_day` | args `vehicle`, `date` → `{segments, alerts, totals: {km, drive_min, idle_min, off_min, stops}}` |
  | `places` | `{places: [...], spots: [{key, lat, lng, hours, visits, overnights, address, place, likely_home}]}`. Spots come from Parked segments over the last 30 days, keyed by `round(lat,3),round(lng,3)` and ranked by hours. `likely_home` = the vehicle's top overnight spot with no place. Optional arg `vehicle`. |
  | `save_place` | args `name?`, `place_name`, `place_type`, `latitude`, `longitude`, `radius_m`, `employee?`, `active` → validates: Home needs an employee, lat between 15 and 33, lng between 34 and 56, radius 30–2000. After saving, it re-matches Parked and Idle segments of the last 30 days within the radius. |
  | `signals` | arg `days` (7 or 30) → per vehicle `{idle_h, off_home_work_h, ood_km, absent_days, silent_n, overspeed_n, alerts_n, rank}`. `rank` orders by `alerts_n` weighted: absent ×5, out of duty ×3, before-in/after-out ×3, off at home in work hours ×2, silent ×2, others ×1. |
  | `settings` | GET or save of Fleet Tracking Settings fields, Task 1 list only |

- **Access:** the user must have role Fleet Monitor or System Manager. Otherwise `frappe.throw("Vehicle Tracking is limited to fleet monitors", frappe.PermissionError)`.

- [ ] **Step 1: Write the failing tests:**
  - `test_access_refused` (a user without the role) and `test_access_allowed`.
  - `test_live_states`.
  - `test_alerts_filters_and_paging`.
  - `test_review_excused_needs_note`.
  - `test_vehicle_day_totals`.
  - `test_places_spots_likely_home` (overnight spot with no place → `likely_home`).
  - `test_save_place_validation_and_rematch` (a Home without an employee is refused; saving an Office re-labels a segment within 150 m).
  - `test_signals_rank`.
  - `test_helpers_identical_to_scheduler`.
- [ ] **Step 2: Run** `python -m pytest tools/erp/tests/test_fleet_api.py -q`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** all fleet tests. Expected: PASS.
- [ ] **Step 5: Commit** "Vehicle Tracking: API".

### Task 6: The "Vehicle Tracking" block

**Files:**
- Create: `dashboard.html`, `dashboard.css`, `dashboard.js`, `README.md`, `tools/erp/tests/vehicle-tracking-browser.cjs`
- Modify: `tools/erp/package.json` (script `test:vehicle-tracking`)

**Interfaces:**
- **Consumes:** only `/api/method/fleet_tracking` with the actions from Task 5.
- **Builds on** the DM kit as the Logistics Dashboard does (see `tools/erp/kit/build_kit.py` and `08. Operations & Logistics/Logistics Dashboard/dashboard.js`). Reuse that dashboard's OpenStreetMap tile map code.

**Tabs:** Live, Alerts, Vehicle, Places, Signals, Settings, with the contents listed in the spec's Dashboard section.
- **Live:** refresh every 60 s while the block is visible. Marker colours: green Driving, amber Idle, grey Parked, red outline for stale.
- **Alerts:** each row has a map link, plus Reviewed and Excused (with a note) buttons.
- **Vehicle:** the timeline bar is drawn from segments.
- **Places:** clicking a spot opens a form prefilled with lat/lng: type, name, radius (default 150), and an employee picker when the type is Home. "Add place" opens the same form empty for typed coordinates.
- **Access:** if the API refuses access, show the access message only.

- [ ] **Step 1: Write the failing browser test** with a fixture responder for each action. Assert:
  - Live shows 4 vehicles with the right state colours and counts;
  - Alerts filters by type, and Excused without a note shows a validation message;
  - Vehicle shows timeline segments in time order with totals;
  - Places: clicking a likely-home spot and saving as Home sends `save_place` with `place_type: "Home"`, the employee, the spot's lat/lng and radius 150;
  - Add place with typed lat 24.6438, lng 46.7675 sends those values;
  - Signals sorts by rank;
  - a refused API shows the access message only;
  - the dms-harness standard checks pass (RTL, dark mode, responsive, empty state) where they apply.
- [ ] **Step 2: Run** `npm --prefix tools/erp run test:vehicle-tracking`. Expected: FAIL.
- [ ] **Step 3: Implement the block.**
- [ ] **Step 4: Run** again, then `npm --prefix tools/erp test`. Expected: all pass.
- [ ] **Step 5: Commit** "Vehicle Tracking: dashboard block".

### Task 7: Deploy script (dry run by default)

**Files:**
- Create: `tools/erp/deploy_vehicle_tracking.py`
- Test: `tools/erp/tests/test_deploy_vehicle_tracking.py`

**Interfaces:**
- **Reads** `config/erpapi.env` (as `export_erp_dashboards.py` does: https only, no redirects).
- **Usage:** `python tools/erp/deploy_vehicle_tracking.py [--apply]`. Without `--apply` it prints the plan and changes nothing.
- **With `--apply`, in order:**
  1. **Backup:** any existing records it will touch go into `.local/erp_backups/<stamp>-fleet/`.
  2. **Role:** Role `Fleet Monitor`.
  3. **DocTypes:** create, or update fields only, the Task 1 DocTypes.
  4. **Settings:** set defaults if empty.
  5. **Sender user:** `fleet-alerts@dmgroupksa.com`, full name "Fleet Alerts", `send_welcome_email` 0, enabled 1, user type Website User. It needs no login.
  6. **Roles:** add Fleet Monitor to `info@dmgroupksa.com` and `dispatch@dmgroupksa.com`.
  7. **Server Scripts:**
     - `fleet_tracking` (API, `api_method` `fleet_tracking`). Saved twice.
     - `fleet_tracking_scheduled` (Scheduler Event, Cron `*/5 * * * *`). Confirm the `Scheduled Job Type` `fleet_tracking_scheduled_cron` exists.
  8. **Block:** Custom HTML Block "Vehicle Tracking" from the three files.
  9. **Workspace** "Vehicle Tracking":
     - `parent_page` = the "08. Operations & Logistics" folder workspace;
     - `roles` = Fleet Monitor and System Manager;
     - `module` = the same module as the "CEO Command Centre" workspace. Never "Desk", and never "ERPNext Support", which is blocked for info@.
  10. **Readability check:** read both users' Module Profile blocks and refuse if either blocks the chosen module.
- **Idempotent:** running it twice changes nothing the second time. Before overwriting a live block or script that differs from the last backup, it stops and prints a diff (others edit blocks live).

- [ ] **Step 1: Write the failing tests** against a stub HTTP layer:
  - `test_dry_run_makes_no_writes`;
  - `test_apply_order_and_idempotent` (second run: zero writes);
  - `test_refuses_blocked_module`;
  - `test_stops_on_live_drift`.
- [ ] **Step 2: Run** `python -m pytest tools/erp/tests/test_deploy_vehicle_tracking.py -q`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it. Expected: PASS. Then run the script without `--apply` against live (read-only) and save the printed plan.
- [ ] **Step 5: Commit** "Vehicle Tracking: deploy script".

### Task 8: Go live (needs the user's explicit OK)

- [ ] **Step 1: Ask for OK.** Show the user the dry-run plan from Task 7 and ask for an explicit OK to deploy. Mention that it creates the "Fleet Alerts" user and gives Fleet Monitor to the CEO and Ismath. Stop until they say yes.
- [ ] **Step 2: Deploy.** Run `python tools/erp/deploy_vehicle_tracking.py --apply`. Expected: every step reports done, then a second dry run shows no changes.
- [ ] **Step 3: Check the first run.** Wait for the first scheduler run (at most 5 minutes). Then, read-only, check that Fleet Vehicle State has about 71 rows, Fleet Segment has rows, and `last_creation` has advanced.
- [ ] **Step 4: Check the sender.** Check that the first grouped message reached Ismath as "Fleet Alerts": the Fleet Alert rows have `sent=1` and no `send_error`. If the relay refused the non-employee sender, stop and ask the user (spec: an Employee record needs their OK). Don't send any test message to Ismath beyond the real alerts without asking.
- [ ] **Step 5: Check access.** Check that `/app/vehicle-tracking` opens for info@ and dispatch@ and is refused for another user (read the workspace roles; ask the user to confirm on screen).
- [ ] **Step 6: Record it.** Update memory (`ceo-suite-plan.md`, or a new `vehicle-tracking.md` memory) with what is live and the gotchas, and commit the README.
