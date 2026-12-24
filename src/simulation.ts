export type Severity = 'critical' | 'urgent' | 'standard';
export type Outcome = 'admit' | 'discharge' | 'redirect';

export interface PatientArrival {
  id: string;
  minute: number;
  severity: Severity;
  consultationMinutes: number;
  outcome: Outcome;
  triageMinutes?: number;
  resultMinutes?: number;
}

export interface DoctorReinforcement { startMinute: number; endMinute: number }
export interface StaffShift { minute: number; doctors: number; nurses: number }
export interface EmergencyWorkflow {
  shifts: Iterable<StaffShift>;
  hospital: { capacity: number; initialReleaseMinutes: number[]; stayMinutes: number };
}

export interface SimulationConfig {
  beds: number;
  doctors: number;
  /** Patients ordered by arrival minute. Input order resolves simultaneous arrivals. */
  arrivals: Iterable<PatientArrival>;
  /** Ordered transfer minutes. Repeated minutes provide multiple slots at that time. */
  transferSlots: Iterable<number>;
  doctorReinforcement?: DoctorReinforcement;
  workflow?: EmergencyWorkflow;
}

export type SimulationEvent =
  | { type: 'arrival' | 'triage-start' | 'triage-end' | 'redirect'; minute: number; patientId: string }
  | { type: 'consultation-start' | 'results-wait' | 'results-ready' | 'results-review' | 'admission' | 'discharge' | 'transfer'; minute: number; patientId: string; bedId: number }
  | { type: 'occupancy-alert'; minute: number; threshold: 75 | 100; occupied: number; capacity: number };

export interface PatientPosition {
  id: string;
  severity: Severity;
  sinceMinute: number;
}

export interface BedPosition {
  id: number;
  occupant: (PatientPosition & { phase: 'consultation' | 'results' | 'review-wait' | 'boarding' }) | null;
}

export interface SimulationSnapshot {
  minute: number;
  waiting: Record<Severity, number>;
  beds: { available: number; inConsultation: number; boarding: number };
  positions: { waiting: PatientPosition[]; beds: BedPosition[] };
  doctorsAvailable: number;
  workflow?: {
    doctorsOnDuty: number;
    nursesOnDuty: number;
    nursesAvailable: number;
    nextShift?: StaffShift;
    awaitingTriage: PatientPosition[];
    inTriage: PatientPosition[];
    awaitingResults: number;
    awaitingReview: number;
    hospital: { capacity: number; available: number; nextReleaseMinute?: number };
  };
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
    if (arrival.triageMinutes !== undefined) assertIntegerAtLeast(arrival.triageMinutes, 1, 'Triage duration');
    if (arrival.resultMinutes !== undefined) assertIntegerAtLeast(arrival.resultMinutes, 1, 'Result delay');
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
  const { beds: bedCapacity, doctors: doctorCapacity, doctorReinforcement, workflow } = config;
  assertIntegerAtLeast(bedCapacity, 1, 'Bed capacity');
  assertIntegerAtLeast(doctorCapacity, 1, 'Doctor capacity');
  if (doctorReinforcement) {
    assertIntegerAtLeast(doctorReinforcement.startMinute, 1, 'Reinforcement start minute');
    assertIntegerAtLeast(doctorReinforcement.endMinute, doctorReinforcement.startMinute + 1, 'Reinforcement end minute');
  }

