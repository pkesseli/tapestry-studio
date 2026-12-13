import { MemoryFs } from '@tapestry/core';
import type { QueueOptions } from '@tapestry/queue';
import { expect, test } from 'vitest';
import { ProjectService } from './project-service';
import { parseTakeAction } from './shot-actions';

/**
 * Opens a project on the mock provider with a queue that does not wait, and returns it with the first scene's shots.
 * @param queue Extra queue settings, for example a simulated failure.
 */
async function open(queue: Partial<QueueOptions> = {}) {
  let n = 0;
  const service = await ProjectService.open(new MemoryFs(), {
    queue: { sleep: () => Promise.resolve(), pollIntervalMs: 0, ...queue },
    random: () => (++n * 0.1) % 1,
  });
  const shots = service.state().scenes[0]?.shots.map((shot) => shot.id) ?? [];
  if (shots.length < 2) throw new Error('starter project changed');
  return { service, shots };
}

test('a whole scene goes straight to finals, and making it again only fills the gaps', async () => {
  const { service, shots } = await open();
  await service.act({ kind: 'make', shotIds: shots, quality: 'final', onlyMissing: true });
  await service.waitUntilIdle();
  let takes = service.state().takes;
  expect(takes).toHaveLength(shots.length);
  expect(takes.every((t) => t.quality === 'final' && t.state === 'rendered')).toBe(true);
  expect(takes[0]?.seconds).toBeGreaterThanOrEqual(0);

  const first = takes[0];
  if (!first) throw new Error('no take');
  await service.act({ kind: 'another', jobId: first.jobId });
  await service.act({ kind: 'make', shotIds: shots, quality: 'final', onlyMissing: true });
  await service.waitUntilIdle();
  takes = service.state().takes;
  // The redone take was replaced by its own new attempt; nothing else was started again.
  expect(takes.filter((t) => t.state !== 'redone')).toHaveLength(shots.length);
});

test('a final made for a shot with an accepted draft follows that draft', async () => {
  const { service, shots } = await open();
  const shot = shots[0] as string;
  await service.act({ kind: 'make', shotIds: [shot], quality: 'draft' });
  await service.waitUntilIdle();
  const draft = service.state().takes[0];
  if (!draft) throw new Error('no draft');
  await service.act({ kind: 'accept', jobId: draft.jobId });
  await service.act({ kind: 'make', shotIds: [shot], quality: 'final' });
  await service.waitUntilIdle();
  const final = service.state().takes.find((t) => t.quality === 'final');
  expect(final).toMatchObject({ sourceJobId: draft.jobId, seed: draft.seed });

  // Another final is a fresh take of its own: the draft is already followed.
  await service.act({ kind: 'make', shotIds: [shot], quality: 'final' });
  await service.waitUntilIdle();
  const finals = service.state().takes.filter((t) => t.quality === 'final');
  expect(finals).toHaveLength(2);
  expect(finals[1]?.sourceJobId).toBeUndefined();
});

test('accepting another take in place of the accepted one needs replace, and then swaps them', async () => {
  const { service, shots } = await open();
  const shot = shots[0] as string;
  await service.act({ kind: 'make', shotIds: [shot, shot], quality: 'final' });
  await service.waitUntilIdle();
  const [first, second] = service.state().takes;
  if (!first || !second) throw new Error('expected two takes');
  await service.act({ kind: 'accept', jobId: first.jobId });
  await expect(service.act({ kind: 'accept', jobId: second.jobId })).rejects.toThrow(/already has/);
  await service.act({ kind: 'accept', jobId: second.jobId, replace: true });
  const after = service.state().takes;
  expect(after.find((t) => t.jobId === first.jobId)).toMatchObject({
    state: 'rendered',
    accepted: false,
  });
  expect(after.find((t) => t.jobId === second.jobId)).toMatchObject({ accepted: true });
  expect(service.state().clips[0]).toMatchObject({ accepted: true });
});

test('a failed take can be retried or put aside', async () => {
  const { service, shots } = await open({ configFor: () => ({ failure: 'permanent' }) });
  await service.act({ kind: 'make', shotIds: [shots[0] as string], quality: 'final' });
  await service.waitUntilIdle();
  const failed = service.state().takes[0];
  expect(failed).toMatchObject({ state: 'failed' });
  if (!failed) throw new Error('no take');
  expect(failed.error).toMatch(/Simulated/);

  await service.act({ kind: 'retry', jobId: failed.jobId });
  await service.waitUntilIdle();
  expect(service.state().takes[0]).toMatchObject({ state: 'failed' });

  await service.act({ kind: 'stop', jobId: failed.jobId });
  expect(service.state().takes[0]).toMatchObject({ state: 'cancelled' });
});

test('the state says what a typical shot costs at each quality', async () => {
  const { service } = await open();
  const { estimates } = service.state();
  expect(estimates.final).toMatchObject({ cost: 0 });
  expect(estimates.draft).toMatchObject({ cost: 0 });
});

test('actions from outside are checked before anything runs', () => {
  expect(
    parseTakeAction({ kind: 'make', shotIds: ['sht_1'], quality: 'final', onlyMissing: true }),
  ).toEqual({
    kind: 'make',
    shotIds: ['sht_1'],
    quality: 'final',
    onlyMissing: true,
  });
  expect(parseTakeAction({ kind: 'accept', jobId: 'job_1', replace: true })).toEqual({
    kind: 'accept',
    jobId: 'job_1',
    replace: true,
  });
  expect(parseTakeAction({ kind: 'make', shotIds: ['sht_1'], quality: 'best' })).toBeUndefined();
  expect(parseTakeAction({ kind: 'make', shotIds: 'sht_1', quality: 'final' })).toBeUndefined();
  expect(parseTakeAction({ kind: 'erase-everything', jobId: 'job_1' })).toBeUndefined();
  expect(parseTakeAction({ kind: 'stop', jobId: 42 })).toBeUndefined();
  expect(parseTakeAction(null)).toBeUndefined();
});
