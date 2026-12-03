export type GuidanceState = 'demo' | 'unavailable' | 'recorded-low' | 'recorded-high' | 'recorded-very-high' | 'predicted-low' | 'predicted-high' | 'general';

interface GuidanceInput {
  glucose: number | null;
  timestamp: string | null;
  stale: boolean;
  synthetic: boolean;
  source: string | null;
  forecastFresh: boolean;
  risks: readonly ('hypo' | 'hyper')[];
}

/** Select educational context, never a diagnosis or treatment recommendation.
 * A server's forecast freshness window is not sufficient for self-care guidance:
 * use at most 15 minutes of real wall-clock age, independently of replay clocks.
 */
export function guidanceState(input: GuidanceInput, now: number): GuidanceState {
  if (input.synthetic) return 'demo';
  const age = input.timestamp ? now - Date.parse(input.timestamp) : NaN;
  if (input.stale || input.glucose === null || !Number.isFinite(input.glucose) || input.glucose <= 0
    || !Number.isFinite(age) || age < 0 || age > 15 * 60_000
    || !input.source || input.source === 'unknown') return 'unavailable';
  if (input.glucose < 70) return 'recorded-low';
  if (input.glucose >= 250) return 'recorded-very-high';
  if (input.glucose > 180) return 'recorded-high';
  if (input.forecastFresh && input.risks.includes('hypo')) return 'predicted-low';
  if (input.forecastFresh && input.risks.includes('hyper')) return 'predicted-high';
  return 'general';
}
