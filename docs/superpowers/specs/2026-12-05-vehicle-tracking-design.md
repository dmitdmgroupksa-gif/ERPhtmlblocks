# Vehicle Tracking: design

Date: 2026-12-05 · Branch: dashboards-nov-2026-updates · Status: for approval

## Why

Management wants to catch vehicle misuse: engines left idling, vehicles parked for long stretches in working hours, vehicles driven outside duty time, and vehicles used while their driver is absent. Today the GPS data reaches the ERP, but nobody watches it and none of it raises an alert. Success means Ismath (Operation Incharge) gets a Messenger alert with the location within minutes of each event. The CEO and Ismath can also open one dashboard and see where each vehicle is, where it usually goes, and what it did.

## Who

- **Alerts:** Ismath only (`dispatch@dmgroupksa.com`, Employee `100130-Mohammed Ismath`), in Durar Messenger, grouped.
- **Dashboard:** the CEO (`info@dmgroupksa.com`) and Ismath only.
- **Volume:** dozens of alerts a day are acceptable, as the user said.

## Goals

1. Live view of all vehicles: driving, idling, engine off, or no signal, on a map with the address and the place label (Home / Office / other).
2. Alerts, all sent to Ismath and all carrying the location (place label, address, Google Maps link):
   - **Idle:** engine on and not moving for more than 10 minutes. Applies at any hour.
   - **Engine off 30 min:** engine off for 30 minutes or more between 07:00 and 18:00 on a working day.
   - **Out of duty:** the vehicle is driven outside 07:00–18:00, or on a weekly off day or holiday.
   - **Absent but driving:** the vehicle is driven on a day its assigned driver is marked Absent or On Leave. Also when the vehicle is driven before the driver checks in or after they check out (see Detection rules).
3. Places: shared places (offices, warehouses, sites) and one or more homes per driver. They can be marked by clicking a usual place on the map or by typing latitude and longitude, each with a radius.
4. Usual places: for each vehicle, the spots where it parks most, ranked by time spent and by overnight stays. A spot it parks at overnight is suggested as "likely home" until someone labels it.
5. Ignition details: for each vehicle and day, a timeline of engine on/off, plus driving time, idle time, engine-off time, stops and km.
6. Signals: a per-vehicle misuse picture over 7 and 30 days, from rules rather than AI: idle minutes, out-of-hours km, absent-day use, time at home during working hours, and silent-tracker episodes.

## Non-goals

- No change to the Arabitra pull app (`durar_masagh_company`). We only read its table.
- No driver-facing view, and no alerts to drivers.
- No route replay animation in the first version. The day timeline and the stops list cover it.

## Anti-goals (would count as failure even if it works)

- Alerts that repeat for the same event every 5 minutes.
- Alerts that are wrong because of duplicate or stale GPS points, for example a 2023 timestamp read as "now".
- The CEO's own Messenger account sending alerts that look like personal messages from the CEO.
- Losing the history: raw GPS logs are deleted daily, so anything the dashboard shows from more than about 24 hours ago must come from our own tables.

## What exists today (facts checked on live ERP, read-only)

- **Feed:** DocType `Vehicle Arabitra Logs` (module Durar Masagh Company). Fields: vehicle, latitude, longitude, track_date_time, speed, ignition, location (address text), distance (odometer km), expiry_date, weight.
- **Pull schedule:** job `get_arabitra_data` (frequency All) writes about one row per vehicle every 4 minutes, owner Administrator. Rows repeat when nothing changed, with the same track_date_time.
- **Old timestamps:** some devices report very old track_date_time values, such as 2023-05-27.
- **Retention:** `remove_unwanted_data` runs daily. About 24 hours of rows are kept (about 28.7k rows).
- **Arabitra geofences:** the address sometimes starts with an Arabitra geofence name, for example `DM HO/Al Faruq…`. This is a hint for seeding Office places.
- **Vehicles:** 71. `Vehicle.employee` is the assigned driver (an Employee link). One employee can have more than one vehicle. `custom_driver` (Data) and the `Driver` DocType also exist.
- **Attendance:** `Attendance` is in use (status includes On Leave). `Employee Checkin` is in use in real time (IN/OUT, device such as "Head Office").
- **Shifts:** shifts vary (7:00–18:00, 7:30–17:00, Dammam until 19:30). The user set 07:00–18:00 as the working window.
- **Messenger:** Durar Messenger relay (`durar_messenger` Server Script) signs requests with the `Durar Messenger Settings.relay_secret` HMAC. The sender must be an active Employee with a user. The CEO Agent script shows that a server script can sign and send without a browser.
- **Map:** the Logistics Dashboard already draws OpenStreetMap tiles.
- **Clock:** `track_date_time` is on the ERP's own clock, KSA local time. A point stamped 17:28:59 was created at 17:29:01, so all hour-based rules can compare it directly with `now_datetime()`.

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| **A** | A scheduled ERP Server Script processes the new GPS rows every 5 minutes, stores segments and alerts in new DocTypes and sends Messenger alerts. A Custom HTML Block reads from an API Server Script. | Alerts work with nobody online, and history survives the daily clean-up. Several new DocTypes are needed. | **Chosen by the user** |
| B | Everything is worked out in the browser in the dashboard. | No alerts unless the page is open, and only 24 hours of history. | Rejected |
| C | Hook detection into the Arabitra pull app. | Slightly faster, but the code is not in our repo, it needs a Frappe Cloud app deploy, and the 4-minute feed is the real delay anyway. | Rejected |

