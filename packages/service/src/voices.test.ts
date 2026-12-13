import { MemoryFs, loadProject } from '@tapestry/core';
import { expect, test } from 'vitest';
import { parseTakeAction } from './shot-actions';
import { ProjectService } from './project-service';
import { SAMPLE_TEXT } from './voice-actions';

/** Opens the starter project on the mock provider with a queue that does not wait. */
async function open(fs = new MemoryFs()) {
  let n = 0;
  return ProjectService.open(fs, {
    queue: { sleep: () => Promise.resolve(), pollIntervalMs: 0 },
    random: () => (++n * 0.1) % 1,
  });
}

test('a voice described in words gets samples; the chosen one is copied for every line, a built-in voice replaces it', async () => {
  const fs = new MemoryFs();
  const service = await open(fs);
  const state = await service.createEntity({ kind: 'character', name: 'Maria' });
  const maria = state.entities.find((e) => e.name === 'Maria');
  if (!maria) throw new Error('no Maria');
  await expect(service.act({ kind: 'voice-sample', entityId: maria.id })).rejects.toThrow(
    /Describe Maria's voice first/,
  );

  await service.act({ kind: 'describe-voice', entityId: maria.id, text: 'hoarse, low, slow' });
  await service.act({ kind: 'voice-sample', entityId: maria.id });
  await service.waitUntilIdle();
  const sample = service
    .state()
    .media.find((m) => m.targetId === maria.id && m.capability === 'speech');
  expect(sample).toMatchObject({ state: 'rendered', mediaType: 'audio' });
  const sampleJob = (await loadProject(fs)).jobs.find((j) => j.id === sample?.jobId);
  expect(sampleJob?.request).toMatchObject({
    prompt: SAMPLE_TEXT,
    extras: { mac: { voiceDesign: 'hoarse, low, slow' } },
  });

  await service.act({ kind: 'use-voice', jobId: sample?.jobId ?? '' });
  expect(service.state().castVoices[maria.id]).toMatchObject({
    chosen: true,
    sample: { path: sample?.path, text: SAMPLE_TEXT },
  });

  // Her line is spoken in a copy of the sample.
  const line = service.state().scenes[0]?.shots[1];
  await service.act({ kind: 'speech', shotIds: [line?.id ?? ''] });
  await service.waitUntilIdle();
  const lineJob = (await loadProject(fs)).jobs.find(
    (j) => j.targetId === line?.id && j.request.capability === 'speech',
  );
  expect(lineJob?.request).toMatchObject({
    audioInputs: [sample?.path],
    extras: { mac: { sampleText: SAMPLE_TEXT } },
  });

  // A built-in voice takes over; the sample stays, no longer in use.
  await service.act({ kind: 'voice', entityId: maria.id, voiceId: 'bf_emma' });
  expect(service.state().castVoices[maria.id]).toEqual({ id: 'bf_emma', chosen: true });
  expect(service.state().media.find((m) => m.jobId === sample?.jobId)?.accepted).toBe(false);

  // Used again, then deleted: the voice falls back to the built-in one.
  await service.act({ kind: 'use-voice', jobId: sample?.jobId ?? '' });
  await service.act({ kind: 'delete', jobId: sample?.jobId ?? '' });
  expect(service.state().castVoices[maria.id]).toMatchObject({ chosen: false });
  expect(await fs.exists(sample?.path ?? '')).toBe(false);
});

test('voice actions from outside are checked', () => {
  expect(
    parseTakeAction({ kind: 'describe-voice', entityId: 'chr_1', text: 'x'.repeat(1001) }),
  ).toBe(undefined);
  expect(parseTakeAction({ kind: 'voice-sample', entityId: 'chr_1' })).toEqual({
    kind: 'voice-sample',
    entityId: 'chr_1',
  });
  expect(parseTakeAction({ kind: 'use-voice', jobId: 'job_1' })).toEqual({
    kind: 'use-voice',
    jobId: 'job_1',
  });
});
