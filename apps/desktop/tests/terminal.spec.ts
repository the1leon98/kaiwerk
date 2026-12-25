import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { Area } from '../src/journey';
import type { DemoDay, Selection } from '../src/model';

const demo = JSON.parse(readFileSync('fixtures/demo.json', 'utf8')) as DemoDay;
const { containers, freeSlots } = demo.start;

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.kaiwerkScene !== undefined);
});

async function clickInScene(page: Page, selection: Selection | Area) {
  const point = await page.evaluate(
    (item) => window.kaiwerkScene?.screenPosition(item) ?? null,
    selection,
  );
  if (!point) throw new Error('Selection is not part of the scene');
  await page.locator('.scene canvas').click({ position: point });
}

test('a click selects exactly the container under the pointer', async ({ page }) => {
  // The highest container of a full stack cannot be hidden by its own stack.
  const index = containers.findIndex((container) => container.slot.tier === 3);
  const id = containers[index]?.id ?? '';
  await page.getByRole('searchbox').fill(id);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Auswahl aufheben' }).click();
  await clickInScene(page, { type: 'container', index });
  await expect(page.getByRole('heading', { name: id })).toBeVisible();
});

test('free positions can be shown, selected and hidden', async ({ page }) => {
  await page.getByRole('button', { name: 'Von oben' }).click();
  await page.getByLabel('Freie Plätze').check();
  const slot = freeSlots.find((item) => item.block === 4 && item.tier === 3);
  if (!slot) throw new Error('The demo needs a free position on tier 4');
  await clickInScene(page, { type: 'free', slot });
  await expect(page.getByRole('heading', { name: 'Freier Platz' })).toBeVisible();
  await page.getByLabel('Freie Plätze').uncheck();
  await clickInScene(page, { type: 'free', slot });
  await expect(page.getByRole('heading', { name: 'Freier Platz' })).toBeHidden();
});

test('the scene can be used with the keyboard', async ({ page }) => {
  await page.getByRole('application').focus();
  await page.keyboard.press('ArrowUp');
  const first = containers[0]?.id ?? '';
  await expect(page.getByRole('heading', { name: first })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: first })).toBeHidden();
});

test('a moving container can be clicked and followed to its target', async ({ page }) => {
  // At this time the list of the newest jobs contains a container from a ship.
  const now = 390;
  await page.evaluate((time) => window.kaiwerkScene?.skip(time), now);
  const move = demo.day.moves.findLast(
    ({ keys, kind }) =>
      kind === 'import' && (keys[0]?.[0] ?? 0) < now && (keys.at(-1)?.[0] ?? 0) > now,
  );
  if (!move) throw new Error('The demo needs a container on its way from a ship');
  const info = [...containers, ...demo.day.arrivals][move.container];
  const id = info?.id ?? '';
  await page.getByRole('button', { name: id }).click();
  await page.getByRole('button', { name: 'Auswahl aufheben' }).click();
  await clickInScene(page, { type: 'container', index: move.container });
  const details = page.getByRole('complementary', { name: id });
  await expect(details.getByText('Schiff ins Lager')).toBeVisible();

  await page.evaluate(
    (seconds) => window.kaiwerkScene?.skip(seconds),
    (move.keys.at(-1)?.[0] ?? 0) - now + 1,
  );
  await expect(details.getByText('Stellplatz')).toBeVisible();
});

test('time passes, stops and starts again', async ({ page }) => {
  const clock = page.getByTitle('Simulierte Uhrzeit');
  await expect(clock).toHaveText('06:00');
  await page.getByRole('button', { name: '60×' }).click();
  await page.getByRole('button', { name: 'Abspielen' }).click();
  await expect(clock).not.toHaveText('06:00', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Anhalten' }).click();
  await page.evaluate(() => window.kaiwerkScene?.skip(3600));
  await expect(clock).toHaveText(/^07:/);
  // The day plays again at once. At this speed the first minute is long enough to be seen.
  await page.getByRole('button', { name: '5×' }).click();
  await page.getByRole('button', { name: 'Tag neu starten' }).click();
  await expect(clock).toHaveText('06:00');
});

test('the panels match the scene after every pause', async ({ page }) => {
  await page.getByRole('button', { name: '60×' }).click();
  const status = page.locator('.status');
  for (let round = 0; round < 5; round += 1) {
    await page.getByRole('button', { name: 'Abspielen' }).click();
    await page.waitForTimeout(700 + round * 90);
    await page.getByRole('button', { name: 'Anhalten' }).click();
    const shown = await status.innerText();
    await page.evaluate(() => window.kaiwerkScene?.skip(0));
    expect(await status.innerText()).toBe(shown);
  }
});

test('the view from inside the warehouse opens goods with a click', async ({ page }) => {
  const lot = demo.day.warehouse.lots.findIndex(({ at }) => (at[0]?.[2] ?? 0) > 235);
  await page.getByRole('button', { name: 'Lagerhaus', exact: true }).click();
  await clickInScene(page, { type: 'lot', lot });
  await expect(page.getByRole('region', { name: 'Ware im Regal' })).toBeVisible();
  // From outside the roof is closed again.
  await page.getByRole('button', { name: 'Auswahl aufheben' }).click();
  await page.getByRole('button', { name: 'Von oben' }).click();
  await clickInScene(page, { type: 'lot', lot });
  await expect(page.getByRole('region', { name: 'Ware im Regal' })).toBeHidden();
});

test('every area has its own view', async ({ page }) => {
  for (const name of ['Kai', 'Lager', 'Zoll', 'Lagerhaus', 'Leerdepot', 'Bahn', 'Tor']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
  }
});

test('names are plain text and a click on a building zooms in', async ({ page }) => {
  await expect(page.locator('.sign', { hasText: 'Lagerhaus' })).toBeVisible();
  await expect(page.locator('.scene button')).toHaveCount(0);
  for (const [area, name] of [
    ['warehouse', 'Lagerhaus'],
    ['customs', 'Zoll'],
  ] as const) {
    await clickInScene(page, area);
    const button = page.getByRole('button', { name, exact: true });
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    // Only the camera moves. The numbers of the area open with the bar at the top.
    await expect(page.getByRole('region', { name, exact: true })).toBeHidden();
    await button.click();
    await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Übersicht', exact: true }).click();
  }
});

test('suggested positions are shown and used for the rest of the day', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.evaluate(() => window.kaiwerkScene?.skip(300));
  await page.getByRole('button', { name: 'Planung', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Planung' });
  await panel
    .getByRole('button', { name: /in 3D zeigen/ })
    .first()
    .click();
  await expect(panel.locator('li[aria-current="true"]')).toHaveCount(1);
  await panel.getByRole('button', { name: 'Alle bestätigen' }).click();
  await expect(panel.getByText('Alle weiteren Vorschläge gelten als bestätigt')).toBeVisible();
  // The scene shows the new plan at the same time and can go on with it.
  await expect(page.getByTitle('Simulierte Uhrzeit')).toHaveText('06:05');
  await page.evaluate(() => window.kaiwerkScene?.skip(5400));
  await expect(page.getByTitle('Simulierte Uhrzeit')).toHaveText('07:35');
  await panel.getByRole('button', { name: /Entscheidungen löschen/ }).click();
  await expect(page.getByTitle('Simulierte Uhrzeit')).toHaveText(/^06:0/);
  expect(errors).toEqual([]);
});
