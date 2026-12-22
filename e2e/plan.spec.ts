import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** The sample club with its simulated measurements, on the Fix page. */
async function openPlan(page: Page) {
  await page.goto('/#measure');
  await page.getByRole('button', { name: 'Load sample measurements' }).click();
  await expect(page.locator('.results li')).toHaveCount(4, { timeout: 40_000 });
  await page.getByRole('link', { name: 'Fix', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your plan for Sample club' })).toBeVisible();
}

test('matches the predicted boom with the measured one, and asks nobody else', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => { if (!/^(http:\/\/localhost:4174\/|data:|blob:)/.test(r.url())) outside.push(r.url()); });
  await openPlan(page);
  const first = page.locator('.plan-list > li').first();
  await expect(first.getByRole('heading', { level: 3 })).toHaveText('Boom at 42.9 Hz');
  await expect(first.getByText('Simulated match', { exact: true })).toBeVisible();
  await expect(page.getByText('Add 9.9 ms to the left speaker')).toBeVisible();
  expect(outside).toEqual([]);
});

test('opens a preview with the keyboard', async ({ page }) => {
  await page.goto('/#fix');
  const summary = page.locator('li', { has: page.getByRole('heading', { name: 'Boom at 80.1 Hz' }) }).locator('summary:visible', { hasText: 'Show preview' }).first();
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('img', { name: /before and after the change/ })).toBeVisible();
});

test('prints in light colors with everything open and no controls', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/#fix');
  await page.evaluate(() => { window.print = () => {}; });
  await page.emulateMedia({ colorScheme: 'dark', media: 'print' });
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.locator('body')).toHaveCSS('color', 'rgb(27, 31, 36)');
  await expect(page.locator('button:visible, nav:visible, summary:visible')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Angles' }).first()).toBeVisible();
  await expect(page.getByText(/^Printed \w+ \d+, 20\d\d\. Predictions are estimates/)).toBeVisible();
  await expect(page.getByText('Created by David Petry')).toBeVisible();
  // Letter paper is 816 px wide, less the margins.
  await page.setViewportSize({ width: 700, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.emulateMedia({ media: 'screen' });
  await expect(page.locator('main details[open]')).toHaveCount(0);
});

test('prints the name of every problem on Predict', async ({ page }) => {
  await page.goto('/');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.problem > button').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Boom at 42.9 Hz' })).toBeVisible();
  await expect(page.locator('.listen:visible, .quiet:visible, nav:visible')).toHaveCount(0);
});

test('makes a PDF short enough to carry', async ({ page }) => {
  await openPlan(page);
  const pdf = (await page.pdf({ format: 'Letter' })).toString('latin1');
  const pages = pdf.match(/\/Type\s*\/Page\b(?!s)/g)!.length;
  expect(pages).toBeGreaterThanOrEqual(1);
  expect(pages).toBeLessThanOrEqual(12);
});

for (const colorScheme of ['light', 'dark'] as const) {
  for (const width of [1280, 360]) {
    test(`meets WCAG A and AA checks in the ${colorScheme} theme at ${width} px`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: 800 });
      await openPlan(page);
      await page.evaluate(() => document.querySelectorAll('main details').forEach((d) => ((d as HTMLDetailsElement).open = true)));
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
}
