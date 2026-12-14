import type { Entity, EntityKind } from '@tapestry/core';
import { useState } from 'react';
import { mediaUrl } from '../../../shared/media-url';
import { KIND_LABEL } from '../write/format';
import { LookSection, lookOf } from '../write/LookSection';
import { VoiceSection } from '../write/VoiceSection';
import type { Studio } from '../write/useStudio';
import { Problems } from '../write/Problems';
import { ScreenTests } from './ScreenTests';
import { StarHeader } from './StarHeader';
import { Versions } from './Versions';
import { appearancesOf, matches, needsOf } from './usage';

/** The groups of the list, in order, with the kind each holds. */
const GROUPS: { title: string; kind: EntityKind }[] = [
  { title: 'Cast', kind: 'character' },
  { title: 'Places', kind: 'location' },
  { title: 'Things', kind: 'prop' },
];

/** Properties of {@link LibrarySection}. */
interface LibraryProps {
  studio: Studio;
  /**
   * Shows a scene in the script (switches to Write).
   * @param sceneNumber The scene's number, from 1.
   */
  onShowScene(sceneNumber: number): void;
}

/**
 * The Library: everyone and everything in the film, whether or not a scene names them yet, with room to work on each
 * one at length. The list on the left (grouped, searchable, with what each still needs), the work in the middle (look,
 * voice, screen tests), and on the right where it appears and whether it is ready for the film. It works with the same
 * project state as Write, so a picture chosen here is the one the shots use.
 */
export function LibrarySection({ studio, onShowScene }: LibraryProps) {
  const { state } = studio;
  const [query, setQuery] = useState('');
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ kind: EntityKind; name: string } | null>(null);
  const [waitingFor, setWaitingFor] = useState<string | null>(null);
  const items = state.entities.filter((e) => GROUPS.some((g) => g.kind === e.kind));
  // A star that was just added is the one shown, once it arrives in the state.
  const added = waitingFor
    ? items.find((e) => e.name.toLowerCase() === waitingFor.toLowerCase())
    : undefined;
  const chosen = added ?? items.find((e) => e.id === chosenId) ?? items[0];

  /** Adds what the form holds and chooses it. */
  const add = () => {
    if (!adding || !adding.name.trim()) return;
    setWaitingFor(adding.name.trim());
    void studio.addEntity({ kind: adding.kind, name: adding.name.trim(), description: '' });
    setAdding(null);
  };

  return (
    <div className="body">
      <aside className="side" aria-label="Library">
        <div className="row" style={{ padding: '4px 6px 0' }}>
          <span className="label grow">Library</span>
          <span className="tiny muted">{items.length}</span>
        </div>
        <input
          type="search"
          className="field"
          placeholder="Search names and descriptions"
          aria-label="Search the library"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => event.key === 'Escape' && setQuery('')}
        />
        {GROUPS.map((group) => {
          const members = items.filter((e) => e.kind === group.kind && matches(e, query));
          return (
            <div className="col" style={{ gap: 2 }} key={group.kind}>
              <div className="row" style={{ padding: '8px 6px 2px' }}>
                <span className="label grow">{group.title}</span>
                <button
                  type="button"
                  className="btn quiet sm"
                  aria-label={`Add to ${group.title}`}
                  title={`Add a ${KIND_LABEL[group.kind].toLowerCase()}`}
                  onClick={() => setAdding({ kind: group.kind, name: '' })}
                >
                  +
                </button>
              </div>
              {adding?.kind === group.kind && (
                <form
                  className="row"
                  style={{ gap: 6, padding: '0 4px 6px' }}
                  onSubmit={(event) => {
                    event.preventDefault();
                    add();
                  }}
                >
                  <input
                    className="field grow"
                    autoFocus
                    aria-label={`Name of the new ${KIND_LABEL[group.kind].toLowerCase()}`}
                    placeholder="Name"
                    value={adding.name}
                    onChange={(event) => setAdding({ ...adding, name: event.target.value })}
                    onKeyDown={(event) => event.key === 'Escape' && setAdding(null)}
                  />
                  <button type="submit" className="btn sm primary" disabled={!adding.name.trim()}>
                    Add
                  </button>
                </form>
              )}
              {members.map((entity) => (
                <StarRow
                  key={entity.id}
                  entity={entity}
                  studio={studio}
                  on={entity.id === chosen?.id}
                  onChoose={() => {
                    setChosenId(entity.id);
                    setWaitingFor(null);
                  }}
                />
              ))}
              {members.length === 0 && adding?.kind !== group.kind && (
                <p className="tiny muted" style={{ margin: '0 8px' }}>
                  {query ? 'None match.' : 'None yet.'}
                </p>
              )}
            </div>
          );
        })}
      </aside>

      <main className="main" aria-label={chosen ? chosen.name : 'Library'}>
        <Problems studio={studio} />
        {chosen ? (
          <StarWork key={chosen.id} entity={chosen} studio={studio} />
        ) : (
          <div className="col" style={{ gap: 8, maxWidth: 560 }}>
            <h1 className="h1">Your cast, places and things</h1>
            <p className="muted" style={{ margin: 0 }}>
              Everyone and everything in your film lives here. Add your stars with the + buttons and
              give them a look, a voice and screen tests before you write a single scene, or add
              them from the script as you go.
            </p>
          </div>
        )}
      </main>

      {chosen && <StarDetails entity={chosen} studio={studio} onShowScene={onShowScene} />}
    </div>
  );
}

