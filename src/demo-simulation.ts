import { generatePatientArrivals, type ArrivalInterval } from './patient-arrivals.ts';
import { createSimulation, type DoctorReinforcement, type PatientArrival } from './simulation.ts';
import type { ServiceParameters } from './simulation-protocol.ts';
import { syntheticWorkflow, withSyntheticCare } from './synthetic-workflow.ts';

export const demoBaselineHour = 8;
const demoSeed = 17;

function demoArrivalInterval(minute: number): ArrivalInterval {
  const minuteOfDay = (demoBaselineHour * 60 + minute) % (24 * 60);
  if (minuteOfDay >= 8 * 60 && minuteOfDay < 9 * 60 + 30) return [1, 8];
  if (minuteOfDay >= 9 * 60 + 30 && minuteOfDay < 18 * 60) return [5, 12];
  return [8, 15];
}

export function demoArrivals() {
  return generatePatientArrivals(demoSeed, demoArrivalInterval);
}

export function futureDemoArrivals(seed: number, after: NonNullable<Parameters<typeof generatePatientArrivals>[2]>) {
  return generatePatientArrivals(seed, demoArrivalInterval, after);
}

function* transferSlots(interval: number, extraMinute?: number) {
  for (let minute = interval; ; minute += interval) {
    if (extraMinute !== undefined && extraMinute > minute - interval && extraMinute <= minute) yield extraMinute;
    yield minute;
  }
}

export function createDemoEngine({ beds, doctors, transferInterval }: ServiceParameters,
  options: { extraTransferMinute?: number; doctorReinforcement?: DoctorReinforcement; arrivals?: Iterable<PatientArrival>; detailed?: boolean } = {}) {
  const arrivals = options.arrivals ?? demoArrivals();
  return createSimulation({
    beds, doctors,
    arrivals: options.detailed ? withSyntheticCare(arrivals) : arrivals,
    transferSlots: transferSlots(transferInterval, options.extraTransferMinute),
    doctorReinforcement: options.doctorReinforcement,
    workflow: options.detailed ? syntheticWorkflow(doctors) : undefined,
  });
}
