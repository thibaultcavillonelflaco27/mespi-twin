export type Severity = 'critical' | 'urgent' | 'standard';
export type Outcome = 'admit' | 'discharge' | 'redirect';

export interface PatientArrival {
  id: string;
  minute: number;
  severity: Severity;
  consultationMinutes: number;
  outcome: Outcome;
}

export interface DoctorReinforcement { startMinute: number; endMinute: number }

export interface SimulationConfig {
  beds: number;
  doctors: number;
  /** Patients ordered by arrival minute. Input order resolves simultaneous arrivals. */
  arrivals: Iterable<PatientArrival>;
  /** Ordered transfer minutes. Repeated minutes provide multiple slots at that time. */
  transferSlots: Iterable<number>;
  doctorReinforcement?: DoctorReinforcement;
}

export type SimulationEvent =
  | { type: 'arrival' | 'redirect'; minute: number; patientId: string }
  | { type: 'consultation-start' | 'admission' | 'discharge' | 'transfer'; minute: number; patientId: string; bedId: number }
  | { type: 'occupancy-alert'; minute: number; threshold: 75 | 100; occupied: number; capacity: number };

export interface PatientPosition {
  id: string;
  severity: Severity;
  sinceMinute: number;
}

export interface BedPosition {
  id: number;
  occupant: (PatientPosition & { phase: 'consultation' | 'boarding' }) | null;
}

export interface SimulationSnapshot {
  minute: number;
  waiting: Record<Severity, number>;
  beds: { available: number; inConsultation: number; boarding: number };
  positions: { waiting: PatientPosition[]; beds: BedPosition[] };
  doctorsAvailable: number;
  metrics: { waitingMinutes: number; boardingMinutes: number; transfers: number };
}

export interface Simulation {
  getSnapshot(): SimulationSnapshot;
  /** Advance the clock, processing events up to and including the target minute. */
  advanceTo(minute: number): { snapshot: SimulationSnapshot; events: SimulationEvent[] };
}

const severities: readonly Severity[] = ['critical', 'urgent', 'standard'];

function assertIntegerAtLeast(value: number, minimum: number, label: string) {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new RangeError(`${label} must be a safe integer ≥ ${minimum}.`);
  }
}

function* arrivalsInOrder(arrivals: Iterable<PatientArrival>) {
  let previousMinute = 0;
  for (const arrival of arrivals) {
    assertIntegerAtLeast(arrival.minute, previousMinute, 'Arrival minute');
    assertIntegerAtLeast(arrival.consultationMinutes, 1, 'Consultation duration');
    if (arrival.severity === 'critical' && arrival.outcome === 'redirect') {
      throw new RangeError('Critical patients cannot be redirected.');
    }
    previousMinute = arrival.minute;
    yield { ...arrival };
  }
}

function* slotsInOrder(slots: Iterable<number>) {
  let previousMinute = 0;
  for (const minute of slots) {
    assertIntegerAtLeast(minute, previousMinute, 'Transfer slot minute');
    previousMinute = minute;
    yield minute;
  }
}

