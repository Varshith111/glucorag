"""Export a model artifact as C source for the edge build (``edge/``, CMSIS-DSP).

``glucorag-export-c --model models/shanghai-d24 --out edge/generated --data-root data/raw/shanghai``
writes:

* ``eps_tft_model.h`` – the model's dimensions (``EPS_TFT_D`` …) as macros, so the runtime's
  buffers are sized at compile time and need no heap.
* ``eps_tft_model.c`` – every parameter as a ``const float`` array (placed in flash) and the
  ``eps_tft_model`` descriptor that ties them to the layers of ``edge/src/eps_tft.c``.
  Linear weights keep PyTorch's ``(out, in)`` layout, which is what ``arm_mat_vec_mult_f32``
  expects; the two LSTM biases are summed into one.
* ``eps_tft_cases.h`` – parity cases: inputs and the PyTorch forecast in mg/dL (sorted and
  clipped as ``ForecastEngine.predict`` does). With ``--data-root`` they are test-split windows
  of the artifact's dataset; otherwise seeded synthetic inputs.

Floats are written with 9 significant digits, which round-trips float32 exactly, so the C
model carries bit-identical weights.
"""

import argparse
import json
from collections.abc import Sequence
from pathlib import Path
from typing import Any, cast

import numpy as np
import numpy.typing as npt
import torch

from glucorag.core.registry import ModelMeta, load_artifact, resolve_artifact
from glucorag.models.tft.glu import GLU
from glucorag.models.tft.grn import GRN
from glucorag.models.tft.tft import EPSTFT
from glucorag.models.tft.vsn import VSN
from glucorag.preprocess.impute import SENSOR_MAX_MG_DL, SENSOR_MIN_MG_DL

MODEL_H = "eps_tft_model.h"
MODEL_C = "eps_tft_model.c"
CASES_H = "eps_tft_cases.h"
SUMMARY = "export.json"
DEFAULT_CASES = 200
PER_LINE = 6

FloatArray = npt.NDArray[np.float32]


def _fmt(v: float) -> str:
    s = f"{float(v):.9g}"
    if "e" not in s and "." not in s and "n" not in s:
        s += ".0"
    return s + "f"


def _array_body(values: npt.ArrayLike) -> str:
    flat = np.asarray(values, dtype=np.float32).reshape(-1)
    lines = [
        "    " + ", ".join(_fmt(v) for v in flat[i : i + PER_LINE])
        for i in range(0, len(flat), PER_LINE)
    ]
    return ",\n".join(lines)


class _Writer:
    """Collects ``const float`` arrays and the C initializers that reference them."""

    def __init__(self) -> None:
        self.arrays: list[str] = []
        self.n_params = 0

    def array(self, name: str, values: npt.ArrayLike) -> str:
        data = np.asarray(values, dtype=np.float32).reshape(-1)
        self.n_params += data.size
        self.arrays.append(
            f"static const float {name}[{data.size}] = {{\n{_array_body(data)}\n}};\n"
        )
        return name

    def linear(self, name: str, layer: torch.nn.Module | None) -> str:
        if not isinstance(layer, torch.nn.Linear):
            return "{NULL, NULL, 0, 0}"
        w = self.array(f"{name}_w", layer.weight.detach().numpy())
        b = "NULL"
        if layer.bias is not None:
            b = self.array(f"{name}_b", layer.bias.detach().numpy())
        return f"{{{w}, {b}, {layer.in_features}, {layer.out_features}}}"

    def glu(self, name: str, glu: GLU) -> str:
        return self.linear(name, glu.linear)

    def layer_norm(self, name: str, ln: torch.nn.LayerNorm) -> str:
        g = self.array(f"{name}_g", ln.weight.detach().numpy())
        b = self.array(f"{name}_b", ln.bias.detach().numpy())
        return f"{{{g}, {b}, {_fmt(ln.eps)}}}"

    def grn(self, name: str, grn: GRN) -> str:
        e = grn.linear_e if grn.context_size is not None else None
        return (
            "{\n"
            f"        {self.linear(name + '__p', grn.linear_p)},\n"
            f"        {self.linear(name + '__e', e)},\n"
            f"        {self.linear(name + '__a', grn.linear_a)},\n"
            f"        {self.glu(name + '__glu', grn.glu)},\n"
            f"        {self.linear(name + '__skip', grn.skip_proj)},\n"
            f"        {self.layer_norm(name + '__ln', grn.layer_norm)}\n"
            "    }"
        )

    def vsn(self, name: str, vsn: VSN, declarations: list[str]) -> str:
        per_var = ",\n    ".join(
            self.grn(f"{name}_var{i}", cast(GRN, g)) for i, g in enumerate(vsn.single_var_grns)
        )
        declarations.append(
            f"static const eps_grn_t {name}_vars[{vsn.num_vars}] = {{\n    {per_var}\n}};\n"
        )
        return f"{{{self.grn(name + '_flat', vsn.flattened_grn)}, {name}_vars, {vsn.num_vars}}}"

    def lstm(self, name: str, lstm: torch.nn.LSTM) -> str:
        w_ih = self.array(f"{name}_w_ih", lstm.weight_ih_l0.detach().numpy())
        w_hh = self.array(f"{name}_w_hh", lstm.weight_hh_l0.detach().numpy())
        bias_ih, bias_hh = cast(torch.Tensor, lstm.bias_ih_l0), cast(torch.Tensor, lstm.bias_hh_l0)
        bias = (bias_ih + bias_hh).detach().numpy()
        b = self.array(f"{name}_b", bias)
        return f"{{{w_ih}, {w_hh}, {b}, {lstm.input_size}, {lstm.hidden_size}}}"


