import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession } from '../src/simulation-session.ts';

test('les paramètres du service pilotent le plan, les projections et le comparatif', () => {
  let realMs = 0;
  const session = createSession(() => realMs);
  const parameters = { beds: 3, doctors: 2, transferInterval: 20 };
  assert.equal(session.dispatch({ type: 'start', parameters: { ...parameters, beds: 0 } }), undefined);
  assert.equal(session.read().status, 'ready');

  const start = session.dispatch({ type: 'start', parameters });
  assert.deepEqual(start.capacity, { beds: 3, doctors: 2 });
  assert.equal(start.snapshot.positions.beds.length, 3);
  assert.equal(start.snapshot.doctorsAvailable + start.snapshot.beds.inConsultation, 2);
  assert.equal(start.nextTransferMinute, 20);
  assert.equal(session.dispatch({ type: 'start', parameters: { ...parameters, doctors: 8 } }), undefined);

  realMs = 36_000;
  const paused = session.dispatch({ type: 'pause' });
  const comparison = session.dispatch({ type: 'compare', run: paused.run, minute: 36, decision: 'variant', delay: 34 }).comparison;
  session.dispatch({ type: 'resume' });
  assert.equal(comparison.extraTransferMinute, 70);
  assert.equal(comparison.reference.saturatedMinutes, 11);
  assert.equal(comparison.variant.saturatedMinutes, 1);

  realMs = 40_000;
  assert.equal(session.dispatch({ type: 'pause' }).forecast.reaching[100], 50);
  session.dispatch({ type: 'resume' });
  realMs = 69_000;
  assert.equal(session.read().alerts[0].capacity, 3);
  session.dispatch({ type: 'stop' });
  assert.deepEqual(session.dispatch({ type: 'start' }).capacity, start.capacity);
  session.dispatch({ type: 'stop' });
  assert.equal(session.dispatch({ type: 'start', parameters: { ...parameters, beds: 12 } }).snapshot.positions.beds.length, 12);
});

test('les commandes préservent l’heure à la pause et appliquent la nouvelle vitesse à la reprise', () => {
  let realMs = 0;
  const session = createSession(() => realMs);
  assert.equal(session.read().status, 'ready');
  assert.equal(session.dispatch({ type: 'pause' }), undefined);
  assert.equal(session.dispatch({ type: 'start' }).status, 'running');

  realMs = 500;
  assert.equal(session.dispatch({ type: 'pause' }).elapsedSeconds, 30);
  realMs = 2_000;
  assert.equal(session.read().elapsedSeconds, 30);
  assert.equal(session.dispatch({ type: 'speed', speed: 120 }).elapsedSeconds, 30);
  assert.equal(session.dispatch({ type: 'resume' }).status, 'running');

  realMs = 2_500;
  assert.equal(session.dispatch({ type: 'stop' }).elapsedSeconds, 90);
  realMs = 3_000;
  assert.equal(session.read().elapsedSeconds, 90);
  const restarted = session.dispatch({ type: 'start' });
  assert.equal(restarted.elapsedSeconds, 0);
  assert.equal(restarted.speed, 120);
  assert.deepEqual(restarted.alerts, []);
  assert.ok(restarted.activity.every(event => event.minute === 0));
});

test('la démo produit les deux seuils avec leurs heures et conserve le journal à la reconnexion', () => {
  let realMs = 0;
  const session = createSession(() => realMs);
  session.dispatch({ type: 'speed', speed: 240 });
  session.dispatch({ type: 'start' });

  realMs = 5_750;
  assert.deepEqual(session.read().alerts, [
    { type: 'occupancy-alert', minute: 23, threshold: 75, occupied: 6, capacity: 8 },
  ]);

  realMs = 16_500;
  const state = session.read();
  assert.equal(state.snapshot.beds.available, 0);
  assert.deepEqual(state.alerts.map(({ minute, threshold }) => [minute, threshold]), [[66, 100], [43, 75], [23, 75]]);
  assert.deepEqual(session.read(), state);
  realMs = 17_500;
  assert.deepEqual(session.read().activity.find(event => event.type === 'transfer'), {
    type: 'transfer', minute: 70, patientId: 'P8', bedId: 1,
  });
});

test('la projection compte les futurs qui atteignent les seuils sans avancer le service', () => {
  let realMs = 0;
  const session = createSession(() => realMs);
  assert.equal(session.read().forecast, null);
  const start = session.dispatch({ type: 'start' });
  assert.equal(start.snapshot.minute, 0);
  assert.equal(start.snapshot.beds.available, 7);
  assert.deepEqual(start.forecast, { minute: 0, horizonMinutes: 30, count: 50, reaching: { 75: 17, 100: 0 } });
  assert.deepEqual(start.alerts, []);

  realMs = 4_000;
  assert.equal(session.read().forecast, start.forecast);
  realMs = 5_000;
  assert.equal(session.read().forecast.minute, 5);

  realMs = 36_000;
  const state = session.read();
  assert.equal(state.snapshot.minute, 36);
  assert.deepEqual(state.forecast, { minute: 36, horizonMinutes: 30, count: 50, reaching: { 75: 39, 100: 7 } });
  assert.ok(state.alerts.every(alert => alert.minute <= 36));
  realMs = 66_000;
  const saturated = session.read();
  assert.equal(saturated.forecast.reaching[100], 50);
  assert.equal(saturated.alerts[0].threshold, 100);
});

