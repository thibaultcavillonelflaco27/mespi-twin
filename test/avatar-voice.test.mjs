import assert from 'node:assert/strict';
import test from 'node:test';
import { createAvatarVoice } from '../src/dashboard/avatar-voice.ts';

const user = { id: 2, role: 'user', text: 'Combien de lits sont occupés ?', run: 1, minute: 23 };
const warning = { id: 3, role: 'avatar', text: 'Seuil de 75 % atteint.', run: 1, minute: 23, alert: 75 };
const reply = { id: 4, role: 'avatar', text: 'Six lits sur huit sont occupés.', run: 1, minute: 23 };
const full = { id: 5, role: 'avatar', text: 'Saturation des lits.', run: 1, minute: 66, alert: 100 };

function createTestVoice(now = () => 0) {
  const utterances = [];
  let state;
  const player = createAvatarVoice({
    play({ text }, events) {
      const utterance = { text, ...events, stopped: false };
      utterances.push(utterance);
      return () => { utterance.stopped = true; utterance.finish({ message: 'interrompu' }); };
    },
  }, next => { state = next; }, now);
  const sync = (messages, conversationId = 'demo', status = 'running', minute = 0, occupancy = 0) => player.sync(
    { conversationId, messages, expression: 'observation', pending: false }, status, { minute, run: 1, occupancy },
  );
  return { player, utterances, sync, state: () => state };
}

test('la voix s’active par défaut en silence et lit les nouveaux messages une seule fois', () => {
  const { player, utterances, sync, state } = createTestVoice();
  sync([{ ...warning, id: 1 }]);
  player.activate();
  assert.deepEqual(utterances, []);
  sync([user, warning], 'demo', 'running', 23, 75);
  assert.deepEqual(utterances.map(utterance => utterance.text), [warning.text]);
  utterances[0].start();
  assert.equal(state().expression, 'vigilance');
  sync([user, warning, reply, full], 'demo', 'running', 66, 100);
  sync([user, warning, reply, full], 'demo', 'running', 66, 100);
  utterances[0].finish();
  utterances[1].start();
  assert.equal(state().expression, 'parole');
  utterances[1].finish();
  utterances[2].start();
  assert.equal(state().expression, 'saturation');
  utterances[2].finish();
  assert.deepEqual(utterances.map(utterance => utterance.text), [warning.text, reply.text, full.text]);
});

test('couper le son arrête la lecture et ne rejoue pas les messages reçus pendant la coupure', () => {
  const { player, utterances, sync, state } = createTestVoice();
  sync([]);
  player.activate();
  sync([warning], 'demo', 'running', 23, 75);
  utterances[0].start();
  sync([warning, reply], 'demo', 'running', 23, 75);
  player.mute();
  assert.equal(utterances[0].stopped, true);
  assert.deepEqual(state(), { enabled: false, expression: null });
  sync([warning, reply, full]);
  player.enable();
  assert.deepEqual(utterances.map(utterance => utterance.text), [warning.text]);
  const next = { ...reply, id: 6 };
  sync([warning, reply, full, next]);
  assert.deepEqual(utterances.map(utterance => utterance.text), [warning.text, next.text]);
});

test('la voix saute les messages réservés au chat écrit', () => {
  const { player, utterances, sync } = createTestVoice();
  sync([]);
  player.activate();
  sync([{ ...reply, id: 1, textOnly: true, text: 'Peux-tu préciser ?' }, reply]);
  assert.deepEqual(utterances.map(utterance => utterance.text), [reply.text]);
});

test('des demandes rapprochées laissent finir la phrase et privilégient la dernière réponse', () => {
  const { player, utterances, sync } = createTestVoice();
  const second = { ...reply, id: 8, text: 'Deux médecins sont disponibles.' };
  const third = { ...reply, id: 10, text: 'Trois patients attendent.', spokenText: 'À 09:06. Trois patients attendent.' };
  sync([]);
  player.activate();
  sync([reply], 'demo', 'running', 23);
  utterances[0].start();
  sync([full, { ...user, id: 7 }, second, { ...user, id: 9 }, third], 'demo', 'running', 66, 100);
  assert.equal(utterances[0].stopped, false);
  utterances[0].finish();
  assert.deepEqual(utterances.map(utterance => utterance.text), [reply.text, third.spokenText]);
  utterances[1].start();
  sync([], 'demo', 'running', 73, 100);
  utterances[1].finish();
  assert.equal(utterances.length, 2);
});