def _check_supported(model: EPSTFT, meta: ModelMeta) -> None:
    if not (model.use_static and model.use_decoder):
        raise ValueError("ablation artifacts (no covariate encoder / no decoder) are not exported")
    if model.lstm_encoder.num_layers != 1 or model.lstm_decoder.num_layers != 1:
        raise ValueError("only single-layer LSTMs are supported")
    if meta.d_model % meta.num_heads:
        raise ValueError("d_model must be divisible by num_heads")


def model_sources(model: EPSTFT, meta: ModelMeta) -> tuple[str, str, int]:
    """Return ``(header, source, parameter count)`` for ``model``."""
    _check_supported(model, meta)
    m = model
    w = _Writer()
    decls: list[str] = []
    norm = meta.glucose_norm
    static_size = len(meta.static_encoder["features"])
    body = (
        "const eps_tft_model_t eps_tft_model = {\n"
        f"    {w.linear('static_proj', m.static_proj)},\n"
        f"    {w.grn('static_cs', m.static_cs)},\n"
        f"    {w.grn('static_ce', m.static_ce)},\n"
        f"    {w.grn('static_cc', m.static_cc)},\n"
        f"    {w.grn('static_ch', m.static_ch)},\n"
        f"    {w.linear('past_cgm_proj', m.past_cgm_proj)},\n"
        f"    {w.linear('past_time_proj', m.past_time_proj)},\n"
        f"    {w.linear('future_time_proj', m.future_time_proj)},\n"
        f"    {w.vsn('encoder_vsn', m.encoder_vsn, decls)},\n"
        f"    {w.vsn('decoder_vsn', m.decoder_vsn, decls)},\n"
        f"    {w.lstm('lstm_encoder', m.lstm_encoder)},\n"
        f"    {w.lstm('lstm_decoder', m.lstm_decoder)},\n"
        f"    {w.glu('lstm_skip_glu', m.lstm_skip_glu)},\n"
        f"    {w.layer_norm('lstm_ln', m.lstm_ln)},\n"
        f"    {w.grn('static_enrichment', m.static_enrichment)},\n"
        f"    {w.linear('mhsa_q', m.mhsa.q_proj)},\n"
        f"    {w.linear('mhsa_k', m.mhsa.k_proj)},\n"
        f"    {w.linear('mhsa_v', m.mhsa.v_proj)},\n"
        f"    {w.linear('mhsa_o', m.mhsa.out_proj)},\n"
        f"    {w.glu('mhsa_skip_glu', m.mhsa_skip_glu)},\n"
        f"    {w.layer_norm('mhsa_ln', m.mhsa_ln)},\n"
        f"    {w.grn('ffn', m.ffn)},\n"
        f"    {w.glu('ffn_skip_glu', m.ffn_skip_glu)},\n"
        f"    {w.layer_norm('ffn_ln', m.ffn_ln)},\n"
        f"    {w.linear('quantile_head', m.quantile_head)},\n"
        f"    {_fmt(norm['mu'])}, {_fmt(norm['sigma'])}\n"
        "};\n"
    )
    quantiles = ", ".join(_fmt(q) for q in meta.quantiles)
    header = f"""/* Generated by glucorag-export-c from {meta.version}. Do not edit. */
#ifndef EPS_TFT_MODEL_H
#define EPS_TFT_MODEL_H

#define EPS_TFT_VERSION "{meta.version}"
#define EPS_TFT_D {meta.d_model}            /* hidden size */
#define EPS_TFT_HEADS {meta.num_heads}
#define EPS_TFT_S {static_size}            /* static features */
#define EPS_TFT_L {meta.lookback_steps}            /* encoder (past) steps */
#define EPS_TFT_H {meta.horizon_steps}            /* decoder (future) steps */
#define EPS_TFT_Q {len(meta.quantiles)}            /* quantiles */
#define EPS_TFT_INTERVAL_MIN {meta.interval_min}
#define EPS_TFT_SENSOR_MIN_MG_DL {_fmt(SENSOR_MIN_MG_DL)}
#define EPS_TFT_SENSOR_MAX_MG_DL {_fmt(SENSOR_MAX_MG_DL)}
#define EPS_TFT_QUANTILES {{{quantiles}}}
#define EPS_TFT_N_PARAMS {w.n_params}

#endif
"""
    source = (
        f"/* Generated by glucorag-export-c from {meta.version}"
        f" (weights sha256 {meta.weights_sha256}). Do not edit. */\n"
        '#include <stddef.h>\n#include "eps_tft.h"\n\n'
        + "\n".join(w.arrays)
        + "\n"
        + "\n".join(decls)
        + "\n"
        + body
    )
    return header, source, w.n_params


