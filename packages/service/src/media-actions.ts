import { isLiveTake, versionNamed, versionsOf, withVersions } from '@tapestry/core';
import type { Entity, FileRef, Id, Job } from '@tapestry/core';

/** What a reference picture shows. */
type ReferenceRole = FileRef['role'];
import { composeLook, composeMusic, composeSpeech } from './compose-media';
import type { ActionContext } from './shot-actions';
import { forgetVoiceSample } from './voice-actions';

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
 * The roles of the pictures an entity is drawn from: the first (the main picture) shows the face, place or prop; the
 * others (angles, more of the same) rank after every main picture, so a shot with several people sends each one's
 * main picture before anyone's second one.
 * @param entity The entity.
 * @param sheet The pictures it is drawn from, main first.
 * @param added A picture to add to the references, if it is new.
 */
export function arrangeSheet(entity: Entity, sheet: readonly string[], added?: string): Entity {
  const main: ReferenceRole =
    entity.kind === 'location' ? 'place' : entity.kind === 'prop' ? 'prop' : 'face';
  const more: ReferenceRole = entity.kind === 'character' ? 'body' : 'other';
  const known = entity.references.some((ref) => ref.path === added);
  const references = [
    ...entity.references,
    ...(added && !known ? [{ path: added, mediaType: 'image' as const, role: main }] : []),
  ].map((ref) => {
    const at = sheet.indexOf(ref.path);
    return at < 0 || ref.mediaType !== 'image' ? ref : { ...ref, role: at === 0 ? main : more };
  });
  return { ...entity, references, canonicalSheet: [...sheet] };
}

/**
 * The pictures a look is drawn from: the entity's usual ones, or one version's.
 * @param entity The entity.
 * @param version A costume or time of day; undefined for the usual look.
 * @throws {Error} When the entity has no such version any more.
 */
function sheetOf(entity: Entity, version: string | undefined): readonly string[] {
  if (version === undefined) return entity.canonicalSheet;
  const found = versionNamed(entity, version);
  if (!found) throw new Error(`${entity.name} has no "${version}" any more`);
  return found.references.map((ref) => ref.path);
}

/**
 * The entity with a look drawn from other pictures, main one first.
 * @param entity The entity.
 * @param version A costume or time of day; undefined for the usual look.
 * @param sheet The pictures.
 * @param added A picture to add to the references, if it is new.
 */
function withSheet(
  entity: Entity,
  version: string | undefined,
  sheet: readonly string[],
  added?: string,
): Entity {
  if (version === undefined) return arrangeSheet(entity, sheet, added);
  const target = versionNamed(entity, version);
  return withVersions(
    entity,
    versionsOf(entity).map((candidate) => {
      if (candidate !== target) return candidate;
      // A version's references are exactly its pictures in use, in order.
      const all = arrangeSheet({ ...entity, references: candidate.references }, sheet, added);
      const references = sheet.flatMap((path) => all.references.find((r) => r.path === path) ?? []);
      return { ...candidate, references };
    }),
  );
}

/**
 * The picture file of a finished picture take of an entity, with the entity.
 * @param context What the actions need.
 * @param jobId The picture take.
 * @throws {Error} When the take is not a finished picture of an entity.
 */
async function pictureOf(
  context: ActionContext,
  jobId: string,
): Promise<{ job: Job; entity: Entity; path: string }> {
  const job = context.production.queue.get(jobId as Id<'job'>);
  if (!job || job.request.capability !== 'image' || !job.targetId) {
    throw new Error('That picture does not exist any more');
  }
  const entity = requireEntity(context, job.targetId);
  const [artifact] = await context.production.artifactsOf([job]);
  const file = artifact?.files.find((f) => f.mediaType === 'image');
  if (!file) throw new Error('That picture has no file');
  return { job, entity, path: file.path };
}

/**
 * Adds a finished picture to the ones its entity is drawn from in every shot: the take is accepted (kept as it is)
 * and the picture joins the canonical sheet; the first picture there is the main one.
 * @param context What the actions need.
 * @param jobId The picture take.
 * @throws {Error} When the take is not a finished picture of an entity.
 */
export async function useLook(context: ActionContext, jobId: string): Promise<void> {
  const { job, entity, path } = await pictureOf(context, jobId);
  if (job.state !== 'accepted') await context.production.accept(job.id);
  const current = sheetOf(entity, job.request.variant);
  const sheet = current.includes(path) ? current : [...current, path];
  context.replaceEntity(withSheet(entity, job.request.variant, sheet, path));
}

/**
 * Makes a picture the main one its entity is drawn from (adding it first if it is not used yet): the one shown as its
 * avatar and sent first with every shot.
 * @param context What the actions need.
 * @param jobId The picture take.
 */
export async function mainLook(context: ActionContext, jobId: string): Promise<void> {
  const { job, entity, path } = await pictureOf(context, jobId);
  if (job.state !== 'accepted') await context.production.accept(job.id);
  const sheet = [path, ...sheetOf(entity, job.request.variant).filter((p) => p !== path)];
  context.replaceEntity(withSheet(entity, job.request.variant, sheet, path));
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
  if (job.request.capability === 'speech') await forgetVoiceSample(context, job);
  if (job.state === 'accepted') await context.production.unaccept(job.id);
  await context.production.discard(job.id);
}

/**
 * Stops using a picture for its entity; the picture stays to choose again later. When it was the main one, the next
 * picture in use becomes the main one.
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
  if (!entity) return;
  const gone = (ref: FileRef) => paths.has(ref.path);
  if (!entity.references.some(gone) && !versionsOf(entity).some((v) => v.references.some(gone)))
    return;
  const rest = withVersions(
    { ...entity, references: entity.references.filter((ref) => !gone(ref)) },
    versionsOf(entity).map((v) => ({ ...v, references: v.references.filter((r) => !gone(r)) })),
  );
  context.replaceEntity(
    arrangeSheet(
      rest,
      entity.canonicalSheet.filter((path) => !paths.has(path)),
    ),
  );
}
