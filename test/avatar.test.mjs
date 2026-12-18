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
  const running = session.read();
  const saturation = mascot.read(running);
  assert.equal(saturation.expression, 'saturation');
  assert.ok(saturation.messages.some(message => message.alert === 100 && message.minute === 66));

  await mascot.submit('Combien de lits sont occupés ?', running, launch);
  const liveAnswer = mascot.read(running).messages.at(-1);
  assert.equal(mascot.speechText(response.conversationId, liveAnswer.id), `À 09:06. ${liveAnswer.text}`);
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
  const { conversationId, messages, expression } = mascot.read(simulation);
  const clarification = messages.at(-1);
  assert.match(clarification.text, /Cette question sort du périmètre des données simulées/);
  assert.equal(clarification.textOnly, true);
  assert.equal(mascot.speechText(conversationId, clarification.id), undefined);
  assert.equal(expression, 'calme');
  assert.equal(mascot.pending, false);
  await mascot.submit('Quels sont les médecins disponibles ?', simulation, () => undefined);
  const answer = mascot.read(simulation).messages.at(-1);
  assert.match(answer.text, /6 sur 6/);
  assert.equal(mascot.speechText(conversationId, answer.id), answer.text);
});

test('la mascotte prévient avant les deux seuils et espace les projections répétées', () => {
  let time = 0;
  const session = createSession(() => time);
  const mascot = createAvatar(undefined, () => time);
  const read = () => mascot.read(session.read());
  const forecasts = () => read().messages.filter(message => message.forecast);
  session.dispatch({ type: 'speed', speed: 240 });
  session.dispatch({ type: 'start' });

  assert.match(forecasts()[0].text, /17 futurs sur 50 atteignent au moins 75 % d’occupation d’ici 08:30/);
  assert.equal(forecasts()[0].minute, 0);
  time = 9_000;
  assert.match(forecasts().at(-1).text, /7 futurs sur 50 atteignent la saturation des lits d’ici 09:06/);
  assert.equal(forecasts().at(-1).minute, 36);
  assert.deepEqual(forecasts().map(message => message.forecast.threshold), [75, 100]);
  time = 10_250;
  assert.equal(forecasts().filter(message => message.forecast.threshold === 100).length, 1);
  time = 16_500;
  assert.ok(read().messages.some(message => message.alert === 100));
  assert.equal(forecasts().filter(message => message.forecast.threshold === 100).length, 1);
});

test('la mascotte relaie le point des trois rôles et le chef de service valide le test', async () => {
  let time = 0;
  const session = createSession(() => time);
  const mascot = createAvatar(undefined, () => time);
  session.dispatch({ type: 'start' });
  mascot.read(session.read());
  time = 66_000;
  const state = session.read();
  const report = mascot.read(state);
  const brief = report.messages.find(message => message.briefing);
  assert.equal(brief.minute, 66);
  assert.deepEqual(brief.briefing.map(item => item.role), ['intake', 'physician', 'beds']);
  assert.match(brief.briefing[1].text, /4 patients admis/);
  assert.match(brief.briefing[2].text, /09:10/);
  assert.match(mascot.speechText(report.conversationId, brief.id), /Point d’équipe à 09:06/);
  assert.equal(mascot.read(state).messages.filter(message => message.briefing).length, 1);
  assert.equal(state.comparison, null);

  const paused = session.dispatch({ type: 'pause' });
  await mascot.submit('Fais le point avec l’équipe', paused, () => undefined);
  assert.equal(mascot.read(paused).messages.at(-1).briefing.length, 3);
  await mascot.submit('Lance la variante', paused, () => session.dispatch({ type: 'launch-variant' }));
  assert.equal(session.read().comparison.startMinute, 66);
  assert.equal(mascot.read(session.read()).messages.at(-1).comparisonReady, true);
});

