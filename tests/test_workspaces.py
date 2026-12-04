from datetime import datetime

import pytest
from test_accounts import PASSWORD, PROFILE, _register

from glucorag.core.storage import Storage

DEMO = {"X-GlucoRAG-Workspace": "demo"}
CSV = "timestamp,glucose\n2024-01-02T00:00:00+00:00,100\n2024-01-02T00:15:00+00:00,110\n"


def test_demo_reset_isolated_from_personal_and_other_users(make_client):
    with make_client(clock="wall") as c:
        _register(c)
        c.put("/me/profile", json=PROFILE)
        c.post("/me/readings", json={"timestamp": "2024-01-02T00:00:00Z", "glucose": 100})
        personal_event = c.post("/me/events", json={
            "kind": "meal", "timestamp": "2024-01-02T00:00:00Z", "note": "Keep",
        }).json()
        c.post("/auth/logout")
        _register(c, email="other@example.com")
        c.put("/me/profile", json=PROFILE)
        c.get("/me", headers=DEMO)
        other_batch = c.post("/me/import", headers=DEMO, content=CSV).json()["batch_id"]
        c.post("/auth/logout")
        c.post("/auth/login", json={"email": "a@example.com", "password": PASSWORD})
        assert c.post("/me/sample").status_code == 409
        c.get("/me", headers=DEMO)
        assert c.post("/me/import", headers=DEMO, content=CSV).status_code == 200
        assert c.post("/me/events", headers=DEMO, json={
            "kind": "exercise", "timestamp": "2024-01-02T00:00:00Z",
        }).status_code == 201
        for scenario in ("steady", "meal", "overnight_low"):
            r = c.post("/me/sample", headers=DEMO, json={"scenario": scenario})
            assert r.status_code == 200
            assert r.json()["loaded"] >= 192
            info = c.get("/me", headers=DEMO).json()
            assert info["workspace"] == "demo"
            assert info["provenance"]["sources"] == {"synthetic": r.json()["loaded"]}
            assert c.get("/me/status", headers=DEMO).json()["fresh"] is True
            assert c.get("/me/imports", headers=DEMO).json() == []
            assert c.get("/me/events", headers=DEMO).json() == []
        assert c.get("/me").json()["readings"]["count"] == 1
        assert c.get("/me/events").json() == [personal_event]
        c.post("/auth/logout")
        c.post("/auth/login", json={"email": "other@example.com", "password": PASSWORD})
        assert c.get("/me", headers=DEMO).json()["readings"]["count"] == 2
        assert c.get("/me/imports", headers=DEMO).json()[0]["id"] == other_batch


def test_invalid_workspace_and_scenario_do_not_mutate(make_client):
    with make_client() as c:
        _register(c)
        assert c.get("/me", headers={"X-GlucoRAG-Workspace": "someone-else"}).status_code == 422
        assert c.post("/me/sample", headers=DEMO, json={"scenario": "invalid"}).status_code == 422
        assert c.get("/me", headers=DEMO).json()["readings"]["count"] == 0


def test_import_preview_undo_preserves_duplicates_and_provenance(make_client):
    with make_client() as c:
        _register(c)
        c.put("/me/profile", json=PROFILE)
        c.post("/me/readings", json={"timestamp": "2024-01-02T00:00:00Z", "glucose": 99})
        preview = c.post("/me/import?preview=true", content=CSV).json()
        assert preview["preview"] is True and preview["batch_id"] is None
        assert preview["already_present"] == 1 and preview["accepted"] == 1
        assert preview["preview_readings"][0]["already_present"] is True
        assert c.get("/me/imports").json() == []
        assert c.get("/me").json()["readings"]["count"] == 1
        result = c.post("/me/import", content=CSV).json()
        batch = result["batch_id"]
        readings = c.get("/me/history").json()["readings"]
        assert [r["source"] for r in readings] == ["manual", "import"]
        assert readings[0]["batch_id"] is None and readings[1]["batch_id"] == batch
        assert c.get("/me/imports").json()[0]["count"] == 1
        assert "source,batch_id" in c.get("/me/export").text
        assert c.delete(f"/me/imports/{batch}", headers=DEMO).status_code == 404
        assert c.delete(f"/me/imports/{batch}").status_code == 204
        readings = c.get("/me/history").json()["readings"]
        assert len(readings) == 1 and readings[0]["glucose_mg_dl"] == 99
        assert c.get("/me/status").json()["prediction"] is None


