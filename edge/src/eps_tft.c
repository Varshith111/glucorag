/*
 * EPS-TFT forward pass on CMSIS-DSP. Mirrors glucorag/models/tft (eval mode: dropout off).
 *
 * Every dense layer is one arm_mat_vec_mult_f32 on a (out, in) weight matrix in flash.
 * Only what the output needs is computed: attention queries, the feed-forward block and the
 * quantile head run for the EPS_TFT_H decoder rows only, and the LSTM's per-step output is
 * folded into the gated skip at once instead of being stored.
 */
#include "eps_tft.h"

#include <math.h>
#include <string.h>

#include "arm_math.h"

#define D EPS_TFT_D
#define L EPS_TFT_L
#define H EPS_TFT_H
#define T (EPS_TFT_L + EPS_TFT_H)
#define Q EPS_TFT_Q
#define HEADS EPS_TFT_HEADS
#define DK (EPS_TFT_D / EPS_TFT_HEADS)
/* Widest layer input: the encoder VSN's flattened (past glucose, past time) embedding. */
#define MAX_IN (2 * EPS_TFT_D)
/* The encoder VSN emits two selection weights even when the model width is one. */
#define MAX_OUT ((D) > 2 ? (D) : 2)

#if EPS_TFT_D % EPS_TFT_HEADS
#error "EPS_TFT_D must be divisible by EPS_TFT_HEADS"
#endif

/* y = W x + b. W NULL means identity (in == out). */
static void linear(const eps_linear_t *f, const float *x, float *y) {
    if (f->w == NULL) {
        if (y != x) memcpy(y, x, f->out * sizeof(float));
        return;
    }
    arm_matrix_instance_f32 w;
    arm_mat_init_f32(&w, f->out, f->in, (float32_t *)f->w);
    arm_mat_vec_mult_f32(&w, x, y);
    if (f->b != NULL) arm_add_f32(y, f->b, y, f->out);
}

static float sigmoid(float x) { return 1.0f / (1.0f + expf(-x)); }

/* In place. */
static void layer_norm(const eps_layer_norm_t *f, float *x, uint16_t n) {
    float mean, sum_sq;
    arm_mean_f32(x, n, &mean);
    arm_offset_f32(x, -mean, x, n);
    arm_power_f32(x, n, &sum_sq);
    arm_scale_f32(x, 1.0f / sqrtf(sum_sq / (float)n + f->eps), x, n);
    arm_mult_f32(x, f->g, x, n);
    arm_add_f32(x, f->b, x, n);
}

/* y = z_l * sigmoid(z_g), [z_l, z_g] = W x + b; y has f->out / 2 elements. */
static void glu(const eps_linear_t *f, const float *x, float *y) {
    static float z[2 * MAX_OUT];
    const uint16_t n = f->out / 2;
    linear(f, x, z);
    for (uint16_t i = 0; i < n; i++) y[i] = z[i] * sigmoid(z[n + i]);
}

/* y = LN(skip(p) + GLU(W_a ELU(W_p p + W_e e) + b_a)); e may be NULL. */
static void grn(const eps_grn_t *f, const float *p, const float *e, float *y) {
    static float hidden[D], ctx[D], a[MAX_OUT], gated[MAX_OUT];
    const uint16_t n = f->a.out;
    linear(&f->p, p, hidden);
    if (f->e.w != NULL && e != NULL) {
        linear(&f->e, e, ctx);
        arm_add_f32(hidden, ctx, hidden, f->p.out);
    }
    for (uint16_t i = 0; i < f->p.out; i++) {
        if (hidden[i] <= 0.0f) hidden[i] = expm1f(hidden[i]); /* ELU, alpha 1 */
    }
    linear(&f->a, hidden, a);
    glu(&f->glu, a, gated);
    if (f->skip.w != NULL) {
        linear(&f->skip, p, y);
    } else {
        memcpy(y, p, n * sizeof(float));
    }
    arm_add_f32(y, gated, y, n);
    layer_norm(&f->ln, y, n);
}

static void softmax(float *x, uint16_t n) {
    float max, sum = 0.0f;
    uint32_t idx;
    arm_max_f32(x, n, &max, &idx);
    for (uint16_t i = 0; i < n; i++) {
        x[i] = expf(x[i] - max);
        sum += x[i];
    }
    arm_scale_f32(x, 1.0f / sum, x, n);
}

