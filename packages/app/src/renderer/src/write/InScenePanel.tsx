import type { Entity, EntityKind, Scene, SceneLooks } from '@tapestry/core';
import { useState } from 'react';
import { CastCard } from './CastCard';
import { KIND_LABEL, displayName } from './format';
import { SceneLook } from './SceneLook';
import { newMusicInsertion } from './insertions';
import type { Insertion } from './insertions';
import { ShotPanel } from './ShotPanel';
import type { ShotView } from './shots-view';
import type { PresentEntity, SceneContents, SceneItem } from './scenes';
import type { Studio } from './useStudio';

/** Properties of {@link InScenePanel}. */
interface InScenePanelProps {
  scene: SceneItem | undefined;
  /** The same scene as saved in the project (its id and music), once saved. */
  saved: Scene | undefined;
  contents: SceneContents;
  /** The shots of the scene, in order (empty when the scene has no text yet). */
  shots: readonly ShotView[];
  /** The shot the cursor is in. */
  activeShot: number;
  /**
   * Makes another shot active (the editor moves its cursor to it).
   * @param index Index into `shots`.
   */
  onSelectShot(index: number): void;
  /**
   * Writes a direction note under a shot.
   * @param index Index into `shots`.
   */
  onAddDirection(index: number): void;
  /**
   * Jumps to a shot's direction in the script.
   * @param index Index into `shots`.
   */
  onShowDirection(index: number): void;
  /**
   * Jumps to a shot's own text in the script.
   * @param index Index into `shots`.
   */
  onShowShot(index: number): void;
  /**
   * Adds a line after the active shot.
   * @param kind Dialogue or action.
   */
  onAddLine(kind: 'dialogue' | 'action'): void;
  /**
   * Adds a name to the cast without further questions.
   * @param kind What the name is.
   * @param name The name as written in the script.
   */
  onAdd(kind: EntityKind, name: string): void;
  /**
   * Writes text into the script (a music note for the scene).
   * @param insertion What to write where.
   */
  onInsert(insertion: Insertion): void;
  /** What the scene's heading and notes say about looks. */
  looks: SceneLooks;
  /**
   * Says which costume or time of day the scene uses.
   * @param entity Who or what.
   * @param version A version's name, `usual`, or undefined to say nothing.
   */
  onLook(entity: Entity, version: string | undefined): void;
  studio: Studio;
}

/**
 * One group of known entities, each a card that opens to make its look.
 * @param props.title Group heading.
 * @param props.items Entities in the group.
 * @param props.open Id of the open card.
 * @param props.onToggle Opens or closes a card.
 * @param props.studio The project.
 */
function Group({
  title,
  items,
  open,
  onToggle,
  studio,
  looks,
  onLook,
}: {
  looks: SceneLooks;
  onLook(entity: Entity, version: string | undefined): void;
  title: string;
  items: PresentEntity[];
  open: string | null;
  onToggle(id: string): void;
  studio: Studio;
}) {
  if (items.length === 0) return null;
  return (
    <div className="col" style={{ gap: 8 }}>
      <span className="label">{title}</span>
      {items.map(({ entity, mentions }) => (
        <CastCard
          key={entity.id}
          entity={entity}
          mentions={mentions}
          open={open === entity.id}
          onToggle={() => onToggle(entity.id)}
          studio={studio}
        >
          <SceneLook
            entity={entity}
            scene={looks}
            studio={studio}
            onChoose={(version) => onLook(entity, version)}
          />
        </CastCard>
      ))}
    </div>
  );
}

/** The right-hand panel: who and what is in the scene the cursor is in, and names that still need adding. */
export function InScenePanel({
  scene,
  contents,
  shots,
  activeShot,
  onSelectShot,
  onAddDirection,
  onShowDirection,
  onShowShot,
  onAddLine,
  onAdd,
  saved,
  onInsert,
  looks,
  onLook,
  studio,
}: InScenePanelProps) {
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (id: string) => setOpen((current) => (current === id ? null : id));
  const group = { open, onToggle: toggle, studio, looks, onLook };
  return (
    <aside className="aside" aria-label="In this scene">
      <div className="col" style={{ gap: 4 }}>
        <span className="label">{scene ? `In scene ${scene.number}` : 'In this scene'}</span>
        <h2 className="h2">{scene ? scene.title : 'Nothing yet'}</h2>
      </div>

      {shots.length > 0 && (
        <ShotPanel
          key={scene?.number}
          shots={shots}
          activeIndex={activeShot}
          onSelect={onSelectShot}
          onAddDirection={onAddDirection}
          onShowDirection={onShowDirection}
          onShowShot={onShowShot}
          onAddLine={onAddLine}
          actions={studio.actions}
          making={studio.making}
          media={studio.state.media}
          scene={saved}
          onAddMusic={() => scene && onInsert(newMusicInsertion(scene.headingEnd))}
        />
      )}

      <Group title="Cast" items={contents.cast} {...group} />
      <Group title="Places" items={contents.places} {...group} />
      <Group title="Things" items={contents.things} {...group} />

      {contents.missing.length > 0 && (
        <div className="col" style={{ gap: 8 }} data-testid="missing">
          <span className="label">Not added yet</span>
          {contents.missing.map((item) => (
            <div className="entity-row" key={`${item.kind}:${item.name}`}>
              <span className={`monogram ${item.kind}`} aria-hidden="true">
                ?
              </span>
              <div className="grow">
                <div className="bold">{displayName(item.name, item.kind === 'character')}</div>
                <div className="tiny muted">
                  Looks like a {KIND_LABEL[item.kind].toLowerCase()} · mentioned {item.count}×
                </div>
              </div>
              <button
                type="button"
                className="btn sm"
                aria-label={`Add ${displayName(item.name, item.kind === 'character')}`}
                onClick={() => onAdd(item.kind, displayName(item.name, item.kind === 'character'))}
              >
                Add
              </button>
            </div>
          ))}
        </div>
      )}

      {contents.cast.length +
        contents.places.length +
        contents.things.length +
        contents.missing.length ===
        0 && (
        <p className="small muted" style={{ margin: 0 }}>
          Characters, places and props you write about will show up here.
        </p>
      )}
    </aside>
  );
}
