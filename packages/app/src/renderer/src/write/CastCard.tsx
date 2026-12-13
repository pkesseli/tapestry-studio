import { isLiveTake } from '@tapestry/core';
import type { Entity } from '@tapestry/core';
import type { MediaTake } from '@tapestry/service';
import { mediaUrl } from '../../../shared/media-url';
import { KIND_LABEL } from './format';
import { takeStatus } from './take-words';
import type { Studio } from './useStudio';
import { useNow } from './useNow';

/** Properties of {@link CastCard}. */
interface CastCardProps {
  entity: Entity;
  /** How often the scene mentions it. */
  mentions: number;
  /** Whether the details are shown. */
  open: boolean;
  /** Opens or closes the details. */
  onToggle(): void;
  studio: Studio;
}

/**
 * The picture an entity is drawn from in every shot, if it has one.
 * @param entity The entity.
 */
export function lookOf(entity: Entity): string | undefined {
  return entity.canonicalSheet.find((path) =>
    entity.references.some((ref) => ref.path === path && ref.mediaType === 'image'),
  );
}

/**
 * A character, place or prop of the scene. Closed, it shows its picture (or initial) and whether it has a look yet;
 * open, it is where the look is made: a description, pictures made from it to choose from, and for characters the
 * voice their lines are read in. The chosen picture is sent with every shot the entity is in, which is what keeps a
 * character looking the same from shot to shot.
 */
export function CastCard({ entity, mentions, open, onToggle, studio }: CastCardProps) {
  const { state, actions, making } = studio;
  const look = lookOf(entity);
  const pictures = state.media.filter(
    (m) => m.targetId === entity.id && m.capability === 'image' && isLiveTake(m.state),
  );
  const making_ = pictures.some((p) => ['approved', 'queued', 'running'].includes(p.state));
  const now = useNow(making_);
  const description = entity.kind === 'character' ? entity.appearance : entity.description;
  const voice = state.castVoices[entity.id];
  const lookWords = look ? 'has a look' : making_ ? 'picture being made' : 'no look yet';
  return (
    <div className="cast-card" data-open={open || undefined}>
      <button
        type="button"
        className="entity-row cast-head"
        aria-expanded={open}
        onClick={onToggle}
      >
        {look ? (
          <img className="cast-avatar" src={mediaUrl(look)} alt="" />
        ) : (
          <span className={`monogram ${entity.kind}`} aria-hidden="true">
            {entity.name.charAt(0).toUpperCase()}
          </span>
        )}
        <span className="grow" style={{ textAlign: 'left' }}>
          <span className="bold">{entity.name}</span>
          <span className="tiny muted" style={{ display: 'block' }}>
            {KIND_LABEL[entity.kind]} · {lookWords} · mentioned {mentions}×
          </span>
        </span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="col cast-body" style={{ gap: 8 }}>
          <label className="col" style={{ gap: 4 }}>
            <span className="tiny muted">
              {entity.kind === 'character' ? 'How they look' : 'How it looks'}
            </span>
            <textarea
              key={`${entity.id}:${description}`}
              defaultValue={description}
              rows={3}
              placeholder={
                entity.kind === 'character'
                  ? 'Age, build, face, hair, clothes. For example: a ferry captain in her fifties, weathered face, grey braid, navy wool coat.'
                  : 'What makes it recognisable: materials, colours, light.'
              }
              onBlur={(event) => {
                if (event.target.value.trim() !== description.trim())
                  actions.describe(entity.id, event.target.value);
              }}
            />
          </label>
          <div className="row wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className={`btn sm${look ? '' : ' primary'}`}
              onClick={() => actions.look(entity.id)}
            >
              {pictures.length === 0 ? 'Make a picture' : 'Make another picture'}
            </button>
            <span className="tiny muted">
              The chosen picture is sent with every shot {entity.name} is in.
            </span>
          </div>
          {pictures.length > 0 && (
            <div className="look-grid">
              {pictures.map((picture) => (
                <LookChoice
                  key={picture.jobId}
                  picture={picture}
                  inUse={picture.path !== undefined && picture.path === look}
                  showTimes={making.showTimes}
                  now={now}
                  onUse={() => actions.useLook(picture.jobId)}
                />
              ))}
            </div>
          )}
          {entity.kind === 'character' && voice && (
            <label className="col" style={{ gap: 4 }}>
              <span className="tiny muted">
                Voice{!voice.chosen && ' · picked for you until you choose one'}
              </span>
              <select
                value={voice.id}
                onChange={(event) => actions.voice(entity.id, event.target.value)}
              >
                {state.voices.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * One picture to choose from.
 * @param props.picture The picture take.
 * @param props.inUse Whether it is the entity's look.
 * @param props.showTimes Whether to say how long it takes.
 * @param props.now Current time, for the time left.
 * @param props.onUse Makes it the look.
 */
function LookChoice({
  picture,
  inUse,
  showTimes,
  now,
  onUse,
}: {
  picture: MediaTake;
  inUse: boolean;
  showTimes: boolean;
  now: number;
  onUse(): void;
}) {
  if (!picture.path) {
    return (
      <div className="look-choice pending">
        <span className="tiny">
          {takeStatus({ ...picture, shotId: picture.targetId, quality: 'final' }, now, showTimes)}
        </span>
      </div>
    );
  }
  return (
    <div className="look-choice" data-in-use={inUse || undefined}>
      <img src={mediaUrl(picture.path)} alt="" />
      {inUse ? (
        <span className="tiny bold">🔒 In use</span>
      ) : (
        <button type="button" className="btn sm" onClick={onUse}>
          Use this one
        </button>
      )}
    </div>
  );
}
