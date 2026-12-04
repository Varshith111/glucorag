# EPS-TFT on the edge (C, CMSIS-DSP)

The trained model as plain C for a Cortex-M4F microcontroller, as in Zhu et al. (2024),
Sec. III-B-3: *"The TFT architecture was initially developed in Python and then translated
into C models. These C models leverage the CMSIS-DSP library."* The target is the paper's BLE
SoC, the Nordic **nRF52832** (Cortex-M4F at 64 MHz, 512 KB flash, 64 KB RAM).

**Research use only.** This covers the forecasting model. It does not include the BLE link to
a CGM, the alerts or the power management (the paper's firmware uses the nRF5 SDK), and it has
not been run on real hardware.

## Layout
| Path | What |
|---|---|
| `include/eps_tft.h`, `src/eps_tft.c` | The model: no heap, static buffers sized at compile time |
| `generated/` | From `glucorag-export-c`: weights (`const float`, in flash), dimensions, parity cases. Not committed |
| `test/parity.c` | C against PyTorch on the parity cases; fails above 0.001 mg/dL |
| `arm/` | Cortex-M4F start-up, nRF52832 and QEMU linker scripts, the firmware entry point |
| `third_party/` | CMSIS-DSP v1.18.0 and CMSIS 6 v6.4.0 (`make fetch`). Not committed |

## Use
```bash
glucorag-export-c --model models/shanghai-d24 --out edge/generated \
    --data-root data/raw/shanghai          # parity cases from the test split (else synthetic)
cd edge
make fetch        # CMSIS-DSP and CMSIS 6, pinned tags
make test         # host: C vs PyTorch
make qemu-test    # the same cases on an emulated Cortex-M4F (QEMU mps2-an386), with stack use
make arm-size     # nRF52832 firmware image: flash and RAM; the link fails if it does not fit
```
Needs `make`, a C compiler, `arm-none-eabi-gcc` with newlib, and `qemu-system-arm`. On Debian
or Ubuntu: `apt install build-essential gcc-arm-none-eabi libnewlib-arm-none-eabi qemu-system-arm`.

For OhioT1DM test-split cases, also pass `--ohio-profiles path/to/demographics.csv`
(columns `patient_id,age,gender`). Dataset cases use the artifact's saved glucose and
static-feature normalizers, even when the supplied dataset differs from its training snapshot.

Parity rejects nonfinite forecasts or references, not just numerical differences above tolerance.
CI also exercises the smallest supported model under address/undefined-behavior sanitizers.
The firmware-fit gate uses a hidden-size-24, four-head model with synthetic weights to match
the deployment architecture; it checks resource fit, not trained-model accuracy or hardware power.

## API
```c
eps_tft_context_t ctx;
eps_tft_encode_static(static_features, &ctx);     /* once per person, as in the paper */
eps_tft_build_inputs(readings_mg_dl, t0_minute, x_enc, x_dec);
eps_tft_predict(&ctx, x_enc, x_dec, forecast);     /* [horizon][quantile] in mg/dL */
```
- `static_features` follow the `static_encoder` rule in the artifact's `meta.json`, as on the
  phone: categorical codes, and z-normalized age and BMI.
- `readings_mg_dl` are the last `EPS_TFT_L` readings on the model's grid (8 at 15 min), oldest
  first. Gap handling (imputation, the 60-min gap guard) stays with the caller; it is not ported.
- The forecast is sorted per horizon and clipped to 40–400 mg/dL, like `ForecastEngine.predict`.

## Results: `shanghai-d24` (hidden size 24, 4 heads), 2026-12-04
| | This port | Paper (Table III) |
|---|---|---|
| Parity, max \|C − PyTorch\| (200 test windows), host | 0.000137 mg/dL | < 0.001 mg/dL |
| Parity, max \|C − PyTorch\|, Cortex-M4F (QEMU) | 0.000168 mg/dL | |
| Flash: whole firmware image (nRF52832 link) | 174,140 B (170 KB, 33 %) | 282.4 KB |
| of which weights | 168,124 B (41,747 float32) | |
| RAM: static (`.data` + `.bss`) | 6,688 B | |
| RAM: stack high-water mark (QEMU) | 880 B | |
| RAM: total | about 7.4 KB (12 %) | 14.7 KB |
| Test RMSE, 30 / 60 min | 11.89 / 20.95 mg/dL | 12.7 / 21.7 |

Numbers from `make arm-size` and `make qemu-test` (arm-none-eabi-gcc 14.2.1, `-O2`). The paper
keeps the covariate encoder off the device and stores its output; here it is included (9,912
of the 41,747 parameters, about 39 KB), so the encoder can run on the device.

**Not measured:** run time and power. QEMU does not model cycles, so the paper's 2.4 s per
forecast and < 2 mW need the real board (an nRF52 DK) and a power meter.