# Parity cases --------------------------------------------------------------------------------


def _synthetic_inputs(meta: ModelMeta, n: int, seed: int) -> tuple[FloatArray, ...]:
    rng = np.random.default_rng(seed)
    s = len(meta.static_encoder["features"])
    lookback, horizon, step = meta.lookback_steps, meta.horizon_steps, meta.interval_min
    static = rng.normal(0.0, 1.0, (n, s)).astype(np.float32)
    t0 = rng.integers(0, 1440 // step, n) * step
    offsets = np.arange(-(lookback - 1), horizon + 1) * step
    minutes = (t0[:, None] + offsets[None, :]) % 1440
    times = (minutes / 1440.0).astype(np.float32)
    walk = np.cumsum(rng.normal(0.0, 0.25, (n, lookback)), axis=1) + rng.normal(0.0, 1.0, (n, 1))
    x_enc = np.stack([walk.astype(np.float32), times[:, :lookback]], axis=-1)
    x_dec = times[:, lookback:, None]
    return static, x_enc, x_dec


def _dataset_inputs(
    meta: ModelMeta, data_root: Path, n: int, seed: int, ohio_profiles: Path | None = None,
) -> tuple[FloatArray, ...]:
    from glucorag.data.pipeline import load_dataset, make_windows

    max_gap = int(meta.train_config.get("max_gap_min", 60))
    data = load_dataset(meta.dataset, data_root, max_gap, ohio_profiles)
    # Dataset loading fits fresh training statistics; parity must use the artifact's.
    data.glucose_norm = meta.glucose_normalizer()
    data.static_encoder = meta.encoder()
    data.test["glucose_z"] = data.glucose_norm.transform(data.test["glucose_mg_dl"])
    windows, static = make_windows(data, "test", meta.lookback_min, meta.horizon_min)
    rng = np.random.default_rng(seed)
    idx = np.sort(rng.choice(len(windows), size=min(n, len(windows)), replace=False))
    return static[idx], windows.x_enc[idx], windows.x_dec[idx]


def reference_mg_dl(
    model: EPSTFT, meta: ModelMeta, static: FloatArray, x_enc: FloatArray, x_dec: FloatArray
) -> npt.NDArray[np.float64]:
    """PyTorch forecast in mg/dL, sorted per horizon and clipped (``ForecastEngine.predict``)."""
    with torch.no_grad():
        z = model(torch.from_numpy(static), torch.from_numpy(x_enc), torch.from_numpy(x_dec))[0]
    # Denormalize in float32, as the C model does.
    mg = z.numpy() * np.float32(meta.glucose_norm["sigma"]) + np.float32(meta.glucose_norm["mu"])
    return np.clip(np.sort(mg, axis=-1), SENSOR_MIN_MG_DL, SENSOR_MAX_MG_DL).astype(np.float64)


def cases_source(
    meta: ModelMeta, static: FloatArray, x_enc: FloatArray, x_dec: FloatArray,
    expected: npt.NDArray[np.float64], origin: str,
) -> str:
    n = len(static)
    parts = [
        f"/* Generated by glucorag-export-c: {n} parity cases ({origin}) for {meta.version}. */\n"
        "#ifndef EPS_TFT_CASES_H\n#define EPS_TFT_CASES_H\n\n"
        "/* The arrays below use flat initializers. */\n"
        '#pragma GCC diagnostic ignored "-Wmissing-braces"\n\n'
        f"#define EPS_TFT_N_CASES {n}\n\n",
        f"static const float case_static[{n}][EPS_TFT_S] = {{\n{_array_body(static)}\n}};\n",
        f"static const float case_x_enc[{n}][EPS_TFT_L][2] = {{\n{_array_body(x_enc)}\n}};\n",
        f"static const float case_x_dec[{n}][EPS_TFT_H] = {{\n{_array_body(x_dec)}\n}};\n",
        f"static const float case_expected_mg_dl[{n}][EPS_TFT_H][EPS_TFT_Q] = {{\n"
        f"{_array_body(expected)}\n}};\n",
        "\n#endif\n",
    ]
    return "".join(parts)


def export(
    artifact: str | Path, out_dir: str | Path, data_root: str | Path | None = None,
    n_cases: int = DEFAULT_CASES, seed: int = 0,
    ohio_profiles: str | Path | None = None,
) -> dict[str, Any]:
    """Write the model and parity sources for ``artifact`` into ``out_dir``; return a summary."""
    model, meta = load_artifact(resolve_artifact(artifact))
    model.eval()
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    header, source, n_params = model_sources(model, meta)
    (out / MODEL_H).write_text(header)
    (out / MODEL_C).write_text(source)

    if data_root is not None:
        inputs = _dataset_inputs(
            meta, Path(data_root), n_cases, seed,
            Path(ohio_profiles) if ohio_profiles is not None else None,
        )
        origin = "test split"
    else:
        inputs, origin = _synthetic_inputs(meta, n_cases, seed), "synthetic"
    expected = reference_mg_dl(model, meta, *inputs)
    (out / CASES_H).write_text(cases_source(meta, *inputs, expected, origin))

    covariate = sum(
        p.numel() for name, p in model.named_parameters()
        if name.startswith(("static_proj", "static_cs", "static_ce", "static_cc", "static_ch"))
    )
    summary = {
        "version": meta.version,
        "d_model": meta.d_model,
        "num_heads": meta.num_heads,
        "parameters": n_params,
        "weights_bytes_float32": n_params * 4,
        "covariate_encoder_parameters": covariate,
        "parity_cases": len(expected),
        "parity_origin": origin,
        "source_weights_sha256": meta.weights_sha256,
    }
    (out / SUMMARY).write_text(json.dumps(summary, indent=2) + "\n")
    return summary


def main(argv: Sequence[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    p.add_argument("--model", required=True, help="artifact directory (or registry root)")
    p.add_argument("--out", required=True, help="directory for the generated C files")
    p.add_argument("--data-root", default=None, help="draw parity cases from the test split")
    p.add_argument("--ohio-profiles", default=None, help="OhioT1DM demographics CSV")
    p.add_argument("--cases", type=int, default=DEFAULT_CASES)
    p.add_argument("--seed", type=int, default=0)
    args = p.parse_args(argv)
    summary = export(
        args.model, args.out, args.data_root, args.cases, args.seed, args.ohio_profiles,
    )
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
