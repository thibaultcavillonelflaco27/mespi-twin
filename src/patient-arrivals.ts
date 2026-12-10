import type { Outcome, PatientArrival, Severity } from './simulation.ts';

const patientProfiles = {
  critical: { duration: [25, 45], admissionRate: 0.65, redirectionRate: 0 },
  urgent: { duration: [15, 30], admissionRate: 0.35, redirectionRate: 0.1 },
  standard: { duration: [8, 20], admissionRate: 0.1, redirectionRate: 0.25 },
} as const;

export type ArrivalInterval = readonly [minimumMinutes: number, maximumMinutes: number];

/** Generate synthetic arrivals on demand. A fresh generator with the same seed replays them. */
export function* generatePatientArrivals(
  seed: number,
  intervalAt: (minute: number) => ArrivalInterval = () => [1, 8],
): Generator<PatientArrival, void, void> {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
    throw new RangeError('The seed must be an unsigned 32-bit integer.');
  }

  let state = seed;
  function random() {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  }

  let minute = 0;
  for (let rank = 1; Number.isSafeInteger(minute); rank += 1) {
    const severityDraw = random();
    const severity: Severity = severityDraw < 0.1 ? 'critical' : severityDraw < 0.45 ? 'urgent' : 'standard';
    const profile = patientProfiles[severity];
    const [min, max] = profile.duration;
    const consultationMinutes = min + Math.floor(random() * (max - min + 1));
    const outcomeDraw = random();
    let outcome: Outcome = 'discharge';
    if (outcomeDraw < profile.redirectionRate) {
      outcome = 'redirect';
    } else if (outcomeDraw < profile.redirectionRate + profile.admissionRate) {
      outcome = 'admit';
    }

    yield { id: `P${rank}`, minute, severity, consultationMinutes, outcome };
    const [minimum, maximum] = intervalAt(minute);
    if (!Number.isSafeInteger(minimum) || !Number.isSafeInteger(maximum) || minimum < 1 || maximum < minimum) {
      throw new RangeError('The arrival interval must have positive, ordered integer bounds.');
    }
    minute += minimum + Math.floor(random() * (maximum - minimum + 1));
  }
}
