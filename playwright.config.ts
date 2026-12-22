import { defineConfig } from '@playwright/test';

/** These play sound in real time. A busy computer makes it stutter, and the app then rightly refuses to save it. */
const REAL_TIME = /(measure|hidden|subfolder)\.spec\.ts$/;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: 'line',
  use: { baseURL: 'http://localhost:4174', locale: 'en-US' },
  projects: [
    { name: 'pages', testIgnore: REAL_TIME },
    // One at a time, once everything else has finished.
    { name: 'sound', testMatch: REAL_TIME, workers: 1, dependencies: ['pages'] },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4174 --strictPort',
    url: 'http://localhost:4174',
    reuseExistingServer: false,
  },
});
