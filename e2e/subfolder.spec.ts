import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { finish, simulateRoom, start } from './simulatedRoom';

const FOLDER = '/room-analyzer/';
const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.txt': 'text/plain',
};

let server: Server;
let address: string;

/** GitHub Pages serves a project from a folder, not from the top of the site. */
test.beforeAll(async () => {
  server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url!, 'http://localhost');
    const file = normalize(pathname.slice(FOLDER.length) || 'index.html');
    try {
      if (!pathname.startsWith(FOLDER) || file.startsWith('..')) throw new Error('outside the folder');
      const body = await readFile(join('dist', file));
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  address = `http://localhost:${(server.address() as AddressInfo).port}${FOLDER}`;
});
test.afterAll(() => new Promise((closed) => server.close(closed)));

test('predicts and measures when it is served from a folder', async ({ page }) => {
  test.setTimeout(100_000);
  const broken: string[] = [];
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) broken.push(r.url());
  });
  await simulateRoom(page, { delayMs: 10 }, { delayMs: 19.9 });
  await page.goto(address);
  await expect(page.getByRole('button', { name: /42\.9 Hz/ }).first()).toBeVisible();
  await start(page, address);
  // Measuring loads the recorder and the analysis worker, which have addresses of their own.
  await finish(page, () => page.getByRole('button', { name: 'Measure this seat' }).click(), 'Seat 1 is measured.');
  expect(broken).toEqual([]);
});
