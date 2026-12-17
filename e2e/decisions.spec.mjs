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
  await page.getByRole('button', { name: 'Arrêter' }).click();
  await page.getByRole('button', { name: /09:06/ }).click();
  await expect(page.getByRole('table', { name: 'Effets projetés des décisions' })).toHaveCount(0);
  await page.getByRole('button', { name: /Obtenir un transfert/ }).click();
  await expect(page.getByText('Créneau testé à 09:07')).toBeVisible();
});
