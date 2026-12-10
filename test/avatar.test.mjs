import assert from 'node:assert/strict';
import test from 'node:test';
import { createAvatar } from '../src/avatar.ts';
import { createSession } from '../src/simulation-session.ts';

test('la mascotte accueille avant le premier message et réagit aux seuils sans répéter ses annonces', async () => {
  let time = 0;
  const session = createSession(() => time);
  const mascot = createAvatar(undefined, () => time);
  const launch = () => undefined;
  assert.equal(mascot.read(session.read()).expression, 'accueil');

  session.dispatch({ type: 'start' });
  time = 23_000;
  const warning = session.dispatch({ type: 'pause' });
  assert.equal(mascot.read(warning).expression, 'accueil');
  assert.equal(mascot.read(warning).messages.filter(message => message.alert === 75).length, 1);

  await mascot.submit('Combien de lits sont occupés ?', warning, launch);
  const response = mascot.read(warning);
  assert.equal(response.expression, 'parole');
  assert.match(response.messages.at(-1).text, /Lits occupés : 6 sur 8/);
  assert.equal(response.messages.at(-1).minute, 23);

  time += 2_100;
  assert.equal(mascot.read(session.read()).expression, 'vigilance');
  session.dispatch({ type: 'resume' });
  time += 43_000;
  const saturation = mascot.read(session.read());
  assert.equal(saturation.expression, 'saturation');
  assert.ok(saturation.messages.some(message => message.alert === 100 && message.minute === 66));
});

test('un modèle lent laisse apparaître l’observation et un échec revient aux réponses locales', async () => {
  let reject;
  const mascot = createAvatar(() => new Promise((_resolve, fail) => { reject = fail; }));
  const simulation = createSession().read();
  const response = mascot.submit('Dis-m’en plus sur ce truc', simulation, () => undefined);
  assert.equal(mascot.read(simulation).expression, 'observation');
  assert.equal(mascot.pending, true);
  reject(new Error('Fournisseur indisponible'));
  await response;
  assert.match(mascot.read(simulation).messages.at(-1).text, /Cette question sort du périmètre des données simulées/);
  assert.equal(mascot.pending, false);
  await mascot.submit('Quels sont les médecins disponibles ?', simulation, () => undefined);
  assert.match(mascot.read(simulation).messages.at(-1).text, /6 sur 6/);
});

test('une proposition appartient à une exécution et une confirmation la lance une seule fois', async () => {
  let time = 0;
  const session = createSession(() => time);
  const mascot = createAvatar(undefined, () => time);
  let launches = 0;
  const launch = () => {
    launches += 1;
    return session.dispatch({ type: 'launch-variant' });
  };
  const message = text => mascot.submit(text, session.read(), launch);
  const answer = () => mascot.read(session.read()).messages.at(-1).text;

  session.dispatch({ type: 'start' });
  await message('Lance la variante');
  assert.match(answer(), /Demande-moi de proposer/);
  await message('Propose une variante');
  await message('Lance la variante');
  assert.match(answer(), /doit d’abord atteindre 16:00/);
  assert.equal(launches, 0);

  session.dispatch({ type: 'stop' });
  session.dispatch({ type: 'start' });
  time = 480_000;
  await message('Lance la variante');
  assert.match(answer(), /Demande-moi de proposer/);
  await message('Propose une variante');
  await message('Lance la variante');
  assert.equal(session.read().scenario, 'variant');
  await message('Lance la variante');
  assert.match(answer(), /déjà lancée/);
  assert.equal(launches, 1);
});

test('le chat local comprend des questions naturelles et les relances sur le même sujet', async () => {
  let time = 0;
  const session = createSession(() => time);
  const mascot = createAvatar(undefined, () => time);
  session.dispatch({ type: 'start' });
  time = 480_000;
  const state = session.dispatch({ type: 'pause' });

  async function ask(question) {
    await mascot.submit(question, state, () => undefined);
    return mascot.read(state).messages.at(-1).text;
  }

  assert.match(await ask('Combien de personnes patientent ?'), /File avant consultation : 3/);
  assert.match(await ask('Et maintenant ?'), /File avant consultation : 3/);
  assert.match(await ask('Peux-tu me faire un point sur ce qui se passe ?'), /Lits occupés : 8 sur 8/);
  assert.match(await ask('Y a-t-il de la place pour de nouveaux patients ?'), /Lits libres : 0/);
  assert.match(await ask('Quel est le délai avant de voir un médecin ?'), /L’attente la plus longue.*\d+ min/);
  assert.match(await ask('Quel temps fait-il dehors ?'), /Cette question sort du périmètre des données simulées/);
});
