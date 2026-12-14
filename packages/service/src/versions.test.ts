import { MemoryFs, loadProject, newId } from '@tapestry/core';
import { expect, test } from 'vitest';
import { ProjectService } from './project-service';
import { parseTakeAction } from './shot-actions';

/** Opens the starter project on the mock provider with a queue that does not wait. */
async function open(fs: MemoryFs) {
  let n = 0;
  return ProjectService.open(fs, {
    queue: { sleep: () => Promise.resolve(), pollIntervalMs: 0 },
    random: () => (++n * 0.1) % 1,
  });
}

/**
 * Adds Maria with a main picture.
 * @param service The project.
 */
async function addMaria(service: ProjectService) {
  const state = await service.createEntity({ kind: 'character', name: 'Maria' });
  const id = state.entities.find((e) => e.name === 'Maria')?.id ?? '';
  await service.act({ kind: 'look', entityId: id });
  await service.waitUntilIdle();
  const main = service.state().media.find((m) => m.targetId === id);
  await service.act({ kind: 'use-look', jobId: main?.jobId ?? '' });
  return { id, main: service.state().media.find((m) => m.targetId === id)?.path ?? '' };
}

/**
 * Maria as she is now.
 * @param service The project.
 */
const maria = (service: ProjectService) => {
  const found = service.state().entities.find((e) => e.name === 'Maria');
  if (found?.kind !== 'character') throw new Error('no Maria');
  return found;
};

test('a costume is drawn from the main picture and worn in the scenes that say so', async () => {
  const fs = new MemoryFs();
  const service = await open(fs);
  const { id, main } = await addMaria(service);
  await service.act({ kind: 'add-version', entityId: id, version: 'coat', text: 'a red coat' });
  await expect(
    service.act({ kind: 'add-version', entityId: id, version: 'Coat', text: '' }),
  ).rejects.toThrow(/already has/);
  await expect(
    service.act({ kind: 'add-version', entityId: id, version: 'usual', text: '' }),
  ).rejects.toThrow(/already means/);

  await service.act({ kind: 'version-picture', entityId: id, version: 'coat' });
  await service.waitUntilIdle();
  const picture = service.state().media.find((m) => m.variant === 'coat');
  const job = (await loadProject(fs)).jobs.find((j) => j.id === picture?.jobId);
  expect(job?.request.references.map((r) => r.path)).toEqual([main]);
  await service.act({ kind: 'use-look', jobId: picture?.jobId ?? '' });
  expect(maria(service).wardrobe[0]?.references.map((r) => r.path)).toEqual([picture?.path]);
  // The usual look is untouched.
  expect(maria(service).canonicalSheet).toEqual([main]);

  const script = `INT. KITCHEN - DAY\n\n[[look: Maria = coat]]\n\nMARIA waits.\n`;
  const state = await service.saveScript(service.state().scriptPath, script);
  const shot = state.scenes[0]?.shots[0];
  expect(state.scenes[0]?.looks).toEqual([{ who: 'Maria', look: 'coat' }]);
  await service.act({ kind: 'make', shotIds: [shot?.id ?? newId('sht')], quality: 'final' });
  await service.waitUntilIdle();
  const video = (await loadProject(fs)).jobs.find((j) => j.targetId === shot?.id);
  expect(video?.request.references.map((r) => r.path)).toEqual([picture?.path]);
  expect(video?.request.prompt).toContain('In this scene they wear: coat, a red coat');

  // Deleting the costume takes its pictures with it.
  await service.act({ kind: 'delete-version', entityId: id, version: 'coat' });
  expect(maria(service).wardrobe).toEqual([]);
  expect(service.state().media.filter((m) => m.variant !== undefined)).toEqual([]);
  expect(await fs.exists(picture?.path ?? '')).toBe(false);
});

test('merged stars keep both sets of costumes, those of one name together', async () => {
  const service = await open(new MemoryFs());
  const { id } = await addMaria(service);
  const state = await service.createEntity({ kind: 'character', name: 'Captain' });
  const other = state.entities.find((e) => e.name === 'Captain')?.id ?? '';
  for (const [entityId, version] of [
    [id, 'coat'],
    [other, 'Coat'],
    [other, 'uniform'],
  ] as const)
    await service.act({ kind: 'add-version', entityId, version, text: '' });
  await service.act({ kind: 'merge', entityId: id, otherId: other });
  expect(maria(service).wardrobe.map((v) => v.name)).toEqual(['coat', 'uniform']);
});

test('version actions from outside are checked', () => {
  const action = { kind: 'version-picture', entityId: 'chr_x', version: 'coat' };
  expect(parseTakeAction(action)).toEqual(action);
  expect(parseTakeAction({ ...action, version: '' })).toBeUndefined();
  expect(parseTakeAction({ ...action, kind: 'add-version' })).toBeUndefined();
});
