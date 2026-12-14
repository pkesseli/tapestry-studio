import { versionNamed, versionsOf, withVersions } from '@tapestry/core';
import type { Entity, GenerationRequest, Id, Variant } from '@tapestry/core';
import { lookText } from './compose-media';
import { deleteTake } from './media-actions';
import type { ActionContext } from './shot-actions';

/**
 * The views made by "Make angles", by kind: what each picture shows. Together with the main picture they let a video
 * model see a character from more than one side, which keeps them recognisable when they turn.
 */
export const ANGLES: Record<'character' | 'location' | 'prop', readonly string[]> = {
  character: [
    'Seen from the side, in profile, head and shoulders',
    'Full body, standing, seen from the front, head to toe',
    'Seen from behind and slightly to the side, three-quarter back view',
  ],
  location: [
    'The same place seen from the opposite side',
    'A closer view of the same place, showing its details and textures',
  ],
  prop: ['The same object seen from the side', 'The same object seen from above'],
};

/**
 * Finds an entity that can be worked on in the Library.
 * @param context What the actions need.
 * @param entityId Its id.
 * @throws {Error} When it does not exist any more.
 */
function requireStar(context: ActionContext, entityId: string): Entity {
  const entity = context.data.entities.find((e) => e.id === entityId);
  if (!entity) throw new Error('That character, place or prop does not exist any more');
  return entity;
}

/**
 * The request for one more view of an entity, drawn from its main picture so it stays the same person, place or thing.
 * @param entity The entity.
 * @param main Its main picture.
 * @param angle What the view shows (from {@link ANGLES}).
 * @param providerId Provider that will make it.
 * @param seed Seed for the picture.
 */
export function composeAngle(
  entity: Entity,
  main: string,
  angle: string,
  providerId: string,
  seed: number,
): GenerationRequest {
  const wide = entity.kind === 'location';
  return {
    capability: 'image',
    provider: { providerId },
    prompt: `Film reference picture of ${lookText(entity)}. Picture 1 shows ${entity.name}; keep ${entity.kind === 'character' ? 'the face, hair and clothes' : 'everything'} exactly the same. ${angle}. Plain light grey background for people and objects, soft even light, photorealistic film still.`,
    references: [{ path: main, mediaType: 'image', role: 'face', label: entity.name }],
    audioInputs: [],
    width: wide ? 1344 : 1024,
    height: wide ? 768 : 1024,
    seed,
    extras: {},
  };
}

/**
 * Makes more views of an entity from its main picture (profile, full body and so on); the person chooses which to use.
 * @param context What the actions need.
 * @param entityId The entity.
 * @throws {Error} When it has no main picture yet.
 */
export async function startAngles(context: ActionContext, entityId: string): Promise<void> {
  const entity = requireStar(context, entityId);
  const main = entity.canonicalSheet[0];
  if (
    !main ||
    (entity.kind !== 'character' && entity.kind !== 'location' && entity.kind !== 'prop')
  )
    throw new Error(`Choose a picture of ${entity.name} first: the angles are drawn from it`);
  for (const angle of ANGLES[entity.kind]) {
    const request = composeAngle(entity, main, angle, context.providerId, context.newSeed());
    await context.production.start(request, context.manifest(context.providerId), {
      targetId: entity.id,
    });
  }
}

/**
 * Keeps a screen test in the reel (accepted: never changed or deleted without asking), or takes it out again.
 * @param context What the actions need.
 * @param jobId The screen test.
 * @param keep Keep it, or stop keeping it.
 * @throws {Error} When it is not a finished screen test.
 */
export async function keepScreenTest(
  context: ActionContext,
  jobId: string,
  keep: boolean,
): Promise<void> {
  const job = context.production.queue.get(jobId as Id<'job'>);
  const isTest =
    job?.request.capability === 'video' && context.data.entities.some((e) => e.id === job.targetId);
  if (!job || !isTest) throw new Error('That screen test does not exist any more');
  if (keep && job.state === 'rendered') await context.production.accept(job.id);
  if (!keep && job.state === 'accepted') await context.production.unaccept(job.id);
}

/**
 * Checks a name for an entity: not blank, and not used by another entity of the same kind.
 * @param context What the actions need.
 * @param entity The entity the name is for.
 * @param name The name.
 * @throws {Error} When it is blank or taken.
 */
function checkName(context: ActionContext, entity: Entity, name: string): void {
  if (!name) throw new Error('A name cannot be empty');
  const taken = context.data.entities.some(
    (e) =>
      e.id !== entity.id && e.kind === entity.kind && e.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) throw new Error(`${name} already exists`);
}

