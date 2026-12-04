import math
from datetime import timedelta

import pytest
from _runtime import QUANTILES, STEP, T0, ManualClock, profile, tiny_artifact

from glucorag.core.storage import Storage
from glucorag.inference.engine import ForecastEngine
from glucorag.risk.detectors import AlertPolicy, RiskConfig
from glucorag.service import GlucoseService, ServiceConfig, UnknownPatientError

SAFE = [100, 110, 120, 130, 140, 150, 160]  # no hypo / hyper at any default quantile
# q0.10 = 65 (<= 70) but q0.25 = 75: hypo only if the alert quantile is 0.10.
LOW_TAIL = [55, 65, 75, 100, 120, 130, 140]


def _service(tmp_path, levels=SAFE, db=":memory:", config=None, clock=None, version="tiny-1"):
    path = tmp_path / "models" / version
    if not path.exists():
        path = tiny_artifact(tmp_path / "models", levels, version)
    cfg = config or ServiceConfig()
    engine = ForecastEngine.from_artifact(path, cfg.data_gap_min)
    clock = clock or ManualClock(T0 + timedelta(days=1))
    return GlucoseService(engine, Storage(db), cfg, clock)


def _feed(svc, n, start=T0, value=120.0, pid="p1"):
    return [svc.ingest(pid, start + i * STEP, value) for i in range(n)]


def test_warm_up_then_forecast_with_pinned_model_version(tmp_path):
    svc = _service(tmp_path)
    svc.register_profile(profile())
    results = _feed(svc, 9)
    assert [r.status for r in results[:7]] == ["warming_up"] * 7
    assert all(not r.alerts for r in results[:7])
    assert [r.status for r in results[7:]] == ["predicted", "predicted"]
    pred = svc.storage.latest_prediction("p1")
    assert pred is not None and pred.t0 == T0 + 8 * STEP and pred.model_version == "tiny-1"
    assert pred.horizons == [15, 30, 45, 60] and pred.quantiles == QUANTILES


def test_data_gap_60_min_imputes_but_75_min_suspends(tmp_path):
    svc = _service(tmp_path)
    for pid in ("a", "b"):
        svc.register_profile(profile(pid))
        _feed(svc, 8, pid=pid)
    last = T0 + 7 * STEP
    # Next reading 75 min later = 60 min (4 slots) missing: imputable.
    ok = svc.ingest("a", last + timedelta(minutes=75), 120.0)
    assert ok.status == "predicted" and not ok.alerts
    # Next reading 90 min later = 75 min (5 slots) missing: skip inference, raise data_gap.
    gap = svc.ingest("b", last + timedelta(minutes=90), 120.0)
    assert gap.status == "data_gap" and gap.prediction is None
    assert [a.type for a in gap.alerts] == ["data_gap"]
    latest = svc.storage.latest_prediction("b")
    assert latest is not None and latest.t0 == last  # nothing persisted for the gap
    # Still gappy on the following reading: same condition, no duplicate alert.
    again = svc.ingest("b", last + timedelta(minutes=105), 120.0)
    assert again.status == "data_gap" and not again.alerts
    assert [a.type for a in svc.storage.alerts("b")] == ["data_gap"]
    # Once the look-back refills, forecasting resumes and the condition clears.
    t = last + timedelta(minutes=105)
    statuses = [svc.ingest("b", t + i * STEP, 120.0).status for i in range(1, 8)]
    assert statuses[-1] == "predicted" and "data_gap" not in svc.dedup.active_types("b")
    assert svc.metrics.data_gaps.labels("cycle")._value.get() == statuses.count("data_gap") + 2


