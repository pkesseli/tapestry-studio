import { AS_USUAL, AliasIndex, versionInScene, versionsOf } from '@tapestry/core';
import type { Entity, SceneLooks } from '@tapestry/core';
import type { Studio } from './useStudio';

/**
 * Which costume or time of day this scene uses, for someone or something that has versions. Choosing writes a note into
 * the script; a place otherwise follows the time in the heading.
 * @param props.entity The character or place.
 * @param props.scene The scene's heading and look notes.
 * @param props.onChoose Says it: a version's name, `usual`, or undefined to say nothing.
 * @param props.studio State.
 */
export function SceneLook({
  entity,
  scene,
  onChoose,
  studio,
}: {
  entity: Entity;
  scene: SceneLooks;
  onChoose(version: string | undefined): void;
  studio: Studio;
}) {
  const versions = versionsOf(entity);
  if (versions.length === 0) return null;
  const { entities } = studio.state;
  const index = new AliasIndex(entities);
  const said = [...(scene.looks ?? [])]
    .reverse()
    .find((look) => index.resolve(look.who).some((found) => found.id === entity.id));
  const used = versionInScene(scene, entity, entities);
  const fromHeading = versionInScene({ heading: scene.heading }, entity, entities);
  const value = said ? (used?.name ?? AS_USUAL) : '';
  const label = entity.kind === 'character' ? `${entity.name} wears` : `Time at ${entity.name}`;
  return (
    <div className="col" style={{ gap: 2, padding: '0 8px 8px' }}>
      <label className="row small" style={{ gap: 6 }}>
        <span className="tiny muted">{label}</span>
        <select
          className="field grow"
          value={value}
          onChange={(event) => onChoose(event.target.value || undefined)}
        >
          <option value="">
            {fromHeading ? `From the heading: ${fromHeading.name}` : 'The usual'}
          </option>
          {fromHeading && <option value={AS_USUAL}>The usual</option>}
          {!fromHeading && value === AS_USUAL && <option value={AS_USUAL}>The usual</option>}
          {versions.map((version) => (
            <option key={version.name} value={version.name}>
              {version.name}
            </option>
          ))}
        </select>
      </label>
      {used && used.references.length === 0 && (
        <span className="tiny amber-ink">
          No picture of this yet: the usual one is sent, with the words.
        </span>
      )}
    </div>
  );
}