export function createSimulation(config: SimulationConfig): Simulation {
  const { beds: bedCapacity, doctors: doctorCapacity, doctorReinforcement } = config;
  assertIntegerAtLeast(bedCapacity, 1, 'Bed capacity');
  assertIntegerAtLeast(doctorCapacity, 1, 'Doctor capacity');
  if (doctorReinforcement) {
    assertIntegerAtLeast(doctorReinforcement.startMinute, 1, 'Reinforcement start minute');
    assertIntegerAtLeast(doctorReinforcement.endMinute, doctorReinforcement.startMinute + 1, 'Reinforcement end minute');
  }

  const arrivals = arrivalsInOrder(config.arrivals);
  const slots = slotsInOrder(config.transferSlots);
  let nextArrival = arrivals.next();
  let nextSlot = slots.next();
  const waiting: Record<Severity, PatientArrival[]> = { critical: [], urgent: [], standard: [] };
  const boarding: { bedId: number; patient: PatientArrival; sinceMinute: number }[] = [];
  let consultations: { bedId: number; patient: PatientArrival; sinceMinute: number; endMinute: number; withReinforcement: boolean }[] = [];
  const bedIds = Array.from({ length: bedCapacity }, (_, index) => index + 1);
  let minute = 0;
  let previousOccupancy = 0;
  const metrics = { waitingMinutes: 0, boardingMinutes: 0, transfers: 0 };

  function moveClock(target: number) {
    const elapsed = target - minute;
    const waitingCount = waiting.critical.length + waiting.urgent.length + waiting.standard.length;
    metrics.waitingMinutes += elapsed * waitingCount;
    metrics.boardingMinutes += elapsed * boarding.length;
    minute = target;
  }

  function endConsultations(events: SimulationEvent[]) {
    const stillInConsultation: typeof consultations = [];
    for (const consultation of consultations) {
      if (consultation.endMinute !== minute) {
        stillInConsultation.push(consultation);
        continue;
      }
      const { bedId, patient } = consultation;
      const { id, outcome } = patient;
      if (outcome === 'admit') {
        boarding.push({ bedId, patient, sinceMinute: minute });
        events.push({ type: 'admission', minute, patientId: id, bedId });
      } else {
        events.push({ type: 'discharge', minute, patientId: id, bedId });
      }
    }
    consultations = stillInConsultation;
  }

  function applyTransfers(events: SimulationEvent[]) {
    while (!nextSlot.done && nextSlot.value === minute) {
      const occupant = boarding.shift();
      if (occupant) {
        metrics.transfers += 1;
        events.push({ type: 'transfer', minute, patientId: occupant.patient.id, bedId: occupant.bedId });
      }
      nextSlot = slots.next();
    }
  }

  function applyArrivals(events: SimulationEvent[]) {
    while (!nextArrival.done && nextArrival.value.minute === minute) {
      const patient = nextArrival.value;
      events.push({ type: 'arrival', minute, patientId: patient.id });
      if (patient.outcome === 'redirect') {
        events.push({ type: 'redirect', minute, patientId: patient.id });
      } else {
        waiting[patient.severity].push(patient);
      }
      nextArrival = arrivals.next();
    }
  }

  function availableDoctors() {
    const reinforcementBusy = consultations.some(consultation => consultation.withReinforcement);
    const regular = doctorCapacity - consultations.length + Number(reinforcementBusy);
    const reinforcement = !!doctorReinforcement && !reinforcementBusy
      && minute >= doctorReinforcement.startMinute && minute < doctorReinforcement.endMinute;
    return { regular, reinforcement };
  }

  function startConsultations(events: SimulationEvent[]) {
    const occupied = new Set([...consultations, ...boarding].map(({ bedId }) => bedId));
    let { regular, reinforcement } = availableDoctors();
    for (const bedId of bedIds) {
      if (regular === 0 && !reinforcement) break;
      if (occupied.has(bedId)) continue;
      const severity = severities.find(level => waiting[level].length > 0);
      if (severity === undefined) break;
      const patient = waiting[severity].shift()!;
      const endMinute = minute + patient.consultationMinutes;
      assertIntegerAtLeast(endMinute, minute, 'Consultation end minute');
      const withReinforcement = regular === 0;
      if (withReinforcement) reinforcement = false;
      else regular -= 1;
      consultations.push({ bedId, patient, sinceMinute: minute, endMinute, withReinforcement });
      events.push({ type: 'consultation-start', minute, patientId: patient.id, bedId });
    }
  }

  function checkOccupancy(events: SimulationEvent[]) {
    const occupied = consultations.length + boarding.length;
    const warningBeds = Math.ceil(bedCapacity * 0.75);
    if (previousOccupancy < bedCapacity && occupied === bedCapacity) {
      events.push({ type: 'occupancy-alert', minute, threshold: 100, occupied, capacity: bedCapacity });
    } else if (previousOccupancy < warningBeds && occupied >= warningBeds) {
      events.push({ type: 'occupancy-alert', minute, threshold: 75, occupied, capacity: bedCapacity });
    }
    previousOccupancy = occupied;
  }

  function nextEventMinute() {
    let next = Math.min(
      nextArrival.done ? Infinity : nextArrival.value.minute,
      nextSlot.done ? Infinity : nextSlot.value,
    );
    if (doctorReinforcement && minute < doctorReinforcement.startMinute) next = Math.min(next, doctorReinforcement.startMinute);
    for (const consultation of consultations) {
      next = Math.min(next, consultation.endMinute);
    }
    return next;
  }

  function snapshot(): SimulationSnapshot {
    const { regular, reinforcement } = availableDoctors();
    const occupants = new Map<number, BedPosition['occupant']>();
    for (const { bedId, patient, sinceMinute } of consultations) {
      occupants.set(bedId, { id: patient.id, severity: patient.severity, sinceMinute, phase: 'consultation' });
    }
    for (const { bedId, patient, sinceMinute } of boarding) {
      occupants.set(bedId, { id: patient.id, severity: patient.severity, sinceMinute, phase: 'boarding' });
    }
    return {
      minute,
      waiting: {
        critical: waiting.critical.length,
        urgent: waiting.urgent.length,
        standard: waiting.standard.length,
      },
      beds: {
        available: bedCapacity - consultations.length - boarding.length,
        inConsultation: consultations.length,
        boarding: boarding.length,
      },
      positions: {
        waiting: severities.flatMap(severity => waiting[severity].map(({ id, minute: sinceMinute }) => ({ id, severity, sinceMinute }))),
        beds: bedIds.map(id => ({ id, occupant: occupants.get(id) ?? null })),
      },
      doctorsAvailable: regular + Number(reinforcement),
      metrics: { ...metrics },
    };
  }

  return {
    getSnapshot: snapshot,
    advanceTo(target) {
      assertIntegerAtLeast(target, minute, 'Target minute');
      const events: SimulationEvent[] = [];
      for (let next = nextEventMinute(); next <= target; next = nextEventMinute()) {
        moveClock(next);
        endConsultations(events);
        applyTransfers(events);
        applyArrivals(events);
        startConsultations(events);
        checkOccupancy(events);
      }
      moveClock(target);
      return { snapshot: snapshot(), events };
    },
  };
}
