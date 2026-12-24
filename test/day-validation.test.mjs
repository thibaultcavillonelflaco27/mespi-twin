import assert from 'node:assert/strict';
import test from 'node:test';
import { measureDay, validateSyntheticDay } from '../src/day-validation.ts';
import { createSimulation } from '../src/simulation.ts';

test('mesure l’occupation, le délai médian et la saturation sur une fenêtre connue', () => {
  const arrivals = [
    { id: 'A', minute: 0, severity: 'critical', consultationMinutes: 2, outcome: 'admit' },
    { id: 'B', minute: 0, severity: 'standard', consultationMinutes: 1, outcome: 'discharge' },
    { id: 'C', minute: 4, severity: 'standard', consultationMinutes: 3, outcome: 'discharge' },
    { id: 'D', minute: 5, severity: 'urgent', consultationMinutes: 3, outcome: 'discharge' },
  ];
  const engine = createSimulation({ beds: 2, doctors: 1, arrivals, transferSlots: [4, 5] });
  const result = measureDay(engine, arrivals, 5);
  assert.deepEqual(result, {
    occupancyByHour: [60],
    delays: {
      critical: { medianMinutes: 0, consultations: 1 },
      urgent: { medianMinutes: null, consultations: 0 },
      standard: { medianMinutes: 1, consultations: 2 },
    },
    transfers: 1,
    saturation: [{ startMinute: 2, endMinute: 3 }],
  });
});

test('la référence fixe et la simulation couvrent la même journée de 24 heures', () => {
  const report = validateSyntheticDay();
  assert.deepEqual(validateSyntheticDay(), report);
  assert.equal(report.baselineHour, 8);
  assert.equal(report.simulation.occupancyByHour.length, 24);
  assert.equal(report.reference.occupancyByHour.length, 24);
  assert.equal(report.simulation.saturation.at(-1).endMinute, 1440);
  assert.equal(report.simulation.transfers, 32);
  assert.equal(report.reference.transfers, 34);
});
