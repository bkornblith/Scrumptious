import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test as base } from '@playwright/test';

export { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

/** Each worker has an app and a storage of its own, so tests run side by side without seeing each other's recipes. */
export const test = base.extend<object, { app: string }>({
  app: [async ({}, use, { parallelIndex }) => {
    const port = 3110 + parallelIndex * 2;
    const url = `http://localhost:${port}`;
    const storage = spawn(process.execPath, ['e2e/fake-r2.mjs', String(port + 1)], { stdio: 'inherit' });
    const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port)], {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: {
        ...process.env,
        NODE_ENV: 'production',
        APP_PASSWORD: 'correct horse',
        IMPORT_ALLOW_PRIVATE: 'yes',
        R2_ENDPOINT: `http://127.0.0.1:${port + 1}`,
        R2_ACCOUNT_ID: 'test',
        R2_ACCESS_KEY_ID: 'test',
        R2_SECRET_ACCESS_KEY: 'test',
        R2_BUCKET: 'test',
      },
    });
    while (!(await fetch(`${url}/login`).catch(() => null))?.ok) {
      if (app.exitCode !== null || storage.exitCode !== null) throw new Error(`The app didn’t start on port ${port}. Is something else using it?`);
      await new Promise((r) => setTimeout(r, 100));
    }
    await use(url);
    // The next worker here uses the same ports, so they have to be free.
    await Promise.all([app, storage].map((p) => { p.kill(); return once(p, 'exit'); }));
  }, { scope: 'worker', auto: true, timeout: 60_000 }],
  baseURL: async ({ app }, use) => use(app),
});
