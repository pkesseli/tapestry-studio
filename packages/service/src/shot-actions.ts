import { finalRequestFromDraft, isLiveTake, shotNeeds } from '@tapestry/core';
import type { Entity, Id, Job, ProjectData, Quality } from '@tapestry/core';
import type { ProviderManifest } from '@tapestry/providers';
import { composeShot } from './compose';
import { VOICES } from './compose-media';
import { startLook, startMusic, startSpeech, useLook, deleteTake, dropLook } from './media-actions';
import {
  MAX_VOICE_TEXT,
  chooseVoice,
  describeVoice,
  dropVoiceSample,
  startVoiceSample,
  useVoiceSample,
} from './voice-actions';
import type { Production } from './production';
import { MAX_SCREEN_TEST_TEXT, startScreenTest } from './screen-tests';

/** What the shot actions need from the service. */
export interface ActionContext {
  /** The project as it is now. */
  data: ProjectData;
  production: Production;
  /** Looks up a provider's manifest. @throws when there is no such provider. */
  manifest(providerId: string): ProviderManifest;
  /** Provider used for a new shot. */
  providerId: string;
  /** Model to ask it for, if any. */
  model?: string;
  /** A seed for a new take. */
  newSeed(): number;
  /**
   * Puts a changed or new entity into the project (it is saved after the action).
   * @param entity The entity.
   */
  replaceEntity(entity: Entity): void;
}

/**
 * Something a person does with shots and their takes. One type for all of them keeps the boundary to the interface
 * (IPC today, a remote client later) to a single, validated call.
 */
export type TakeAction =
  /** Make the given shots at a quality. With `onlyMissing`, shots that already have a live take at it are skipped. */
  | { kind: 'make'; shotIds: string[]; quality: Quality; onlyMissing?: boolean }
  /** Make the final of an accepted draft. */
  | { kind: 'final'; jobId: string }
  /** Accept a finished take; with `replace`, another accepted take of the same shot and quality steps aside. */
  | { kind: 'accept'; jobId: string; replace?: boolean }
  /** Reject a finished take and try again with a new seed. */
  | { kind: 'another'; jobId: string }
  /** Put a failed take back in the queue. */
  | { kind: 'retry'; jobId: string }
  /** Stop a take that is waiting or being made, or put a failed one aside. */
  | { kind: 'stop'; jobId: string }
  /** Delete a take and its files, whatever it is (shot, picture, line, music); accepted ones only by this explicit step. */
  | { kind: 'delete'; jobId: string }
  /** Make a reference picture of a character, place or prop. */
  | { kind: 'look'; entityId: string }
  /** Make a finished picture the look of its entity. */
  | { kind: 'use-look'; jobId: string }
  /** Stop using a picture as its entity's look (the picture stays). */
  | { kind: 'drop-look'; jobId: string }
  /** Read the lines of the given shots aloud (shots that are not lines are skipped); `again` reads them anew. */
  | { kind: 'speech'; shotIds: string[]; again?: boolean }
  /** Make a scene's music from its `[[music: ...]]` note. */
  | { kind: 'music'; sceneId: string }
  /** Choose the voice a character speaks with. */
  | { kind: 'voice'; entityId: string; voiceId: string }
  /** Describe how a character, place or prop looks (used for its pictures and in every shot it is in). */
  | { kind: 'describe'; entityId: string; text: string }
  /** Describe the voice a character should have, in words. */
  | { kind: 'describe-voice'; entityId: string; text: string }
  /** Make a sample of a character's described voice. */
  | { kind: 'voice-sample'; entityId: string }
  /** Make a voice sample the character's voice. */
  | { kind: 'use-voice'; jobId: string }
  /** Stop using a voice sample (it stays; a built-in voice is used again). */
  | { kind: 'drop-voice'; jobId: string }
  /** Make a screen test: a few seconds of video of an entity drawn from its chosen picture; `text` says what happens. */
  | { kind: 'screen-test'; entityId: string; text: string };

/** The longest list of shots one action may name. */
const MAX_SHOTS = 500;

/** The longest description of a character, place or prop. */
const MAX_TEXT = 4000;

/**
 * Checks an action that came from outside (the renderer is sandboxed, but its messages are validated at the boundary).
 * @param value Anything.
 * @returns The action, or undefined when it is not a valid one.
 */
