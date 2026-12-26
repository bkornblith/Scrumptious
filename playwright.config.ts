import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

/** Where Claude's cloud machines keep a browser without a window, which is lighter than the full one. */
const INSTALLED = '/opt/pw-browsers/chromium_headless_shell';

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/build.ts',
  // Each worker has its own app (see e2e/test.ts), so any test can run beside any other, on either screen size.
  fullyParallel: true,
  workers: process.env.WORKERS ? Number(process.env.WORKERS) : '100%',
  use: {
    // Set CHROMIUM_PATH to use a browser that is already installed.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH ?? (existsSync(INSTALLED) ? INSTALLED : undefined) },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, grep: /@phone/ },
  ],
  webServer: { command: 'node e2e/recipe-site.mjs', url: 'http://localhost:3101/curry' },
});
