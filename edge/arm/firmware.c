/*
 * The forecasting part of the device firmware, as it would run on the nRF52832: the person's
 * context is computed once, then each new CGM reading triggers one forecast. Built only to
 * measure what the model needs (flash, RAM); the BLE and alerting parts of the paper's firmware
 * (nRF5 SDK) are not included. Inputs and outputs are volatile so nothing is optimized away.
 */
#include "eps_tft.h"

volatile float g_static[EPS_TFT_S];
volatile float g_readings_mg_dl[EPS_TFT_L];
volatile float g_t0_minute;
volatile float g_forecast_mg_dl[EPS_TFT_H][EPS_TFT_Q];
volatile uint32_t g_forecasts;

static eps_tft_context_t context; /* kept for the person; recomputed only on a profile change */

int main(void) {
    float s[EPS_TFT_S], readings[EPS_TFT_L], x_enc[EPS_TFT_L][2], x_dec[EPS_TFT_H];
    float out[EPS_TFT_H][EPS_TFT_Q];
    for (int i = 0; i < EPS_TFT_S; i++) s[i] = g_static[i];
    eps_tft_encode_static(s, &context);
    for (;;) {
        for (int i = 0; i < EPS_TFT_L; i++) readings[i] = g_readings_mg_dl[i];
        eps_tft_build_inputs(readings, g_t0_minute, x_enc, x_dec);
        eps_tft_predict(&context, x_enc, x_dec, out);
        for (int j = 0; j < EPS_TFT_H; j++)
            for (int q = 0; q < EPS_TFT_Q; q++) g_forecast_mg_dl[j][q] = out[j][q];
        g_forecasts++;
    }
}
