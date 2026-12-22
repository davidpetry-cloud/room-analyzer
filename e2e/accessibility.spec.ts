import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

for (const colorScheme of ['light', 'dark'] as const) {
  for (const width of [1280, 360]) {
    test.describe(`${colorScheme} theme at ${width} px`, () => {
      test.use({ colorScheme, viewport: { width, height: 800 } });

      test('meets WCAG A and AA checks with everything open', async ({ page }) => {
        await page.goto('/');
        await page.getByText('Project', { exact: true }).click();
        await page.getByRole('button', { name: 'New room' }).click();
        await page.getByRole('button', { name: /^Show \d+ low-priority/ }).click();
        await page.getByRole('button', { name: 'Go back to Sample club' }).click();
        await page.getByRole('checkbox', { name: 'This room isn’t a simple box' }).check();
        await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
        await page.getByRole('button', { name: 'Add panel or curtain' }).click();
        await page.getByRole('textbox', { name: 'Width', exact: true }).fill('abc');
        await page.getByRole('button', { name: 'Boom at 42.9 Hz' }).click();
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      });

      test('meets the checks with each menu open, in the other theme', async ({ page }) => {
        const other = colorScheme === 'light' ? 'Dark' : 'Light';
        await page.goto('/');
        await page.getByText('Settings', { exact: true }).click();
        await page.getByRole('radio', { name: other }).check();
        await expect(page.locator('body')).toHaveCSS('background-color', other === 'Dark' ? 'rgb(18, 20, 22)' : 'rgb(238, 241, 243)');
        for (const menu of ['Settings', 'Project']) {
          if (menu === 'Project') await page.getByText(menu, { exact: true }).click();
          const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
          expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        }
        await page.reload();
        await expect(page.locator('html')).toHaveAttribute('data-theme', other.toLowerCase());
      });

      test('meets the checks on the directions page', async ({ page }) => {
        await page.goto('/#help');
        await expect(page.getByRole('heading', { name: 'How to use Room Analyzer' })).toBeVisible();
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      });

      test('meets the checks on the math page', async ({ page }) => {
        await page.goto('/#math');
        await expect(page.getByRole('heading', { level: 2, name: 'The math' })).toBeVisible();
        const sizes = await page.evaluate(() => ['main h2', 'main h3', 'main h4', 'main p'].map((s) => parseFloat(getComputedStyle(document.querySelector(s)!).fontSize)));
        expect(sizes).toEqual([...new Set(sizes)].sort((a, b) => b - a));
        await expect(page.locator('.menu').first()).toHaveCSS('border-top-width', '0px');
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      });

      test('meets the checks in an empty room', async ({ page }) => {
        await page.goto('/');
        await page.getByText('Project', { exact: true }).click();
        await page.getByRole('button', { name: 'New room' }).click();
        await page.getByRole('button', { name: /^Show \d+ low-priority/ }).click();
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
      });
    });
  }
}
