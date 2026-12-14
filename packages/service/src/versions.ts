/**
 * Making the costumes of a character and the times of day of a place: adding and describing them, and drawing them
 * from the main picture so it stays the same person or place. Which scene uses which is said in the script (see
 * `looks` in core).
 */
import { AS_USUAL, versionNamed, versionsOf, withVersions } from '@tapestry/core';
import type { Entity, GenerationRequest, Variant } from '@tapestry/core';
import { deleteTake } from './media-actions';
import type { ActionContext } from './shot-actions';

/** The longest name of a costume or time of day. */
export const MAX_VERSION_NAME = 60;

/**
 * Finds a character or place.
 * @param context What the actions need.
 * @param entityId Its id.
 * @throws {Error} When it is gone or is a kind without versions.
 */
function requireEntity(context: ActionContext, entityId: string): Entity {
  const entity = context.data.entities.find((e) => e.id === entityId);
  if (!entity) throw new Error('That character or place does not exist any more');
  if (entity.kind !== 'character' && entity.kind !== 'location')
    throw new Error('Only characters and places have costumes or times of day');
  return entity;
}

/**
 * Finds a version.
 * @param entity The character or place.
 * @param name The version's name.
 * @throws {Error} When there is none of that name.
 */
function requireVersion(entity: Entity, name: string): Variant {
  const version = versionNamed(entity, name);
  if (!version) throw new Error(`${entity.name} has no "${name}" any more`);
  return version;
}

/**
 * Adds a costume or time of day.
 * @param context What the actions need.
 * @param entityId The character or place.
 * @param name What the script calls it, for example "evening dress" or "night".
 * @param description What is different about it.
 * @throws {Error} When the name is blank, taken, or cannot be written in a script note.
 */
export function addVersion(
  context: ActionContext,
  entityId: string,
  name: string,
  description: string,
): void {
  const entity = requireEntity(context, entityId);
  const clean = name.trim();
  if (!clean) throw new Error('Give it a name');
  if (clean.length > MAX_VERSION_NAME || /[[\]=\n]/.test(clean))
    throw new Error('Use a short name without [ ] or =');
  if (clean.toLowerCase() === AS_USUAL)
    throw new Error(`"${AS_USUAL}" already means the look ${entity.name} normally has`);
  if (versionNamed(entity, clean)) throw new Error(`${entity.name} already has "${clean}"`);
  const version = { name: clean, description: description.trim(), references: [] };
  context.replaceEntity(withVersions(entity, [...versionsOf(entity), version]));
}

/**
 * Changes what is different about a version.
 * @param context What the actions need.
 * @param entityId The character or place.
 * @param name The version.
 * @param description The new description.
 */
export function describeVersion(
  context: ActionContext,
  entityId: string,
  name: string,
  description: string,
): void {
  const entity = requireEntity(context, entityId);
  const version = requireVersion(entity, name);
  context.replaceEntity(
    withVersions(
      entity,
      versionsOf(entity).map((v) =>
        v === version ? { ...v, description: description.trim() } : v,
      ),
    ),
  );
}

/**
 * Deletes a version with its pictures. A note in the script that names it then means the usual look.
 * @param context What the actions need.
 * @param entityId The character or place.
 * @param name The version.
 */
export async function deleteVersion(
  context: ActionContext,
  entityId: string,
  name: string,
): Promise<void> {
  const version = requireVersion(requireEntity(context, entityId), name);
  const pictures = context.production
    .jobs()
    .filter(
      (job) =>
        job.targetId === entityId &&
        job.request.variant?.toLowerCase() === version.name.toLowerCase(),
    );
  for (const job of pictures) await deleteTake(context, job);
  const entity = requireEntity(context, entityId);
  context.replaceEntity(
    withVersions(
      entity,
      versionsOf(entity).filter((v) => v.name !== version.name),
    ),
  );
}

/**
 * The request for a picture of a version, drawn from the main picture: a costume changes only the clothes, a time of
 * day only the light.
 * @param entity The character or place.
 * @param version The costume or time of day.
 * @param main The entity's main picture.
 * @param providerId Provider that will make it.
 * @param seed Seed for the picture.
 */
export function composeVersionPicture(
  entity: Entity,
  version: Variant,
  main: string,
  providerId: string,
  seed: number,
): GenerationRequest {
  const what = [version.name, version.description].filter(Boolean).join(', ');
  const wide = entity.kind === 'location';
  const prompt = wide
    ? `Establishing shot of a film location. Picture 1 shows ${entity.name}; keep the same place, layout and viewpoint, and change only the time, weather and light: ${what}. No people, photorealistic film still.`
    : `Film character reference. Picture 1 shows ${entity.name}; keep the face, hair and build exactly the same, and change only the clothes and styling: ${what}. One person alone, three-quarter view, head to knees, face clearly visible, plain light grey studio background, soft even light, photorealistic film still.`;
  return {
    capability: 'image',
    variant: version.name,
    provider: { providerId },
    prompt,
    references: [{ path: main, mediaType: 'image', role: 'face', label: entity.name }],
    audioInputs: [],
    width: wide ? 1344 : 1024,
    height: wide ? 768 : 1024,
    seed,
    extras: {},
  };
}

/**
 * Makes a picture of a costume or time of day.
 * @param context What the actions need.
 * @param entityId The character or place.
 * @param name The version.
 * @throws {Error} When there is no main picture to draw it from.
 */
export async function startVersionPicture(
  context: ActionContext,
  entityId: string,
  name: string,
): Promise<void> {
  const entity = requireEntity(context, entityId);
  const version = requireVersion(entity, name);
  const main = entity.canonicalSheet[0];
  if (!main) throw new Error(`Choose a picture of ${entity.name} first: this one is drawn from it`);
  const request = composeVersionPicture(
    entity,
    version,
    main,
    context.providerId,
    context.newSeed(),
  );
  await context.production.start(request, context.manifest(context.providerId), {
    targetId: entity.id,
  });
}