test('une réponse prend la place d’une alerte dont le chargement est en cours', () => {
  const { player, utterances, sync, state } = createTestVoice();
  sync([]);
  player.activate();
  sync([warning], 'demo', 'running', 23, 75);
  assert.equal(state(), undefined);
  sync([warning, reply], 'demo', 'running', 23, 75);
  assert.equal(utterances[0].stopped, true);
  utterances[1].start();
  assert.equal(state().expression, 'parole');
  assert.deepEqual(utterances.map(utterance => utterance.text), [warning.text, reply.text]);
});

test('en accéléré une alerte ne démarre plus après la fin de la saturation', () => {
  const { player, utterances, sync } = createTestVoice();
  sync([]);
  player.activate();
  sync([reply], 'demo', 'running', 23);
  utterances[0].start();
  sync([full], 'demo', 'running', 66, 100);
  sync([full], 'demo', 'running', 86, 50);
  utterances[0].finish();
  assert.deepEqual(utterances.map(utterance => utterance.text), [reply.text]);
});

test('la voix finit la prévision commencée avant de lire le franchissement constaté', () => {
  const { player, utterances, sync } = createTestVoice();
  const projection = { ...warning, id: 2, alert: undefined, text: '17 futurs sur 50 atteignent 75 % d’ici 08:30.',
    forecast: { untilMinute: 30, threshold: 75 } };
  sync([]);
  player.activate();
  sync([projection], 'demo', 'running', 20);
  utterances[0].start();
  sync([projection, warning], 'demo', 'running', 23, 75);
  assert.equal(utterances[0].stopped, false);
  assert.equal(utterances.length, 1);
  utterances[0].finish();
  assert.deepEqual(utterances.map(utterance => utterance.text), [projection.text, warning.text]);
});

for (const status of ['paused', 'stopped']) {
  test(`la transition ${status} coupe la voix et abandonne les annonces en attente`, () => {
    const { player, utterances, sync, state } = createTestVoice();
    sync([]);
    player.activate();
    sync([warning], 'demo', 'running', 23, 75);
    utterances[0].start();
    sync([warning, reply], 'demo', 'running', 23, 75);

    sync([warning, reply, full], 'demo', status);
    assert.equal(utterances[0].stopped, true);
    assert.deepEqual(state(), { enabled: true, expression: null });
    sync([warning, reply, full], 'demo', status);
    assert.equal(utterances.length, 1);

    const newReply = { ...reply, id: 6 };
    sync([warning, reply, full, newReply], 'demo', status);
    assert.deepEqual(utterances.map(utterance => utterance.text), [warning.text, newReply.text]);
  });
}

test('un échec coupe la voix et une nouvelle session reprend sans lire son historique', () => {
  const { player, utterances, sync, state } = createTestVoice();
  sync([]);
  player.activate();
  sync([warning], 'demo', 'running', 23, 75);
  utterances[0].finish({ message: 'Voix indisponible.' });
  assert.deepEqual(state(), { enabled: false, expression: null, error: 'Voix indisponible.' });
  player.enable();
  sync([reply]);
  sync([{ ...warning, id: 1 }], 'nouvelle');
  assert.equal(utterances[1].stopped, true);
  sync([{ ...warning, id: 1 }, { ...full, id: 2 }], 'nouvelle', 'running', 66, 100);
  assert.deepEqual(utterances.map(utterance => utterance.text), [warning.text, reply.text, full.text]);
});

test('une alerte plus grave remplace les alertes en attente et les annonces périment', () => {
  let time = 0;
  const { player, utterances, sync } = createTestVoice(() => time);
  sync([]);
  player.activate();
  sync([{ ...reply, id: 1 }]);
  utterances[0].start();
  sync([{ ...warning, minute: 65 }, full, { ...warning, id: 6, minute: 66 }], 'demo', 'running', 66, 100);
  utterances[0].finish();
  assert.deepEqual(utterances.map(utterance => utterance.text), [reply.text, full.text]);
  utterances[1].start();
  sync([{ ...warning, id: 7, minute: 67 }, { ...reply, id: 8 }], 'demo', 'running', 67, 75);
  time = 9_000;
  utterances[1].finish();
  assert.deepEqual(utterances.map(utterance => utterance.text), [reply.text, full.text, reply.text]);
});

test('la lecture attend un geste et reprend après un blocage du navigateur', () => {
  const { player, utterances, sync, state } = createTestVoice();
  sync([]);
  sync([reply]);
  assert.equal(utterances.length, 0);
  player.activate();
  utterances[0].finish({ message: 'Un clic est nécessaire.', waitForGesture: true });
  assert.equal(state().enabled, true);
  assert.equal(state().error, 'Un clic est nécessaire.');
  player.activate();
  assert.equal(state().error, undefined);
  assert.deepEqual(utterances.map(utterance => utterance.text), [reply.text, reply.text]);
});
