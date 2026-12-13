import { MemoryFs, loadProject } from '@tapestry/core';
import { expect, test } from 'vitest';
import { SCREEN_TEST_ACTIONS } from './screen-tests';
import { parseTakeAction } from './shot-actions';
import { ProjectService } from './project-service';

/** Opens the starter project on the mock provider with a queue that does not wait. */
async function open(fs = new MemoryFs()) {
  let n = 0;
  return ProjectService.open(fs, {
    queue: { sleep: () => Promise.resolve(), pollIntervalMs: 0 },
    random: () => (++n * 0.1) % 1,
  });
}

test('a screen test is a quick video drawn from the chosen picture, listed with the cast and deletable', async () => {
  const fs = new MemoryFs();
  const service = await open(fs);
  const state = await service.createEntity({ kind: 'character', name: 'Maria' });
  const maria = state.entities.find((e) => e.name === 'Maria');
  if (!maria) throw new Error('no Maria');
  await expect(service.act({ kind: 'screen-test', entityId: maria.id, text: '' })).rejects.toThrow(
    /Choose a picture of Maria first/,
  );

  await service.act({ kind: 'look', entityId: maria.id });
  await service.waitUntilIdle();
  const picture = service.state().media.find((m) => m.targetId === maria.id);
  await service.act({ kind: 'use-look', jobId: picture?.jobId ?? '' });

  await service.act({ kind: 'screen-test', entityId: maria.id, text: '' });
  await service.act({ kind: 'screen-test', entityId: maria.id, text: 'She laughs.' });
  await service.waitUntilIdle();
  const tests = service
    .state()
    .media.filter((m) => m.targetId === maria.id && m.capability === 'video');
  expect(tests).toHaveLength(2);
  expect(tests[0]).toMatchObject({ state: 'rendered', mediaType: 'video' });
  // Screen tests are not takes of any shot.
  expect(service.state().takes.some((t) => t.jobId === tests[0]?.jobId)).toBe(false);

  const jobs = (await loadProject(fs)).jobs;
  const first = jobs.find((j) => j.id === tests[0]?.jobId);
  expect(first?.request).toMatchObject({
    capability: 'video',
    quality: 'draft',
    references: [{ path: picture?.path, label: 'Maria' }],
  });
  expect(first?.request.prompt).toContain(SCREEN_TEST_ACTIONS.character);
  expect(jobs.find((j) => j.id === tests[1]?.jobId)?.request.prompt).toContain('She laughs.');

  await service.act({ kind: 'delete', jobId: tests[0]?.jobId ?? '' });
  expect(service.state().media.filter((m) => m.capability === 'video')).toHaveLength(1);
  expect(await fs.exists(tests[0]?.path ?? '')).toBe(false);
});

test('screen test actions from outside are checked', () => {
  expect(parseTakeAction({ kind: 'screen-test', entityId: 'chr_1', text: 'x' })).toEqual({
    kind: 'screen-test',
    entityId: 'chr_1',
    text: 'x',
  });
  expect(parseTakeAction({ kind: 'screen-test', entityId: 'chr_1' })).toBe(undefined);
  expect(parseTakeAction({ kind: 'screen-test', entityId: 'chr_1', text: 'x'.repeat(1001) })).toBe(
    undefined,
  );
});
