import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession } from '../src/simulation-session.ts';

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
});