def test_validation_rejections_leave_no_trace(tmp_path):
    clock = ManualClock(T0 + 10 * STEP)
    svc = _service(tmp_path, clock=clock)
    svc.register_profile(profile())
    _feed(svc, 3)
    last = T0 + 2 * STEP
    cases = [
        (last + STEP, math.nan, "non_finite"),
        (last + STEP, math.inf, "non_finite"),
        (last + STEP, 0.0, "non_positive"),
        (last, 130.0, "duplicate"),
        (last - STEP, 130.0, "out_of_order"),
        (clock.now() + timedelta(minutes=2, seconds=1), 130.0, "future"),
    ]
    for t, v, reason in cases:
        r = svc.ingest("p1", t, v)
        assert (r.status, r.reason) == ("rejected", reason)
    assert len(svc.storage.readings("p1")) == 3
    assert svc.buffer.last_timestamp("p1") == last
    # Within the allowed clock skew is accepted.
    assert svc.ingest("p1", clock.now() + timedelta(minutes=2), 130.0).status != "rejected"
    with pytest.raises(UnknownPatientError):
        svc.ingest("nobody", last + STEP, 120.0)


def test_out_of_range_values_are_clipped_and_flagged(tmp_path):
    svc = _service(tmp_path)
    svc.register_profile(profile())
    flags = [svc.ingest("p1", T0 + i * STEP, v).range_flag for i, v in
             enumerate([39.0, 40.0, 400.0, 401.0])]
    assert flags == ["clipped_low", "ok", "ok", "clipped_high"]
    stored = svc.storage.readings("p1")
    assert [(r.glucose_mg_dl, r.raw_mg_dl) for r in stored] == [
        (40.0, 39.0), (40.0, 40.0), (400.0, 400.0), (400.0, 401.0)
    ]
    assert svc.buffer.history("p1")[-1].glucose_mg_dl == 400.0


def test_backfilled_batch_dedups_on_reading_time_not_wall_time(tmp_path):
    # Wall clock frozen: the whole batch arrives "at once"; cooldown must use reading time.
    svc = _service(tmp_path, levels=LOW_TAIL, config=ServiceConfig(
        alert_cooldown=timedelta(minutes=30)))
    sensitive, default = AlertPolicy(hypo_quantile=0.10), AlertPolicy()
    svc.register_profile(profile(), sensitive)
    first = _feed(svc, 8)[-1]  # onset at T0+105
    svc.register_profile(profile(), default)
    assert svc.ingest("p1", T0 + 8 * STEP, 120.0).risk == []  # clears at T0+120
    svc.register_profile(profile(), sensitive)
    again = svc.ingest("p1", T0 + 9 * STEP, 120.0)  # re-onset 30 min after the first raise
    assert [a.t_raised for a in first.alerts + again.alerts] == [T0 + 7 * STEP, T0 + 9 * STEP]


def test_hypo_alert_raised_once_while_condition_persists(tmp_path):
    svc = _service(tmp_path, levels=[40, 45, 50, 60, 70, 80, 90])
    svc.register_profile(profile())
    results = _feed(svc, 12)
    raised = [a for r in results for a in r.alerts]
    assert [(a.type, a.horizon_min, a.severity) for a in raised] == [("hypo", 15, "high")]
    assert raised[0].t0 == T0 + 7 * STEP and raised[0].model_version == "tiny-1"
    assert all(r.risk and r.risk[0].type == "hypo" for r in results[7:])


def test_patient_policy_quantile_overrides_service_default(tmp_path):
    svc = _service(tmp_path, levels=LOW_TAIL)
    svc.register_profile(profile("default"))
    svc.register_profile(profile("sensitive"), AlertPolicy(hypo_quantile=0.10))
    assert svc.effective_quantiles("sensitive") == (0.10, 0.75)
    for pid in ("default", "sensitive"):
        _feed(svc, 8, pid=pid)
    assert svc.storage.alerts("default") == []
    assert [a.type for a in svc.storage.alerts("sensitive")] == ["hypo"]
    with pytest.raises(ValueError, match="not produced"):
        svc.register_profile(profile("bad"), AlertPolicy(hyper_quantile=0.8))
    with pytest.raises(ValueError, match="not produced"):
        _service(tmp_path, config=ServiceConfig(risk=RiskConfig(hypo_quantile=0.3)))


