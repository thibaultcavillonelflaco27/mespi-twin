import { createDemoEngine, demoArrivals, demoBaselineHour } from './demo-simulation.ts';
import { demoServiceParameters, replayDayMinutes } from './simulation-protocol.ts';
import type { PatientArrival, Severity, Simulation } from './simulation.ts';

type SaturationWindow = { startMinute: number; endMinute: number };
type Delay = { medianMinutes: number | null; consultations: number };
type DayMeasures = {
  occupancyByHour: number[];
  delays: Record<Severity, Delay>;
  transfers: number;
  saturation: SaturationWindow[];
};

export interface DayValidation {
  baselineHour: number;
  parameters: typeof demoServiceParameters;
  reference: DayMeasures;
  simulation: DayMeasures;
}

// Fixed synthetic benchmark, specified independently from the simulation output.
const referenceSaturation = [
  [111, 118], [132, 149], [172, 175], [224, 354], [378, 512], [545, 681],
  [712, 734], [755, 801], [832, 850], [944, 963], [1195, 1212], [1272, 1342], [1364, 1440],
].map(([startMinute, endMinute]) => ({ startMinute, endMinute }));
const referenceBedsOutsideSaturation = [4, 6, 6, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 6, 7, 6, 6, 7, 7, 7, 7, 7];

function referenceDay(): DayMeasures {
  const capacity = demoServiceParameters.beds;
  return {
    occupancyByHour: referenceBedsOutsideSaturation.map((beds, hour) => {
      const start = hour * 60;
      const fullMinutes = referenceSaturation.reduce((total, window) =>
        total + Math.max(0, Math.min(start + 60, window.endMinute) - Math.max(start, window.startMinute)), 0);
      return 100 * (fullMinutes * capacity + (60 - fullMinutes) * beds) / (60 * capacity);
    }),
    delays: {
      critical: { medianMinutes: 11, consultations: 15 },
      urgent: { medianMinutes: 9, consultations: 43 },
      standard: { medianMinutes: 96, consultations: 65 },
    },
    transfers: 34,
    saturation: referenceSaturation,
  };
}

function medianDelay(values: number[]): Delay {
  values.sort((left, right) => left - right);
  const count = values.length;
  const middle = Math.floor(count / 2);
  return { consultations: count, medianMinutes: count ? (values[middle] + values[Math.floor((count - 1) / 2)]) / 2 : null };
}

export function measureDay(engine: Simulation, arrivals: PatientArrival[], endMinute: number): DayMeasures {
  const byPatient = new Map(arrivals.map(patient => [patient.id, patient]));
  const waiting: Record<Severity, number[]> = { critical: [], urgent: [], standard: [] };
  const occupancyByHour: number[] = [];
  const saturation: SaturationWindow[] = [];
  let startOfSaturation: number | undefined;
  let occupiedBedMinutes = 0;
  let transfers = 0;
  for (let minute = 0; minute < endMinute; minute += 1) {
    const { snapshot, events } = engine.advanceTo(minute);
    const capacity = snapshot.positions.beds.length;
    occupiedBedMinutes += capacity - snapshot.beds.available;
    const minutesInHour = minute % 60 + 1;
    if (minutesInHour === 60 || minute === endMinute - 1) {
      occupancyByHour.push(100 * occupiedBedMinutes / (capacity * minutesInHour));
      occupiedBedMinutes = 0;
    }
    if (snapshot.beds.available === 0) {
      startOfSaturation ??= minute;
    } else if (startOfSaturation !== undefined) {
      saturation.push({ startMinute: startOfSaturation, endMinute: minute });
      startOfSaturation = undefined;
    }

    transfers = snapshot.metrics.transfers;
    for (const event of events) {
      if (event.type !== 'consultation-start') continue;
      const patient = byPatient.get(event.patientId);
      if (patient) waiting[patient.severity].push(event.minute - patient.minute);
    }
  }
  if (startOfSaturation !== undefined) saturation.push({ startMinute: startOfSaturation, endMinute });
  return {
    occupancyByHour, transfers, saturation,
    delays: { critical: medianDelay(waiting.critical), urgent: medianDelay(waiting.urgent), standard: medianDelay(waiting.standard) },
  };
}

export function validateSyntheticDay(): DayValidation {
  const arrivals = [];
  for (const arrival of demoArrivals()) {
    if (arrival.minute >= replayDayMinutes) break;
    arrivals.push(arrival);
  }
  const engine = createDemoEngine(demoServiceParameters, { detailed: true, arrivals });
  return {
    baselineHour: demoBaselineHour, parameters: demoServiceParameters,
    reference: referenceDay(), simulation: measureDay(engine, arrivals, replayDayMinutes),
  };
}