/**
 * One entry of the list: picture or initial, name, and what it still needs.
 * @param props.entity The entity.
 * @param props.studio State.
 * @param props.on Whether it is the one being worked on.
 * @param props.onChoose Works on it.
 */
function StarRow({
  entity,
  studio,
  on,
  onChoose,
}: {
  entity: Entity;
  studio: Studio;
  on: boolean;
  onChoose(): void;
}) {
  const look = lookOf(entity);
  const voice = studio.state.castVoices[entity.id];
  const words = [
    !look && 'no picture',
    entity.kind === 'character' && voice?.chosen !== true && 'no voice chosen',
  ];
  const status = words.filter(Boolean).join(' · ') || 'ready';
  return (
    <button
      type="button"
      className={`entity-row star-row${on ? ' on' : ''}`}
      aria-current={on || undefined}
      onClick={onChoose}
    >
      {look ? (
        <img className="cast-avatar" src={mediaUrl(look)} alt="" />
      ) : (
        <span className={`monogram ${entity.kind}`} aria-hidden="true">
          {entity.name.charAt(0).toUpperCase()}
        </span>
      )}
      <span className="grow" style={{ textAlign: 'left' }}>
        <span className="bold" style={{ display: 'block' }}>
          {entity.name}
        </span>
        <span className={`tiny ${status === 'ready' ? 'muted' : 'amber-ink'}`}>{status}</span>
      </span>
    </button>
  );
}

/**
 * The work on one entity: its look (larger than in the scene panel), its voice, and its screen tests.
 * @param props.entity The entity.
 * @param props.studio State and actions.
 */
function StarWork({ entity, studio }: { entity: Entity; studio: Studio }) {
  return (
    <div className="col star-work" style={{ gap: 24 }}>
      <StarHeader entity={entity} studio={studio} />
      <section className="col star-part cast-body" style={{ gap: 8 }} aria-label="Look">
        <h2 className="h2">Look</h2>
        <LookSection entity={entity} studio={studio} />
      </section>
      <Versions entity={entity} studio={studio} />
      {entity.kind === 'character' && (
        <section className="col star-part cast-body" style={{ gap: 8 }} aria-label="Voice">
          <h2 className="h2">Voice</h2>
          <VoiceSection character={entity} studio={studio} titled={false} />
        </section>
      )}
      <ScreenTests entity={entity} studio={studio} />
    </div>
  );
}

/**
 * The right-hand column: whether the entity is ready for the film, and the scenes it appears in.
 * @param props.entity The entity.
 * @param props.studio State.
 * @param props.onShowScene Shows a scene in the script.
 */
function StarDetails({
  entity,
  studio,
  onShowScene,
}: {
  entity: Entity;
  studio: Studio;
  onShowScene(sceneNumber: number): void;
}) {
  const needs = needsOf(entity, lookOf(entity) !== undefined, studio.state.castVoices[entity.id]);
  const appearances = appearancesOf(entity, studio.state.scenes);
  return (
    <aside className="aside" aria-label="Details">
      <div className="col" style={{ gap: 8 }}>
        <span className="label">Ready for the film?</span>
        {needs.map((need) => (
          <div className="row small" key={need.words} style={{ gap: 8, alignItems: 'flex-start' }}>
            <span aria-hidden="true">{need.done ? '✓' : '○'}</span>
            <span className={need.done ? '' : 'amber-ink'}>{need.words}</span>
          </div>
        ))}
      </div>
      <div className="col" style={{ gap: 6 }}>
        <span className="label">Appears in</span>
        {appearances.length === 0 ? (
          <p className="small muted" style={{ margin: 0 }}>
            No scene yet. Write {entity.name} into a scene and it shows here.
          </p>
        ) : (
          appearances.map((a) => (
            <button
              type="button"
              className="scene"
              key={a.sceneId}
              title="Show this scene in the script"
              onClick={() => onShowScene(a.number)}
            >
              <span className="row">
                <span className="num">{a.number}</span>
                <span className="bold">{a.heading}</span>
              </span>
              <span className="small muted">
                {a.shots === 0
                  ? 'named in the scene'
                  : a.shots === 1
                    ? 'in 1 shot'
                    : `in ${a.shots} shots`}
              </span>
            </button>
          ))
        )}
      </div>
    </aside>
  );
}