def test_cohort_row_carries_value_trend_and_band_of_the_patients_alert_quantiles(tmp_path):
    svc = _service(tmp_path, levels=LOW_TAIL, clock=ManualClock(T0 + 7 * STEP))
    svc.register_profile(profile("sensitive"), AlertPolicy(hypo_quantile=0.10))
    for i in range(8):
        svc.ingest("sensitive", T0 + i * STEP, 100.0 + 3 * i)  # +3 mg/dL per 15 min
    (row,) = svc.cohort_risk()
    assert row.last_glucose_mg_dl == 121.0
    assert row.trend_mg_dl_per_min == pytest.approx(3 / 15)
    band = row.forecast
    assert band is not None and band.t0 == T0 + 7 * STEP
    # Band edges are the patient's own alert quantiles (q0.10 / q0.75), median is q0.5.
    assert (band.low_quantile, band.high_quantile) == (0.10, 0.75)
    assert band.low == pytest.approx([65.0] * 4, abs=1e-3)
    assert band.median == pytest.approx([100.0] * 4, abs=1e-3)
    assert band.high == pytest.approx([120.0] * 4, abs=1e-3)


def test_cohort_row_drops_band_and_trend_across_a_gap(tmp_path):
    svc = _service(tmp_path)
    svc.register_profile(profile())
    _feed(svc, 8)
    svc.ingest("p1", T0 + 13 * STEP, 140.0)  # 75 min gap: forecast suspended
    (row,) = svc.cohort_risk()
    assert row.status == "data_gap" and row.last_glucose_mg_dl == 140.0
    assert row.trend_mg_dl_per_min is None and row.forecast is None


def test_watchdog_raises_data_gap_after_60_min_silence_once(tmp_path):
    clock = ManualClock(T0 + 7 * STEP)
    svc = _service(tmp_path, clock=clock)
    svc.register_profile(profile())
    svc.register_profile(profile("silent-never"))  # no readings: never stale
    _feed(svc, 8)
    last = T0 + 7 * STEP
    clock.set(last + timedelta(minutes=60))
    assert svc.watchdog() == []
    assert {r.patient_id: r.status for r in svc.cohort_risk()}["p1"] == "ok"
    clock.set(last + timedelta(minutes=75))
    (alert,) = svc.watchdog()
    assert (alert.patient_id, alert.type, alert.details["minutes_since_last"]) == (
        "p1", "data_gap", 75.0
    )
    clock.set(last + timedelta(minutes=90))
    assert svc.watchdog() == []
    risk = {r.patient_id: r for r in svc.cohort_risk()}
    assert risk["p1"].status == "data_gap" and risk["p1"].stale and risk["p1"].risk == []
    assert risk["silent-never"].status == "no_data"
    assert [r.patient_id for r in svc.cohort_risk()] == ["p1", "silent-never"]


def test_restart_rehydrates_buffers_profiles_and_policy(tmp_path):
    db = tmp_path / "state.sqlite"
    svc = _service(tmp_path, levels=LOW_TAIL, db=db)
    svc.register_profile(profile(), AlertPolicy(hypo_quantile=0.10))
    _feed(svc, 6)
    svc.storage.close()
    restarted = _service(tmp_path, db=db)
    assert restarted.ingest("p1", T0 + 5 * STEP, 120.0).reason == "duplicate"
    results = [restarted.ingest("p1", T0 + i * STEP, 120.0) for i in (6, 7)]
    assert [r.status for r in results] == ["warming_up", "predicted"]
    assert [a.type for a in results[1].alerts] == ["hypo"]  # persisted policy q0.10 applies


@pytest.mark.parametrize(
    ("upper", "latest", "alerted"),
    [(189.0, 150.0, False), (190.0, 150.0, True), (230.0, 185.0, False)],
)
def test_hyper_alert_gate_leaves_status_at_risk(tmp_path, upper, latest, alerted):
    # q0.75 = upper at every horizon: the status is at risk in all cases; the alert needs
    # the 10 mg/dL margin and a latest reading still under 180.
    levels = [100, 120, 140, 160, upper, upper + 10, upper + 20]
    svc = _service(tmp_path, levels=levels, clock=ManualClock(T0 + 7 * STEP))
    svc.register_profile(profile())
    results = _feed(svc, 8, value=latest)
    assert results[-1].status == "predicted"
    assert [a.type for a in results[-1].alerts] == (["hyper"] if alerted else [])
    row = svc.patient_status("p1")
    assert row.status == "at_risk" and [f.type for f in row.risk] == ["hyper"]


