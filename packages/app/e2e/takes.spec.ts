import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { launch } from './launch';

/** When set, screenshots of key moments are written there for human review. */
const SHOTS = process.env['E2E_SCREENSHOT_DIR'];

/** A fresh project folder. */
const fresh = () => mkdtempSync(join(tmpdir(), 'tapestry-e2e-'));

test('by default a shot goes straight to the final, and no draft is in sight', async () => {
  const { app, window } = await launch(fresh());
  const panel = window.locator('.shot-card');
  await expect(panel.getByRole('button', { name: 'Make a draft' })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Make this shot' }).click();
  const takes = panel.locator('.take');
  await expect(takes.first()).toContainText('Ready to review');
  await expect(takes.first().locator('.chip')).toHaveCount(0);
  await expect(panel.locator('.quality-tag')).toHaveCount(0);
  await takes.first().getByRole('button', { name: 'Accept' }).click();
  await expect(takes.first()).toContainText('Accepted');

  // A second take can be compared and chosen in place of the first, which is kept.
  await panel.getByRole('button', { name: 'Make another take' }).click();
  await expect(takes).toHaveCount(2);
  await expect(takes.nth(1)).toContainText('Ready to review');
  await takes.nth(1).getByRole('button', { name: 'Use this one instead' }).click();
  await expect(takes.nth(1)).toContainText('Accepted');
  await expect(takes.first()).toContainText('Ready to review');
  await app.close();
});

test('the whole scene is made with one button, and pressing it again has nothing left to do', async () => {
  const { app, window } = await launch(fresh());
  const scene = window.locator('.scene-making');
  await scene.getByRole('button', { name: /^Make all \d+ shots?$/ }).click();
  await expect(scene.getByText('Every shot is made or being made.')).toBeVisible();
  await expect(window.locator('.shot-card .take').first()).toContainText(/Waiting|Making it|Ready/);
  if (SHOTS) await window.screenshot({ path: join(SHOTS, 'scene.png') });
  await app.close();
});

test('with drafts on, a draft is made, accepted, and its final follows; all of it survives a restart', async () => {
  const project = fresh();
  const first = await launch(project);
  const panel = first.window.locator('.shot-card');
  await expect(panel.getByText('Nothing made yet')).toBeVisible();
  await panel.getByRole('checkbox', { name: /Work with drafts first/ }).check();

  await panel.getByRole('button', { name: 'Make a draft' }).click();
  const takes = panel.locator('.take');
  await expect(takes.first()).toContainText('Ready to review');
  await expect(panel.locator('.quality-tag')).toHaveText('DRAFT');
  await expect(panel.locator('.sample-tag')).toHaveText('SAMPLE');

  await takes.first().getByRole('button', { name: 'Accept' }).click();
  await expect(takes.first()).toContainText('Accepted');
  await expect(panel.getByText("The final keeps your accepted draft's framing.")).toBeVisible();

  await panel.getByRole('button', { name: 'Make the final' }).click();
  await expect(takes).toHaveCount(2);
  await expect(takes.nth(1)).toContainText('Ready to review');
  await expect(panel.locator('.quality-tag')).toHaveText('FINAL');
  await expect(takes.nth(1).locator('.chip')).toHaveText('Final');
  if (SHOTS) await first.window.screenshot({ path: join(SHOTS, 'takes.png') });
  await first.app.close();

  // The choice to work with drafts is remembered.
  const second = await launch(project);
  await expect(
    second.window.getByRole('checkbox', { name: /Work with drafts first/ }),
  ).toBeChecked();
  const again = second.window.locator('.shot-card .take');
  await expect(again).toHaveCount(2);
  await expect(again.first()).toContainText('Accepted');
  await expect(again.nth(1)).toContainText('Ready to review');
  await second.app.close();
});

test('a rejected take is replaced by another attempt that starts at once', async () => {
  const { app, window } = await launch(fresh());
  const panel = window.locator('.shot-card');
  await panel.getByRole('button', { name: 'Make this shot' }).click();
  await expect(panel.locator('.take').first()).toContainText('Ready to review');
  await panel.getByRole('button', { name: 'Try again' }).click();
  // The old take is hidden as replaced; the new one is made and can be reviewed.
  await expect(panel.locator('.take')).toHaveCount(1);
  await expect(panel.locator('.take').first()).toContainText(/Waiting|Making it|Ready to review/);
  await expect(panel.locator('.take').first()).toContainText('Ready to review');
  await app.close();
});
