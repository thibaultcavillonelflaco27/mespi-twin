import { test as base, expect } from '@playwright/test';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { createSimulationServer } from '../src/server.ts';

const test = base.extend({
  simulation: async ({ page }, use) => {
    let elapsedMs = 0;
    const server = await createServer({
      configFile: false,
      logLevel: 'error',
      server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
      plugins: [react(), {
        name: 'mespi-e2e',
        configureServer(vite) {
          vite.middlewares.use(createSimulationServer(undefined, () => elapsedMs));
        },
      }],
    });
    try {
      await server.listen();
      const { port } = server.httpServer.address();
      await page.goto(`http://127.0.0.1:${port}/`);
      await page.getByRole('button', { name: 'Couper le son' }).click();
      await page.getByRole('combobox', { name: 'Vitesse' }).selectOption('60');
      await use({ advanceTo(minute) { elapsedMs = minute * 1000; } });
    } finally {
      await page.close();
      await server.close();
    }
  },
});

async function openComparison(page) {
  const dialog = page.getByRole('dialog', { name: 'Conversation avec l’avatar' });
  await dialog.getByRole('button', { name: 'Lancer le test', exact: true }).click();
  await dialog.getByRole('link', { name: 'Voir le résultat' }).click();
  const table = page.getByRole('table', { name: 'Effets projetés des décisions' });
  await expect(table.getByRole('columnheader')).toHaveText([
    'Indicateur', 'Fonctionnement habituel', /^Transfert en plus/, /^Renfort médical/,
  ]);
  return table;
}

