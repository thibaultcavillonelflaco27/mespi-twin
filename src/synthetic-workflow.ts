import type { EmergencyWorkflow, PatientArrival, StaffShift } from './simulation.ts';

function* shifts(doctors: number): Generator<StaffShift> {
  for (let day = 0; ; day += 1440) {
    yield { minute: day, doctors, nurses: 2 };
    yield { minute: day + 360, doctors: Math.max(1, doctors - 1), nurses: 2 };
    yield { minute: day + 840, doctors: Math.max(1, Math.ceil(doctors / 2)), nurses: 1 };
  }
}

export function syntheticWorkflow(doctors: number): EmergencyWorkflow {
  return {
    shifts: shifts(doctors),
    hospital: { capacity: 4, initialReleaseMinutes: [45, 105, 185], stayMinutes: 150 },
  };
}

export function* withSyntheticCare(arrivals: Iterable<PatientArrival>): Generator<PatientArrival> {
  for (const patient of arrivals) {
    // Keep care durations tied to the synthetic patient across replays and future draws.
    const rank = Number(patient.id.slice(1));
    const needsResults = patient.outcome !== 'redirect' && (patient.severity === 'critical' || rank % 3 === 1);
    yield {
      ...patient,
      triageMinutes: 3 + rank % 4,
      resultMinutes: needsResults ? 15 + rank % 4 * 5 : undefined,
    };
  }
}
