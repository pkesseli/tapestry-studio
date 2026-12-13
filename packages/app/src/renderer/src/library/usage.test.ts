import { createEntity } from '@tapestry/core';
import { analyze, deriveScenes } from '@tapestry/script';
import { SCREEN_TEST_ACTIONS, STARTER_SCREENPLAY } from '@tapestry/service';
import { expect, test } from 'vitest';
import { USUAL_SCREEN_TEST, appearancesOf, matches, needsOf } from './usage';

const maria = createEntity({ kind: 'character', name: 'Maria' });
const lighthouse = createEntity({ kind: 'prop', name: 'Lighthouse' });

/** The starter screenplay's scenes with the given cast. */
function scenesWith(...entities: ReturnType<typeof createEntity>[]) {
  const analysis = analyze('fountain', STARTER_SCREENPLAY, entities);
  if (!analysis.fountain) throw new Error('not a screenplay');
  return deriveScenes(analysis.fountain, analysis.mentions, []);
}

test('an entity appears in the scenes that name it, with the shots that show it or give it a line', () => {
  const appearances = appearancesOf(maria, scenesWith(maria));
  expect(appearances.map((a) => a.number)).toEqual([1, 2, 3]);
  expect(appearances.every((a) => a.shots > 0)).toBe(true);
  expect(appearancesOf(lighthouse, scenesWith(maria))).toEqual([]);
});

test('what an entity still needs: a chosen picture, and for characters a chosen voice', () => {
  expect(needsOf(maria, false, { id: 'af_heart', chosen: false }).map((n) => n.done)).toEqual([
    false,
    false,
  ]);
  expect(
    needsOf(maria, true, { id: 'voc_1', chosen: true, sample: { path: 'a.wav', text: 'Hi' } }),
  ).toEqual([
    { done: true, words: 'A picture it is drawn from in every shot' },
    { done: true, words: 'Their own voice' },
  ]);
  expect(needsOf(lighthouse, false, undefined)).toHaveLength(1);
});

test('search finds names, aliases and descriptions, ignoring case', () => {
  const nora = { ...createEntity({ kind: 'character', name: 'Nora' }), appearance: 'red coat' };
  expect(matches(nora, 'RED')).toBe(true);
  expect(matches(nora, 'nor')).toBe(true);
  expect(matches(nora, 'blue')).toBe(false);
  expect(matches(nora, '  ')).toBe(true);
});

test('the hint for a screen test says what the service makes when nothing is written', () => {
  expect(USUAL_SCREEN_TEST).toEqual(SCREEN_TEST_ACTIONS);
});
