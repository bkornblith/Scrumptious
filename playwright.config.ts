import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  workers: 1, // The tests share one library of recipes.
  use: {
    baseURL: 'http://localhost:3100',
    // Set CHROMIUM_PATH to use a browser that is already installed.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, grep: /@phone/ },
  ],
  webServer: [
    {
      command: 'rm -rf .data-e2e && npm run build && npm start -- -p 3100',
      url: 'http://localhost:3100/login',
      timeout: 180_000,
      env: { APP_PASSWORD: 'correct horse', DATA_DIR: '.data-e2e', IMPORT_ALLOW_PRIVATE: 'yes' },
    },
    { command: 'node e2e/recipe-site.mjs', url: 'http://localhost:3101/curry' },
  ],
});
