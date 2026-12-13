import { isLiveTake } from '@tapestry/core';
import type { Entity } from '@tapestry/core';
import type { MediaTake } from '@tapestry/service';
import { mediaUrl } from '../../../shared/media-url';
import { DeleteX } from '../DeleteX';
import { takeStatus } from './take-words';
import type { Studio } from './useStudio';
import { useNow } from './useNow';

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
 * Where a character, place or prop gets its look: a description, pictures made from it, and choosing the one it is
 * drawn from in every shot (click a picture to use it, click again to stop). Shown in the scene panel's cast cards and,
 * larger, in the Library.
 * @param props.entity The entity.
 * @param props.studio State and actions.
 */
export function LookSection({ entity, studio }: { entity: Entity; studio: Studio }) {
  const { state, actions, making } = studio;
  const look = lookOf(entity);
  const pictures = state.media.filter(
    (m) => m.targetId === entity.id && m.capability === 'image' && isLiveTake(m.state),
  );
  const attempts = state.media.filter((m) => m.targetId === entity.id && m.capability === 'image');
  const failed = attempts.at(-1)?.state === 'failed' ? attempts.at(-1) : undefined;
  const now = useNow(pictures.some((p) => ['approved', 'queued', 'running'].includes(p.state)));
  const description = entity.kind === 'character' ? entity.appearance : entity.description;
  return (
    <>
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
          Click a picture to use it in every shot {entity.name} is in.
        </span>
      </div>
      {failed && (
        <div className="notice col" role="alert" style={{ gap: 6 }}>
          <span className="small">
            The last picture could not be made: {failed.error ?? 'no reason was given.'}
          </span>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn sm" onClick={() => actions.retry(failed.jobId)}>
              Try again
            </button>
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => actions.remove(failed.jobId)}
            >
              Delete
            </button>
          </div>
        </div>
      )}
      {pictures.length > 0 && (
        <div className="look-grid">
          {pictures.map((picture) => (
            <LookChoice
              key={picture.jobId}
              picture={picture}
              inUse={picture.path !== undefined && picture.path === look}
              showTimes={making.showTimes}
              now={now}
              name={entity.name}
              onToggle={() =>
                picture.path !== undefined && picture.path === look
                  ? actions.dropLook(picture.jobId)
                  : actions.useLook(picture.jobId)
              }
              onDelete={() =>
                actions.remove(
                  picture.jobId,
                  picture.path !== undefined && picture.path === look
                    ? `Delete the picture ${entity.name} is drawn from? Shots made from now on will not use it.`
                    : undefined,
                )
              }
            />
          ))}
        </div>
      )}
    </>
  );
}

/**
 * One picture to choose from. Clicking it switches it on as the look (any other look goes off) or off again; the
 * hover text says which. The red × deletes it, or stops it while it is being made.
 * @param props.picture The picture take.
 * @param props.name Whose picture it is.
 * @param props.inUse Whether it is the entity's look.
 * @param props.showTimes Whether to say how long it takes.
 * @param props.now Current time, for the time left.
 * @param props.onToggle Makes it the look, or stops using it.
 * @param props.onDelete Deletes it (stops it first while it is being made).
 */
function LookChoice({
  picture,
  name,
  inUse,
  showTimes,
  now,
  onToggle,
  onDelete,
}: {
  picture: MediaTake;
  name: string;
  inUse: boolean;
  showTimes: boolean;
  now: number;
  onToggle(): void;
  onDelete(): void;
}) {
  if (!picture.path) {
    return (
      <div className="look-choice pending has-x">
        <span className="tiny">
          {takeStatus({ ...picture, shotId: picture.targetId, quality: 'final' }, now, showTimes)}
        </span>
        <DeleteX label="Stop making this picture" onDelete={onDelete} />
      </div>
    );
  }
  const action = inUse
    ? `In use: ${name} is drawn from this picture in every shot. Click to stop using it.`
    : `Click to use this picture for ${name} in every shot.`;
  return (
    <div className="look-choice has-x" data-in-use={inUse || undefined}>
      <button
        type="button"
        className="look-pick"
        aria-pressed={inUse}
        aria-label={inUse ? `Stop using this picture for ${name}` : `Use this picture for ${name}`}
        title={action}
        onClick={onToggle}
      >
        <img src={mediaUrl(picture.path)} alt="" />
      </button>
      <span className="tiny muted">{inUse ? '✓ In use' : ' '}</span>
      <DeleteX label="Delete this picture" onDelete={onDelete} />
    </div>
  );
}