def test_event_ownership_validation_and_cleanup(make_client):
    with make_client() as c:
        _register(c)
        c.put("/me/profile", json=PROFILE)
        body = {
            "kind": "meal", "timestamp": "2024-01-02T00:00:00Z",
            "note": "Lunch", "label": "meal",
        }
        r = c.post("/me/events", json=body)
        assert r.status_code == 201
        event = r.json()
        assert datetime.fromisoformat(event["timestamp"]).tzinfo is not None
        assert c.get("/me/events", headers=DEMO).json() == []
        assert c.delete(f"/me/events/{event['id']}", headers=DEMO).status_code == 404
        for patch in ({"kind": "dose"}, {"timestamp": "2024-01-02T00:00:00"}, {"note": "x" * 501}):
            assert c.post("/me/events", json={**body, **patch}).status_code == 422
        c.post("/auth/logout")
        _register(c, email="other@example.com")
        assert c.delete(f"/me/events/{event['id']}").status_code == 404
        c.post("/auth/logout")
        c.post("/auth/login", json={"email": "a@example.com", "password": PASSWORD})
        c.delete("/me/readings")
        assert c.get("/me/events").json() == []


def test_reading_source_survives_storage_restart(tmp_path):
    from glucorag.core.schemas import PatientProfile
    path = tmp_path / "readings.sqlite"
    storage = Storage(path)
    storage.upsert_profile(PatientProfile(patient_id="p", **PROFILE), None, None)
    storage.insert_reading("p", datetime(2024, 1, 1), 100, 100, "ok", source="synthetic")
    storage.close()
    reopened = Storage(path)
    try:
        assert reopened.readings("p")[0].source == "synthetic"
    finally:
        reopened.close()


@pytest.mark.parametrize("column,value", [
    ("synthetic", "true"), ("synthetic", "1"), ("synthetic", "yes"),
    ("synthetic", " TRUE "), ("source", "synthetic"), ("source", "Synthetic"),
])
def test_synthetic_csv_requires_demo_for_preview_and_commit(make_client, column, value):
    text = f"timestamp,glucose,{column}\n2024-01-02T00:00:00Z,100,{value}\n"
    with make_client() as c:
        _register(c)
        c.put("/me/profile", json=PROFILE)
        for suffix in ("?preview=true", ""):
            response = c.post(f"/me/import{suffix}", content=text)
            assert response.status_code == 409
            assert "demo" in response.json()["detail"].lower()
        assert c.get("/me").json()["readings"]["count"] == 0
        assert c.get("/me/imports").json() == []
        assert c.get("/me", headers=DEMO).json()["profile"] is not None
        result = c.post("/me/import", content=text, headers=DEMO)
        assert result.status_code == 200
        assert c.get("/me", headers=DEMO).json()["provenance"]["sources"] == {"synthetic": 1}


def test_demo_profile_copied_once_and_import_sources_survive_restart(make_client):
    text = ("timestamp,glucose,source\n2024-01-02T00:00:00Z,100,synthetic\n"
            "2024-01-02T00:15:00Z,110,manual\n")
    with make_client() as c:
        _register(c)
        personal = c.put("/me/profile", json={**PROFILE, "unit": "mmol/L",
                                              "sensitivity": "cautious"}).json()
        demo = c.get("/me", headers=DEMO).json()
        assert demo["profile"] == personal["profile"] and demo["unit"] == "mmol/L"
        assert c.post("/me/import", content=text, headers=DEMO).status_code == 200
        c.put("/me/profile", json={**PROFILE, "age": 60, "unit": "mg/dL"})
        assert c.get("/me", headers=DEMO).json()["profile"]["age"] == 34
        assert c.get("/me", headers=DEMO).json()["unit"] == "mmol/L"
    with make_client() as c:
        c.post("/auth/login", json={"email": "a@example.com", "password": PASSWORD})
        info = c.get("/me", headers=DEMO).json()
        assert info["provenance"]["sources"] == {"synthetic": 1, "import": 1}
        assert info["unit"] == "mmol/L" and info["profile"]["age"] == 34
        exported = c.get("/me/export", headers=DEMO).text
        assert "synthetic" in exported
        assert c.post("/me/import", content=exported).status_code == 409


