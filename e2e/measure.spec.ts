import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { microphoneState, playingNow, simulateRoom } from './simulatedRoom';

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

/** What the app says when a stutter drops some sound, or shifts it in time. Both ask for a repeat. */
const STUTTERED = /^(Some of the sound was lost|The timing between your microphone and speakers was unstable)/;
/**
 * Waits for a result. These tests play sound in real time, so a busy computer can stutter. The app then refuses
 * the recording, so this repeats, as a person would, up to twice. Any other message is a failure.
 */
async function finish(page: Page, begin: () => Promise<void>, done: string) {
  const dock = page.locator('.dock');
  for (let tries = 1; ; tries++) {
    await begin();
    await expect(dock.getByRole('button', { name: 'Stop' })).toBeFocused();
    await expect(dock.getByRole('button', { name: 'Dismiss' })).toBeVisible({ timeout: 40_000 });
    const said = await dock.locator('p').allTextContents();
    if (tries < 3 && said.some((text) => STUTTERED.test(text))) continue;
    expect(said.join('')).toBe(done);
    return;
  }
}

test.describe('measuring a simulated room', () => {
  test.describe.configure({ timeout: 100_000 });

  test('finds a 42.9 Hz boom', async ({ page }) => {
    const mode = { hz: 42.9, gainDb: 12, decayS: 1.5 };
    await simulateRoom(page, { delayMs: 10, mode }, { delayMs: 10, mode });
    await start(page);
    await finish(page, () => page.getByRole('button', { name: 'Measure this seat' }).click(), 'Seat 1 is measured.');
    await expect.poll(async () => (await saved(page)).seats.length).toBe(1);
    const { levelDb } = (await saved(page)).seats[0];
    const loudest = 20 * 2 ** (levelDb.indexOf(Math.max(...levelDb)) / 24);
    expect(Math.abs(Math.log2(loudest / 42.9))).toBeLessThan(1 / 12);
  });

  test('finds a 9.9 ms difference between speakers', async ({ page }) => {
    await simulateRoom(page, { delayMs: 10 }, { delayMs: 19.9 });
    await start(page);
    await finish(page, () => page.getByRole('button', { name: 'Compare timing' }).click(), 'Timing at Position 1 is measured.');
    await expect(page.getByRole('heading', { name: /The left speaker arrives 9\.\d ms early|The left speaker arrives 10 ms early/ })).toBeVisible();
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

  test('lets go of the microphone when you leave mid-sweep', async ({ page }) => {
    await simulateRoom(page, { delayMs: 10 }, { delayMs: 10 });
    await start(page);
    await page.getByRole('button', { name: 'Measure this seat' }).click();
    await expect.poll(() => playingNow(page), { timeout: 10_000 }).toBeGreaterThan(0.005);
    await page.getByRole('link', { name: 'Predict' }).click();
    await page.waitForTimeout(100);
    expect(await playingNow(page)).toBe(0);
    expect(await microphoneState(page)).toBe('ended');
  });

  test('works by keyboard alone, contacts nobody and exports no audio', async ({ page, baseURL }) => {
    const outside: string[] = [];
    page.on('request', (r) => {
      if (!r.url().startsWith(baseURL!) && !/^(data|blob):/.test(r.url())) outside.push(r.url());
    });
    await simulateRoom(page, { delayMs: 10 }, { delayMs: 10 });
    await page.goto('/#measure');
    const tabTo = async (name: string) => {
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press('Tab');
        if (await page.getByRole('button', { name, exact: true }).evaluate((el) => el === document.activeElement).catch(() => false)) return;
      }
      throw new Error(`Never reached ${name}`);
    };
    await tabTo('Turn on microphone');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Microphone is on')).toBeVisible();
    await tabTo('Measure this seat');
    // After a stutter, focus is back on the button, so Enter repeats.
    await finish(page, () => page.keyboard.press('Enter'), 'Seat 1 is measured.');
    await expect(page.getByRole('button', { name: 'Measure this seat' })).toBeFocused();

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export project' }).press('Enter');
    const text = await readFile(await (await download).path(), 'utf8');
    const longestList = (v: unknown): number =>
      v && typeof v === 'object' ? Math.max(Array.isArray(v) ? v.length : 0, ...Object.values(v).map(longestList)) : 0;
    expect(JSON.parse(text).measurements.seats).toHaveLength(1);
    expect(longestList(JSON.parse(text))).toBeLessThanOrEqual(400); // One second of audio is 44,100 numbers or more.
    expect(outside).toEqual([]);
  });
});

test('explains a blocked microphone', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  });
  await page.goto('/#measure');
  await page.getByRole('button', { name: 'Turn on microphone' }).click();
  await expect(page.getByRole('alert')).toHaveText('Microphone access is blocked. Allow it in your browser’s site settings, then try again.');
});

for (const [name, colorScheme, width] of [['light', 'light', 1280], ['dark', 'dark', 1280], ['light on a phone', 'light', 360], ['dark on a phone', 'dark', 360]] as const) {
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