export function parseTakeAction(value: unknown): TakeAction | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  const isId = (id: unknown): id is string => typeof id === 'string' && id.length > 0;
  const ids = (list: unknown): list is string[] =>
    Array.isArray(list) && list.length <= MAX_SHOTS && list.every(isId);
  switch (v['kind']) {
    case 'speech':
      if (!ids(v['shotIds']) || (v['again'] !== undefined && typeof v['again'] !== 'boolean'))
        return undefined;
      return { kind: 'speech', shotIds: v['shotIds'], ...(v['again'] === true && { again: true }) };
    case 'music':
      return isId(v['sceneId']) ? { kind: 'music', sceneId: v['sceneId'] } : undefined;
    case 'look':
    case 'voice-sample':
      return isId(v['entityId']) ? { kind: v['kind'], entityId: v['entityId'] } : undefined;
    case 'describe-voice':
      return isId(v['entityId']) &&
        typeof v['text'] === 'string' &&
        v['text'].length <= MAX_VOICE_TEXT
        ? { kind: 'describe-voice', entityId: v['entityId'], text: v['text'] }
        : undefined;
    case 'screen-test':
      return isId(v['entityId']) &&
        typeof v['text'] === 'string' &&
        v['text'].length <= MAX_SCREEN_TEST_TEXT
        ? { kind: 'screen-test', entityId: v['entityId'], text: v['text'] }
        : undefined;
    case 'voice':
      return isId(v['entityId']) && VOICES.some((voice) => voice.id === v['voiceId'])
        ? { kind: 'voice', entityId: v['entityId'], voiceId: v['voiceId'] as string }
        : undefined;
    case 'describe':
      return isId(v['entityId']) && typeof v['text'] === 'string' && v['text'].length <= MAX_TEXT
        ? { kind: 'describe', entityId: v['entityId'], text: v['text'] }
        : undefined;
  }
  if (v['kind'] === 'make') {
    const { shotIds, quality, onlyMissing } = v;
    if (!Array.isArray(shotIds) || shotIds.length > MAX_SHOTS || !shotIds.every(isId))
      return undefined;
    if (quality !== 'draft' && quality !== 'final') return undefined;
    if (onlyMissing !== undefined && typeof onlyMissing !== 'boolean') return undefined;
    return { kind: 'make', shotIds, quality, ...(onlyMissing !== undefined && { onlyMissing }) };
  }
  if (!isId(v['jobId'])) return undefined;
  const jobId = v['jobId'];
  switch (v['kind']) {
    case 'accept':
      if (v['replace'] !== undefined && typeof v['replace'] !== 'boolean') return undefined;
      return { kind: 'accept', jobId, ...(v['replace'] === true && { replace: true }) };
    case 'use-look':
    case 'drop-look':
    case 'use-voice':
    case 'drop-voice':
    case 'final':
    case 'another':
    case 'retry':
    case 'stop':
    case 'delete':
      return { kind: v['kind'], jobId };
    default:
      return undefined;
  }
}

/**
 * Carries out an action.
 * @param context What the actions need.
 * @param action What to do.
 * @throws {Error} With a plain reason when it cannot be done (the shot is gone, the take is in the wrong state...).
 */
export async function runAction(context: ActionContext, action: TakeAction): Promise<void> {
  switch (action.kind) {
    case 'make':
      for (const shotId of action.shotIds) {
        if (action.onlyMissing && !shotNeeds(takesFor(context, shotId), action.quality)) continue;
        await startShot(context, shotId, action.quality);
      }
      // A spoken line is read aloud as soon as its shot is made; the reading is laid over the video in the film.
      return startSpeech(context, action.shotIds);
    case 'look':
      return startLook(context, action.entityId);
    case 'use-look':
      return useLook(context, action.jobId);
    case 'drop-look':
      return dropLook(context, action.jobId);
    case 'speech':
      return startSpeech(context, action.shotIds, action.again === true);
    case 'music':
      return startMusic(context, action.sceneId);
    case 'voice':
      return chooseVoice(context, action.entityId, action.voiceId);
    case 'describe-voice':
      return describeVoice(context, action.entityId, action.text);
    case 'voice-sample':
      return startVoiceSample(context, action.entityId);
    case 'use-voice':
      return useVoiceSample(context, action.jobId);
    case 'drop-voice':
      return dropVoiceSample(context, action.jobId);
    case 'screen-test':
      return startScreenTest(context, action.entityId, action.text);
    case 'describe': {
      const entity = context.data.entities.find((e) => e.id === action.entityId);
      if (!entity) throw new Error('That character, place or prop does not exist any more');
      const text = action.text.trim();
      context.replaceEntity(
        entity.kind === 'character'
          ? { ...entity, appearance: text }
          : { ...entity, description: text },
      );
      return;
    }
    case 'final':
      return startFinal(context, action.jobId);
    case 'accept':
      return acceptOne(context, action.jobId, action.replace === true);
    case 'another': {
      const job = requireJob(context, action.jobId);
      await context.production.another(job.id, context.manifest(job.request.provider.providerId));
      return;
    }
    case 'retry':
      await context.production.retry(requireJob(context, action.jobId).id);
      return;
    case 'stop':
      await context.production.cancel(requireJob(context, action.jobId).id);
      return;
    case 'delete':
      await deleteTake(context, requireJob(context, action.jobId));
      return;
  }
}