## Design

### New DocTypes

All are custom DocTypes, editable only by System Manager and the new role **Fleet Monitor**. The CEO and Ismath get Fleet Monitor.

1. **Fleet Tracking Settings** (Single)
   - Work start (07:00), work end (18:00), working days (Saturday–Thursday; Friday is the only off day, decided by the user), holiday list.
   - Idle minutes (10), engine-off minutes (30), tracker-silent minutes (45).
   - Overspeed km/h (120).
   - Alert recipients (users; default Ismath) and the alert sender ("Fleet Alerts", decided by the user).
   - Enabled switch.
   - Child table **per-vehicle rules:** vehicle, own work start/end, or "exempt from out-of-duty" (for 24-hour or pool vehicles).
2. **Fleet Place**
   - Name, type (Home / Office / Warehouse / Site / Other), latitude, longitude, radius in metres (default 150).
   - Employee: filled only for Home, and Home always belongs to a driver.
   - Notes and an active flag.
3. **Fleet Segment:** one row per continuous state of a vehicle.
   - Vehicle, employee (the assigned driver at that time), kind (Driving / Idle / Parked / No signal).
   - Start, end, minutes, start and end lat/lng, address, matched Fleet Place, km (odometer difference), max speed.
   - Flags: in working hours, overnight.
   - An open segment has an empty end. Kept for 180 days.
4. **Fleet Vehicle State:** one row per vehicle. It holds the processing cursor (last track_date_time and odometer used), the current open segment and the last position, so each run only reads new rows.
5. **Fleet Alert**
   - Vehicle, employee, type (Idle / Engine off / Out of duty / Absent but driving / Before check-in / After check-out / Overspeed / Tracker silent).
   - Event start, detected at, duration, lat/lng, address, place.
   - Details text, dedup key (unique), sent (check), sent at, send error.
   - Review status (Open / Reviewed / Excused) and review note.

### Processing job: `fleet_tracking_scheduled` (Scheduler Event, cron `*/5 * * * *`)

For each vehicle:

1. **Read new rows:** read rows with track_date_time newer than the cursor, ordered by time. Drop duplicates (same track_date_time). Drop points that are older than the cursor, more than 6 hours old on first sight, or in the future.
2. **Classify each point:**
   - Driving: ignition 1 and (speed ≥ 5 or moved > 100 m since the last point).
   - Idle: ignition 1 and speed < 5 and moved ≤ 100 m.
   - Parked: ignition 0.
3. **Close and open segments:** when the state changes, close the open Fleet Segment and open a new one. Match the segment's place to the nearest active Fleet Place whose radius contains the point. A Home only matches for the vehicle's assigned employee. Shared places match for everyone.
4. **No signal:** if no new point has arrived for more than the tracker-silent limit while the last state was Driving or Idle, open a "No signal" segment.
5. **Run the detection rules** below. Each alert gets a dedup key (type + vehicle + segment start, or type + vehicle + date), so one event makes at most one alert.
6. **Send:** collect all unsent alerts for each recipient and send one grouped Messenger message. If a send fails, the alerts stay unsent with the error saved, and the next run retries them.

The job must finish well inside 5 minutes: 71 vehicles × about 1–2 new rows each. It works within the Server Script sandbox limits (see the Notes for the builder).

### Detection rules

| Alert | Fires when | Notes |
|---|---|---|
| Idle | An Idle segment reaches 10 minutes | Any hour. One alert per segment. |
| Engine off 30 min | A Parked segment reaches 30 minutes, and its 30th minute falls inside 07:00–18:00 on a working day | Fires at every place: Office, Warehouse, Site, Home or elsewhere. The user chose this knowing it means roughly 200–300 a day. Overnight parking does not alert. Each alert carries the place label (Home / Office / address), and the grouped message lists Home and unlabeled spots first. |
| Out of duty | A Driving segment starts, or continues, outside the vehicle's work window, or on an off day or holiday | One alert per trip. It is updated with km and end time when the trip closes; a second message is sent only if the trip runs over 30 minutes. |
| Absent but driving | The vehicle drives more than 1 km on a day its driver's Attendance is Absent or On Leave | Checked every run against Attendance. A next-morning pass also checks yesterday, because attendance is often marked later. |
| Before check-in / After check-out | The vehicle drives more than 1 km in working hours before the driver's first IN check-in that day, or after their last OUT | Uses Employee Checkin. **Builder's call:** skip drivers with no check-in records in the past 30 days, because they don't use the device. |
| Overspeed | A point has speed above 120 km/h | **Builder's call:** one alert per trip. |
| Tracker silent | No new point for more than 45 minutes after the last state was Driving or Idle | **Builder's call:** this can mean the tracker was unplugged. |

### Messenger alert format (grouped)

