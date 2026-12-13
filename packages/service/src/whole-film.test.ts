import { MemoryFs, loadProject } from '@tapestry/core';
import { expect, test } from 'vitest';
import { ProjectService } from './project-service';
import { MAIN_SCRIPT } from './starter';

/** Opens the starter project on the mock provider with a queue that does not wait. */
async function open(fs = new MemoryFs()) {
  let n = 0;
  return ProjectService.open(fs, {
    queue: { sleep: () => Promise.resolve(), pollIntervalMs: 0 },
    random: () => (++n * 0.1) % 1,
  });
}

test('a character gets a look and a voice, and both reach the shots she is in', async () => {
  const fs = new MemoryFs();
  const service = await open(fs);
  let state = await service.createEntity({ kind: 'character', name: 'Maria' });
  const maria = state.entities.find((e) => e.name === 'Maria');
  if (!maria) throw new Error('no Maria');
  // Until a voice is chosen she gets a stable one.
  expect(state.castVoices[maria.id]).toMatchObject({ chosen: false });

  await service.act({
    kind: 'describe',
    entityId: maria.id,
    text: 'a ferry captain in her fifties',
  });
  await service.act({ kind: 'voice', entityId: maria.id, voiceId: 'bf_emma' });
  await service.act({ kind: 'look', entityId: maria.id });
  await service.waitUntilIdle();
  state = service.state();
  const look = state.media.find((m) => m.targetId === maria.id);
  expect(look).toMatchObject({ capability: 'image', state: 'rendered', mediaType: 'image' });
  expect(state.castVoices[maria.id]).toEqual({ id: 'bf_emma', chosen: true });

  await service.act({ kind: 'use-look', jobId: look?.jobId ?? '' });
  const after = service.state().entities.find((e) => e.id === maria.id);
  expect(after).toMatchObject({ appearance: 'a ferry captain in her fifties' });
  expect(after?.canonicalSheet).toEqual([look?.path]);

  // Her first shot is sent with her picture, labelled with her name; her line is read in her voice.
  const harbor = service.state().scenes[0];
  const [lantern, line] = harbor?.shots ?? [];
  if (!lantern || !line) throw new Error('starter changed');
  await service.act({ kind: 'make', shotIds: [lantern.id, line.id], quality: 'final' });
  await service.waitUntilIdle();
  const project = await loadProject(fs);
  const shotJob = project.jobs.find(
    (j) => j.targetId === lantern.id && j.request.capability === 'video',
  );
  expect(shotJob?.request.references).toEqual([
    { path: look?.path, mediaType: 'image', role: 'face', label: 'Maria' },
  ]);
  const speech = project.jobs.find(
    (j) => j.targetId === line.id && j.request.capability === 'speech',
  );
  expect(speech?.request).toMatchObject({
    prompt: 'Is anyone there?',
    extras: { mac: { voice: 'bf_emma' } },
  });
  // The action shot has no line to read.
  expect(
    project.jobs.some((j) => j.targetId === lantern.id && j.request.capability === 'speech'),
  ).toBe(false);
});

test('a scene with a music note gets music; the film plan lists picture, lines and music in order', async () => {
  const service = await open();
  const text = service
    .state()
    .scriptText.replace(
      'INT. HARBOR - NIGHT\n',
      'INT. HARBOR - NIGHT\n\n[[music: low strings, foghorn mood]]\n',
    );
  await service.saveScript(MAIN_SCRIPT, text);
  await service.createEntity({ kind: 'character', name: 'Maria' });
  const harbor = service.state().scenes[0];
  if (!harbor) throw new Error('no scene');
  expect(harbor.music).toBe('low strings, foghorn mood');

  let plan = service.filmPlan();
  expect(plan.missingMusic).toBe(1);
  expect(plan.missingVideo).toBe(plan.scenes.flatMap((s) => s.shots).length);

  await service.act({ kind: 'music', sceneId: harbor.id });
  await service.act({ kind: 'make', shotIds: harbor.shots.map((s) => s.id), quality: 'final' });
  await service.waitUntilIdle();
  plan = service.filmPlan();
  const [first] = plan.scenes;
  expect(first?.music).toMatch(/^artifacts\//);
  expect(first?.shots.every((s) => s.video)).toBe(true);
  // Maria's line is in the cast, so it is read; Nora is not in the cast yet, so hers is a line without a reader.
  expect(first?.shots.map((s) => [s.line, Boolean(s.speech)])).toEqual([
    [false, false],
    [true, true],
    [false, false],
  ]);
  expect(plan.missingMusic).toBe(0);
});

test('unknown voices and empty descriptions are refused at the boundary', async () => {
  const { parseTakeAction } = await import('./shot-actions');
  expect(parseTakeAction({ kind: 'voice', entityId: 'chr_1', voiceId: 'nope' })).toBeUndefined();
  expect(parseTakeAction({ kind: 'music', sceneId: '' })).toBeUndefined();
  expect(parseTakeAction({ kind: 'speech', shotIds: ['sht_1'], again: true })).toEqual({
    kind: 'speech',
    shotIds: ['sht_1'],
    again: true,
  });
});
