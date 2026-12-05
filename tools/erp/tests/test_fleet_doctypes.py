"""Vehicle Tracking DocType definitions: the fieldnames and defaults the scripts rely on."""
import json
import pathlib

import pytest

DIR = pathlib.Path(__file__).resolve().parents[3] / "08. Operations & Logistics/Vehicle Tracking/doctypes"


def load(name):
    return json.loads((DIR / (name + ".json")).read_text(encoding="utf-8"))


def fields(doc):
    return {f["fieldname"]: f for f in doc["fields"]}


EXPECT = {
    "fleet_tracking_settings": {"enabled": "Check", "work_start": "Time", "work_end": "Time", "idle_minutes": "Int", "off_minutes": "Int",
                                "silent_minutes": "Int", "overspeed_kmh": "Int", "drive_km": "Float", "place_radius_m": "Int",
                                "retention_days": "Int", "recipients": "Small Text", "sender_user": "Data", "last_creation": "Datetime",
                                "last_purge": "Date", "vehicle_rules": "Table"},
    "fleet_vehicle_rule": {"vehicle": "Link", "work_start": "Time", "work_end": "Time", "exempt_out_of_duty": "Check"},
    "fleet_place": {"place_name": "Data", "place_type": "Select", "latitude": "Float", "longitude": "Float", "radius_m": "Int",
                    "employee": "Link", "active": "Check", "notes": "Small Text"},
    "fleet_segment": {"vehicle": "Link", "employee": "Link", "kind": "Select", "start": "Datetime", "end": "Datetime", "minutes": "Float",
                      "start_lat": "Float", "start_lng": "Float", "end_lat": "Float", "end_lng": "Float", "address": "Small Text",
                      "place": "Link", "km": "Float", "max_speed": "Float", "in_work_hours": "Check", "overnight": "Check"},
    "fleet_vehicle_state": {"vehicle": "Link", "last_point_time": "Datetime", "last_lat": "Float", "last_lng": "Float", "last_odometer": "Float",
                            "last_speed": "Float", "last_ignition": "Check", "last_address": "Small Text", "segment": "Link", "first_seen": "Datetime"},
    "fleet_alert": {"vehicle": "Link", "employee": "Link", "alert_type": "Select", "event_start": "Datetime", "detected_at": "Datetime",
                    "minutes": "Float", "latitude": "Float", "longitude": "Float", "address": "Small Text", "place": "Link", "place_type": "Data",
                    "details": "Small Text", "segment": "Link", "dedup_key": "Data", "sent": "Check", "sent_at": "Datetime",
                    "send_error": "Small Text", "followup_sent": "Check", "review_status": "Select", "review_note": "Small Text"},
}


@pytest.mark.parametrize("name", sorted(EXPECT))
def test_fields(name):
    f = fields(load(name))
    for fn, ft in EXPECT[name].items():
        assert fn in f, fn
        assert f[fn]["fieldtype"] == ft, fn


def test_dedup_unique_and_settings_single():
    assert fields(load("fleet_alert"))["dedup_key"]["unique"] == 1
    assert load("fleet_tracking_settings")["issingle"] == 1


def test_defaults():
    f = fields(load("fleet_tracking_settings"))
    assert {k: f[k]["default"] for k in ("idle_minutes", "off_minutes", "silent_minutes", "overspeed_kmh", "work_start", "work_end")} == {
        "idle_minutes": "10", "off_minutes": "30", "silent_minutes": "45", "overspeed_kmh": "120", "work_start": "07:00:00", "work_end": "18:00:00"}


@pytest.mark.parametrize("name", [n for n in EXPECT if n != "fleet_vehicle_rule"])
def test_permissions(name):
    roles = {p["role"]: p for p in load(name)["permissions"]}
    assert roles["System Manager"]["read"] == 1
    assert roles["Fleet Monitor"]["read"] == 1
    assert roles["Fleet Monitor"]["delete"] == 0
