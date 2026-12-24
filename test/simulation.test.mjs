import assert from 'node:assert/strict';
import test from 'node:test';
import { createSimulation } from '../src/simulation.ts';
import { generatePatientArrivals } from '../src/patient-arrivals.ts';

test('les futurs repartent après le dernier instant observé en respectant le délai écoulé', () => {
  const intervalAt = () => [2, 8];
  const after = { minute: 16, lastArrivalMinute: 10, lastRank: 4 };
  const firstArrivals = seed => {
    const arrivals = generatePatientArrivals(seed, intervalAt, after);
    return [arrivals.next().value, arrivals.next().value];
  };
  const first = firstArrivals(1);
  assert.deepEqual(first, firstArrivals(1));
  assert.notDeepEqual(first, firstArrivals(0x9e3779b9));
  assert.deepEqual(first.map(arrival => arrival.id), ['P5', 'P6']);
  assert.ok(first[0].minute >= 17 && first[0].minute <= 18);
  assert.ok(first[1].minute >= first[0].minute + 2 && first[1].minute <= first[0].minute + 8);
});

test('le médecin de renfort commence à son arrivée et termine sa consultation après son créneau', () => {
  const patient = (id, minute, consultationMinutes) => ({ id, minute, consultationMinutes, severity: 'standard', outcome: 'discharge' });
  const simulation = createSimulation({
    beds: 3, doctors: 1, transferSlots: [], doctorReinforcement: { startMinute: 2, endMinute: 4 },
    arrivals: [patient('A', 0, 5), patient('B', 1, 5), patient('C', 3, 5), patient('D', 6, 1)],
  });
  const events = simulation.advanceTo(11).events;
  assert.deepEqual(events.filter(event => event.type === 'consultation-start').map(event => [event.patientId, event.minute]), [
    ['A', 0], ['B', 2], ['C', 5], ['D', 10],
  ]);
  assert.equal(events.find(event => event.type === 'discharge' && event.patientId === 'B').minute, 7);
});

test('le cas de recette suit les priorités, le boarding et l’ordre des transferts', () => {
  const simulation = createSimulation({
    beds: 2,
    doctors: 1,
    transferSlots: [6, 8, 11],
    arrivals: [
      { id: 'A', minute: 0, severity: 'standard', consultationMinutes: 2, outcome: 'admit' },
      { id: 'B', minute: 1, severity: 'standard', consultationMinutes: 2, outcome: 'admit' },
      { id: 'C', minute: 2, severity: 'urgent', consultationMinutes: 3, outcome: 'admit' },
      { id: 'D', minute: 3, severity: 'urgent', consultationMinutes: 2, outcome: 'discharge' },
      { id: 'E', minute: 3, severity: 'urgent', consultationMinutes: 1, outcome: 'discharge' },
      { id: 'R', minute: 3, severity: 'standard', consultationMinutes: 1, outcome: 'redirect' },
    ],
  });

  const first = simulation.advanceTo(5);
  assert.deepEqual(first.snapshot.beds, { available: 0, inConsultation: 0, boarding: 2 });
  assert.equal(first.snapshot.doctorsAvailable, 1);
  assert.deepEqual(first.snapshot.waiting, { critical: 0, urgent: 2, standard: 1 });
  assert.deepEqual(first.snapshot.positions.beds, [
    { id: 1, occupant: { id: 'A', severity: 'standard', sinceMinute: 2, phase: 'boarding' } },
    { id: 2, occupant: { id: 'C', severity: 'urgent', sinceMinute: 5, phase: 'boarding' } },
  ]);
  assert.deepEqual(first.snapshot.positions.waiting.map(({ id }) => id), ['D', 'E', 'B']);

  const second = simulation.advanceTo(7);
  assert.equal(second.events.find(event => event.type === 'transfer').bedId, 1);
  assert.deepEqual(second.snapshot.positions.beds, [
    { id: 1, occupant: { id: 'D', severity: 'urgent', sinceMinute: 6, phase: 'consultation' } },
    { id: 2, occupant: { id: 'C', severity: 'urgent', sinceMinute: 5, phase: 'boarding' } },
  ]);
  assert.deepEqual(second.snapshot.metrics, {
    waitingMinutes: 13,
    boardingMinutes: 6,
    transfers: 1,
  });

  const final = simulation.advanceTo(11);
  const milestones = [...first.events, ...second.events, ...final.events]
    .filter(({ type }) => type !== 'arrival' && type !== 'occupancy-alert')
    .map(({ minute, type, patientId }) => [minute, type, patientId]);

  assert.deepEqual(milestones, [
    [0, 'consultation-start', 'A'],
    [2, 'admission', 'A'],
    [2, 'consultation-start', 'C'],
    [3, 'redirect', 'R'],
    [5, 'admission', 'C'],
    [6, 'transfer', 'A'],
    [6, 'consultation-start', 'D'],
    [8, 'discharge', 'D'],
    [8, 'transfer', 'C'],
    [8, 'consultation-start', 'E'],
    [9, 'discharge', 'E'],
    [9, 'consultation-start', 'B'],
    [11, 'admission', 'B'],
    [11, 'transfer', 'B'],
  ]);
  assert.deepEqual(final.snapshot.metrics, {
    waitingMinutes: 16,
    boardingMinutes: 7,
    transfers: 3,
  });
  assert.deepEqual(final.snapshot.beds, { available: 2, inConsultation: 0, boarding: 0 });
});

