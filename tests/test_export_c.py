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
from pathlib import Path

import numpy as np
import pytest
import torch
from _runtime import tiny_artifact

from glucorag.core.registry import load_artifact
from glucorag.export.c_export import (
    CASES_H,
    MODEL_C,
    MODEL_H,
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


def test_floats_round_trip_exactly() -> None:
    values = np.random.default_rng(0).normal(0, 3, 1000).astype(np.float32)
    values = np.concatenate([values, np.array([0.0, 1.0, -2.0, 1e-30, 3.4e38], dtype=np.float32)])
    for v in values:
        assert np.float32(float(_fmt(v)[:-1])) == v


def test_sources_carry_every_parameter(artifact: Path) -> None:
    model, meta = load_artifact(artifact)
    header, source, n_params = model_sources(model, meta)
    # The two LSTM biases are summed into one array per LSTM.
    lstm_hidden = model.lstm_encoder.hidden_size
    expected = sum(p.numel() for p in model.parameters()) - 2 * 4 * lstm_hidden
    assert n_params == expected
    assert f"#define EPS_TFT_D {meta.d_model}" in header
    assert f"#define EPS_TFT_N_PARAMS {n_params}" in header
    assert "const eps_tft_model_t eps_tft_model" in source
    # Weights are const (flash), never writable.
    assert "static float" not in source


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
    assert "#define EPS_TFT_N_CASES 5" in (out / CASES_H).read_text()


def test_reference_matches_sorted_clipped_forecast(artifact: Path) -> None:
    model, meta = load_artifact(artifact)
    static = np.zeros((2, 4), np.float32)
    x_enc = np.zeros((2, meta.lookback_steps, 2), np.float32)
    x_dec = np.zeros((2, meta.horizon_steps, 1), np.float32)
    mg = reference_mg_dl(model, meta, static, x_enc, x_dec)
    assert mg.shape == (2, meta.horizon_steps, len(meta.quantiles))
    assert np.all(np.diff(mg, axis=-1) >= 0)
    assert mg.min() >= 40 and mg.max() <= 400


def test_cli(artifact: Path, tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    main(["--model", str(artifact), "--out", str(tmp_path / "gen"), "--cases", "3"])
    assert json.loads(capsys.readouterr().out)["parity_cases"] == 3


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
    export(artifact, tmp_path / "gen", n_cases=1)
    run = _make("arm-size", tmp_path / "gen", tmp_path / "build")
    # The nRF52832 linker script fails the link when flash or RAM overflow.
    assert run.returncode == 0, run.stdout + run.stderr
