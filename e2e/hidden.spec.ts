import { expect, test, type Page } from '@playwright/test';
import { simulateRoom, start } from './simulatedRoom';

/** What has the focus, and whether the result bar covers any of it. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    const bar = document.querySelector('.dock.open')!;
    if (!el || el === document.body) return null;
    const name = (el.getAttribute('aria-label') ?? el.innerText ?? '').trim().slice(0, 40) || el.tagName;
    if (bar.contains(el)) return { name, hidden: false };
    const a = el.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    // An element taller than the space can't fit, so its top has to be in view instead.
    const tall = a.height > b.top - 80;
    return { name, hidden: overlap > 1 && a.right > b.left && !(tall && a.top >= 0 && a.top < b.top - 44) };
  });

for (const [width, height] of [[1280, 720], [360, 640]]) {
  test(`the result bar never covers what has the keyboard focus at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await simulateRoom(page, { delayMs: 10 }, { delayMs: 10 });
    await start(page);
    // Stopping is the quickest way to leave a message in the bar.
    await page.getByRole('button', { name: 'Measure this seat' }).click();
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Dismiss' })).toBeVisible();
    for (const key of ['Tab', 'Shift+Tab']) {
      const hidden = new Set<string>();
      const seen = new Set<string>();
      // Enough presses to go all the way around the page, past the browser's own controls.
      for (let i = 0; i < 80; i++) {
        await page.keyboard.press(key);
        const now = await focused(page);
        if (now) seen.add(now.name);
        if (now?.hidden) hidden.add(now.name);
      }
      expect([...seen]).toEqual(expect.arrayContaining(['Compare timing', 'The math', 'Dismiss']));
      expect.soft([...hidden], `with ${key}`).toEqual([]);
    }
  });
}
