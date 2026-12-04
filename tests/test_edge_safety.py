"""Behavior regressions for parity validation and the smallest supported C model."""

import shutil
import subprocess
from pathlib import Path

import pytest
from _runtime import tiny_artifact
from test_export_c import EDGE, HAVE_CC, HAVE_CMSIS, _need

from glucorag.core.registry import load_artifact, save_artifact
from glucorag.export.c_export import export


@pytest.mark.parametrize(
    ("actual", "expected", "passes"),
    [
        pytest.param("100.0f", "100.0f", True, id="finite-equal"),
        pytest.param("100.0005f", "100.0f", True, id="finite-within-tolerance"),
        pytest.param("101.0f", "100.0f", False, id="finite-mismatch"),
        pytest.param("NAN", "100.0f", False, id="nan-actual"),
        pytest.param("100.0f", "NAN", False, id="nan-expected"),
        pytest.param("NAN", "NAN", False, id="both-nan"),
        pytest.param("INFINITY", "100.0f", False, id="positive-infinite-actual"),
        pytest.param("-INFINITY", "100.0f", False, id="negative-infinite-actual"),
        pytest.param("100.0f", "INFINITY", False, id="positive-infinite-expected"),
        pytest.param("100.0f", "-INFINITY", False, id="negative-infinite-expected"),
        pytest.param("INFINITY", "INFINITY", False, id="both-positive-infinite"),
        pytest.param("-INFINITY", "-INFINITY", False, id="both-negative-infinite"),
    ],
)
def test_parity_checks_finiteness_and_tolerance(
    tmp_path: Path, actual: str, expected: str, passes: bool,
) -> None:
    """Compile the real parity executable, injecting only its model/fixture boundary."""
    compiler = shutil.which("cc")
    _need(compiler is not None, "a C compiler")
    assert compiler is not None
    (tmp_path / "eps_tft_model.h").write_text(
        '#define EPS_TFT_VERSION "parity-safety"\n'
        "#define EPS_TFT_D 1\n"
        "#define EPS_TFT_S 1\n"
        "#define EPS_TFT_L 1\n"
        "#define EPS_TFT_H 2\n"
        "#define EPS_TFT_Q 2\n"
    )
    # Only the final coordinate of the final case differs: earlier finite values
    # must not hide a nonfinite value later in any of the harness's three loops.
    (tmp_path / "eps_tft_cases.h").write_text(
        "#define EPS_TFT_N_CASES 2\n"
        "static const float case_static[2][1] = {{0.0f}, {1.0f}};\n"
        "static const float case_x_enc[2][1][2] = {{{0.0f}}};\n"
        "static const float case_x_dec[2][2] = {{0.0f}};\n"
        "static const float case_expected_mg_dl[2][2][2] = {\n"
        "    {{100.0f, 100.0f}, {100.0f, 100.0f}},\n"
        "    {{100.0f, 100.0f}, {100.0f, TEST_EXPECTED}}\n"
        "};\n"
    )
    response = tmp_path / "model_response.c"
    response.write_text(
        '#include <math.h>\n#include "eps_tft.h"\n'
        "void eps_tft_encode_static(const float input[EPS_TFT_S], eps_tft_context_t *ctx) {\n"
        "    ctx->c_s[0] = input[0];\n"
        "}\n"
        "void eps_tft_predict(const eps_tft_context_t *ctx,\n"
        "                     const float enc[EPS_TFT_L][2],\n"
        "                     const float dec[EPS_TFT_H],\n"
        "                     float out[EPS_TFT_H][EPS_TFT_Q]) {\n"
        "    (void)enc;\n"
        "    (void)dec;\n"
        "    for (int j = 0; j < EPS_TFT_H; j++)\n"
        "        for (int q = 0; q < EPS_TFT_Q; q++) out[j][q] = 100.0f;\n"
        "    if (ctx->c_s[0] == 1.0f) out[EPS_TFT_H - 1][EPS_TFT_Q - 1] = TEST_ACTUAL;\n"
        "}\n"
    )
    executable = tmp_path / "parity"
    build = subprocess.run(
        [
            compiler, "-std=c11", "-O2", "-Wall", "-Wextra", "-Werror",
            f"-DTEST_ACTUAL={actual}", f"-DTEST_EXPECTED={expected}",
            f"-I{EDGE / 'include'}", f"-I{tmp_path}",
            str(EDGE / "test" / "parity.c"), str(response), "-lm", "-o", str(executable),
        ],
        capture_output=True, text=True, timeout=60,
    )
    assert build.returncode == 0, build.stdout + build.stderr
    run = subprocess.run([str(executable)], capture_output=True, text=True, timeout=30)
    assert run.returncode == (0 if passes else 1), run.stdout + run.stderr
    assert ("PASS:" in run.stdout) is passes, run.stdout
    assert ("FAIL:" in run.stdout) is not passes, run.stdout


def test_smallest_c_model_matches_pytorch_without_buffer_overflow(tmp_path: Path) -> None:
    _need(HAVE_CMSIS and HAVE_CC, "CMSIS-DSP (make -C edge fetch) and a C compiler")
    _, meta = load_artifact(tiny_artifact(tmp_path / "base"))
    meta = meta.model_copy(update={"d_model": 1, "num_heads": 1})
    artifact = save_artifact(tmp_path / "smallest", meta.build_model().eval(), meta)
    generated = tmp_path / "gen"
    export(artifact, generated, n_cases=3)
    # At D=1 the encoder VSN still emits two weights. LayerNorm can hide scratch
    # corruption in the numerical result, so instrument the actual runtime and DSP.
    flags = (
        "-std=c11 -O1 -g -Wall -Wextra -Wno-unused-parameter -ffp-contract=off "
        "-D__GNUC_PYTHON__ -fsanitize=address,undefined -fno-sanitize-recover=all "
        "-fno-omit-frame-pointer"
    )
    run = subprocess.run(
        [
            "make", "-C", str(EDGE), "test", f"GEN={generated}",
            f"BUILD={tmp_path / 'build'}", f"HOST_CFLAGS={flags}",
        ],
        capture_output=True, text=True, timeout=600,
    )
    assert run.returncode == 0, run.stdout + run.stderr
    assert "PASS:" in run.stdout, run.stdout