test('la graine reproduit les profils et les arrivées malgré un calendrier de transfert différent', () => {
  function firstPatients(seed) {
    const arrivals = generatePatientArrivals(seed);
    return Array.from({ length: 60 }, () => arrivals.next().value);
  }

  const patients = firstPatients(42);
  assert.deepEqual(firstPatients(42), patients);
  assert.notDeepEqual(firstPatients(43), patients);
  assert.equal(new Set(patients.map(({ id }) => id)).size, patients.length);
  assert.equal(new Set(patients.map(({ severity }) => severity)).size, 3);
  assert.ok(patients.every((patient, index) => index === 0 || patient.minute > patients[index - 1].minute));

  const durationRanges = { critical: [25, 45], urgent: [15, 30], standard: [8, 20] };
  for (const { severity, consultationMinutes, outcome } of patients) {
    const [min, max] = durationRanges[severity];
    assert.ok(consultationMinutes >= min && consultationMinutes <= max);
    if (severity === 'critical') assert.notEqual(outcome, 'redirect');
  }

  function run(transferSlots) {
    return createSimulation({ beds: 3, doctors: 2, arrivals: generatePatientArrivals(42), transferSlots })
      .advanceTo(120);
  }

  const reference = run([]);
  const variant = run([20, 40, 60, 80, 100, 120]);
  const arrivals = result => result.events.filter(({ type }) => type === 'arrival');
  assert.deepEqual(arrivals(variant), arrivals(reference));
  assert.ok(variant.snapshot.metrics.transfers > reference.snapshot.metrics.transfers);
});

test('les alertes de lits se réactivent indépendamment et privilégient le seuil de 100 %', () => {
  const schedule = [
    ['A', 0, 2], ['B', 0, 3], ['C', 0, 7], ['D', 1, 5], ['E', 2, 5], ['F', 4, 4],
    ['G', 8, 2], ['H', 8, 2], ['I', 8, 2], ['J', 9, 2],
    ['K', 14, 2], ['L', 14, 2], ['M', 14, 2], ['N', 14, 2],
  ];
  const simulation = createSimulation({
    beds: 4,
    doctors: 4,
    transferSlots: [],
    arrivals: schedule.map(([id, minute, consultationMinutes]) => ({
      id, minute, consultationMinutes, severity: 'standard', outcome: 'discharge',
    })),
  });

  const { events, snapshot } = simulation.advanceTo(14);
  const alerts = events.filter(({ type }) => type === 'occupancy-alert')
    .map(({ minute, threshold }) => [minute, threshold]);

  assert.deepEqual(alerts, [[0, 75], [1, 100], [4, 100], [8, 75], [9, 100], [14, 100]]);
  assert.deepEqual(snapshot.waiting, { critical: 0, urgent: 0, standard: 0 });
  assert.deepEqual(simulation.advanceTo(14).events, []);
});

