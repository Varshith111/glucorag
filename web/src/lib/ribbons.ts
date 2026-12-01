/** Names of the forecast chart's three ribbons, outer to inner, plus the median line. */
export interface RibbonNames {
  outer: string;
  mid: string;
  inner: string;
  median: string;
}

/** Staff read the quantile levels. */
export const QUANTILE_RIBBONS: RibbonNames = {
  outer: 'q0.02–q0.98',
  mid: 'q0.10–q0.90',
  inner: 'q0.25–q0.75',
  median: 'Median forecast',
};

/** Nominal model quantiles; labels must not imply calibrated outcome probabilities. */
export const PERSON_RIBBONS: RibbonNames = {
  outer: 'Outer range (q0.02–q0.98)',
  mid: 'Middle range (q0.10–q0.90)',
  inner: 'Inner range (q0.25–q0.75)',
  median: 'Median estimate',
};
