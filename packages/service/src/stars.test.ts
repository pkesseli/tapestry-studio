import { MemoryFs, loadProject } from '@tapestry/core';
import { expect, test } from 'vitest';
import { parseTakeAction } from './shot-actions';
import { ProjectService } from './project-service';
import { ANGLES } from './star-actions';

/** Opens the starter project on the mock provider with a queue that does not wait. */
async function open(fs = new MemoryFs()) {
  let n = 0;
  return ProjectService.open(fs, {
    queue: { sleep: () => Promise.resolve(), pollIntervalMs: 0 },
    random: () => (++n * 0.1) % 1,
  });
}

/**
 * Adds a character and returns its id.
 * @param service The project.
 * @param name Its name.
 */
async function addCharacter(service: ProjectService, name: string): Promise<string> {
  const state = await service.createEntity({ kind: 'character', name });
  const found = state.entities.find((e) => e.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found.id;
}

/**
 * The finished pictures of an entity.
 * @param service The project.
 * @param id The entity.
 */
const picturesOf = (service: ProjectService, id: string) =>
  service.state().media.filter((m) => m.targetId === id && m.capability === 'image');

/**
 * An entity as it is now.
 * @param service The project.
 * @param id The entity.
 */
const entity = (service: ProjectService, id: string) =>
  service.state().entities.find((e) => e.id === id);

test('a star is drawn from several pictures: the main one first, angles made from it, any of them main', async () => {
  const fs = new MemoryFs();
  const service = await open(fs);
  const maria = await addCharacter(service, 'Maria');
  await expect(service.act({ kind: 'angles', entityId: maria })).rejects.toThrow(
    /Choose a picture of Maria first/,
  );
  await service.act({ kind: 'look', entityId: maria });
  await service.waitUntilIdle();
  const [first] = picturesOf(service, maria);
  await service.act({ kind: 'use-look', jobId: first?.jobId ?? '' });

  await service.act({ kind: 'angles', entityId: maria });
  await service.waitUntilIdle();
  const angles = picturesOf(service, maria).slice(1);
  expect(angles).toHaveLength(ANGLES.character.length);
  const job = (await loadProject(fs)).jobs.find((j) => j.id === angles[0]?.jobId);
  expect(job?.request.references).toEqual([
    { path: first?.path, mediaType: 'image', role: 'face', label: 'Maria' },
  ]);

  // Two angles join the first picture; the first stays the main one.
  await service.act({ kind: 'use-look', jobId: angles[0]?.jobId ?? '' });
  await service.act({ kind: 'use-look', jobId: angles[1]?.jobId ?? '' });
  expect(entity(service, maria)?.canonicalSheet).toEqual([
    first?.path,
    angles[0]?.path,
    angles[1]?.path,
  ]);
  const roleOf = (path?: string) =>
    entity(service, maria)?.references.find((r) => r.path === path)?.role;
  expect([roleOf(first?.path), roleOf(angles[0]?.path)]).toEqual(['face', 'body']);

  // An angle becomes the main one; dropping it makes the next one main.
  await service.act({ kind: 'main-look', jobId: angles[1]?.jobId ?? '' });
  expect(entity(service, maria)?.canonicalSheet[0]).toBe(angles[1]?.path);
  expect(roleOf(angles[1]?.path)).toBe('face');
  await service.act({ kind: 'drop-look', jobId: angles[1]?.jobId ?? '' });
  expect(entity(service, maria)?.canonicalSheet).toEqual([first?.path, angles[0]?.path]);
  expect(roleOf(first?.path)).toBe('face');
});

test('screen tests are kept in the reel and let go again', async () => {
  const service = await open();
  const maria = await addCharacter(service, 'Maria');
  await service.act({ kind: 'look', entityId: maria });
  await service.waitUntilIdle();
  await service.act({ kind: 'use-look', jobId: picturesOf(service, maria)[0]?.jobId ?? '' });
  await service.act({ kind: 'screen-test', entityId: maria, text: '' });
  await service.waitUntilIdle();
  const test_ = service.state().media.find((m) => m.capability === 'video');
  await service.act({ kind: 'keep', jobId: test_?.jobId ?? '', keep: true });
  expect(service.state().media.find((m) => m.jobId === test_?.jobId)?.accepted).toBe(true);
  await service.act({ kind: 'keep', jobId: test_?.jobId ?? '', keep: false });
  expect(service.state().media.find((m) => m.jobId === test_?.jobId)?.accepted).toBe(false);
  // A picture is not a screen test.
  await expect(
    service.act({ kind: 'keep', jobId: picturesOf(service, maria)[0]?.jobId ?? '', keep: true }),
  ).rejects.toThrow(/screen test/);
});

test('renaming keeps the old name as an alias, so the script still finds the star', async () => {
  const service = await open();
  const maria = await addCharacter(service, 'Maria');
  await addCharacter(service, 'Nora');
  await service.act({ kind: 'describe-voice', entityId: maria, text: 'low' });
  await expect(service.act({ kind: 'rename', entityId: maria, name: 'nora' })).rejects.toThrow(
    /already exists/,
  );
  await service.act({ kind: 'rename', entityId: maria, name: 'Captain Maria' });
  const renamed = entity(service, maria);
  expect(renamed).toMatchObject({ name: 'Captain Maria', aliases: ['Maria'] });
  expect(service.state().scenes[0]?.entityIds).toContain(maria);
  const voiceId = renamed?.kind === 'character' ? renamed.voiceId : undefined;
  expect(entity(service, voiceId ?? '')?.name).toBe("Captain Maria's voice");
});

test('deleting a star deletes everything made of it, kept or not, and its voice', async () => {
  const fs = new MemoryFs();
  const service = await open(fs);
  const maria = await addCharacter(service, 'Maria');
  await service.act({ kind: 'describe-voice', entityId: maria, text: 'low' });
  await service.act({ kind: 'look', entityId: maria });
  await service.waitUntilIdle();
  const [picture] = picturesOf(service, maria);
  await service.act({ kind: 'use-look', jobId: picture?.jobId ?? '' });
  await service.act({ kind: 'delete-star', entityId: maria });
  expect(service.state().entities.filter((e) => e.kind !== 'location')).toEqual([]);
  expect(service.state().media).toEqual([]);
  expect(await fs.exists(picture?.path ?? '')).toBe(false);
  expect(service.state().scenes[0]?.entityIds).not.toContain(maria);
});

test('merging moves the other one’s pictures and names to the one kept', async () => {
  const service = await open();
  const maria = await addCharacter(service, 'Maria');
  const captain = await addCharacter(service, 'Captain');
  await service.act({ kind: 'look', entityId: captain });
  await service.waitUntilIdle();
  await service.act({ kind: 'use-look', jobId: picturesOf(service, captain)[0]?.jobId ?? '' });
  await service.act({ kind: 'merge', entityId: maria, otherId: captain });
  expect(entity(service, captain)).toBeUndefined();
  const kept = entity(service, maria);
  expect(kept?.aliases).toEqual(['Captain']);
  expect(kept?.canonicalSheet).toHaveLength(1);
  expect(picturesOf(service, maria)).toHaveLength(1);
  const place = service.state().entities.find((e) => e.kind === 'location');
  if (place) {
    await expect(
      service.act({ kind: 'merge', entityId: maria, otherId: place.id }),
    ).rejects.toThrow(/same kind/);
  }
});

test('a person’s own photo and recording are brought in, listed and chosen like made ones', async () => {
  const fs = new MemoryFs();
  const service = await open(fs);
  const maria = await addCharacter(service, 'Maria');
  const bytes = new Uint8Array([1, 2, 3]);
  await expect(
    service.importFile({ entityId: maria, use: 'picture', fileName: 'me.gif', bytes }),
  ).rejects.toThrow(/png/);
  await expect(
    service.importFile({ entityId: maria, use: 'voice', fileName: 'me.wav', bytes }),
  ).rejects.toThrow(/words said/);

  await service.importFile({ entityId: maria, use: 'picture', fileName: 'Me.JPG', bytes });
  const [picture] = picturesOf(service, maria);
  expect(picture).toMatchObject({ state: 'rendered', mediaType: 'image' });
  expect(picture?.path).toMatch(/picture\.jpg$/);
  await service.act({ kind: 'use-look', jobId: picture?.jobId ?? '' });
  expect(entity(service, maria)?.canonicalSheet).toEqual([picture?.path]);

  await service.importFile({
    entityId: maria,
    use: 'voice',
    fileName: 'hello.wav',
    bytes,
    text: 'Hello there.',
  });
  const sample = service.state().media.find((m) => m.capability === 'speech');
  await service.act({ kind: 'use-voice', jobId: sample?.jobId ?? '' });
  expect(service.state().castVoices[maria]).toMatchObject({
    sample: { path: sample?.path, text: 'Hello there.' },
  });
  // Brought-in files can be deleted like anything else.
  await service.act({ kind: 'delete', jobId: picture?.jobId ?? '' });
  expect(await fs.exists(picture?.path ?? '')).toBe(false);
});

test('star actions from outside are checked', () => {
  expect(parseTakeAction({ kind: 'keep', jobId: 'job_1', keep: 'yes' })).toBe(undefined);
  expect(parseTakeAction({ kind: 'rename', entityId: 'chr_1', name: 'x'.repeat(201) })).toBe(
    undefined,
  );
  expect(parseTakeAction({ kind: 'merge', entityId: 'chr_1', otherId: 'chr_2' })).toEqual({
    kind: 'merge',
    entityId: 'chr_1',
    otherId: 'chr_2',
  });
  expect(parseTakeAction({ kind: 'delete-star', entityId: 'chr_1' })).toEqual({
    kind: 'delete-star',
    entityId: 'chr_1',
  });
  expect(parseTakeAction({ kind: 'main-look', jobId: 'job_1' })).toEqual({
    kind: 'main-look',
    jobId: 'job_1',
  });
});
