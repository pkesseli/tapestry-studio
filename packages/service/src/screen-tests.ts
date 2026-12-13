import type { Entity, GenerationRequest, RequestReference } from '@tapestry/core';
import { selectReferences } from '@tapestry/providers';
import type { ProviderManifest } from '@tapestry/providers';
import { lookText } from './compose-media';
import type { ActionContext } from './shot-actions';

/** How long a screen test runs, in seconds (shorter when the provider cannot make that much). */
export const SCREEN_TEST_SECONDS = 5;

/** The longest wording of what happens in a screen test. */
export const MAX_SCREEN_TEST_TEXT = 1000;

/**
 * What happens in a screen test when the person writes nothing, by kind: something that shows the face from more than
 * one side and the way a person moves, a place from a moving camera, a thing from all sides.
 */
export const SCREEN_TEST_ACTIONS: Record<'character' | 'location' | 'prop', string> = {
  character:
    'They look into the camera, then turn their head slowly to look out of frame, and back. Calm, natural expression.',
  location: 'The camera glides slowly through the place.',
  prop: 'The object turns slowly on a plain background.',
};

/**
 * The picture an entity is drawn from, as a reference for a model.
 * @param entity The entity.
 */
function lookReferences(entity: Entity): RequestReference[] {
  return entity.references
    .filter((ref) => ref.mediaType === 'image' && entity.canonicalSheet.includes(ref.path))
    .map(({ path, mediaType, role }) => ({ path, mediaType, role, label: entity.name }));
}

/**
 * The request for a screen test: a few seconds of video of a character, place or prop drawn from its chosen picture,
 * made like a shot, so it shows how the entity will come out in the film before a scene is made. It is made as a quick
 * draft, because screen tests are for trying a look out again and again.
 * @param entity The entity; it needs a chosen picture.
 * @param action What happens, in words; blank uses {@link SCREEN_TEST_ACTIONS}.
 * @param manifest The provider that will make it: its limits decide length and references.
 * @param seed Seed for the video.
 * @param model Model to ask the provider for, if any.
 * @returns The request, or undefined when the entity has no chosen picture or is not a character, place or prop.
 */
export function composeScreenTest(
  entity: Entity,
  action: string,
  manifest: ProviderManifest,
  seed: number,
  model?: string,
): GenerationRequest | undefined {
  if (entity.kind !== 'character' && entity.kind !== 'location' && entity.kind !== 'prop')
    return undefined;
  const references = lookReferences(entity);
  if (references.length === 0) return undefined;
  const { selected } = selectReferences(references, manifest.limits.video ?? {});
  const what = action.trim() || SCREEN_TEST_ACTIONS[entity.kind];
  const limit = manifest.limits.video?.maxDurationSeconds;
  return {
    capability: 'video',
    provider: { providerId: manifest.id, ...(model !== undefined && { model }) },
    prompt: `Screen test of ${lookText(entity)}.\n${what}`,
    references: selected,
    audioInputs: [],
    durationSeconds:
      limit === undefined ? SCREEN_TEST_SECONDS : Math.min(SCREEN_TEST_SECONDS, limit),
    seed,
    quality: 'draft',
    extras: {},
  };
}

/**
 * Starts a screen test of a character, place or prop.
 * @param context What the actions need.
 * @param entityId The entity.
 * @param action What happens in it, in words (blank for the usual).
 * @throws {Error} When the entity is gone or has no chosen picture yet.
 */
export async function startScreenTest(
  context: ActionContext,
  entityId: string,
  action: string,
): Promise<void> {
  const entity = context.data.entities.find((e) => e.id === entityId);
  if (!entity) throw new Error('That character, place or prop does not exist any more');
  const manifest = context.manifest(context.providerId);
  const request = composeScreenTest(entity, action, manifest, context.newSeed(), context.model);
  if (!request)
    throw new Error(`Choose a picture of ${entity.name} first: the screen test is made from it`);
  await context.production.start(request, manifest, { targetId: entity.id });
}