test('la priorité critique ne coupe pas les consultations et deux créneaux libèrent deux lits', () => {
  const simulation = createSimulation({
    beds: 2,
    doctors: 2,
    transferSlots: [1, 5, 5],
    arrivals: [
      { id: 'A', minute: 0, severity: 'standard', consultationMinutes: 4, outcome: 'admit' },
      { id: 'B', minute: 0, severity: 'standard', consultationMinutes: 3, outcome: 'admit' },
      { id: 'C', minute: 1, severity: 'urgent', consultationMinutes: 3, outcome: 'discharge' },
      { id: 'D', minute: 2, severity: 'critical', consultationMinutes: 3, outcome: 'discharge' },
    ],
  });

  const before = simulation.advanceTo(2);
  assert.deepEqual(before.snapshot.beds, { available: 0, inConsultation: 2, boarding: 0 });
  assert.deepEqual(before.snapshot.waiting, { critical: 1, urgent: 1, standard: 0 });

  const after = simulation.advanceTo(5);
  assert.deepEqual(after.events.map(({ minute, type, patientId }) => [minute, type, patientId]), [
    [3, 'admission', 'B'],
    [4, 'admission', 'A'],
    [5, 'transfer', 'B'],
    [5, 'transfer', 'A'],
    [5, 'consultation-start', 'D'],
    [5, 'consultation-start', 'C'],
  ]);
});

test('le parcours détaillé enchaîne tri, résultats, relève et transfert vers une place libre', () => {
  const simulation = createSimulation({
    beds: 2,
    doctors: 1,
    arrivals: [
      { id: 'A', minute: 0, severity: 'urgent', outcome: 'admit', triageMinutes: 1, consultationMinutes: 1, resultMinutes: 3 },
      { id: 'B', minute: 1, severity: 'standard', outcome: 'discharge', triageMinutes: 4, consultationMinutes: 1 },
    ],
    transferSlots: [11, 12],
    workflow: {
      shifts: [{ minute: 0, doctors: 1, nurses: 1 }, { minute: 3, doctors: 0, nurses: 0 }, { minute: 6, doctors: 1, nurses: 1 }],
      hospital: { capacity: 1, initialReleaseMinutes: [12], stayMinutes: 10 },
    },
  });
  const start = simulation.advanceTo(0).snapshot;
  assert.equal(start.workflow.inTriage[0].id, 'A');
  assert.equal(start.beds.available, 2);
  assert.equal(start.workflow.nursesAvailable, 0);

  const awaitingResults = simulation.advanceTo(2).snapshot;
  assert.equal(awaitingResults.positions.beds[0].occupant.phase, 'results');
  assert.equal(awaitingResults.doctorsAvailable, 1);
  assert.equal(awaitingResults.beds.available, 1);

  const handover = simulation.advanceTo(3).snapshot;
  assert.equal(handover.workflow.nursesOnDuty, 0);
  assert.equal(handover.workflow.inTriage[0].id, 'B');

  const resultsReady = simulation.advanceTo(5).snapshot;
  assert.equal(resultsReady.positions.beds[0].occupant.phase, 'review-wait');
  assert.equal(resultsReady.positions.waiting[0].id, 'B');
  assert.equal(resultsReady.doctorsAvailable, 0);

  const reviewed = simulation.advanceTo(6);
  assert.ok(reviewed.events.some(event => event.type === 'results-review' && event.patientId === 'A'));
  assert.equal(reviewed.snapshot.positions.waiting[0].id, 'B');

  const noPlace = simulation.advanceTo(11);
  assert.equal(noPlace.snapshot.positions.beds[0].occupant.phase, 'boarding');
  assert.equal(noPlace.snapshot.workflow.hospital.available, 0);
  assert.equal(noPlace.snapshot.metrics.transfers, 0);

  const transferred = simulation.advanceTo(12);
  assert.ok(transferred.events.some(event => event.type === 'transfer' && event.patientId === 'A'));
  assert.equal(transferred.snapshot.beds.available, 2);
  assert.equal(transferred.snapshot.metrics.boardingMinutes, 1);
  assert.equal(transferred.snapshot.workflow.hospital.available, 0);
  assert.equal(simulation.advanceTo(22).snapshot.workflow.hospital.available, 1);
});
