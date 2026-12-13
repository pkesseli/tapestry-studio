import type { Entity } from '@tapestry/core';
import { useState } from 'react';
import { KIND_LABEL } from '../write/format';
import type { Studio } from '../write/useStudio';

/**
 * What would be lost by deleting an entity, in words: "3 pictures, 1 voice sample and 2 screen tests".
 * @param studio State.
 * @param entity The entity.
 */
export function madeWords(studio: Studio, entity: Entity): string {
  const made = studio.state.media.filter((m) => m.targetId === entity.id);
  const count = (capability: string, one: string, many: string) => {
    const n = made.filter((m) => m.capability === capability).length;
    return n === 0 ? [] : [n === 1 ? `1 ${one}` : `${n} ${many}`];
  };
  const parts = [
    ...count('image', 'picture', 'pictures'),
    ...count('speech', 'voice sample', 'voice samples'),
    ...count('video', 'screen test', 'screen tests'),
  ];
  if (parts.length <= 1) return parts[0] ?? 'nothing made yet';
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

/**
 * The top of a star's page: its name and kind, and renaming, merging and deleting it. Renaming keeps the old name as
 * an alias, so the script still finds it; merging takes another of the same kind into this one (for two names of the
 * same person); deleting asks first and says what goes with it.
 * @param props.entity The entity.
 * @param props.studio State and actions.
 */
export function StarHeader({ entity, studio }: { entity: Entity; studio: Studio }) {
  const { actions } = studio;
  const [mode, setMode] = useState<'rename' | 'merge' | null>(null);
  const [name, setName] = useState(entity.name);
  const others = studio.state.entities.filter((e) => e.kind === entity.kind && e.id !== entity.id);
  const [otherId, setOtherId] = useState('');
  const other = others.find((e) => e.id === otherId);
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row wrap" style={{ gap: 10 }}>
        <h1 className="h1">{entity.name}</h1>
        <span className="chip">{KIND_LABEL[entity.kind]}</span>
        {entity.aliases.length > 0 && (
          <span className="small muted">also called {entity.aliases.join(', ')}</span>
        )}
        <span className="grow" />
        <button type="button" className="btn sm ghost" onClick={() => setMode('rename')}>
          Rename
        </button>
        {others.length > 0 && (
          <button type="button" className="btn sm ghost" onClick={() => setMode('merge')}>
            Merge…
          </button>
        )}
        <button
          type="button"
          className="btn sm ghost"
          onClick={() => {
            const question = `Delete ${entity.name} and everything made of ${entity.kind === 'character' ? 'them' : 'it'} (${madeWords(studio, entity)})? The script is not changed.`;
            if (window.confirm(question)) actions.deleteStar(entity.id);
          }}
        >
          Delete…
        </button>
      </div>
      {mode === 'rename' && (
        <form
          className="row wrap"
          style={{ gap: 6 }}
          onSubmit={(event) => {
            event.preventDefault();
            actions.rename(entity.id, name);
            setMode(null);
          }}
        >
          <input
            className="field"
            style={{ maxWidth: 320 }}
            aria-label="New name"
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => event.key === 'Escape' && setMode(null)}
          />
          <button type="submit" className="btn sm primary" disabled={!name.trim()}>
            Rename
          </button>
          <button type="button" className="btn sm ghost" onClick={() => setMode(null)}>
            Cancel
          </button>
          <span className="tiny muted">
            The script keeps working: {entity.name} stays known as another name for them.
          </span>
        </form>
      )}
      {mode === 'merge' && (
        <div className="row wrap" style={{ gap: 6 }}>
          <label className="row" style={{ gap: 6 }}>
            <span className="small">The same as</span>
            <select
              className="field"
              style={{ width: 'auto' }}
              value={otherId}
              onChange={(event) => setOtherId(event.target.value)}
            >
              <option value="">Choose…</option>
              {others.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn sm primary"
            disabled={!other}
            onClick={() => {
              if (!other) return;
              const question = `Merge ${other.name} into ${entity.name}? ${other.name}'s pictures, samples and screen tests move to ${entity.name}, and the script's "${other.name}" will mean ${entity.name}.`;
              if (window.confirm(question)) {
                actions.merge(entity.id, other.id);
                setMode(null);
                setOtherId('');
              }
            }}
          >
            Merge into {entity.name}
          </button>
          <button type="button" className="btn sm ghost" onClick={() => setMode(null)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
