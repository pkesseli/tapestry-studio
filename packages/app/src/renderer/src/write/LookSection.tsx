import { isLiveTake } from '@tapestry/core';
import type { Entity, Variant } from '@tapestry/core';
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
 * Where a character, place or prop gets its look: a description, pictures made from it (or brought in), and choosing
 * the ones it is drawn from in every shot (click a picture to use it, click again to stop). The first one in use is
 * the main picture; "Make angles" draws more views from it. Shown in the scene panel's cast cards and, larger, in the
 * Library.
 * @param props.entity The entity.
 * @param props.studio State and actions.
 */
export function LookSection({ entity, studio }: { entity: Entity; studio: Studio }) {
  const { state, actions } = studio;
  const look = lookOf(entity);
  const pictured = state.media.some(
    (m) =>
      m.targetId === entity.id &&
      m.capability === 'image' &&
      m.variant === undefined &&
      isLiveTake(m.state),
  );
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
          {pictured ? 'Make another picture' : 'Make a picture'}
        </button>
        {look && (
          <button
            type="button"
            className="btn sm"
            title={`More views of ${entity.name}, drawn from the main picture`}
            onClick={() => actions.angles(entity.id)}
          >
            Make angles
          </button>
        )}
        <button
          type="button"
          className="btn sm ghost"
          title="Use a photo or picture of your own"
          onClick={() => actions.importFile(entity.id, 'picture')}
        >
          Bring in a photo…
        </button>
      </div>
      <span className="tiny muted">
        Click pictures to use them in every shot {entity.name} is in; the first is the main one.
      </span>
      <PictureGrid entity={entity} studio={studio} />
    </>
  );
}

/**
 * The pictures of an entity's usual look, or of one of its versions: click one to use it, click again to stop. The
 * last attempt's failure is shown above them.
 * @param props.entity The entity.
 * @param props.studio State and actions.
 * @param props.version The costume or time of day; absent for the usual look.
 */
export function PictureGrid({
  entity,
  studio,
  version,
}: {
  entity: Entity;
  studio: Studio;
  version?: Variant | undefined;
}) {
  const { state, actions, making } = studio;
  const sheet = version ? version.references.map((ref) => ref.path) : entity.canonicalSheet;
  const main = version ? sheet[0] : lookOf(entity);
  const attempts = state.media.filter(
    (m) =>
      m.targetId === entity.id &&
      m.capability === 'image' &&
      m.variant?.toLowerCase() === version?.name.toLowerCase(),
  );
  const pictures = attempts.filter((m) => isLiveTake(m.state));
  const failed = attempts.at(-1)?.state === 'failed' ? attempts.at(-1) : undefined;
  const now = useNow(pictures.some((p) => ['approved', 'queued', 'running'].includes(p.state)));
  return (
    <>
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
          {pictures.map((picture) => {
            const inUse = picture.path !== undefined && sheet.includes(picture.path);
            return (
              <LookChoice
                key={picture.jobId}
                picture={picture}
                inUse={inUse}
                main={picture.path !== undefined && picture.path === main}
                onMain={() => actions.mainLook(picture.jobId)}
                showTimes={making.showTimes}
                now={now}
                name={version ? `${entity.name} (${version.name})` : entity.name}
                onToggle={() =>
                  inUse ? actions.dropLook(picture.jobId) : actions.useLook(picture.jobId)
                }
                onDelete={() =>
                  actions.remove(
                    picture.jobId,
                    inUse
                      ? `Delete a picture ${entity.name} is drawn from? Shots made from now on will not use it.`
                      : undefined,
                  )
                }
              />
            );
          })}
        </div>
      )}
    </>
  );
}

/**
 * One picture to choose from. Clicking it switches it on (it joins the pictures the entity is drawn from) or off
 * again; the hover text says which. One in use can be made the main one. The red × deletes it, or stops it while it is
 * being made.
 * @param props.picture The picture take.
 * @param props.name Whose picture it is.
 * @param props.inUse Whether the entity is drawn from it.
 * @param props.main Whether it is the main picture.
 * @param props.onMain Makes it the main picture.
 * @param props.showTimes Whether to say how long it takes.
 * @param props.now Current time, for the time left.
 * @param props.onToggle Makes it the look, or stops using it.
 * @param props.onDelete Deletes it (stops it first while it is being made).
 */
function LookChoice({
  picture,
  name,
  inUse,
  main,
  onMain,
  showTimes,
  now,
  onToggle,
  onDelete,
}: {
  picture: MediaTake;
  name: string;
  inUse: boolean;
  main: boolean;
  onMain(): void;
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
    : `Click to draw ${name} from this picture too, in every shot.`;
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
      <span className="row tiny muted" style={{ gap: 4 }}>
        {inUse ? (main ? '✓ In use · main' : '✓ In use') : ' '}
        {inUse && !main && (
          <button
            type="button"
            className="link-button"
            title={`Make this the main picture of ${name}: shown as ${name} and sent first with every shot`}
            onClick={onMain}
          >
            make main
          </button>
        )}
      </span>
      <DeleteX label="Delete this picture" onDelete={onDelete} />
    </div>
  );
}
