/*
 * EPS-TFT inference in C on CMSIS-DSP (Zhu et al., IEEE TBioCAS 18(2), 2024, Sec. III-B-3).
 *
 * One forecast: the last EPS_TFT_L glucose readings on the model's sampling grid, their
 * times of day, and the person's encoded static features give EPS_TFT_H horizons x
 * EPS_TFT_Q quantiles in mg/dL, matching ForecastEngine.predict in Python.
 *
 * No heap and no global mutable state besides one scratch arena: all buffers are static
 * and sized at compile time by eps_tft_model.h. Not reentrant: one forecast at a time.
 *
 * As in the paper, the covariate encoder can run once per person (eps_tft_encode_static)
 * and its four context vectors kept, so each forecast skips it.
 */
#ifndef EPS_TFT_API_H
#define EPS_TFT_API_H

#include <stdint.h>

#include "eps_tft_model.h"

#ifdef __cplusplus
extern "C" {
#endif

/* Parameter layouts (the generator, glucorag-export-c, fills these). */

typedef struct {
    const float *w; /* (out, in), row-major as in PyTorch; NULL = identity */
    const float *b; /* (out) or NULL */
    uint16_t in, out;
} eps_linear_t;

typedef struct {
    const float *g, *b;
    float eps;
} eps_layer_norm_t;

/* Gated residual network: LN(skip(p) + GLU(W_a ELU(W_p p + W_e e + b) + b_a)). */
typedef struct {
    eps_linear_t p, e, a, glu, skip; /* e.w NULL: no context; skip.w NULL: identity */
    eps_layer_norm_t ln;
} eps_grn_t;

/* Variable selection network over n_vars embedded inputs. */
typedef struct {
    eps_grn_t flat;
    const eps_grn_t *vars;
    uint16_t n_vars;
} eps_vsn_t;

/* Single-layer LSTM, PyTorch gate order (i, f, g, o); b = b_ih + b_hh. */
typedef struct {
    const float *w_ih, *w_hh, *b;
    uint16_t in, hidden;
} eps_lstm_t;

typedef struct {
    eps_linear_t static_proj;
    eps_grn_t static_cs, static_ce, static_cc, static_ch;
    eps_linear_t past_cgm_proj, past_time_proj, future_time_proj;
    eps_vsn_t encoder_vsn, decoder_vsn;
    eps_lstm_t lstm_encoder, lstm_decoder;
    eps_linear_t lstm_skip_glu;
    eps_layer_norm_t lstm_ln;
    eps_grn_t static_enrichment;
    eps_linear_t mhsa_q, mhsa_k, mhsa_v, mhsa_o;
    eps_linear_t mhsa_skip_glu;
    eps_layer_norm_t mhsa_ln;
    eps_grn_t ffn;
    eps_linear_t ffn_skip_glu;
    eps_layer_norm_t ffn_ln;
    eps_linear_t quantile_head;
    float glucose_mu, glucose_sigma;
} eps_tft_model_t;

extern const eps_tft_model_t eps_tft_model;

/* Covariate-encoder output: variable selection, enrichment, LSTM cell and hidden state. */
typedef struct {
    float c_s[EPS_TFT_D], c_e[EPS_TFT_D], c_c[EPS_TFT_D], c_h[EPS_TFT_D];
} eps_tft_context_t;

/* Run the covariate encoder on an encoded static vector (meta.json's static_encoder rule). */
void eps_tft_encode_static(const float static_in[EPS_TFT_S], eps_tft_context_t *ctx);

/*
 * Build the model inputs from readings on a regular grid.
 * glucose_mg_dl[i] is the reading (i - EPS_TFT_L + 1) intervals before t0 (oldest first);
 * t0_minute_of_day is the time of the newest reading, in [0, 1440).
 */
void eps_tft_build_inputs(const float glucose_mg_dl[EPS_TFT_L], float t0_minute_of_day,
                          float x_enc[EPS_TFT_L][2], float x_dec[EPS_TFT_H]);

/* Forecast in normalized units, as the network outputs it (quantiles unsorted). */
void eps_tft_forward(const eps_tft_context_t *ctx, const float x_enc[EPS_TFT_L][2],
                     const float x_dec[EPS_TFT_H], float out_z[EPS_TFT_H][EPS_TFT_Q]);

/* Forecast in mg/dL: denormalized, quantiles sorted per horizon, clipped to the sensor range. */
void eps_tft_predict(const eps_tft_context_t *ctx, const float x_enc[EPS_TFT_L][2],
                     const float x_dec[EPS_TFT_H], float out_mg_dl[EPS_TFT_H][EPS_TFT_Q]);

#ifdef __cplusplus
}
#endif

#endif /* EPS_TFT_API_H */