test('une alerte propose un test que la confirmation exécute une seule fois', async () => {
  let time = 0;
  const session = createSession(() => time);
  const mascot = createAvatar(undefined, () => time);
  let launches = 0;
  const message = text => mascot.submit(text, session.read(), () => {
    launches += 1;
    return session.dispatch({ type: 'launch-variant' });
  });
  const answer = () => mascot.read(session.read()).messages.at(-1);

  await message('Lance la variante');
  assert.match(answer().text, /Demande-moi de proposer/);
  session.dispatch({ type: 'start' });
  assert.match(answer().text, /Lance le comparatif/);
  time = 36_000;
  await message('Lance la variante');
  assert.match(answer().text, /comparatif est prêt.*08:36 à 09:36/);
  assert.equal(answer().comparisonReady, true);
  await message('Quels sont les résultats ?');
  assert.match(answer().text, /sur 50 futurs simulés.*28 cas en fonctionnement habituel.*28 avec un transfert supplémentaire.*29 avec un médecin de renfort/);
  await message('Lance la variante');
  assert.match(answer().text, /dernier résultat/);
  assert.equal(launches, 1);

  session.dispatch({ type: 'pause' });
  await message('Propose une variante');
  await message('Lance la variante');
  assert.equal(session.read().status, 'paused');
  assert.equal(launches, 2);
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

test('une question sur le lit 06 identifie son occupant à partir du plan', async () => {
  let time = 0;
  const session = createSession(() => time);
  const mascot = createAvatar(undefined, () => time);
  const ask = async (text, state = session.read()) => {
    await mascot.submit(text, state, () => undefined);
    return mascot.read(state).messages.at(-1).text;
  };

  assert.match(await ask('Quelle est le numéro du patient dans le lit 06 ?'), /lit 06 est libre/);
  session.dispatch({ type: 'start' });
  time = 66_000;
  const paused = session.dispatch({ type: 'pause' });
  assert.match(await ask('Quelle est le numéro du patient dans le lit 06 ?', paused), /patient P7 occupe le lit 06.*attente de transfert/);
  assert.match(await ask('Et depuis quand ?', paused), /patient P7 occupe le lit 06.*depuis/);
  assert.match(await ask('Où est P7 ?', paused), /patient P7 occupe le lit 06/);
  assert.match(await ask('Qui occupe le box numéro 99 ?', paused), /lit 99 ne figure pas sur le plan/);
  assert.match(await ask('Quels sont les lits libres ?', paused), /Tous les lits sont occupés/);
});

test('la mascotte espace ses annonces sans effacer les alertes journalisées par le moteur', () => {
  let time = 0;
  const mascot = createAvatar(undefined, () => time);
  const state = createSession().read();
  const alert = (minute, threshold) => ({ type: 'occupancy-alert', minute, threshold, occupied: threshold === 100 ? 8 : 6, capacity: 8 });
  const read = alerts => mascot.read({ ...state, alerts }).messages.map(message => message.minute);
  assert.deepEqual(read([alert(23, 75)]), [23]);

  time = 800;
  assert.deepEqual(read([alert(66, 100), alert(43, 75), alert(23, 75)]), [23, 66]);
  time = 1_600;
  const rapid = [alert(108, 100), alert(102, 75), alert(95, 100)];
  assert.deepEqual(read(rapid), [23, 66]);
  assert.equal(rapid.length, 3);

  time = 16_000;
  assert.deepEqual(read(rapid), [23, 66]);
  assert.deepEqual(read([alert(130, 100), ...rapid]), [23, 66, 130]);
});

test('le bilan de 12 h 31 distingue les patients présents du cumul historique et explique la file', async () => {
  const state = createSession().dispatch({ type: 'exercise', minute: 271 });
  const mascot = createAvatar();
  async function ask(text) {
    await mascot.submit(text, state, () => undefined);
    return mascot.read(state).messages.at(-1).text;
  }
  assert.match(await ask('Boarding ?'), /7.*379 min.*917 min/);
  assert.match(await ask('Pourquoi P47 attend-il ?'), /P47.*tous les lits sont occupés/);
});