def test_import_and_event_ids_are_scoped_to_both_users(make_client):
    with make_client() as c:
        _register(c)
        c.put("/me/profile", json=PROFILE)
        batch = c.post("/me/import", content=CSV).json()["batch_id"]
        event = c.post("/me/events", json={
            "kind": "sleep", "timestamp": "2024-01-02T00:00:00Z", "note": "Private",
        }).json()
        c.post("/auth/logout")
        _register(c, email="other@example.com")
        c.put("/me/profile", json=PROFILE)
        own_batch = c.post("/me/import", content=CSV).json()["batch_id"]
        for headers in ({}, DEMO):
            assert c.delete(f"/me/imports/{batch}", headers=headers).status_code == 404
            assert c.delete(f"/me/events/{event['id']}", headers=headers).status_code == 404
            assert c.get("/me/events", headers=headers).json() == []
        assert [b["id"] for b in c.get("/me/imports").json()] == [own_batch]
        c.post("/auth/logout")
        c.post("/auth/login", json={"email": "a@example.com", "password": PASSWORD})
        assert [b["id"] for b in c.get("/me/imports").json()] == [batch]
        assert c.get("/me/events").json() == [event]


def test_delete_account_from_demo_removes_both_workspaces_and_devices(make_client):
    from test_device_tokens import _bearer, _token

    with make_client() as c:
        _register(c)
        c.put("/me/profile", json=PROFILE)
        token = _token(c).json()["token"]
        service = c.app.state.service
        pid = service.storage.users()[0].patient_id
        for headers in ({}, DEMO):
            c.get("/me", headers=headers)
            assert c.post("/me/import", content=CSV, headers=headers).status_code == 200
            assert c.post("/me/events", headers=headers, json={
                "kind": "meal", "timestamp": "2024-01-02T00:00:00Z",
            }).status_code == 201
        assert len(c.get("/me/devices", headers=DEMO).json()) == 1
        assert c.get("/me", headers=_bearer(token)).json()["workspace"] == "personal"
        assert c.get("/me", headers={**DEMO, **_bearer(token)}).status_code == 403
        assert c.request("DELETE", "/me", headers=DEMO,
                         json={"password": PASSWORD}).status_code == 204
        for patient_id in (pid, f"demo:{pid}"):
            assert service.storage.profile(patient_id) is None
            assert service.storage.readings(patient_id) == []
            assert service.storage.events(patient_id) == []
            assert service.storage.import_batches(patient_id) == []
            assert service.storage.predictions(patient_id) == []
            assert service.storage.alerts(patient_id) == []
            assert not service.is_registered(patient_id)
            assert service.buffer.history(patient_id) == []
        assert c.get("/me", headers=_bearer(token)).status_code == 401


def test_undo_does_not_claim_rows_from_earlier_imports(make_client):
    with make_client() as c:
        _register(c)
        c.put("/me/profile", json=PROFILE)
        first = c.post("/me/import", content=CSV).json()["batch_id"]
        second = c.post("/me/import", content=CSV).json()
        assert second["accepted"] == 0 and second["already_present"] == 2
        assert c.delete(f"/me/imports/{second['batch_id']}").status_code == 204
        readings = c.get("/me/history").json()["readings"]
        assert len(readings) == 2 and all(r["batch_id"] == first for r in readings)
        assert c.delete(f"/me/imports/{first}").status_code == 204
        assert c.get("/me/history").json()["readings"] == []


