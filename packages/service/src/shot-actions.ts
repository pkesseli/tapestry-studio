import { finalRequestFromDraft, isLiveTake, shotNeeds } from '@tapestry/core';
import type { Entity, Id, Job, ProjectData, Quality } from '@tapestry/core';
import type { ProviderManifest } from '@tapestry/providers';
import { composeShot } from './compose';
import { addVersion, deleteVersion, describeVersion, startVersionPicture } from './versions';
import {
  deleteTake,
  dropLook,
  mainLook,
  startLook,
  startMusic,
  startSpeech,
  useLook,
} from './media-actions';
import { deleteStar, keepScreenTest, mergeStars, renameStar, startAngles } from './star-actions';
import {
  chooseVoice,
  describeVoice,
  dropVoiceSample,
  startVoiceSample,
  useVoiceSample,
} from './voice-actions';
import type { Production } from './production';
import { startScreenTest } from './screen-tests';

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
  /**
   * Takes an entity out of the project (it is saved after the action).
   * @param entityId The entity.
   */
  removeEntity(entityId: string): void;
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
  /** Add a costume or time of day: its name, and what is different about it. */
  | { kind: 'add-version'; entityId: string; version: string; text: string }
  /** Change what is different about a costume or time of day. */
  | { kind: 'describe-version'; entityId: string; version: string; text: string }
  /** Delete a costume or time of day with its pictures. */
  | { kind: 'delete-version'; entityId: string; version: string }
  /** Draw a picture of a costume or time of day from the main picture. */
  | { kind: 'version-picture'; entityId: string; version: string }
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
  | { kind: 'screen-test'; entityId: string; text: string }
  /** Keep a screen test in the reel, or stop keeping it. */
  | { kind: 'keep'; jobId: string; keep: boolean }
  /** Make more views of an entity (profile, full body...) from its main picture. */
  | { kind: 'angles'; entityId: string }
  /** Make a picture the main one its entity is drawn from. */
  | { kind: 'main-look'; jobId: string }
  /** Rename an entity (the old name stays as an alias). */
  | { kind: 'rename'; entityId: string; name: string }
  /** Delete an entity with everything made of it. */
  | { kind: 'delete-star'; entityId: string }
  /** Merge `otherId` into `entityId`. */
  | { kind: 'merge'; entityId: string; otherId: string };

export { parseTakeAction } from './parse-action';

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
    case 'keep':
      return keepScreenTest(context, action.jobId, action.keep);
    case 'angles':
      return startAngles(context, action.entityId);
    case 'main-look':
      return mainLook(context, action.jobId);
    case 'rename':
      return renameStar(context, action.entityId, action.name);
    case 'delete-star':
      return deleteStar(context, action.entityId);
    case 'merge':
      return mergeStars(context, action.entityId, action.otherId);
    case 'add-version':
      return addVersion(context, action.entityId, action.version, action.text);
    case 'describe-version':
      return describeVersion(context, action.entityId, action.version, action.text);
    case 'delete-version':
      return deleteVersion(context, action.entityId, action.version);
    case 'version-picture':
      return startVersionPicture(context, action.entityId, action.version);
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
