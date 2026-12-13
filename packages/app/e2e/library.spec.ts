import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { launch } from './launch';

/** When set, screenshots of each step are written there (the walkthrough uses them). */
const SHOTS = process.env['E2E_SCREENSHOT_DIR'];

test('the Library: a star is made before any scene, gets a look and screen tests, then leads to the script', async () => {
  test.setTimeout(90_000);
  const project = mkdtempSync(join(tmpdir(), 'tapestry-e2e-'));
  const { app, window } = await launch(project);

  await window.getByRole('button', { name: 'Library', exact: true }).click();
  const list = window.getByRole('complementary', { name: 'Library' });
  const work = window.getByRole('main', { name: 'Library' });
  await expect(work.getByRole('heading', { name: 'Your cast, places and things' })).toBeVisible();

  // 1. Maria is added in the Library, before the script mentions her anywhere it knows of.
  await list.getByRole('button', { name: 'Add to Cast' }).click();
  await list.getByRole('textbox', { name: 'Name of the new character' }).fill('Maria');
  await list.getByRole('button', { name: 'Add', exact: true }).click();
  const maria = window.getByRole('main', { name: 'Maria' });
  await expect(maria.getByRole('heading', { name: 'Maria', level: 1 })).toBeVisible();
  await expect(
    list.getByRole('button', { name: /Maria no picture · no voice chosen/ }),
  ).toBeVisible();

  // 2. No screen test without a picture; then a picture is made and chosen.
  await expect(maria.getByRole('button', { name: 'Make a screen test' })).toBeDisabled();
  await maria
    .getByPlaceholder(/Age, build, face/)
    .fill('A ferry captain in her fifties, grey braid');
  await maria.getByRole('button', { name: 'Make a picture' }).click();
  await maria.getByRole('button', { name: 'Use this picture for Maria' }).click();
  await expect(maria.getByText('✓ In use')).toBeVisible();

  // 3. Two screen tests, one with its own action; one is deleted again.
  await maria.getByRole('button', { name: 'Make a screen test' }).click();
  await maria
    .getByPlaceholder(/They look into the camera/)
    .fill('She laughs and pulls up her collar.');
  await maria.getByRole('button', { name: 'Make another screen test' }).click();
  await expect(maria.getByLabel('Screen test', { exact: true })).toHaveCount(2, {
    timeout: 30_000,
  });
  if (SHOTS) await window.screenshot({ path: join(SHOTS, 'library-1-star.png') });
  await maria.locator('.screen-test').first().hover();
  await maria.getByRole('button', { name: 'Delete this screen test' }).first().click();
  await expect(maria.getByLabel('Screen test', { exact: true })).toHaveCount(1);

  // 4. Where she appears: the starter script names her in every scene; a scene opens in Write.
  const details = window.getByRole('complementary', { name: 'Details' });
  await expect(details.getByText('A picture it is drawn from in every shot')).toBeVisible();
  await details.getByRole('button', { name: /^2 / }).click();
  await expect(window.getByRole('heading', { name: 'Script' })).toBeVisible();
  await expect(
    window.getByRole('complementary', { name: 'In this scene' }).getByText('In scene 2'),
  ).toBeVisible();

  await app.close();
});
