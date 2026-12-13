import { expect, test } from 'vitest';
import type { Entity, Scene } from '@tapestry/core';
import type { MediaTake } from '@tapestry/service';
import { failureGroups, plainError } from './failure-words';

test('errors from the main process lose Electron’s prefix, and held files are explained', () => {
  expect(
    plainError(new Error("Error invoking remote method 'studio:act': Error: Unknown shot")),
  ).toBe('Unknown shot');
  expect(
    plainError(
      new Error(
        "Error invoking remote method 'studio:act': Error: EPERM: operation not permitted, rename 'a'",
      ),
    ),
  ).toMatch(/^A file in the project folder is in use by another program/);
});

const reason =
  'Cannot reach the model server at https://192.168.1.9:8765. Is it running and awake?';
const scenes = [{ id: 'scn_1', shots: [{ id: 'sht_1' }, { id: 'sht_2' }] }] as unknown as Scene[];
const entities = [{ id: 'chr_1', name: 'Maria' }] as unknown as Entity[];

/**
 * A take of a picture or sound.
 * @param jobId Job id.
 * @param extra Fields to change.
 */
const take = (jobId: string, extra: Partial<MediaTake>): MediaTake => ({
  jobId,
  targetId: 'chr_1',
  capability: 'image',
  state: 'failed',
  accepted: false,
  sample: false,
  error: reason,
  createdAt: `2026-12-13T10:00:0${jobId.at(-1)}Z`,
  ...extra,
});

test('failures are grouped by reason, named, and replaced by a later attempt or a dismissal', () => {
  const media = [
    take('j1', {}),
    take('j2', { capability: 'speech', targetId: 'sht_2' }),
    take('j3', { capability: 'music', targetId: 'scn_1', error: 'Out of memory' }),
  ];
  const groups = failureGroups({ takes: [], media, scenes, entities }, new Set());
  expect(groups).toEqual([
    { reason, what: ["Maria's picture", 'the line in scene 1, shot 2'], jobIds: ['j1', 'j2'] },
    { reason: 'Out of memory', what: ['the music of scene 1'], jobIds: ['j3'] },
  ]);
  const retried = [...media, take('j4', { state: 'running' })];
  expect(failureGroups({ takes: [], media: retried, scenes, entities }, new Set(['j3']))).toEqual([
    { reason, what: ['the line in scene 1, shot 2'], jobIds: ['j2'] },
  ]);
});

test('a failed screen test is named after whom it shows', () => {
  const media = [take('j1', { capability: 'video' })];
  expect(failureGroups({ takes: [], media, scenes, entities }, new Set())).toEqual([
    { reason, what: ['a screen test of Maria'], jobIds: ['j1'] },
  ]);
});
