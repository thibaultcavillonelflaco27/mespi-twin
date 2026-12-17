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
  sync([user, warning]);
  sync([user, warning, reply, full]);
  sync([user, warning, reply, full]);
  assert.deepEqual(utterances.map(utterance => utterance.text), [warning.text]);

  utterances[0].start();
  assert.equal(state().expression, 'vigilance');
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
  sync([warning, reply]);
  utterances[0].start();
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

test('la voix interrompt la prévision quand le seuil annoncé est atteint', () => {
  const { player, utterances, sync } = createTestVoice();
  const projection = { ...warning, id: 2, alert: undefined, text: '17 futurs sur 50 atteignent 75 % d’ici 08:30.',
    forecast: { untilMinute: 30, threshold: 75 } };
  sync([]);
  player.activate();
  sync([projection], 'demo', 'running', 20);
  utterances[0].start();
  sync([projection, warning], 'demo', 'running', 23, 75);
  assert.equal(utterances[0].stopped, true);
  assert.deepEqual(utterances.map(utterance => utterance.text), [projection.text, warning.text]);
});

for (const status of ['paused', 'stopped']) {
  test(`la transition ${status} coupe la voix et abandonne les annonces en attente`, () => {
    const { player, utterances, sync, state } = createTestVoice();
    sync([]);
    player.activate();
    sync([warning, reply]);
    utterances[0].start();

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
  sync([warning]);
  utterances[0].finish({ message: 'Voix indisponible.' });
  assert.deepEqual(state(), { enabled: false, expression: null, error: 'Voix indisponible.' });
  player.enable();
  sync([reply]);
  sync([{ ...warning, id: 1 }], 'nouvelle');
  assert.equal(utterances[1].stopped, true);
  sync([{ ...warning, id: 1 }, { ...full, id: 2 }], 'nouvelle');
  assert.deepEqual(utterances.map(utterance => utterance.text), [warning.text, reply.text, full.text]);
});

test('une alerte plus grave remplace les alertes en attente et les annonces périment', () => {
  let time = 0;
  const { player, utterances, sync } = createTestVoice(() => time);
  sync([]);
  player.activate();
  sync([{ ...reply, id: 1 }]);
  sync([warning, full, { ...warning, id: 6 }]);
  utterances[0].finish();
  assert.deepEqual(utterances.map(utterance => utterance.text), [reply.text, full.text]);
  sync([{ ...warning, id: 7 }, { ...reply, id: 8 }]);
  time = 11_000;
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