/* One time step: x holds n_vars embedded variables of D each, back to back. */
static void vsn(const eps_vsn_t *f, const float *x, const float *ctx, float *y) {
    static float weights[MAX_IN / D];
    static float processed[D];
    grn(&f->flat, x, ctx, weights);
    softmax(weights, f->n_vars);
    memset(y, 0, D * sizeof(float));
    for (uint16_t v = 0; v < f->n_vars; v++) {
        grn(&f->vars[v], x + v * D, NULL, processed);
        arm_scale_f32(processed, weights[v], processed, D);
        arm_add_f32(y, processed, y, D);
    }
}

/* One LSTM step; h and c are updated in place. */
static void lstm_step(const eps_lstm_t *f, const float *x, float *h, float *c) {
    static float gates[4 * D], rec[4 * D];
    arm_matrix_instance_f32 w;
    const uint16_t n = f->hidden;
    arm_mat_init_f32(&w, 4 * n, f->in, (float32_t *)f->w_ih);
    arm_mat_vec_mult_f32(&w, x, gates);
    arm_mat_init_f32(&w, 4 * n, n, (float32_t *)f->w_hh);
    arm_mat_vec_mult_f32(&w, h, rec);
    arm_add_f32(gates, rec, gates, 4 * n);
    arm_add_f32(gates, f->b, gates, 4 * n);
    for (uint16_t i = 0; i < n; i++) {
        const float in_g = sigmoid(gates[i]);
        const float forget_g = sigmoid(gates[n + i]);
        const float cell_g = tanhf(gates[2 * n + i]);
        const float out_g = sigmoid(gates[3 * n + i]);
        c[i] = forget_g * c[i] + in_g * cell_g;
        h[i] = out_g * tanhf(c[i]);
    }
}

/* y = LN(residual + GLU(x)), all of size D. */
static void gate_add_norm(const eps_linear_t *g, const eps_layer_norm_t *ln, const float *x,
                          const float *residual, float *y) {
    static float gated[D];
    glu(g, x, gated);
    arm_add_f32(residual, gated, y, D);
    layer_norm(ln, y, D);
}

void eps_tft_encode_static(const float static_in[EPS_TFT_S], eps_tft_context_t *ctx) {
    const eps_tft_model_t *m = &eps_tft_model;
    float s[D];
    linear(&m->static_proj, static_in, s);
    grn(&m->static_cs, s, NULL, ctx->c_s);
    grn(&m->static_ce, s, NULL, ctx->c_e);
    grn(&m->static_cc, s, NULL, ctx->c_c);
    grn(&m->static_ch, s, NULL, ctx->c_h);
}

static float clampf(float x, float lo, float hi) { return x < lo ? lo : (x > hi ? hi : x); }

static float minute_norm(float minute) {
    float m = fmodf(minute, 1440.0f);
    if (m < 0.0f) m += 1440.0f;
    return m / 1440.0f;
}

void eps_tft_build_inputs(const float glucose_mg_dl[EPS_TFT_L], float t0_minute_of_day,
                          float x_enc[EPS_TFT_L][2], float x_dec[EPS_TFT_H]) {
    const eps_tft_model_t *m = &eps_tft_model;
    for (int i = 0; i < L; i++) {
        const float g = clampf(glucose_mg_dl[i], EPS_TFT_SENSOR_MIN_MG_DL, EPS_TFT_SENSOR_MAX_MG_DL);
        x_enc[i][0] = (g - m->glucose_mu) / m->glucose_sigma;
        x_enc[i][1] = minute_norm(t0_minute_of_day - (float)((L - 1 - i) * EPS_TFT_INTERVAL_MIN));
    }
    for (int j = 0; j < H; j++) {
        x_dec[j] = minute_norm(t0_minute_of_day + (float)((j + 1) * EPS_TFT_INTERVAL_MIN));
    }
}

