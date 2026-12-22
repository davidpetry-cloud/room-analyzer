import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { playingNow, simulateRoom } from './simulatedRoom';

const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('room-analyzer.project')!).measurements as {
    seats: { name: string; levelDb: number[] }[];
    pairs: { timing: { offsetMs: number } }[];
  });
async function start(page: Page) {
  await page.goto('/#measure');
  await page.getByRole('button', { name: 'Turn on microphone' }).click();
  await expect(page.getByText('Microphone is on')).toBeVisible();
}

test.describe('measuring a simulated room', () => {
  test.describe.configure({ timeout: 60_000 });

  test('finds a 42.9 Hz boom', async ({ page }) => {
    const mode = { hz: 42.9, gainDb: 12, decayS: 1.5 };
    await simulateRoom(page, { delayMs: 10, mode }, { delayMs: 10, mode });
    await start(page);
    await page.getByRole('button', { name: 'Measure this seat' }).click();
    await expect(page.getByRole('button', { name: 'Stop' })).toBeFocused();
    await expect(page.getByRole('status')).toHaveText('Seat 1 is measured.', { timeout: 40_000 });
    await expect.poll(async () => (await saved(page)).seats.length).toBe(1);
    const { levelDb } = (await saved(page)).seats[0];
    const loudest = 20 * 2 ** (levelDb.indexOf(Math.max(...levelDb)) / 24);
    expect(Math.abs(Math.log2(loudest / 42.9))).toBeLessThan(1 / 12);
  });

  test('finds a 9.9 ms difference between speakers', async ({ page }) => {
    await simulateRoom(page, { delayMs: 10 }, { delayMs: 19.9 });
    await start(page);
    await page.getByRole('button', { name: 'Compare timing' }).click();
    await expect(page.getByRole('heading', { name: /The left speaker arrives 9\.\d ms early|The left speaker arrives 10 ms early/ })).toBeVisible({ timeout: 45_000 });
    await expect.poll(async () => (await saved(page)).pairs.length).toBe(1);
    expect(Math.abs((await saved(page)).pairs[0].timing.offsetMs - 9.9)).toBeLessThan(0.1);
  });

  test('goes silent and saves nothing on Escape', async ({ page }) => {
    await simulateRoom(page, { delayMs: 10 }, { delayMs: 10 });
    await start(page);
    await page.getByRole('button', { name: 'Measure this seat' }).click();
    await expect.poll(() => playingNow(page), { timeout: 10_000 }).toBeGreaterThan(0.005);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    expect(await playingNow(page)).toBe(0);
    await expect(page.getByRole('status')).toHaveText('Stopped. Nothing was saved.');
    await page.waitForTimeout(700);
    expect((await saved(page)).seats).toEqual([]);
  });
});

for (const [name, colorScheme, width] of [['light', 'light', 1280], ['dark', 'dark', 1280], ['a phone width', 'light', 360]] as const) {
  test(`the Measure view passes accessibility checks in ${name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width, height: 800 });
    await simulateRoom(page, { delayMs: 10 }, { delayMs: 10 });
    await page.goto('/#measure');
    await page.getByRole('button', { name: 'Load sample measurements' }).click();
    await expect(page.getByRole('heading', { name: 'The left speaker arrives 9.9 ms early' })).toBeVisible({ timeout: 25_000 });
    await expect(page.getByRole('heading', { name: 'Set up' })).toBeFocused();
    await page.getByRole('button', { name: 'Turn on microphone' }).click();
    await page.getByRole('button', { name: 'Start live view' }).click();
    await expect(page.getByRole('group', { name: 'What the microphone hears now' })).toBeVisible();
    for (const table of await page.getByText('Show as a table').all()) await table.click();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}