@pytest.mark.parametrize(
    ("value", "kind", "severity", "threshold"),
    [(70.0, "hypo", "medium", 70.0), (54.0, "hypo", "high", 70.0),
     (180.0, "hyper", "medium", 180.0), (250.0, "hyper", "high", 180.0)],
)
def test_recorded_reading_alerts_during_warmup(tmp_path, value, kind, severity, threshold):
    svc = _service(tmp_path, clock=ManualClock(T0))
    svc.register_profile(profile())
    result = svc.ingest("p1", T0, value, source="manual")
    assert result.status == "warming_up" and result.prediction is None
    (alert,) = result.alerts
    assert (alert.type, alert.horizon_min, alert.severity) == (kind, 0, severity)
    assert alert.t_raised == alert.t0 == T0
    assert alert.model_version is None
    assert alert.details == {
        "origin": "reading", "value_mg_dl": value, "threshold_mg_dl": threshold,
        "source": "manual",
    }
    assert svc.storage.alerts("p1") == [alert]
    assert svc.patient_status("p1").active_alerts == [kind]


@pytest.mark.parametrize(("value", "kind"), [(65.0, "hypo"), (190.0, "hyper")])
def test_recorded_reading_alerts_without_predictive_risk(tmp_path, value, kind):
    svc = _service(tmp_path)
    svc.register_profile(profile())
    _feed(svc, 8)
    result = svc.ingest("p1", T0 + 8 * STEP, value)
    assert result.status == "predicted" and result.risk == []
    assert [(a.type, a.horizon_min) for a in result.alerts] == [(kind, 0)]


@pytest.mark.parametrize(
    ("levels", "value", "kind"),
    [([40, 50, 60, 90, 120, 130, 140], 65.0, "hypo"),
     ([100, 120, 140, 160, 200, 210, 220], 190.0, "hyper")],
)
def test_forecast_cooldown_never_suppresses_recorded_onset(tmp_path, levels, value, kind):
    svc = _service(tmp_path, levels=levels)
    svc.register_profile(profile())
    (forecast,) = _feed(svc, 8)[-1].alerts
    assert forecast.type == kind
    assert forecast.horizon_min is not None and forecast.horizon_min > 0
    (observed,) = svc.ingest("p1", T0 + 8 * STEP, value).alerts
    assert observed.type == kind and observed.horizon_min == 0
    assert observed.details["origin"] == "reading" and observed.model_version is None
    assert svc.patient_status("p1").active_alerts == [kind]
    assert not svc.ingest("p1", T0 + 9 * STEP, value).alerts


@pytest.mark.parametrize(("moderate", "severe", "kind"), [
    (65.0, 54.0, "hypo"), (190.0, 250.0, "hyper"),
])
def test_recorded_episode_escalates_once_without_repeat_spam(tmp_path, moderate, severe, kind):
    svc = _service(tmp_path)
    svc.register_profile(profile())
    samples = [(0, moderate), (5, moderate), (10, severe), (15, moderate),
               (20, severe), (45, severe)]
    alerts = [a for minute, value in samples for a in
              svc.ingest("p1", T0 + timedelta(minutes=minute), value).alerts]
    assert [(a.type, a.severity, a.t_raised) for a in alerts] == [
        (kind, "medium", T0), (kind, "high", T0 + timedelta(minutes=10)),
    ]


