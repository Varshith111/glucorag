"""C export for the edge build: generated sources compile and match PyTorch within 0.001 mg/dL.

The compile-and-run tests need CMSIS-DSP (``make -C edge fetch``) and a C compiler; the Arm
ones also need arm-none-eabi-gcc and qemu-system-arm. Each skips when its tools are missing,
unless GLUCORAG_REQUIRE_EDGE_TOOLS=1 (CI), which turns a missing tool into a failure.
"""

import hashlib
import json
import os
import shutil
import subprocess
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np
import pytest
import torch
from _runtime import tiny_artifact

from glucorag.core.registry import load_artifact, save_artifact
from glucorag.export.c_export import (
    CASES_H,
    MODEL_C,
    MODEL_H,
    _dataset_inputs,
    _fmt,
    export,
    main,
    model_sources,
    reference_mg_dl,
)

ROOT = Path(__file__).resolve().parents[1]
EDGE = ROOT / "edge"
CMSIS_DSP = EDGE / "third_party" / "CMSIS-DSP"
HAVE_CMSIS = (CMSIS_DSP / "Include" / "arm_math.h").is_file()
HAVE_CC = shutil.which("cc") is not None and shutil.which("make") is not None
HAVE_ARM = shutil.which("arm-none-eabi-gcc") is not None
HAVE_QEMU = shutil.which("qemu-system-arm") is not None
REQUIRE_TOOLS = os.environ.get("GLUCORAG_REQUIRE_EDGE_TOOLS") == "1"


def _need(available: bool, what: str) -> None:
    if not available:
        if REQUIRE_TOOLS:
            pytest.fail(f"missing {what} (GLUCORAG_REQUIRE_EDGE_TOOLS=1)")
        pytest.skip(f"needs {what}")


@pytest.fixture
def artifact(tmp_path: Path) -> Path:
    """A tiny artifact with random weights everywhere, so every layer affects the output."""
    path = tiny_artifact(tmp_path / "models")
    state = torch.load(path / "model.pt", weights_only=True)
    torch.manual_seed(1)
    for v in state.values():
        if v.is_floating_point():
            v.copy_(torch.randn_like(v) * 0.3)
    torch.save(state, path / "model.pt")
    meta = json.loads((path / "meta.json").read_text())
    meta["weights_sha256"] = hashlib.sha256((path / "model.pt").read_bytes()).hexdigest()
    (path / "meta.json").write_text(json.dumps(meta))
    return path


@pytest.fixture
def ohio_dataset(artifact: Path, tmp_path: Path) -> tuple[Path, Path, Path]:
    """Small real Ohio XML/CSV dataset with statistics unlike the artifact's."""
    root = tmp_path / "ohio"
    root.mkdir()
    start = datetime(2021, 12, 7)
    for split, base in (("training", 100), ("testing", 160)):
        events = "\n".join(
            f'<event ts="{start + timedelta(minutes=5 * i):%d-%m-%Y %H:%M:%S}" '
            f'value="{base + 2 * i}"/>'
            for i in range(8)
        )
        (root / f"559-ws-{split}.xml").write_text(
            f'<patient id="559"><glucose_level>{events}</glucose_level></patient>'
        )
    profiles = tmp_path / "demographics.csv"
    profiles.write_text("patient_id,age,gender\n559,30,male\n")
    _, meta = load_artifact(artifact)
    meta = meta.model_copy(update={
        "version": "ohio-pinned",
        "dataset": "ohio",
        "interval_min": 5,
        "lookback_min": 10,
        "horizon_min": 5,
        "static_encoder": {
            "features": ["age", "gender"],
            "stats": {"age": {"mu": 50.0, "sigma": 10.0}},
        },
    })
    path = save_artifact(tmp_path / "models", meta.build_model().eval(), meta)
    return path, root, profiles


def test_floats_round_trip_exactly() -> None:
    values = np.random.default_rng(0).normal(0, 3, 1000).astype(np.float32)
    values = np.concatenate([values, np.array([0.0, 1.0, -2.0, 1e-30, 3.4e38], dtype=np.float32)])
    for v in values:
        assert np.float32(float(_fmt(v)[:-1])) == v


def test_exported_parameter_count_accounts_for_combined_lstm_biases(artifact: Path) -> None:
    model, meta = load_artifact(artifact)
    _, _, n_params = model_sources(model, meta)
    # The two LSTM biases are summed into one array per LSTM.
    lstm_hidden = model.lstm_encoder.hidden_size
    expected = sum(p.numel() for p in model.parameters()) - 2 * 4 * lstm_hidden
    assert n_params == expected


def test_ablation_artifacts_are_refused(artifact: Path) -> None:
    model, meta = load_artifact(artifact)
    model.use_decoder = False
    with pytest.raises(ValueError, match="ablation"):
        model_sources(model, meta)


