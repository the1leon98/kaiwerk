import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { Selection, TerminalSnapshot } from '../src/model';

const demo = JSON.parse(readFileSync('fixtures/demo.json', 'utf8')) as TerminalSnapshot;

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.kaiwerkScene !== undefined);
});

async function clickInScene(page: Page, selection: Selection) {
  const point = await page.evaluate(
    (item) => window.kaiwerkScene?.screenPosition(item) ?? null,
    selection,
  );
  if (!point) throw new Error('Selection is not part of the scene');
  await page.locator('.scene canvas').click({ position: point });
}

/** The highest container of a full stack cannot be hidden by its own stack. */
const top = demo.containers.find((container) => container.slot.tier === 3);

test('a click selects exactly the container under the pointer', async ({ page }) => {
  if (!top) throw new Error('The demo needs a full stack');
  await page.getByRole('searchbox').fill(top.id);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Auswahl aufheben' }).click();
  await clickInScene(page, { type: 'container', id: top.id });
  await expect(page.getByRole('heading', { name: top.id })).toBeVisible();
});

test('free positions can be selected and hidden', async ({ page }) => {
  await page.getByRole('button', { name: 'Von oben' }).click();
  const slot = demo.freeSlots.find((item) => item.block === 4 && item.tier === 3);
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
  const first = demo.containers[0]?.id ?? '';
  await expect(page.getByRole('heading', { name: first })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: first })).toBeHidden();
});