test('la file de la démo se résorbe après le pic du matin et reste résorbée en fin de soirée', () => {
  let realMs = 0;
  const session = createSession(() => realMs);
  session.dispatch({ type: 'start' });

  realMs = 66 * 1_000;
  assert.equal(session.read().snapshot.beds.available, 0);

  for (const minute of [893, 960]) {
    realMs = minute * 1_000;
    assert.deepEqual(session.read().snapshot.waiting, { critical: 0, urgent: 0, standard: 0 }, `minute ${minute}`);
  }
});

test('le test immédiat projette la même heure sans modifier le service', () => {
  let realMs = 0;
  const session = createSession(() => realMs);
  assert.equal(session.dispatch({ type: 'launch-variant' }), undefined);
  session.dispatch({ type: 'start' });
  realMs = 36_000;
  const before = session.read();
  const { comparison, ...live } = session.dispatch({ type: 'launch-variant' });
  assert.deepEqual({ ...live, comparison: null }, before);
  const { context, ...projection } = comparison;
  assert.match(context, /Personne n’attend de transfert/);
  assert.deepEqual(projection, {
    startMinute: 36, endMinute: 96, extraTransferMinute: 37, decision: undefined, focus: 'waitingMinutes',
    doctorReinforcement: { startMinute: 37, endMinute: 67 },
    reference: { waitingMinutes: 1, boardingMinutes: 143, transfers: 1, saturatedMinutes: 2 },
    variant: { waitingMinutes: 1, boardingMinutes: 143, transfers: 1, saturatedMinutes: 2 },
    reinforcement: { waitingMinutes: 0, boardingMinutes: 143, transfers: 1, saturatedMinutes: 1 },
    simulatedFutures: {
      count: 50, withoutSaturation: { reference: 28, variant: 28, reinforcement: 29 },
      effects: {
        variant: {
          waitingMinutes: { improved: 0, worsened: 0, medianGain: 0 },
          boardingMinutes: { improved: 0, worsened: 0, medianGain: 0 },
        },
        reinforcement: {
          waitingMinutes: { improved: 8, worsened: 0, medianGain: 0 },
          boardingMinutes: { improved: 0, worsened: 2, medianGain: 0 },
        },
      },
    },
  });
  assert.deepEqual(session.dispatch({ type: 'launch-variant' }).comparison.simulatedFutures, comparison.simulatedFutures);

  realMs = 96_000;
  const after = session.read();
  assert.equal(after.snapshot.minute, 96);
  for (const key of ['waitingMinutes', 'boardingMinutes', 'transfers']) {
    assert.equal(after.snapshot.metrics[key] - before.snapshot.metrics[key], comparison.reference[key]);
  }
  assert.deepEqual(after.comparison, comparison);
});

test('le renfort réduit la file lorsque les médecins sont mobilisés et que des lits restent libres', () => {
  let realMs = 0;
  const session = createSession(() => realMs);
  session.dispatch({ type: 'start', parameters: { beds: 8, doctors: 2, transferInterval: 35 } });
  realMs = 12_000;
  const { comparison } = session.dispatch({ type: 'launch-variant' });
  assert.equal(comparison.reference.waitingMinutes, 351);
  assert.deepEqual(comparison.variant, comparison.reference);
  assert.equal(comparison.reinforcement.waitingMinutes, 250);
  assert.deepEqual(comparison.simulatedFutures.withoutSaturation, { reference: 50, variant: 50, reinforcement: 50 });
});

test('la comparaison fonctionne en pause et repart à zéro au redémarrage', () => {
  let realMs = 0;
  const session = createSession(() => realMs);
  session.dispatch({ type: 'start' });
  realMs = 45_000;
  session.dispatch({ type: 'pause' });
  realMs = 90_000;
  const paused = session.dispatch({ type: 'launch-variant' });
  assert.equal(paused.comparison.startMinute, 45);
  assert.equal(paused.snapshot.minute, 45);
  session.dispatch({ type: 'stop' });
  assert.equal(session.dispatch({ type: 'launch-variant' }), undefined);
  const restarted = session.dispatch({ type: 'start' });
  assert.equal(restarted.elapsedSeconds, 0);
  assert.equal(restarted.comparison, null);
});

test('les choix portent sur la minute en pause et un créneau fixé avant le tirage', () => {
  const session = createSession(() => 0);
  const state = session.dispatch({ type: 'exercise', minute: 66 });
  const command = { type: 'compare', decision: 'variant', run: state.run, minute: 66, delay: 1 };
  for (const invalid of [{ minute: 65 }, { run: state.run - 1 }, { delay: 0 }, { delay: 60 }, { delay: 1.5 }]) {
    assert.equal(session.dispatch({ ...command, ...invalid }), undefined);
  }
  assert.equal(session.read().comparison, null);
  const first = session.dispatch(command).comparison;
  assert.equal(first.focus, 'boardingMinutes');
  assert.deepEqual(first.simulatedFutures.effects.variant.boardingMinutes, { improved: 50, worsened: 0, medianGain: 59 });
  const delayed = session.dispatch({ ...command, delay: 30 }).comparison;
  assert.equal(delayed.extraTransferMinute, 96);
  assert.deepEqual(delayed.reference, first.reference);
  assert.deepEqual(delayed.simulatedFutures.effects.reinforcement, first.simulatedFutures.effects.reinforcement);
  assert.notDeepEqual(delayed.simulatedFutures.effects.variant, first.simulatedFutures.effects.variant);
  assert.deepEqual(session.read().snapshot, state.snapshot);
  session.dispatch({ type: 'resume' });
  assert.equal(session.dispatch(command), undefined);
});