@pytest.mark.parametrize("value", [65.0, 190.0])
def test_recorded_recovery_reentry_respects_actual_raise_cooldown(tmp_path, value):
    svc = _service(tmp_path)
    svc.register_profile(profile())
    samples = [(0, value), (5, 120.0), (10, value), (15, 120.0), (30, value)]
    alerts = [a for minute, glucose in samples for a in
              svc.ingest("p1", T0 + timedelta(minutes=minute), glucose).alerts]
    assert [a.t_raised for a in alerts] == [T0, T0 + timedelta(minutes=30)]


@pytest.mark.parametrize(("moderate", "severe"), [(65.0, 54.0), (190.0, 250.0)])
def test_recorded_escalation_bypasses_suppressed_reentry(tmp_path, moderate, severe):
    svc = _service(tmp_path)
    svc.register_profile(profile())
    for minute, value in [(0, moderate), (5, 120.0), (10, moderate)]:
        svc.ingest("p1", T0 + timedelta(minutes=minute), value)
    (alert,) = svc.ingest("p1", T0 + timedelta(minutes=15), severe).alerts
    assert alert.horizon_min == 0 and alert.severity == "high"


def test_recorded_alert_survives_data_gap_and_prediction_failure(tmp_path, monkeypatch):
    svc = _service(tmp_path)
    svc.register_profile(profile())
    _feed(svc, 8)
    result = svc.ingest("p1", T0 + 13 * STEP, 65.0)
    assert result.status == "data_gap"
    assert [(a.type, a.horizon_min) for a in result.alerts] == [("hypo", 0), ("data_gap", None)]

    def fail(*args, **kwargs):
        raise RuntimeError("injected prediction failure")

    monkeypatch.setattr(svc.engine, "predict", fail)
    with pytest.raises(RuntimeError, match="injected prediction failure"):
        svc.ingest("p1", T0 + 14 * STEP, 260.0, source="phone")
    alert = svc.storage.alerts("p1")[-1]
    assert alert.type == "hyper" and alert.t_raised == T0 + 14 * STEP
    assert alert.details["source"] == "phone" and alert.details["value_mg_dl"] == 260.0


def test_recorded_alert_uses_stored_clipped_value_not_raw_input(tmp_path):
    svc = _service(tmp_path)
    svc.register_profile(profile())
    (alert,) = svc.ingest("p1", T0, 39.0).alerts
    assert alert.details["value_mg_dl"] == svc.storage.readings("p1")[0].glucose_mg_dl == 40.0
    assert alert.details["raw_mg_dl"] == 39.0 and alert.details["range_flag"] == "clipped_low"


@pytest.mark.parametrize("value", [65.0, 190.0])
def test_restart_restores_recorded_cooldown_after_recovery(tmp_path, value):
    db = tmp_path / "recorded.sqlite"
    svc = _service(tmp_path, db=db)
    svc.register_profile(profile())
    svc.ingest("p1", T0, value)
    svc.ingest("p1", T0 + timedelta(minutes=5), 120.0)
    svc.storage.close()
    restarted = _service(tmp_path, db=db)
    assert not restarted.ingest("p1", T0 + timedelta(minutes=10), value).alerts
    restarted.ingest("p1", T0 + timedelta(minutes=15), 120.0)
    assert len(restarted.ingest("p1", T0 + timedelta(minutes=30), value).alerts) == 1


def test_restart_restores_recorded_peak_and_latest_escalation_cooldown(tmp_path):
    db = tmp_path / "recorded.sqlite"
    svc = _service(tmp_path, db=db)
    svc.register_profile(profile())
    for minute, value in [(0, 65.0), (5, 54.0), (10, 65.0)]:
        svc.ingest("p1", T0 + timedelta(minutes=minute), value)
    svc.storage.close()
    restarted = _service(tmp_path, db=db)
    assert not restarted.ingest("p1", T0 + timedelta(minutes=15), 54.0).alerts
    restarted.ingest("p1", T0 + timedelta(minutes=20), 120.0)
    assert not restarted.ingest("p1", T0 + timedelta(minutes=30), 65.0).alerts
    restarted.ingest("p1", T0 + timedelta(minutes=31), 120.0)
    assert len(restarted.ingest("p1", T0 + timedelta(minutes=35), 65.0).alerts) == 1


