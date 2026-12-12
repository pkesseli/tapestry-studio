import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { launch } from './launch';

/** Root of the repository. */
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** Token and port of the test server. */
const TOKEN = 'e2e-token-0123456789';
const PORT = 18_765;

/** The running server. */
let server: ChildProcess;

test.beforeAll(async () => {
  server = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      join(REPO, 'packages', 'model-server', 'src', 'main.ts'),
      '--fake',
      '--http',
      '--port',
      String(PORT),
      '--data',
      mkdtempSync(join(tmpdir(), 'tapestry-server-')),
    ],
    { cwd: REPO, env: { ...process.env, TAPESTRY_SERVER_TOKEN: TOKEN }, stdio: 'inherit' },
  );
  await expect
    .poll(
      () =>
        fetch(`http://127.0.0.1:${PORT}/v1/health`, {
          headers: { authorization: `Bearer ${TOKEN}` },
        })
          .then((r) => r.status)
          .catch(() => 0),
      { timeout: 20_000 },
    )
    .toBe(200);
});

test.afterAll(() => {
  server.kill();
});

test('with a model server the app leaves practice mode and the footage comes over HTTP', async () => {
  process.env['TAPESTRY_MODEL_SERVER_URL'] = `http://127.0.0.1:${PORT}`;
  process.env['TAPESTRY_MODEL_SERVER_TOKEN'] = TOKEN;
  try {
    const { app, window } = await launch(mkdtempSync(join(tmpdir(), 'tapestry-e2e-')));
    await expect(window.getByRole('status').filter({ hasText: 'PRACTICE MODE' })).toHaveCount(0);
    const panel = window.locator('.shot-card');
    await panel.getByRole('button', { name: 'Make this shot' }).click();
    await expect(panel.locator('.take').first()).toContainText('Ready to review', {
      timeout: 20_000,
    });
    // Straight to the final by default, so no draft tag; real times are shown outside practice mode.
    await expect(panel.locator('.quality-tag')).toHaveCount(0);
    await expect(panel.locator('.take').first()).toContainText('made in');
    await expect(panel.locator('.sample-tag')).toHaveCount(0);
    await app.close();
  } finally {
    delete process.env['TAPESTRY_MODEL_SERVER_URL'];
    delete process.env['TAPESTRY_MODEL_SERVER_TOKEN'];
  }
});
