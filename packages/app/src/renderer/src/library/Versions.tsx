import { versionsOf } from '@tapestry/core';
import type { Entity, Variant } from '@tapestry/core';
import { useState } from 'react';
import { PictureGrid, lookOf } from '../write/LookSection';
import type { Studio } from '../write/useStudio';

/** The words for each kind that has versions. */
const WORDS = {
  character: {
    title: 'Costumes',
    one: 'costume',
    name: 'Evening dress',
    detail: 'A long dark green velvet dress, hair pinned up',
    hint: 'Choose in a scene who wears what. Without a choice they wear their usual clothes.',
  },
  location: {
    title: 'Times of day',
    one: 'time of day',
    name: 'Night',
    detail: 'Wet ground, orange street lamps, dark sky',
    hint: 'A scene whose heading ends in the same word (INT. KITCHEN - NIGHT) uses it by itself.',
  },
} as const;

/**
 * A character's costumes or a place's times of day, each with its own pictures drawn from the main one. Nothing is
 * shown for other things.
 * @param props.entity The entity.
 * @param props.studio State and actions.
 */
export function Versions({ entity, studio }: { entity: Entity; studio: Studio }) {
  const [adding, setAdding] = useState<{ name: string; text: string } | null>(null);
  if (entity.kind !== 'character' && entity.kind !== 'location') return null;
  const words = WORDS[entity.kind];

  /** Adds what the form holds. */
  const add = () => {
    if (!adding?.name.trim()) return;
    studio.actions.addVersion(entity.id, adding.name.trim(), adding.text);
    setAdding(null);
  };

  return (
    <section className="col star-part cast-body" style={{ gap: 12 }} aria-label={words.title}>
      <div className="row">
        <h2 className="h2 grow">{words.title}</h2>
        <button type="button" className="btn sm" onClick={() => setAdding({ name: '', text: '' })}>
          Add a {words.one}
        </button>
      </div>
      <span className="tiny muted">{words.hint}</span>
      {adding && (
        <form
          className="col"
          style={{ gap: 6 }}
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <input
            className="field"
            autoFocus
            aria-label={`Name of the ${words.one}`}
            placeholder={`Name, for example: ${words.name}`}
            value={adding.name}
            onChange={(event) => setAdding({ ...adding, name: event.target.value })}
          />
          <textarea
            rows={2}
            aria-label="What is different"
            placeholder={`What is different, for example: ${words.detail}`}
            value={adding.text}
            onChange={(event) => setAdding({ ...adding, text: event.target.value })}
          />
          <div className="row" style={{ gap: 6 }}>
            <button type="submit" className="btn sm primary" disabled={!adding.name.trim()}>
              Add
            </button>
            <button type="button" className="btn sm ghost" onClick={() => setAdding(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {versionsOf(entity).map((version) => (
        <VersionCard key={version.name} entity={entity} version={version} studio={studio} />
      ))}
    </section>
  );
}

/**
 * One costume or time of day: what is different about it, and its pictures.
 * @param props.entity Whose it is.
 * @param props.version The version.
 * @param props.studio State and actions.
 */
function VersionCard({
  entity,
  version,
  studio,
}: {
  entity: Entity;
  version: Variant;
  studio: Studio;
}) {
  const { actions } = studio;
  const look = lookOf(entity);
  return (
    <div className="col version" style={{ gap: 8 }} role="group" aria-label={version.name}>
      <div className="row">
        <span className="bold grow">{version.name}</span>
        <button
          type="button"
          className="btn sm ghost"
          aria-label={`Delete ${version.name}`}
          onClick={() => {
            if (window.confirm(`Delete "${version.name}" and its pictures?`))
              actions.deleteVersion(entity.id, version.name);
          }}
        >
          Delete
        </button>
      </div>
      <textarea
        key={version.description}
        rows={2}
        aria-label={`What is different: ${version.name}`}
        placeholder="What is different about it"
        defaultValue={version.description}
        onBlur={(event) => {
          if (event.target.value.trim() !== version.description)
            actions.describeVersion(entity.id, version.name, event.target.value);
        }}
      />
      <div className="row wrap" style={{ gap: 6 }}>
        <button
          type="button"
          className="btn sm"
          disabled={!look}
          title={
            look
              ? `Drawn from the main picture of ${entity.name}`
              : `Choose a picture of ${entity.name} first: this one is drawn from it`
          }
          onClick={() => actions.versionPicture(entity.id, version.name)}
        >
          Make a picture
        </button>
        <button
          type="button"
          className="btn sm ghost"
          onClick={() => actions.importFile(entity.id, 'picture', undefined, version.name)}
        >
          Bring in a photo…
        </button>
      </div>
      <PictureGrid entity={entity} studio={studio} version={version} />
    </div>
  );
}
