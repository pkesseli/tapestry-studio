import { createEntity, isLiveTake } from '@tapestry/core';
import type { Entity, Id, Job } from '@tapestry/core';
import { composeLook, composeMusic, composeSpeech } from './compose-media';
import type { ActionContext } from './shot-actions';

/**
 * Finds an entity.
 * @param context What the actions need.
 * @param entityId Its id.
 * @throws {Error} When it does not exist any more.
 */
function requireEntity(context: ActionContext, entityId: string): Entity {
  const entity = context.data.entities.find((e) => e.id === entityId);
  if (!entity) throw new Error('That character, place or prop does not exist any more');
  return entity;
}

/**
 * Whether something already has a take of a capability that is waiting, being made, ready or accepted.
 * @param context What the actions need.
 * @param targetId The shot, scene or entity.
 * @param capability What kind of take.
 */
export function hasLive(
  context: ActionContext,
  targetId: string,
  capability: Job['request']['capability'],
): boolean {
  return context.production
    .jobs()
    .some(
      (job) =>
        job.targetId === targetId && job.request.capability === capability && isLiveTake(job.state),
    );
}

/**
 * Starts a reference picture (a "look") of a character, place or prop.
 * @param context What the actions need.
 * @param entityId The entity.
 */
export async function startLook(context: ActionContext, entityId: string): Promise<void> {
  const entity = requireEntity(context, entityId);
  const request = composeLook(entity, context.providerId, context.newSeed());
  await context.production.start(request, context.manifest(context.providerId), {
    targetId: entity.id,
  });
}

/**
 * Makes a finished picture the look of its entity: the take is accepted (kept as it is) and the picture becomes the
 * entity's reference, the one sent with every shot it is in. An earlier look stays among the references but leaves the
 * canonical sheet, so only one look is used at a time.
 * @param context What the actions need.
 * @param jobId The picture take.
 * @throws {Error} When the take is not a finished picture of an entity.
 */
export async function useLook(context: ActionContext, jobId: string): Promise<void> {
  const job = context.production.queue.get(jobId as Id<'job'>);
  if (!job || job.request.capability !== 'image' || !job.targetId) {
    throw new Error('That picture does not exist any more');
  }
  const entity = requireEntity(context, job.targetId);
  const others = context.production
    .jobs()
    .filter((j) => j.targetId === entity.id && j.id !== job.id && j.state === 'accepted');
  for (const other of others) await context.production.unaccept(other.id);
  if (job.state !== 'accepted') await context.production.accept(job.id);
  const [artifact] = await context.production.artifactsOf([job]);
  const file = artifact?.files.find((f) => f.mediaType === 'image');
  if (!file) throw new Error('That picture has no file');
  const role = entity.kind === 'location' ? 'place' : entity.kind === 'prop' ? 'prop' : 'face';
  context.replaceEntity({
    ...entity,
    references: [
      ...entity.references.filter((ref) => ref.path !== file.path),
      { path: file.path, mediaType: 'image', role },
    ],
    canonicalSheet: [file.path],
  });
}

/**
 * Starts the spoken line of each shot that is a line and has no reading yet (or every one, with `again`).
 * @param context What the actions need.
 * @param shotIds The shots; shots that are not spoken lines are skipped.
 * @param again Read it again even when a reading exists.
 */
export async function startSpeech(
  context: ActionContext,
  shotIds: readonly string[],
  again = false,
): Promise<void> {
  for (const shotId of shotIds) {
    const shot = context.data.scenes.flatMap((s) => s.shots).find((s) => s.id === shotId);
    if (!shot || (!again && hasLive(context, shotId, 'speech'))) continue;
    const request = composeSpeech(
      shot,
      context.data.entities,
      context.providerId,
      context.newSeed(),
    );
    if (!request) continue;
    await context.production.start(request, context.manifest(context.providerId), {
      targetId: shotId,
    });
  }
}

/**
 * Starts the music of a scene, from its `[[music: ...]]` note.
 * @param context What the actions need.
 * @param sceneId The scene.
 * @throws {Error} When the scene does not exist or has no music note.
 */
export async function startMusic(context: ActionContext, sceneId: string): Promise<void> {
  const scene = context.data.scenes.find((s) => s.id === sceneId);
  if (!scene) throw new Error('That scene does not exist any more');
  const request = composeMusic(scene, context.providerId, context.newSeed());
  if (!request)
    throw new Error('Write a [[music: ...]] note in the scene to say what it should be');
  await context.production.start(request, context.manifest(context.providerId), {
    targetId: sceneId,
  });
}

/**
 * Sets the voice a character speaks with: its voice entity is created the first time, then updated.
 * @param context What the actions need.
 * @param characterId The character.
 * @param voiceId A voice id from {@link VOICES}.
 * @throws {Error} When it is not a character.
 */
export function chooseVoice(context: ActionContext, characterId: string, voiceId: string): void {
  const character = requireEntity(context, characterId);
  if (character.kind !== 'character') throw new Error('Only characters have a voice');
  const existing = context.data.entities.find((e) => e.id === character.voiceId);
  const voice =
    existing?.kind === 'voice'
      ? existing
      : (createEntity({ kind: 'voice', name: `${character.name}'s voice` }) as Extract<
          Entity,
          { kind: 'voice' }
        >);
  context.replaceEntity({
    ...voice,
    providerVoice: { providerId: 'kokoro', voiceId },
  });
  context.replaceEntity({ ...character, voiceId: voice.id as Id<'voc'> });
}

/**
 * Deletes a take of any kind with its files, on the person's explicit request. A take still at work is stopped first;
 * an accepted one is un-accepted first (the delete is the explicit decision the freeze rule asks for). A picture also
 * leaves its entity's references, so no shot is sent a file that is gone.
 * @param context What the actions need.
 * @param job The take.
 */
export async function deleteTake(context: ActionContext, job: Job): Promise<void> {
  if (['approved', 'queued', 'running'].includes(job.state))
    await context.production.cancel(job.id);
  if (job.request.capability === 'image') await forgetPicture(context, job);
  if (job.state === 'accepted') await context.production.unaccept(job.id);
  await context.production.discard(job.id);
}

/**
 * Stops using a picture as its entity's look; the picture stays to choose again later. Shots made afterwards are sent
 * no picture of the entity until another is chosen.
 * @param context What the actions need.
 * @param jobId The picture's job.
 */
export async function dropLook(context: ActionContext, jobId: string): Promise<void> {
  const job = context.production.queue.get(jobId as Id<'job'>);
  if (!job || job.request.capability !== 'image')
    throw new Error('That picture does not exist any more');
  await forgetPicture(context, job);
  if (job.state === 'accepted') await context.production.unaccept(job.id);
}

/**
 * Takes a picture's files out of its entity's references and look.
 * @param context What the actions need.
 * @param job The picture's job.
 */
async function forgetPicture(context: ActionContext, job: Job): Promise<void> {
  const entity = context.data.entities.find((e) => e.id === job.targetId);
  const paths = new Set(
    (await context.production.artifactsOf([job])).flatMap((a) => a.files.map((f) => f.path)),
  );
  if (!entity || !entity.references.some((ref) => paths.has(ref.path))) return;
  context.replaceEntity({
    ...entity,
    references: entity.references.filter((ref) => !paths.has(ref.path)),
    canonicalSheet: entity.canonicalSheet.filter((path) => !paths.has(path)),
  });
}
