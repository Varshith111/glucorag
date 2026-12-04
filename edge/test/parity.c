/*
 * Parity: the C model against the PyTorch forecasts in eps_tft_cases.h.
 * Exits 0 when every horizon and quantile is finite and within EPS_TFT_TOLERANCE_MG_DL.
 */
#include <math.h>
#include <stdio.h>

#include "eps_tft.h"
#include "eps_tft_cases.h"

#ifdef EPS_TFT_ARM
#include <stdint.h>
uint32_t eps_stack_used(void);
#endif

#ifndef EPS_TFT_TOLERANCE_MG_DL
#define EPS_TFT_TOLERANCE_MG_DL 1e-3
#endif

int main(void) {
    double worst = 0.0, sum = 0.0;
    int worst_case = -1, failures = 0;
    for (int n = 0; n < EPS_TFT_N_CASES; n++) {
        eps_tft_context_t ctx;
        float out[EPS_TFT_H][EPS_TFT_Q];
        eps_tft_encode_static(case_static[n], &ctx);
        eps_tft_predict(&ctx, case_x_enc[n], case_x_dec[n], out);
        double case_worst = 0.0;
        for (int j = 0; j < EPS_TFT_H; j++) {
            for (int q = 0; q < EPS_TFT_Q; q++) {
                const double actual = (double)out[j][q];
                const double expected = (double)case_expected_mg_dl[n][j][q];
                const double diff = isfinite(actual) && isfinite(expected)
                    ? fabs(actual - expected) : INFINITY;
                sum += diff;
                if (diff > case_worst) case_worst = diff;
            }
        }
        if (case_worst > worst) {
            worst = case_worst;
            worst_case = n;
        }
        if (case_worst > EPS_TFT_TOLERANCE_MG_DL) failures++;
    }
#ifdef EPS_TFT_ARM
    const unsigned long stack = (unsigned long)eps_stack_used(); /* before printf runs */
#endif
    const double mean = sum / ((double)EPS_TFT_N_CASES * EPS_TFT_H * EPS_TFT_Q);
    printf("model %s: %d cases, max |C - PyTorch| = %.3g mg/dL (case %d), mean = %.3g mg/dL\n",
           EPS_TFT_VERSION, EPS_TFT_N_CASES, worst, worst_case, mean);
#ifdef EPS_TFT_ARM
    printf("stack high-water mark: %lu bytes\n", stack);
#endif
    if (failures) {
        printf("FAIL: %d cases nonfinite or above %.0e mg/dL\n", failures, EPS_TFT_TOLERANCE_MG_DL);
        return 1;
    }
    printf("PASS: all within %.0e mg/dL\n", EPS_TFT_TOLERANCE_MG_DL);
    return 0;
}