test('des lits saturés favorisent le transfert supplémentaire', async ({ page, simulation }) => {
  await page.getByRole('button', { name: 'Utiliser les valeurs de démo' }).click();
  await page.getByRole('button', { name: 'Lancer la simulation', exact: true }).click();
  await expect(page.getByRole('listitem').filter({ hasText: '17 sur 50 atteignent au moins 75 %' })).toBeVisible();
  const alerts = page.getByRole('region', { name: 'Alertes d’occupation' });
  await expect(alerts.getByText('Aucun seuil atteint pour cette simulation.')).toBeVisible();

  simulation.advanceTo(40);
  await expect(page.getByRole('listitem').filter({ hasText: '19 sur 50 atteignent 100 %' })).toBeVisible();
  simulation.advanceTo(66);
  await expect(alerts.getByText('8 lits occupés sur 8', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Mettre en pause' }).click();
  await expect(page.getByRole('button', { name: 'Reprendre' })).toBeVisible();

  await page.getByRole('button', { name: 'Point d’équipe', exact: true }).click();
  const chat = page.getByRole('dialog', { name: 'Conversation avec l’avatar' });
  const log = chat.getByRole('log');
  await expect(log.getByText(/19 futurs sur 50 atteignent la saturation des lits d’ici 09:10/)).toBeVisible();
  await expect(log.getByText('MESPI · Point d’équipe', { exact: true })).toBeVisible();
  await expect(log.getByText(/prochain créneau prévu vers l’hospitalisation est à 09:10/)).toBeVisible();
  const table = await openComparison(page);
  await expect(table.getByRole('row', { name: /Attente cumulée de transfert/ }).getByRole('cell')).toHaveText([
    '247 min', /188 min\s*-59 min/, /247 min\s*Aucun écart/,
  ]);
  await expect(table.getByRole('row', { name: /Futurs sans saturation/ }).getByRole('cell')).toHaveText([
    /0 %\s*0 sur 50/, /20 %\s*10 sur 50/, /0 %\s*0 sur 50/,
  ]);
});

test('des médecins tous mobilisés avec des lits libres favorisent le renfort médical', async ({ page, simulation }) => {
  await page.getByRole('spinbutton', { name: 'Médecins en poste' }).fill('2');
  await page.getByRole('button', { name: 'Lancer la simulation', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Mettre en pause' })).toBeVisible();

  simulation.advanceTo(12);
  const situation = page.getByRole('region', { name: 'État du service' });
  await expect(situation.getByText('0/2', { exact: true })).toBeVisible();
  await expect(situation.getByRole('meter')).toHaveAttribute('aria-valuenow', '25');
  await page.getByRole('button', { name: 'Comparer les options' }).click();
  await expect(page.getByRole('button', { name: 'Reprendre' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Effets projetés des décisions' })).toHaveCount(0);
  await page.getByRole('button', { name: /Ajouter un médecin/ }).click();
  await expect(page.getByText(/Le renfort médical réduit l’attente avant consultation dans 50 cas sur 50/)).toBeVisible();
  await expect(page.getByText('32 hausses')).toBeVisible();
  const table = page.getByRole('table', { name: 'Effets projetés des décisions' });
  await expect(table.getByRole('row', { name: /Attente cumulée avant consultation/ }).getByRole('cell')).toHaveText([
    '351 min', /351 min\s*Aucun écart/, /250 min\s*-101 min/,
  ]);
  await expect(table.getByRole('row', { name: /Futurs sans saturation/ }).getByRole('cell')).toHaveText([
    /100 %\s*50 sur 50/, /100 %\s*50 sur 50/, /100 %\s*50 sur 50/,
  ]);
});

test('un cas en pause permet de changer le délai et de recommencer sur un autre cas', async ({ page, simulation }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /12:31/ }).click();
  await page.getByRole('button', { name: /Garder l’organisation/ }).click();
  await expect(page.getByText(/Le transfert supplémentaire réduit l’attente avant consultation dans 50 cas sur 50/)).toBeVisible();
  await page.getByLabel('Délai du transfert').selectOption('30');
  await page.getByRole('button', { name: /Obtenir un transfert/ }).click();
  await expect(page.getByText('Créneau testé à 13:01')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const cards = page.getByRole('region', { name: 'Indicateurs par option' });
  await expect(cards.getByRole('region')).toHaveCount(3);
  await expect(page.getByRole('table', { name: 'Effets projetés des décisions' })).toBeHidden();
  await expect(cards.getByRole('region', { name: 'Transfert en plus' })).toContainText('Créneau à 13:01');
  await page.getByRole('button', { name: 'Arrêter' }).click();
  await page.getByRole('button', { name: /09:06/ }).click();
  await expect(cards).toHaveCount(0);
  await page.getByRole('button', { name: /Obtenir un transfert/ }).click();
  await expect(page.getByText('Créneau testé à 09:07')).toBeVisible();
  await expect(cards.getByRole('region', { name: 'Transfert en plus' })).toContainText(/20 %\s*10 sur 50/);
  const reinforcement = cards.getByRole('region', { name: 'Renfort médical' });
  await expect(reinforcement).toContainText(/Attente cumulée de transfert\s*247 min/);
  await page.setViewportSize({ width: 320, height: 568 });
  await reinforcement.scrollIntoViewIfNeeded();
  await expect(reinforcement).toBeInViewport();
  const mascot = page.getByRole('button', { name: /Ouvrir la conversation/ });
  await expect(mascot).toHaveCSS('width', '56px');
  const metric = reinforcement.getByText('Attente cumulée avant consultation', { exact: true });
  const metricBox = await metric.boundingBox();
  const mascotBox = await mascot.boundingBox();
  expect(metricBox.x + metricBox.width).toBeLessThanOrEqual(mascotBox.x);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(await cards.evaluate(element => element.scrollWidth)).toBe(await cards.evaluate(element => element.clientWidth));
});

test('le détail du lit reste visible et suit son occupant dans un service de 64 lits', async ({ page, simulation }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('spinbutton', { name: 'Lits ouverts' }).fill('64');
  await page.getByRole('button', { name: 'Lancer la simulation', exact: true }).click();
  const detail = page.getByRole('region', { name: 'Plan du service' }).getByRole('status');
  const firstBed = page.getByRole('button', { name: /^Lit 01/ });
  const lastBed = page.getByRole('button', { name: /^Lit 64/ });
  await expect(lastBed).toBeAttached();
  await firstBed.click();
  await expect(detail).toHaveText(/Lit 01\s*En consultation depuis 08:00 · Patient P1/);
  await expect(detail).toBeInViewport({ ratio: 1 });
  simulation.advanceTo(30);
  await expect(detail).toHaveText(/Lit 01\s*En consultation depuis 08:29 · Patient P8/);
  await lastBed.click();
  await expect(detail).toHaveText(/Lit 64\s*Disponible/);
  await expect(detail).toBeInViewport({ ratio: 1 });
  await expect(firstBed).toHaveAttribute('aria-pressed', 'false');
  await expect(lastBed).toBeFocused();
  await lastBed.press('Enter');
  await expect(detail).toContainText('Sélectionne un lit ou un patient');
  await expect(lastBed).toHaveAttribute('aria-pressed', 'false');
});

test('la relecture déroule deux décisions sur le plan à partir de la même heure', async ({ page, simulation }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Rejouer une journée synthétique' }).click();
  const clock = page.getByLabel('Heure simulée');
  await expect(clock).toHaveText('08:00:00');
  await expect(page.getByRole('region', { name: 'Tri infirmier' }).getByText('1 en cours · 0 en attente')).toBeVisible();
  await page.getByLabel('Aller à', { exact: true }).fill('08:32');
  await page.getByRole('button', { name: 'Afficher cette heure' }).click();
  await expect(page.getByRole('button', { name: /En attente de résultats, patient/ }).first()).toBeVisible();
  await page.getByLabel('Aller à', { exact: true }).fill('09:06');
  await page.getByRole('button', { name: 'Afficher cette heure' }).click();
  await expect(clock).toHaveText('09:06:00');
  const map = page.getByRole('region', { name: 'Plan du service' });
  const patientBed = map.getByRole('button', { name: /^Lit 07/ });
  await expect(patientBed).toHaveAccessibleName(/Attente transfert, patient P8/);

  await page.getByRole('button', { name: /Demander un transfert/ }).click();
  await expect(page.getByText('Créneau supplémentaire à 09:07.')).toBeVisible();
  await expect(clock).toHaveText('09:06:00');
  const trial = page.getByRole('region', { name: 'Plan de l’essai' });
  const reference = page.getByRole('region', { name: 'Plan sans intervention' });
  const trialBed = trial.getByRole('button', { name: /^Lit 07/ });
  const referenceBed = reference.getByRole('button', { name: /^Lit 07/ });
  const deltas = page.getByRole('table', { name: 'Écarts entre l’essai et la référence' });
  const occupancy = deltas.getByRole('row', { name: /Lits occupés/ });
  await expect(occupancy.getByRole('cell')).toHaveText(['7', '7', '0']);
  await page.getByRole('button', { name: 'Avancer d’une minute' }).click();
  await expect(clock).toHaveText('09:07:00');
  await expect(trialBed).toHaveAccessibleName('Lit 07, Disponible');
  await expect(referenceBed).toHaveAccessibleName(/Attente transfert, patient P8/);
  await expect(trialBed).toHaveAttribute('data-difference', 'true');
  await expect(occupancy.getByRole('cell')).toHaveText(['6', '7', '-1']);
  await expect(deltas.getByRole('row', { name: /Transferts depuis/ }).getByRole('cell')).toHaveText(['1', '0', '+1']);
  await trialBed.click();
  await expect(trial.getByRole('status')).toContainText('Disponible');
  await expect(reference.getByRole('status')).toContainText('Sélectionne un lit');
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await trial.boundingBox()).x).toBeLessThan((await reference.boundingBox()).x);
  expect((await trial.boundingBox()).y).toBe((await reference.boundingBox()).y);
  await page.setViewportSize({ width: 320, height: 568 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.setViewportSize({ width: 390, height: 844 });

  await page.getByRole('button', { name: 'Revenir à 09:06' }).click();
  await expect(clock).toHaveText('09:06:00');
  await expect(patientBed).toHaveAccessibleName(/Attente transfert, patient P8/);
  await expect(deltas).toHaveCount(0);
  await page.getByRole('button', { name: /Ajouter un médecin/ }).click();
  await page.getByRole('button', { name: 'Avancer d’une minute' }).click();
  await expect(clock).toHaveText('09:07:00');
  await expect(trialBed).toHaveAccessibleName(/Attente transfert, patient P8/);
  const situation = page.getByRole('region', { name: 'État du service' });
  await expect(situation.getByText('2/7', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Revenir à 09:06' }).click();
  await page.getByLabel('Aller à', { exact: true }).fill('10:20');
  await page.getByRole('button', { name: 'Afficher cette heure' }).click();
  await expect(situation.getByText(/Hospitalisation complète/)).toBeVisible();
  await page.getByRole('button', { name: /Demander un transfert/ }).click();
  await page.getByRole('button', { name: 'Avancer d’une minute' }).click();
  await expect(clock).toHaveText('10:21:00');
  await expect(situation.getByText(/Hospitalisation complète/)).toBeVisible();
  await page.getByRole('button', { name: 'Revenir à 10:20' }).click();
  await page.getByLabel('Aller à', { exact: true }).fill('22:00');
  await page.getByRole('button', { name: 'Afficher cette heure' }).click();
  await expect(clock).toHaveText('22:00:00');
  await expect(situation.getByText(/Relève à 08:00 J\+1 · 6 médecins · 2 au tri/)).toBeVisible();
  await page.getByLabel('Aller à', { exact: true }).fill('12:31');
  await page.getByRole('button', { name: 'Afficher cette heure' }).click();
  await page.getByRole('button', { name: /Demander un transfert/ }).click();
  await page.getByRole('button', { name: 'Avancer d’une minute' }).click();
  const queue = deltas.getByRole('row', { name: /En attente de consultation/ });
  await expect(queue.getByRole('cell').last()).toHaveText('-1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('la validation affiche les écarts et les périodes sans lancer une simulation interactive', async ({ page, simulation }) => {
  await page.setViewportSize({ width: 320, height: 650 });
  await page.getByRole('button', { name: 'Valider une journée synthétique' }).click();
  await expect(page.getByRole('heading', { name: 'Validation sur une journée synthétique' })).toBeVisible();
  const report = page.getByRole('table', { name: 'Écarts sur la journée' });
  await expect(report.getByRole('row', { name: /^Transferts/ }).getByRole('cell')).toHaveText(['32', '34', '-2']);
  await expect(report.getByRole('row', { name: /^Première saturation/ }).getByRole('cell')).toHaveText(['09:43', '09:51', '-8 min']);
  for (const priority of ['Critique', 'Urgente', 'Standard']) {
    await expect(report.getByRole('row', { name: new RegExp(priority) }).getByRole('cell')).toHaveCount(3);
  }
  await page.getByText('Voir les écarts par heure', { exact: true }).click();
  await expect(page.getByRole('table', { name: 'Occupation par heure' }).getByRole('row')).toHaveCount(25);
  await page.getByText(/période\(s\) · Voir les horaires/).first().click();
  await expect(page.getByText('09:43 → 09:45', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click();
  await expect(page.getByRole('button', { name: 'Lancer la simulation', exact: true })).toBeVisible();
});
