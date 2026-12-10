import assert from 'node:assert/strict';
import test from 'node:test';
import { createAvatarVoice } from '../src/dashboard/avatar-voice.ts';

const user = { id: 2, role: 'user', text: 'Combien de lits sont occupés ?', scenario: 'reference', minute: 23 };
const warning = { id: 3, role: 'avatar', text: 'Seuil de 75 % atteint.', scenario: 'reference', minute: 23, alert: 75 };
const reply = { id: 4, role: 'avatar', text: 'Six lits sur huit sont occupés.', scenario: 'reference', minute: 23 };
const full = { id: 5, role: 'avatar', text: 'Saturation des lits.', scenario: 'reference', minute: 66, alert: 100 };

function createTestVoice() {
  const utterances = [];
  let state;
  const player = createAvatarVoice({
    play(text, events) {
      const utterance = { text, ...events, stopped: false };
      utterances.push(utterance);
      return () => { utterance.stopped = true; utterance.finish('interrompu'); };
    },
  }, next => { state = next; });
  const sync = (messages, conversationId = 'demo') => player.sync({ conversationId, messages, expression: 'observation', pending: false });
  return { player, utterances, sync, state: () => state };
}

test('la voix lit chaque nouvelle réponse ou alerte une seule fois et dans l’ordre du fil', () => {
  const { player, utterances, sync, state } = createTestVoice();
  sync([{ ...warning, id: 1 }]);
  player.enable();
  utterances[0].finish();
  sync([user, warning, reply, full]);
  sync([user, warning, reply, full]);
  assert.deepEqual(utterances.map(utterance => utterance.text), ['Voix activée.', warning.text]);

  utterances[1].start();
  assert.equal(state().expression, 'vigilance');
  utterances[1].finish();
  utterances[2].start();
  assert.equal(state().expression, 'parole');
  utterances[2].finish();
  utterances[3].start();
  assert.equal(state().expression, 'saturation');
  utterances[3].finish();
  assert.deepEqual(utterances.map(utterance => utterance.text), ['Voix activée.', warning.text, reply.text, full.text]);
});

test('couper le son arrête la lecture et ne rejoue pas les messages reçus pendant la coupure', () => {
  const { player, utterances, sync, state } = createTestVoice();
  sync([]);
  player.enable();
  utterances[0].finish();
  sync([warning, reply]);
  utterances[1].start();
  player.mute();
  assert.equal(utterances[1].stopped, true);
  assert.deepEqual(state(), { enabled: false, expression: null });
  sync([warning, reply, full]);
  player.enable();
  utterances[2].finish();
  assert.deepEqual(utterances.map(utterance => utterance.text), ['Voix activée.', warning.text, 'Voix activée.']);
});

test('un échec coupe la voix et une nouvelle session reprend sans lire son historique', () => {
  const { player, utterances, sync, state } = createTestVoice();
  sync([]);
  player.enable();
  utterances[0].finish('Voix indisponible.');
  assert.deepEqual(state(), { enabled: false, expression: null, error: 'Voix indisponible.' });
  player.enable();
  utterances[1].finish();
  sync([reply]);
  sync([{ ...warning, id: 1 }], 'nouvelle');
  assert.equal(utterances[2].stopped, true);
  sync([{ ...warning, id: 1 }, { ...full, id: 2 }], 'nouvelle');
  assert.deepEqual(utterances.map(utterance => utterance.text), ['Voix activée.', 'Voix activée.', reply.text, full.text]);
});
