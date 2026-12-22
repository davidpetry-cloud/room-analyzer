import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const boom = (page: Page) => page.getByRole('button', { name: 'Boom at 42.9 Hz' });
const fixes = (page: Page) => page.getByRole('list', { name: 'Fixes, in the order to try them' });

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  (page as Page & { errors?: string[] }).errors = errors;
  await page.goto('/');
});
test.afterEach(({ page }) => {
  expect((page as Page & { errors?: string[] }).errors).toEqual([]);
});

test('explains the sample room’s boom and how to fix it', async ({ page }) => {
  await page.getByText('Project', { exact: true }).click();
  await page.getByRole('button', { name: 'Load sample room' }).click();
  await boom(page).click();
  await expect(page.getByRole('heading', { name: 'How to fix: Boom at 42.9 Hz' })).toBeFocused();
  await expect(fixes(page).getByRole('heading')).toHaveText(['Placement', 'Materials', 'Angles', 'EQ']);
  await expect(fixes(page)).toContainText('Fit bass traps tuned to about 43 Hz');
});

test('works with the keyboard alone', async ({ page }) => {
  const tabTo = async (name: RegExp) => {
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab');
      const label = await page.evaluate(() => {
        const el = document.activeElement!;
        return el.getAttribute('aria-label') ?? el.textContent ?? '';
      });
      if (name.test(label)) return;
    }
    throw new Error(`Never reached ${name}`);
  };
  await tabTo(/^LM Left main/);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator(':focus')).toHaveAttribute('aria-label', /^LM Left main, downstage right, 10\.2 ft/);
  await tabTo(/^Boom at 42\.9 Hz/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'How to fix: Boom at 42.9 Hz' })).toBeFocused();
  await tabTo(/^Show as a table/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('rowheader', { name: '31.5 Hz' })).toBeVisible();
});

test('drags a speaker and updates its typed position', async ({ page }) => {
  const main = page.getByRole('button', { name: /^LM Left main/ });
  const box = (await main.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 20, { steps: 4 });
  await page.mouse.up();
  await expect(main).not.toHaveAttribute('aria-label', /, 9\.8 ft from the upstage wall, 4\.9 ft from the house left wall/);
  const after = (await main.boundingBox())!;
  expect(Math.abs(after.x - box.x - 80)).toBeLessThan(3);
  expect(Math.abs(after.y - box.y - 20)).toBeLessThan(3);
});

test('switches between feet and meters', async ({ page }) => {
  const plan = page.getByRole('group', { name: /^Side view/ });
  await expect(plan).toContainText('13.1 ft');
  await page.getByText('Settings', { exact: true }).click();
  await page.getByRole('radio', { name: 'Meters' }).check();
  await expect(plan).toContainText('4 m');
  await expect(page.getByRole('textbox', { name: 'Height', exact: true })).toHaveValue('4');
});

test('exports a project and opens it again', async ({ page }) => {
  const length = page.getByRole('textbox', { name: 'Length', exact: true });
  await length.fill('60');
  const titles = () => page.getByRole('list', { name: 'Likely problems' }).getByRole('button').allTextContents();
  await expect.poll(async () => (await titles()).includes('Boom at 34.3 Hz')).toBe(true);
  await page.waitForTimeout(300);
  const before = await titles();

  const downloading = page.waitForEvent('download');
  await page.getByText('Project', { exact: true }).click();
  await page.getByRole('button', { name: 'Export project' }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe('sample-club.json');
  const buffer = await readFile(await file.path());

  await page.goto('about:blank');
  await page.context().clearCookies();
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(length).toHaveValue('49.2');
  await page.getByLabel('Open project').setInputFiles({ name: 'sample-club.json', mimeType: 'application/json', buffer });
  await expect(length).toHaveValue('60');
  await expect.poll(titles).toEqual(before);
});

test('remembers the room after a reload', async ({ page }) => {
  await page.getByRole('textbox', { name: 'Venue name' }).fill('The Basement');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('room-analyzer.project'))).toContain('The Basement');
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Venue name' })).toHaveValue('The Basement');
});

test('plays the graph and stops on Escape', async ({ page }) => {
  await page.getByRole('button', { name: 'Listen to this graph' }).click();
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Listen to this graph' })).toBeVisible({ timeout: 2000 });
});

test('sends nothing to other sites', async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(baseURL!) && !/^(data|blob):/.test(r.url())) outside.push(r.url());
  });
  await page.reload();
  await boom(page).click();
  await page.getByRole('textbox', { name: 'Length', exact: true }).fill('70');
  await page.waitForTimeout(800);
  expect(outside).toEqual([]);
});

test('is blocked by the browser from contacting anywhere', async ({ page }) => {
  const blocked = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        document.addEventListener('securitypolicyviolation', (e) => resolve(e.effectiveDirective));
        fetch('/anything').then(() => resolve('allowed'), () => {});
      }),
  );
  expect(blocked).toBe('connect-src');
  (page as Page & { errors?: string[] }).errors!.length = 0; // The blocked request is expected here.
});

test('ships the licenses of everything it bundles', async ({ request }) => {
  const text = await (await request.get('/licenses.txt')).text();
  for (const part of ['pyroomacoustics', 'Meta Platforms', 'SIL OPEN FONT LICENSE']) expect(text).toContain(part);
});