/**
 * Renames an entity. The old name becomes an alias, so the script, which still says the old name, keeps pointing at
 * it; the linked voice is renamed with it.
 * @param context What the actions need.
 * @param entityId The entity.
 * @param newName The new name.
 */
export function renameStar(context: ActionContext, entityId: string, newName: string): void {
  const entity = requireStar(context, entityId);
  const name = newName.trim();
  if (name === entity.name) return;
  checkName(context, entity, name);
  const aliases = [...new Set([...entity.aliases, entity.name])].filter(
    (alias) => alias.toLowerCase() !== name.toLowerCase(),
  );
  context.replaceEntity({ ...entity, name, aliases });
  if (entity.kind === 'character') {
    const voice = context.data.entities.find((e) => e.id === entity.voiceId);
    if (voice) context.replaceEntity({ ...voice, name: `${name}'s voice` });
  }
}

/**
 * Deletes an entity with everything made of it (pictures, voice samples, screen tests, its voice). It is the person's
 * explicit decision, so kept work goes too. The script is not changed: names in it that pointed at the entity show as
 * not added yet.
 * @param context What the actions need.
 * @param entityId The entity.
 */
export async function deleteStar(context: ActionContext, entityId: string): Promise<void> {
  const entity = requireStar(context, entityId);
  for (const job of context.production.jobs().filter((j) => j.targetId === entity.id))
    await deleteTake(context, job);
  if (entity.kind === 'character' && entity.voiceId) {
    const shared = context.data.entities.some(
      (e) => e.id !== entity.id && e.kind === 'character' && e.voiceId === entity.voiceId,
    );
    if (!shared) context.removeEntity(entity.voiceId);
  }
  context.removeEntity(entity.id);
}

/**
 * The costumes or times of day of two entities being merged: those of the same name become one.
 * @param keep The one kept.
 * @param other The one merged into it.
 */
function mergedVersions(keep: Entity, other: Entity): Variant[] {
  const own = versionsOf(keep).map((version) => {
    const twin = versionNamed(other, version.name);
    return twin ? { ...version, references: [...version.references, ...twin.references] } : version;
  });
  return [...own, ...versionsOf(other).filter((v) => !versionNamed(keep, v.name))];
}

/**
 * Merges one entity into another of the same kind, for when the script used two names for the same person, place or
 * thing. Everything made of the other (pictures, samples, screen tests) moves to the one kept; its names become aliases,
 * so the script's mentions of either name point at the one kept. The kept one's look, description and voice win; the
 * other's fill only what the kept one lacks.
 * @param context What the actions need.
 * @param keepId The entity kept.
 * @param otherId The entity merged into it, which then no longer exists.
 * @throws {Error} When they are the same or of different kinds.
 */
export async function mergeStars(
  context: ActionContext,
  keepId: string,
  otherId: string,
): Promise<void> {
  const keep = requireStar(context, keepId);
  const other = requireStar(context, otherId);
  if (keep.id === other.id) throw new Error('Choose someone else to merge with');
  if (keep.kind !== other.kind) throw new Error('Only the same kind of thing can be merged');
  for (const job of context.production.jobs().filter((j) => j.targetId === other.id))
    await context.production.queue.retarget(job.id, keep.id);
  const paths = new Set(keep.references.map((ref) => ref.path));
  const merged = {
    ...keep,
    aliases: [...new Set([...keep.aliases, other.name, ...other.aliases])].filter(
      (alias) => alias.toLowerCase() !== keep.name.toLowerCase(),
    ),
    description: keep.description || other.description,
    references: [...keep.references, ...other.references.filter((ref) => !paths.has(ref.path))],
    canonicalSheet: keep.canonicalSheet.length > 0 ? keep.canonicalSheet : other.canonicalSheet,
    notes: [keep.notes, other.notes].filter(Boolean).join('\n'),
  } as Entity;
  const versions = withVersions(merged, mergedVersions(keep, other));
  if (versions.kind === 'character' && merged.kind === 'character')
    merged.wardrobe = versions.wardrobe;
  if (versions.kind === 'location' && merged.kind === 'location')
    merged.timeVariants = versions.timeVariants;
  if (merged.kind === 'character' && other.kind === 'character') {
    if (!merged.appearance) merged.appearance = other.appearance;
    if (!merged.voiceId && other.voiceId) merged.voiceId = other.voiceId;
    else if (other.voiceId && other.voiceId !== merged.voiceId) context.removeEntity(other.voiceId);
  }
  context.replaceEntity(merged);
  context.removeEntity(other.id);
}
