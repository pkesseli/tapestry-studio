import { mkdtempSync, writeFileSync } from 'node:fs';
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

/** A 1×1 PNG, to bring in as a photo. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('the Library: angles, a kept reel, your own photo and voice, rename, merge and delete', async () => {
  test.setTimeout(120_000);
  const project = mkdtempSync(join(tmpdir(), 'tapestry-e2e-'));
  const files = mkdtempSync(join(tmpdir(), 'tapestry-e2e-files-'));
  writeFileSync(join(files, 'me.png'), PNG);
  writeFileSync(join(files, 'hello.wav'), Buffer.from('RIFF0000WAVE'));
  const { app, window } = await launch(project);
  /**
   * Makes the next file dialog answer with a file.
   * @param file Absolute path.
   */
  const nextFile = (file: string) =>
    app.evaluate(({ dialog }, chosen) => {
      dialog.showOpenDialog = (() =>
        Promise.resolve({ canceled: false, filePaths: [chosen] })) as typeof dialog.showOpenDialog;
    }, file);

  await window.getByRole('button', { name: 'Library', exact: true }).click();
  const list = window.getByRole('complementary', { name: 'Library' });
  for (const name of ['Maria', 'Captain']) {
    await list.getByRole('button', { name: 'Add to Cast' }).click();
    await list.getByRole('textbox', { name: 'Name of the new character' }).fill(name);
    await list.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(window.getByRole('main', { name })).toBeVisible();
  }
  await list.getByRole('button', { name: /^Maria/ }).click();
  const maria = window.getByRole('main', { name: 'Maria' });

  // Her own photo is the main picture; angles are drawn from it and one joins it.
  await nextFile(join(files, 'me.png'));
  await maria.getByRole('button', { name: 'Bring in a photo…' }).click();
  await maria.getByRole('button', { name: 'Use this picture for Maria' }).click();
  await expect(maria.getByText('✓ In use · main')).toBeVisible();
  await maria.getByRole('button', { name: 'Make angles' }).click();
  await expect(maria.locator('.look-choice')).toHaveCount(4);
  await maria.getByRole('button', { name: 'Use this picture for Maria' }).first().click();
  await expect(maria.getByRole('button', { name: 'make main' })).toBeVisible();
  await maria.getByRole('button', { name: 'make main' }).click();
  await expect(maria.getByText('✓ In use · main')).toHaveCount(1);
  await expect(maria.getByRole('button', { name: 'make main' })).toHaveCount(1);

  // Her own recording, with its words, becomes her voice.
  await nextFile(join(files, 'hello.wav'));
  await maria.getByRole('button', { name: 'Bring in a recording…' }).click();
  await maria.getByPlaceholder(/Good morning/).fill('Hello there, this is Maria.');
  await maria.getByRole('button', { name: 'Choose the recording…' }).click();
  await maria.getByRole('button', { name: 'Use this voice' }).click();
  await expect(maria.getByText(/Speaks in their own voice/)).toBeVisible();

  // A screen test is kept in the reel, which plays.
  await maria.getByRole('button', { name: 'Make a screen test' }).click();
  await maria.getByRole('button', { name: 'Keep in the reel' }).click({ timeout: 30_000 });
  await expect(maria.getByRole('button', { name: '✓ In the reel' })).toBeVisible();
  await maria.getByRole('button', { name: /Play the reel \(1\)/ }).click();
  await expect(maria.getByLabel('Reel', { exact: true })).toBeVisible();
  if (SHOTS) await window.screenshot({ path: join(SHOTS, 'library-2-reel.png') });

  // Renamed; the old name stays known.
  await maria.getByRole('button', { name: 'Rename', exact: true }).click();
  await maria.getByRole('textbox', { name: 'New name' }).fill('Captain Maria');
  await maria.getByRole('button', { name: 'Rename', exact: true }).last().click();
  const captainMaria = window.getByRole('main', { name: 'Captain Maria' });
  await expect(captainMaria.getByText('also called Maria')).toBeVisible();

  // "Captain" is the same person: merged in.
  window.on('dialog', (dialog) => void dialog.accept());
  await captainMaria.getByRole('button', { name: 'Merge…' }).click();
  await captainMaria.getByRole('combobox').first().selectOption({ label: 'Captain' });
  await captainMaria.getByRole('button', { name: 'Merge into Captain Maria' }).click();
  await expect(list.getByRole('button', { name: /^Captain\b(?! Maria)/ })).toHaveCount(0);
  await expect(captainMaria.getByText('also called Maria, Captain')).toBeVisible();

  // Deleted with everything made of her.
  await captainMaria.getByRole('button', { name: 'Delete…' }).click();
  await expect(window.getByRole('heading', { name: 'Your cast, places and things' })).toBeVisible();

  await app.close();
});

test('costumes and times of day: made in the Library, chosen in the script', async () => {
  test.setTimeout(120_000);
  const project = mkdtempSync(join(tmpdir(), 'tapestry-e2e-'));
  const { app, window } = await launch(project);

  await window.getByRole('button', { name: 'Library', exact: true }).click();
  const list = window.getByRole('complementary', { name: 'Library' });
  await list.getByRole('button', { name: 'Add to Cast' }).click();
  await list.getByRole('textbox', { name: 'Name of the new character' }).fill('Maria');
  await list.getByRole('button', { name: 'Add', exact: true }).click();
  const maria = window.getByRole('main', { name: 'Maria' });
  const costumes = maria.getByRole('region', { name: 'Costumes' });

  // A costume is drawn from her main picture, so there is none to make without one.
  await costumes.getByRole('button', { name: 'Add a costume' }).click();
  await costumes.getByRole('textbox', { name: 'Name of the costume' }).fill('Evening dress');
  await costumes.getByRole('textbox', { name: 'What is different' }).fill('Dark green velvet');
  await costumes.getByRole('button', { name: 'Add', exact: true }).click();
  const dress = costumes.getByRole('group', { name: 'Evening dress' });
  await expect(dress.getByRole('button', { name: 'Make a picture' })).toBeDisabled();
  const look = maria.getByRole('region', { name: 'Look' });
  await look.getByRole('button', { name: 'Make a picture' }).click();
  await look.getByRole('button', { name: 'Use this picture for Maria' }).click();
  await dress.getByRole('button', { name: 'Make a picture' }).click();
  await dress.getByRole('button', { name: 'Use this picture for Maria (Evening dress)' }).click();
  await expect(dress.getByText('✓ In use · main')).toBeVisible();
  // Her usual look still has its own single picture.
  await expect(look.locator('.look-choice')).toHaveCount(1);
  if (SHOTS) {
    await costumes.scrollIntoViewIfNeeded();
    await window.screenshot({ path: join(SHOTS, 'library-3-costumes.png') });
  }

  // In the script, the first scene is told what she wears; the note can be taken back.
  await window.getByRole('button', { name: 'Write', exact: true }).click();
  const panel = window.getByRole('complementary', { name: 'In this scene' });
  const script = window.getByRole('textbox', { name: 'Screenplay' });
  await panel.getByRole('combobox', { name: 'Maria wears' }).selectOption('Evening dress');
  await expect(script).toContainText('[[look: Maria = Evening dress]]');
  await expect(panel.getByRole('combobox', { name: 'Maria wears' })).toHaveValue('Evening dress');
  if (SHOTS) await window.screenshot({ path: join(SHOTS, 'library-4-scene.png') });
  await panel.getByRole('combobox', { name: 'Maria wears' }).selectOption('');
  await expect(script).not.toContainText('[[look:');

  await app.close();
});
