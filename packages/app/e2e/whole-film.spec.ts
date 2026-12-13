import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { launch } from './launch';

/** When set, screenshots of each step are written there (the walkthrough uses them). */
const SHOTS = process.env['E2E_SCREENSHOT_DIR'];

/** Whether ffmpeg can be started; making the film needs it. */
function hasFfmpeg(): boolean {
  try {
    execFileSync(process.env['TAPESTRY_FFMPEG'] ?? 'ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Saves a screenshot for the walkthrough.
 * @param window The app window.
 * @param name File name without extension.
 */
async function snap(window: Page, name: string): Promise<void> {
  if (SHOTS) await window.screenshot({ path: join(SHOTS, `${name}.png`) });
}

test('the whole film: a cast with a look and a voice, a scene with its lines and music, then the film', async () => {
  test.setTimeout(120_000);
  const project = mkdtempSync(join(tmpdir(), 'tapestry-e2e-'));
  const { app, window } = await launch(project);
  const panel = window.getByRole('complementary', { name: 'In this scene' });

  // 1. Maria joins the cast from the script, and gets a description, a picture and a voice.
  await window.locator('.m-new', { hasText: 'MARIA' }).first().click();
  const add = window.getByRole('dialog', { name: 'Add Maria' });
  await add.getByRole('button', { name: 'Add Maria' }).click();
  await expect(panel.getByText(/No picture yet for Maria/)).toBeVisible();
  await panel.getByRole('button', { name: /^Maria/ }).click();
  await panel
    .getByPlaceholder(/Age, build, face/)
    .fill('A ferry captain in her fifties, grey braid');
  await panel.getByRole('button', { name: 'Make a picture' }).click();
  await panel.getByRole('button', { name: 'Use this picture for Maria' }).first().click();
  await expect(panel.getByText('✓ In use')).toBeVisible();
  await expect(panel.getByText(/No picture yet for Maria/)).toHaveCount(0);
  // Her own voice, described in words: a sample is made, listened to and chosen.
  await panel.getByPlaceholder(/hoarse, low and slow/).fill('warm, husky, a little weary');
  await panel.getByRole('button', { name: 'Make this voice' }).click();
  await panel.getByRole('button', { name: 'Use this voice' }).click({ timeout: 30_000 });
  await expect(panel.getByText(/Speaks in their own voice/)).toBeVisible();
  await snap(window, 'film-1b-voice');
  // A built-in voice can still be chosen instead.
  await panel.getByRole('combobox').selectOption('bf_emma');
  await expect(panel.getByText(/Speaks in the built-in voice Emma/)).toBeVisible();
  // A second picture that is not wanted is deleted again.
  await panel.getByRole('button', { name: 'Make another picture' }).click();
  await expect(panel.locator('.look-choice')).toHaveCount(2);
  await panel
    .locator('.look-choice:not([data-in-use])')
    .getByRole('button', { name: /^(Delete this picture|Stop making this picture)$/ })
    .click();
  await expect(panel.locator('.look-choice')).toHaveCount(1);
  await expect(panel.getByText('✓ In use')).toBeVisible();
  // Clicking the picture in use switches it off, and on again.
  await panel.getByRole('button', { name: 'Stop using this picture for Maria' }).click();
  await expect(panel.getByText(/No picture yet for Maria/)).toBeVisible();
  await panel.getByRole('button', { name: 'Use this picture for Maria' }).click();
  await expect(panel.getByText('✓ In use')).toBeVisible();
  await snap(window, 'film-1-cast');

  // 2. The scene gets a music note, written into the script by the panel.
  await panel.getByRole('button', { name: 'Add music' }).click();
  await window.keyboard.type('low strings, foghorn mood');
  await expect(panel.getByText('Music · low strings, foghorn mood')).toBeVisible();

  // 3. The whole scene is made: every shot, Maria's line read aloud, and the music.
  await panel.getByRole('button', { name: /^Make all \d+ shots?$/ }).click();
  await expect(panel.getByText('Every shot is made or being made.')).toBeVisible();
  // Shots, the line and the music are made one after another.
  await expect(panel.locator('.sound-row audio').first()).toBeVisible({ timeout: 60_000 });
  await panel.getByRole('button', { name: 'Next shot' }).click();
  await expect(panel.getByText('Spoken line · MARIA')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Read it again' })).toBeEnabled({
    timeout: 60_000,
  });
  await snap(window, 'film-2-scene');

  // 4. The film: what is missing is said first, then it is put together and can be watched.
  await window.getByRole('button', { name: 'Make the film' }).click();
  const dialog = window.getByRole('dialog', { name: 'The film' });
  await expect(dialog.getByText(/not made yet: shown as black/)).toBeVisible();
  await snap(window, 'film-3-check');
  if (!hasFfmpeg()) {
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await app.close();
    test.skip(true, 'ffmpeg is not installed, so the film itself cannot be made here');
    return;
  }
  await dialog.getByRole('button', { name: 'Make it anyway' }).click();
  await expect(dialog.getByRole('heading', { name: /Your film is ready/ })).toBeVisible({
    timeout: 90_000,
  });
  await snap(window, 'film-4-ready');
  expect(existsSync(join(project, 'exports', 'Demo Film.mp4'))).toBe(true);
  await app.close();
});
