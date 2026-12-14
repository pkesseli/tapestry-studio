/**
 * Versions of a character or place: what a character wears, how a place looks at a time of day. The script says which
 * one a scene uses: a `[[look: Maria = evening dress]]` note, or for a place the time in the scene heading
 * (`INT. KITCHEN - NIGHT` uses the version called "night"). A version's pictures then stand in for the usual ones.
 */
import { AliasIndex, normalizeAlias } from './aliases';
import type { Entity, Variant } from './schema/entities';
import type { Scene } from './schema/units';

/** The value of a look note that means the usual look, also where the heading would pick another. */
export const AS_USUAL = 'usual';

/**
 * The versions of an entity: a character's costumes or a place's times of day. Other kinds have none.
 * @param entity The entity.
 */
export function versionsOf(entity: Entity): readonly Variant[] {
  if (entity.kind === 'character') return entity.wardrobe;
  return entity.kind === 'location' ? entity.timeVariants : [];
}

/**
 * The entity with other versions; kinds without versions are returned as they are.
 * @param entity The entity.
 * @param versions Its new versions.
 */
export function withVersions(entity: Entity, versions: readonly Variant[]): Entity {
  if (entity.kind === 'character') return { ...entity, wardrobe: [...versions] };
  return entity.kind === 'location' ? { ...entity, timeVariants: [...versions] } : entity;
}

/**
 * The version with a name, ignoring case and accents.
 * @param entity The entity.
 * @param name The version's name.
 */
export function versionNamed(entity: Entity, name: string): Variant | undefined {
  const wanted = normalizeAlias(name);
  return versionsOf(entity).find((version) => normalizeAlias(version.name) === wanted);
}

/** What a scene says about looks: its heading and its `[[look: ...]]` notes. */
export type SceneLooks = Pick<Scene, 'heading' | 'looks'>;

/**
 * The version of an entity a scene uses. A look note wins (the last one, if there are several); without one, a place
 * follows the time in the scene heading.
 * @param scene The scene.
 * @param entity The entity.
 * @param entities The whole cast, to find who a note means.
 * @returns The version, or undefined for the usual look.
 */
export function versionInScene(
  scene: SceneLooks,
  entity: Entity,
  entities: readonly Entity[],
): Variant | undefined {
  const index = new AliasIndex(entities);
  const note = [...(scene.looks ?? [])]
    .reverse()
    .find((look) => index.resolve(look.who).some((found) => found.id === entity.id));
  if (note) return versionNamed(entity, note.look);
  if (entity.kind !== 'location') return undefined;
  return scene.heading
    .split(/\s+[-–—]\s+/)
    .slice(1)
    .map((part) => versionNamed(entity, part))
    .find(Boolean);
}

/**
 * The cast as it looks in a scene: an entity with a version in use is drawn from the version's pictures (when it has
 * any) and described with what is different about it.
 * @param scene The scene.
 * @param entities The whole cast.
 */
export function dressed(scene: SceneLooks, entities: readonly Entity[]): Entity[] {
  return entities.map((entity) => {
    const version = versionInScene(scene, entity, entities);
    if (!version) return entity;
    const pictures = version.references.filter((ref) => ref.mediaType === 'image');
    const usual =
      entity.kind === 'character' && entity.appearance ? entity.appearance : entity.description;
    const lead = entity.kind === 'character' ? 'In this scene they wear' : 'In this scene it is';
    const detail = [version.name, version.description].filter(Boolean).join(', ');
    const words = [usual, `${lead}: ${detail}`].filter(Boolean).join('. ');
    return {
      ...entity,
      ...(entity.kind === 'character' ? { appearance: words } : { description: words }),
      ...(pictures.length > 0 && {
        references: pictures,
        canonicalSheet: pictures.map((ref) => ref.path),
      }),
    };
  });
}