def test_preview_on_uninitialized_demo_does_not_create_profile(make_client):
    with make_client() as c:
        _register(c)
        c.put("/me/profile", json=PROFILE)
        storage = c.app.state.service.storage
        pid = storage.users()[0].patient_id
        assert c.post("/me/import?preview=true", content=CSV, headers=DEMO).status_code == 409
        assert storage.profile(f"demo:{pid}") is None
        assert storage.import_batches(f"demo:{pid}") == []


def test_demo_replay_clock_never_changes_personal_freshness_even_after_restart(make_client):
    from _runtime import STEP, T0

    with make_client() as c:
        _register(c)
        c.put("/me/profile", json=PROFILE)
        rows = [{"timestamp": (T0 + i * STEP).astimezone().isoformat(),
                 "glucose_mg_dl": 110} for i in range(12)]
        assert c.post("/me/readings/batch", json={"readings": rows}).status_code == 200
        personal = c.get("/me/status").json()
        assert personal["fresh"] is True
        assert c.post("/me/sample", headers=DEMO).status_code == 200
        assert c.get("/me/status").json() == personal
        assert c.get("/me/status", headers=DEMO).json()["fresh"] is True
        assert c.delete("/me/readings", headers=DEMO).status_code == 204
        assert c.get("/me/status").json() == personal
        assert c.post("/me/sample", headers=DEMO).status_code == 200
    with make_client() as c:
        c.post("/auth/login", json={"email": "a@example.com", "password": PASSWORD})
        restarted = c.get("/me/status").json()
        assert restarted["fresh"] is True and restarted["now"] == personal["now"]
        assert c.get("/me/status", headers=DEMO).json()["fresh"] is True


def test_recorded_alert_history_isolated_across_workspaces_users_and_restart(make_client):
    low = {"timestamp": "2024-01-02T00:00:00Z", "glucose": 65}
    high_csv = "timestamp,glucose\n2024-01-02T00:00:00Z,250\n"
    with make_client() as c:
        _register(c)
        c.put("/me/profile", json=PROFILE)
        assert c.post("/me/readings", json=low).status_code == 200
        personal = c.get("/me/alerts").json()
        assert [(a["type"], a["horizon_min"]) for a in personal] == [("hypo", 0)]
        assert personal[0]["details"]["source"] == "manual"
        c.get("/me", headers=DEMO)
        assert c.get("/me/alerts", headers=DEMO).json() == []
        imported = c.post("/me/import", headers=DEMO, content=high_csv).json()
        (demo,) = c.get("/me/alerts", headers=DEMO).json()
        assert (demo["type"], demo["horizon_min"], demo["model_version"]) == ("hyper", 0, None)
        assert demo["details"]["batch_id"] == imported["batch_id"]
        assert demo["details"]["origin"] == "reading"
        assert c.get("/me/alerts").json() == personal
        c.post("/auth/logout")
        _register(c, email="other@example.com")
        c.put("/me/profile", json=PROFILE)
        c.get("/me", headers=DEMO)
        for headers in ({}, DEMO):
            assert c.get("/me/alerts", headers=headers).json() == []

    with make_client() as c:
        c.post("/auth/login", json={"email": "a@example.com", "password": PASSWORD})
        assert c.get("/me/alerts").json() == personal
        assert c.get("/me/alerts", headers=DEMO).json() == [demo]
        assert c.post("/me/readings", json={
            **low, "timestamp": "2024-01-02T00:15:00Z",
        }).status_code == 200
        assert c.get("/me/alerts").json() == personal  # no duplicate on restart
        assert c.post("/me/sample", headers=DEMO, json={
            "scenario": "overnight_low",
        }).status_code == 200
        recorded = [a for a in c.get("/me/alerts", headers=DEMO).json()
                    if a["details"].get("origin") == "reading"]
        assert recorded and all(a["details"]["source"] == "synthetic" for a in recorded)
        assert c.get("/me/alerts").json() == personal
        assert c.delete("/me/readings", headers=DEMO).status_code == 204
        assert c.get("/me/alerts", headers=DEMO).json() == []
        assert c.get("/me/alerts").json() == personal