One message per run that has new alerts, for example:

```
Fleet alerts · 09:35 (3)

IDLE 14 min · 2215 BKB · Safan
Office (DM HO), Al Faruq, Riyadh · since 09:20
https://maps.google.com/?q=24.6438,46.7675

ENGINE OFF 30 min · 6771 SKB · Abdul Khader
HOME, Al Malaz, Riyadh · since 09:02
https://maps.google.com/?q=…

OUT OF DUTY · 4483 ESS · Hamza
Driving, 6.2 km so far, Olaya St, Riyadh · started 19:41
```

The message also rings the ERP bell (Notification Log), as Messenger does today. Very long batches are split at about 3,500 characters.

### API Server Script: `fleet_tracking` (role Fleet Monitor or System Manager, refused otherwise)

| Action | Returns or does |
|---|---|
| `live` | Every vehicle's state, last point, place, driver, and today's counts |
| `alerts` | Filter by date, type, vehicle and status. Paged. |
| `review` | Set the review status and note on an alert |
| `vehicle_day` | Segments, stops and the ignition timeline for one vehicle and date |
| `places` | All Fleet Places, plus usual spots: parked segments over the last 30 days, grouped into about 100 m spots and ranked by hours, visits and overnights, each marked as matched or unlabeled |
| `save_place` | Create, edit or deactivate a place |
| `signals` | Per-vehicle 7- and 30-day figures and a misuse rank |
| `settings` | Read and save Fleet Tracking Settings |

### Dashboard: Custom HTML Block "Vehicle Tracking"

It goes in a new workspace in the 08. Operations & Logistics folder, visible to the CEO and Ismath only. The block itself also refuses anyone without Fleet Monitor.

Tabs:

```
[ Live ] [ Alerts ] [ Vehicle ] [ Places ] [ Signals ] [ Settings ]

Live:     map with every vehicle (green = driving, amber = idle, grey = off,
          red outline = no signal); list on the side: plate · driver · state ·
          minutes in state · place · last update
Alerts:   feed with filters; each row has the map link, Reviewed / Excused + note
Vehicle:  pick a vehicle + date → ignition timeline bar (on/idle/off), stops list
          with place and duration, km, engine-on hours, alerts that day
Places:   map of usual spots (size = hours), unlabeled ones highlighted; click →
          "Mark as Home (driver) / Office / Warehouse / Site / Other" + radius;
          or "Add place" by typing latitude, longitude; list of saved places
Signals:  table per vehicle: idle h, engine-off-at-home h in work time,
          out-of-duty km, absent-day use, silent episodes; sortable; 7 / 30 days
Settings: hours, thresholds, recipients, per-vehicle rules
```

It refreshes the Live tab every 60 seconds while open. It reuses the house style of the existing Logistics and Fleet dashboards and their OpenStreetMap tile map.

## Decided by the user

- **Sender:** alerts come from a sender named **Fleet Alerts**, not from a real person's account.
- **Off days:** Friday is the only off day, plus the holiday list.
- **Engine-off alerts fire everywhere**, including Office, Warehouse and Site, each with its place label. The volume of roughly 200–300 a day is accepted.

**Builder's calls from the review:**
- **Work window:** a fixed 07:00–18:00, as the user stated ("their working hours"), rather than each driver's Shift Assignment. Vehicles based in Dammam, with shifts until 19:30, get per-vehicle overrides when it is set up. The plan lists them so the user can confirm.
- **Holiday list:** the default holiday list of the vehicle's company. If none is set, use Fridays only.
- **Deploy:** the DocTypes, role, Server Scripts, workspace and block are created by a deploy script in `tools/erp`, with JSON definitions kept in the repo. It runs as one deploy after one explicit OK from the user, with backups first, as for earlier deploys.

**Builder's call, verify first:** the relay normally needs the sender to be an active Employee. The CEO Agent script already signs a sender with no Employee record (`{"user", "employee": user, "name": full_name}`). So create a Website User or System User "Fleet Alerts" (for example `fleet-alerts@dmgroupksa.com`, no login, no email) and sign as it. Check on the panel that a message from it arrives. Only if the panel refuses should we fall back to an Employee record, and only after asking, because a fake Employee would show up in HR counts.

## Notes for the builder

- **Server Script sandbox:** no imports, no `frappe._dict`, no `frappe.as_json`, no dict keys starting with `_`, and `date.strftime` fails. Use `frappe.db.sql` for Datetime fields. A newly created API script can 404 until it is saved again.
- **Distance:** use an equirectangular approximation, which only needs a cosine. Check whether `math` is available in the Server Script sandbox. If it isn't, use a fixed cos of the vehicle's latitude band, since all sites are between 21° and 27° N, or MariaDB `ST_Distance_Sphere`.
- **Deploys:** live ERP deploys need the user's explicit OK, and blocks may have been edited live by others (3-way merge).
- **Tests:** follow the repo pattern. Python unit tests for the detection logic with a fixture GPS sequence (duplicates, stale 2023 points, idle runs, off-hours trip, absent driver), and a browser fixture test for the block like `tools/erp/tests/logistics-browser.cjs`.