def test_export_writes_files_and_cases(artifact: Path, tmp_path: Path) -> None:
    out = tmp_path / "gen"
    summary = export(artifact, out, n_cases=5)
    for name in (MODEL_H, MODEL_C, CASES_H):
        assert (out / name).is_file()
    assert summary["parity_cases"] == 5
    assert summary["parity_origin"] == "synthetic"


def test_reference_matches_sorted_clipped_forecast(artifact: Path) -> None:
    model, meta = load_artifact(artifact)
    static = np.zeros((2, 4), np.float32)
    x_enc = np.zeros((2, meta.lookback_steps, 2), np.float32)
    x_dec = np.zeros((2, meta.horizon_steps, 1), np.float32)
    mg = reference_mg_dl(model, meta, static, x_enc, x_dec)
    assert mg.shape == (2, meta.horizon_steps, len(meta.quantiles))
    assert np.all(np.diff(mg, axis=-1) >= 0)
    assert mg.min() >= 40 and mg.max() <= 400


def test_dataset_inputs_use_pinned_glucose_and_static_normalizers(
    ohio_dataset: tuple[Path, Path, Path],
) -> None:
    artifact, root, profiles = ohio_dataset
    _, meta = load_artifact(artifact)
    static, x_enc, x_dec = _dataset_inputs(meta, root, 100, 0, profiles)
    # Test readings are 160, 162, ..., 174; the artifact pins glucose to (150, 50).
    # Refitting on the training XML (100, 102, ...) would give very different values.
    np.testing.assert_allclose(x_enc[:, :, 0], [
        [0.20, 0.24], [0.24, 0.28], [0.28, 0.32],
        [0.32, 0.36], [0.36, 0.40], [0.40, 0.44],
    ])
    # Age precedes gender in this artifact, unlike the loader's default feature order.
    np.testing.assert_array_equal(static, [[-2.0, 1.0]] * 6)
    np.testing.assert_allclose(x_enc[:, :, 1], np.array([
        [0, 5], [5, 10], [10, 15], [15, 20], [20, 25], [25, 30],
    ]) / 1440)
    np.testing.assert_allclose(
        x_dec[:, :, 0], np.array([[10], [15], [20], [25], [30], [35]]) / 1440
    )


@pytest.mark.parametrize("via_cli", [False, True], ids=["positional-api", "cli"])
def test_export_ohio_test_cases_with_demographics(
    ohio_dataset: tuple[Path, Path, Path], tmp_path: Path,
    capsys: pytest.CaptureFixture[str], via_cli: bool,
) -> None:
    artifact, root, profiles = ohio_dataset
    out = tmp_path / "gen"
    if via_cli:
        main([
            "--model", str(artifact), "--out", str(out), "--data-root", str(root),
            "--ohio-profiles", str(profiles), "--cases", "3", "--seed", "17",
        ])
        summary = json.loads(capsys.readouterr().out)
    else:
        # Existing positional arguments keep their meaning; demographics is appended.
        summary = export(artifact, out, root, 3, 17, profiles)
    assert summary["parity_cases"] == 3
    assert summary["parity_origin"] == "test split"
    for name in (MODEL_H, MODEL_C, CASES_H):
        assert (out / name).is_file()


def _make(target: str, gen: Path, build: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["make", "-C", str(EDGE), target, f"GEN={gen}", f"BUILD={build}"],
        capture_output=True, text=True, timeout=600,
    )


def test_c_model_matches_pytorch_on_host(artifact: Path, tmp_path: Path) -> None:
    _need(HAVE_CMSIS and HAVE_CC, "CMSIS-DSP (make -C edge fetch) and a C compiler")
    export(artifact, tmp_path / "gen", n_cases=50)
    run = _make("test", tmp_path / "gen", tmp_path / "build")
    assert run.returncode == 0, run.stdout + run.stderr
    assert "PASS" in run.stdout


def test_c_model_matches_pytorch_on_cortex_m4(artifact: Path, tmp_path: Path) -> None:
    _need(HAVE_CMSIS and HAVE_ARM and HAVE_QEMU, "CMSIS-DSP, arm-none-eabi-gcc and QEMU")
    export(artifact, tmp_path / "gen", n_cases=20)
    run = _make("qemu-test", tmp_path / "gen", tmp_path / "build")
    assert run.returncode == 0, run.stdout + run.stderr
    assert "PASS" in run.stdout


def test_firmware_fits_nrf52832(artifact: Path, tmp_path: Path) -> None:
    _need(HAVE_CMSIS and HAVE_ARM, "CMSIS-DSP and arm-none-eabi-gcc")
    _, meta = load_artifact(artifact)
    meta = meta.model_copy(update={"version": "firmware-d24", "d_model": 24, "num_heads": 4})
    representative = save_artifact(tmp_path / "models", meta.build_model().eval(), meta)
    export(representative, tmp_path / "gen", n_cases=1)
    run = _make("arm-size", tmp_path / "gen", tmp_path / "build")
    # The nRF52832 linker script fails the link when flash or RAM overflow.
    assert run.returncode == 0, run.stdout + run.stderr