void eps_tft_forward(const eps_tft_context_t *ctx, const float x_enc[EPS_TFT_L][2],
                     const float x_dec[EPS_TFT_H], float out_z[EPS_TFT_H][EPS_TFT_Q]) {
    const eps_tft_model_t *m = &eps_tft_model;
    /* Keys and values for every step; everything else only for the decoder rows. */
    static float keys[T][D], values[T][D], queries[H][D];
    static float temporal[H][D], enriched[H][D];
    static float h[D], c[D], embed[MAX_IN], feat[D], lstm_out[D], row[D], scores[T], mix[T];
    static float attn[D], x[D], ffn_out[D];

    memcpy(h, ctx->c_h, sizeof h);
    memcpy(c, ctx->c_c, sizeof c);

    for (int t = 0; t < T; t++) {
        const int dec = t - L; /* decoder row index, negative in the encoder */
        if (dec < 0) {
            linear(&m->past_cgm_proj, &x_enc[t][0], embed);
            linear(&m->past_time_proj, &x_enc[t][1], embed + D);
            vsn(&m->encoder_vsn, embed, ctx->c_s, feat);
            lstm_step(&m->lstm_encoder, feat, h, c);
        } else {
            linear(&m->future_time_proj, &x_dec[dec], embed);
            vsn(&m->decoder_vsn, embed, ctx->c_s, feat);
            lstm_step(&m->lstm_decoder, feat, h, c); /* continues from the encoder's state */
        }
        memcpy(lstm_out, h, sizeof lstm_out);
        gate_add_norm(&m->lstm_skip_glu, &m->lstm_ln, lstm_out, feat, row); /* temporal */
        float *enr = dec < 0 ? x : enriched[dec];
        grn(&m->static_enrichment, row, ctx->c_e, enr);
        linear(&m->mhsa_k, enr, keys[t]);
        linear(&m->mhsa_v, enr, values[t]);
        if (dec >= 0) {
            memcpy(temporal[dec], row, sizeof row);
            linear(&m->mhsa_q, enr, queries[dec]);
        }
    }

    const float scale = 1.0f / sqrtf((float)DK);
    for (int j = 0; j < H; j++) {
        const int n_keys = L + j + 1; /* causal: step L + j sees steps 0 .. L + j */
        memset(mix, 0, n_keys * sizeof(float));
        for (int hd = 0; hd < HEADS; hd++) {
            for (int k = 0; k < n_keys; k++) {
                float dot;
                arm_dot_prod_f32(&queries[j][hd * DK], &keys[k][hd * DK], DK, &dot);
                scores[k] = dot * scale;
            }
            softmax(scores, (uint16_t)n_keys);
            arm_add_f32(mix, scores, mix, (uint32_t)n_keys);
        }
        arm_scale_f32(mix, 1.0f / (float)HEADS, mix, (uint32_t)n_keys); /* head average */
        memset(row, 0, sizeof row);
        for (int k = 0; k < n_keys; k++) {
            arm_scale_f32(values[k], mix[k], x, D); /* values are shared across heads */
            arm_add_f32(row, x, row, D);
        }
        linear(&m->mhsa_o, row, attn);
        gate_add_norm(&m->mhsa_skip_glu, &m->mhsa_ln, attn, enriched[j], x);
        grn(&m->ffn, x, NULL, ffn_out);
        gate_add_norm(&m->ffn_skip_glu, &m->ffn_ln, ffn_out, temporal[j], row);
        linear(&m->quantile_head, row, out_z[j]);
    }
}

void eps_tft_predict(const eps_tft_context_t *ctx, const float x_enc[EPS_TFT_L][2],
                     const float x_dec[EPS_TFT_H], float out_mg_dl[EPS_TFT_H][EPS_TFT_Q]) {
    const eps_tft_model_t *m = &eps_tft_model;
    eps_tft_forward(ctx, x_enc, x_dec, out_mg_dl);
    for (int j = 0; j < H; j++) {
        float *v = out_mg_dl[j];
        for (int q = 0; q < Q; q++) v[q] = v[q] * m->glucose_sigma + m->glucose_mu;
        /* Quantile heads are trained independently and can cross: sort (insertion, Q is 7). */
        for (int q = 1; q < Q; q++) {
            const float key = v[q];
            int i = q - 1;
            while (i >= 0 && v[i] > key) {
                v[i + 1] = v[i];
                i--;
            }
            v[i + 1] = key;
        }
        for (int q = 0; q < Q; q++) {
            v[q] = clampf(v[q], EPS_TFT_SENSOR_MIN_MG_DL, EPS_TFT_SENSOR_MAX_MG_DL);
        }
    }
}