/**
 * Finds a take.
 * @param context What the actions need.
 * @param jobId The take's job id.
 * @throws {Error} When it does not exist any more.
 */
function requireJob(context: ActionContext, jobId: string): Job {
  const job = context.production.queue.get(jobId as Id<'job'>);
  if (!job) throw new Error('That take does not exist any more');
  return job;
}

/**
 * The quality a job was made at; jobs from before tiers existed are direct renders.
 * @param job The job.
 */
const qualityOf = (job: Job): Quality => job.request.quality ?? 'final';

/**
 * The takes of a shot with their quality.
 * @param context What the actions need.
 * @param shotId The shot.
 */
function takesFor(context: ActionContext, shotId: string) {
  return context.production
    .jobs()
    .filter((job) => job.targetId === shotId && job.request.capability === 'video')
    .map((job) => ({ job, quality: qualityOf(job), state: job.state }));
}

/**
 * Starts a take of a shot at the given quality. A final for a shot with an accepted draft that no final follows yet is
 * made from that draft (same prompt, references and seed), so drafts are never wasted; otherwise the request is
 * composed from the script, the cast and the provider's limits. It runs at once for a free provider.
 * @param context What the actions need.
 * @param shotId The shot.
 * @param quality `draft` or `final`.
 * @throws {Error} When the shot or provider does not exist or the request does not fit the provider.
 */
export async function startShot(
  context: ActionContext,
  shotId: string,
  quality: Quality,
): Promise<void> {
  if (quality === 'final') {
    const takes = takesFor(context, shotId);
    const draft = takes.find((t) => t.quality === 'draft' && t.state === 'accepted');
    const followed = takes.some((t) => t.job.sourceJobId === draft?.job.id && isLiveTake(t.state));
    if (draft && !followed) return startFinal(context, draft.job.id);
  }
  const scene = context.data.scenes.find((s) => s.shots.some((shot) => shot.id === shotId));
  const shot = scene?.shots.find((candidate) => candidate.id === shotId);
  if (!scene || !shot) throw new Error('That shot does not exist any more');
  const manifest = context.manifest(context.providerId);
  const { request } = composeShot({
    scene,
    shot,
    entities: context.data.entities as readonly Entity[],
    manifest,
    quality,
    seed: context.newSeed(),
    ...(context.model !== undefined && { model: context.model }),
  });
  await context.production.start(request, manifest, { targetId: shotId });
}

/**
 * Starts the final of an accepted draft: a fresh render at final quality with the draft's prompt, references and seed.
 * @param context What the actions need.
 * @param draftJobId The accepted draft take.
 * @throws {Error} When the job is not an accepted draft with a seed.
 */
export async function startFinal(context: ActionContext, draftJobId: string): Promise<void> {
  const draft = requireJob(context, draftJobId);
  const result = finalRequestFromDraft(draft);
  if (!result.ok) throw new Error(result.reason);
  await context.production.start(
    result.request,
    context.manifest(draft.request.provider.providerId),
    {
      targetId: draft.targetId ?? '',
      sourceJobId: result.sourceJobId,
    },
  );
}

/**
 * Accepts a finished take. A shot has at most one accepted take per quality: another accepted take of the same shot and
 * quality is only un-accepted when the person said so (`replace`), never silently.
 * @param context What the actions need.
 * @param jobId The take.
 * @param replace Whether an accepted take of the same shot and quality steps aside for this one.
 * @throws {Error} When another take is accepted and `replace` is false.
 */
export async function acceptOne(
  context: ActionContext,
  jobId: string,
  replace = false,
): Promise<void> {
  const job = requireJob(context, jobId);
  const quality = qualityOf(job);
  const other = context.production
    .jobs()
    .find(
      (j) =>
        j.id !== job.id &&
        j.targetId === job.targetId &&
        j.state === 'accepted' &&
        qualityOf(j) === quality,
    );
  if (other && !replace) throw new Error(`This shot already has an accepted ${quality} take`);
  if (other) await context.production.unaccept(other.id);
  await context.production.accept(job.id);
}