  const arrivals = arrivalsInOrder(config.arrivals);
  const slots = slotsInOrder(config.transferSlots);
  const shifts = workflow?.shifts[Symbol.iterator]();
  let nextShift = shifts?.next();
  if (nextShift?.done === false) assertIntegerAtLeast(nextShift.value.minute, 0, 'First shift minute');
  let staff = { doctors: doctorCapacity, nurses: 0 };
  const hospitalReleases = [...workflow?.hospital.initialReleaseMinutes ?? []].sort((a, b) => a - b);
  if (workflow) {
    const { capacity, stayMinutes } = workflow.hospital;
    assertIntegerAtLeast(capacity, hospitalReleases.length, 'Hospital capacity');
    assertIntegerAtLeast(stayMinutes, 1, 'Hospital stay duration');
    for (const release of hospitalReleases) assertIntegerAtLeast(release, 0, 'Hospital release minute');
  }
  let nextArrival = arrivals.next();
  let nextSlot = slots.next();
  type BedPatient = { bedId: number; patient: PatientArrival; sinceMinute: number };
  const waiting: Record<Severity, { patient: PatientArrival; sinceMinute: number }[]> = { critical: [], urgent: [], standard: [] };
  const triageQueue: PatientArrival[] = [];
  let triage: { patient: PatientArrival; sinceMinute: number; endMinute: number }[] = [];
  const boarding: BedPatient[] = [];
  let consultations: (BedPatient & { endMinute: number; withReinforcement: boolean; reviewing: boolean })[] = [];
  let results: (BedPatient & { endMinute: number })[] = [];
  const reviewQueue: BedPatient[] = [];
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
      if (workflow && patient.resultMinutes && !consultation.reviewing) {
        results.push({ bedId, patient, sinceMinute: minute, endMinute: minute + patient.resultMinutes });
        events.push({ type: 'results-wait', minute, patientId: patient.id, bedId });
      } else if (patient.outcome === 'admit') {
        boarding.push({ bedId, patient, sinceMinute: minute });
        events.push({ type: 'admission', minute, patientId: patient.id, bedId });
      } else {
        events.push({ type: 'discharge', minute, patientId: patient.id, bedId });
      }
    }
    consultations = stillInConsultation;
  }

  function applyTransfers(events: SimulationEvent[]) {
    while (!nextSlot.done && nextSlot.value === minute) {
      const placeAvailable = !workflow || hospitalReleases.length < workflow.hospital.capacity;
      const occupant = placeAvailable ? boarding.shift() : undefined;
      if (occupant) {
        if (workflow) hospitalReleases.push(minute + workflow.hospital.stayMinutes);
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
      if (workflow) triageQueue.push(patient);
      else afterTriage(patient, events);
      nextArrival = arrivals.next();
    }
  }

  function afterTriage(patient: PatientArrival, events: SimulationEvent[]) {
    if (patient.outcome === 'redirect') events.push({ type: 'redirect', minute, patientId: patient.id });
    else waiting[patient.severity].push({ patient, sinceMinute: minute });
  }

  function updateTriage(events: SimulationEvent[]) {
    triage = triage.filter(({ patient, endMinute }) => {
      if (endMinute !== minute) return true;
      events.push({ type: 'triage-end', minute, patientId: patient.id });
      afterTriage(patient, events);
      return false;
    });
    while (triage.length < staff.nurses && triageQueue.length) {
      const priority = triageQueue.findIndex(patient => patient.severity === 'critical');
      const [patient] = triageQueue.splice(Math.max(0, priority), 1);
      triage.push({ patient, sinceMinute: minute, endMinute: minute + (patient.triageMinutes ?? 3) });
      events.push({ type: 'triage-start', minute, patientId: patient.id });
    }
  }

  function availableDoctors() {
    const reinforcementBusy = consultations.some(consultation => consultation.withReinforcement);
    const regular = Math.max(0, staff.doctors - consultations.length + Number(reinforcementBusy));
    const reinforcement = !!doctorReinforcement && !reinforcementBusy
      && minute >= doctorReinforcement.startMinute && minute < doctorReinforcement.endMinute;
    return { regular, reinforcement };
  }

  function startConsultations(events: SimulationEvent[]) {
    const occupied = new Set([...consultations, ...boarding, ...results, ...reviewQueue].map(({ bedId }) => bedId));
    let { regular, reinforcement } = availableDoctors();
    function start(bedId: number, patient: PatientArrival, reviewing: boolean) {
      const endMinute = minute + (reviewing ? 5 : patient.consultationMinutes);
      assertIntegerAtLeast(endMinute, minute, 'Consultation end minute');
      const withReinforcement = regular === 0;
      if (withReinforcement) reinforcement = false;
      else regular -= 1;
      consultations.push({ bedId, patient, sinceMinute: minute, endMinute, withReinforcement, reviewing });
      events.push({ type: reviewing ? 'results-review' : 'consultation-start', minute, patientId: patient.id, bedId });
    }

    while ((regular > 0 || reinforcement) && reviewQueue.length) {
      const { bedId, patient } = reviewQueue.shift()!;
      start(bedId, patient, true);
    }
    for (const bedId of bedIds) {
      if (regular === 0 && !reinforcement) break;
      if (occupied.has(bedId)) continue;
      const severity = severities.find(level => waiting[level].length > 0);
      if (severity === undefined) break;
      start(bedId, waiting[severity].shift()!.patient, false);
    }
  }

  function checkOccupancy(events: SimulationEvent[]) {
    const occupied = consultations.length + boarding.length + results.length + reviewQueue.length;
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
      nextShift?.done === false ? nextShift.value.minute : Infinity,
    );
    if (doctorReinforcement && minute < doctorReinforcement.startMinute) next = Math.min(next, doctorReinforcement.startMinute);
    for (const consultation of consultations) {
      next = Math.min(next, consultation.endMinute);
    }
    for (const patient of triage) next = Math.min(next, patient.endMinute);
    for (const patient of results) next = Math.min(next, patient.endMinute);
    for (const release of hospitalReleases) next = Math.min(next, release);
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
    for (const { bedId, patient, sinceMinute } of results) {
      occupants.set(bedId, { id: patient.id, severity: patient.severity, sinceMinute, phase: 'results' });
    }
    for (const { bedId, patient, sinceMinute } of reviewQueue) {
      occupants.set(bedId, { id: patient.id, severity: patient.severity, sinceMinute, phase: 'review-wait' });
    }
    return {
      minute,
      waiting: {
        critical: waiting.critical.length,
        urgent: waiting.urgent.length,
        standard: waiting.standard.length,
      },
      beds: {
        available: bedCapacity - occupants.size,
        inConsultation: consultations.length,
        boarding: boarding.length,
      },
      positions: {
        waiting: severities.flatMap(severity => waiting[severity].map(({ patient, sinceMinute }) => ({ id: patient.id, severity, sinceMinute }))),
        beds: bedIds.map(id => ({ id, occupant: occupants.get(id) ?? null })),
      },
      doctorsAvailable: regular + Number(reinforcement),
      ...(workflow && { workflow: {
        doctorsOnDuty: staff.doctors, nursesOnDuty: staff.nurses, nursesAvailable: Math.max(0, staff.nurses - triage.length),
        nextShift: nextShift?.done === false ? nextShift.value : undefined,
        awaitingTriage: triageQueue.map(({ id, severity, minute: sinceMinute }) => ({ id, severity, sinceMinute })),
        inTriage: triage.map(({ patient, sinceMinute }) => ({ id: patient.id, severity: patient.severity, sinceMinute })),
        awaitingResults: results.length, awaitingReview: reviewQueue.length,
        hospital: { capacity: workflow.hospital.capacity, available: workflow.hospital.capacity - hospitalReleases.length,
          nextReleaseMinute: hospitalReleases.reduce<number | undefined>((first, value) => first === undefined ? value : Math.min(first, value), undefined) },
      } }),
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
        while (nextShift?.done === false && nextShift.value.minute === minute) {
          staff = nextShift.value;
          assertIntegerAtLeast(staff.doctors, 0, 'Doctors on duty');
          assertIntegerAtLeast(staff.nurses, 0, 'Nurses on duty');
          nextShift = shifts?.next();
          if (nextShift?.done === false) assertIntegerAtLeast(nextShift.value.minute, minute + 1, 'Shift minute');
        }
        for (let index = hospitalReleases.length - 1; index >= 0; index -= 1) {
          if (hospitalReleases[index] === minute) hospitalReleases.splice(index, 1);
        }
        endConsultations(events);
        results = results.filter(({ patient, bedId, endMinute }) => {
          if (endMinute !== minute) return true;
          reviewQueue.push({ patient, bedId, sinceMinute: minute });
          events.push({ type: 'results-ready', minute, patientId: patient.id, bedId });
          return false;
        });
        applyTransfers(events);
        applyArrivals(events);
        if (workflow) updateTriage(events);
        startConsultations(events);
        checkOccupancy(events);
      }
      moveClock(target);
      return { snapshot: snapshot(), events };
    },
  };
}