@pytest.mark.parametrize(("value", "kind", "severity"), [
    (65.0, "hypo", "medium"), (54.0, "hypo", "high"),
    (190.0, "hyper", "medium"), (250.0, "hyper", "high"),
])
def test_restart_arms_next_recorded_alert_for_legacy_history(tmp_path, value, kind, severity):
    db = tmp_path / "legacy.sqlite"
    svc = _service(tmp_path, db=db)
    svc.register_profile(profile())
    svc.storage.insert_reading("p1", T0, value, value, "ok", source="import")
    svc.storage.close()
    restarted = _service(tmp_path, db=db)
    assert restarted.storage.alerts("p1") == []
    assert restarted.patient_status("p1").active_alerts == []
    (alert,) = restarted.ingest("p1", T0 + STEP, value).alerts
    assert (alert.type, alert.horizon_min, alert.severity) == (kind, 0, severity)
    assert alert.details["origin"] == "reading" and alert.t_raised == T0 + STEP
    assert not restarted.ingest("p1", T0 + 2 * STEP, value).alerts
    assert restarted.storage.alerts("p1") == [alert]


@pytest.mark.parametrize(("moderate", "severe"), [(65.0, 54.0), (190.0, 250.0)])
def test_restart_does_not_restore_unrecorded_legacy_peak(tmp_path, moderate, severe):
    db = tmp_path / "legacy_peak.sqlite"
    svc = _service(tmp_path, db=db)
    svc.register_profile(profile())
    svc.storage.insert_reading("p1", T0, severe, severe, "ok", source="import")
    svc.storage.close()
    restarted = _service(tmp_path, db=db)
    (onset,) = restarted.ingest("p1", T0 + STEP, moderate).alerts
    assert onset.severity == "medium"
    restarted.storage.close()
    restarted = _service(tmp_path, db=db)
    assert restarted.storage.alerts("p1") == [onset]
    (escalation,) = restarted.ingest("p1", T0 + 2 * STEP, severe).alerts
    assert escalation.severity == "high" and escalation.t_raised == T0 + 2 * STEP
    assert not restarted.ingest("p1", T0 + 3 * STEP, severe).alerts
    assert restarted.storage.alerts("p1") == [onset, escalation]


def test_restart_restores_forecast_cooldown_independently_of_recorded_alerts(tmp_path):
    db = tmp_path / "forecast.sqlite"
    svc = _service(tmp_path, db=db, levels=[40, 50, 60, 90, 120, 130, 140])
    svc.register_profile(profile())
    _feed(svc, 8)
    svc.storage.close()
    restarted = _service(tmp_path, db=db)
    assert not restarted.ingest("p1", T0 + 8 * STEP, 120.0).alerts
    (alert,) = restarted.ingest("p1", T0 + 8 * STEP + timedelta(minutes=5), 65.0).alerts
    assert alert.details["origin"] == "reading" and alert.horizon_min == 0


@pytest.mark.parametrize(("value", "kind"), [(80.0, "hypo"), (160.0, "hyper")])
def test_recorded_events_use_configured_thresholds_not_forecast_quantiles(tmp_path, value, kind):
    svc = _service(tmp_path, config=ServiceConfig(risk=RiskConfig(
        hypo_mg_dl=80.0, hyper_mg_dl=160.0,
    )))
    svc.register_profile(profile(), AlertPolicy(hypo_quantile=0.10, hyper_quantile=0.90))
    (alert,) = svc.ingest("p1", T0, value).alerts
    assert alert.type == kind and alert.details["threshold_mg_dl"] == value
    assert "quantile" not in alert.details


def test_fast_changes_inside_thresholds_do_not_fabricate_recorded_events(tmp_path):
    svc = _service(tmp_path)
    svc.register_profile(profile())
    for minute, value in enumerate([100.0, 179.9, 70.1, 150.0]):
        assert not svc.ingest("p1", T0 + timedelta(minutes=minute), value).alerts
    assert svc.storage.alerts("p1") == []
