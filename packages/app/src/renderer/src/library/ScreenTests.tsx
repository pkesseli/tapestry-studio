import type { Entity } from '@tapestry/core';
import type { MediaTake } from '@tapestry/service';
import { useState } from 'react';
import { mediaUrl } from '../../../shared/media-url';
import { DeleteX } from '../DeleteX';
import { lookOf } from '../write/LookSection';
import { takeStatus } from '../write/take-words';
import type { Studio } from '../write/useStudio';
import { useNow } from '../write/useNow';
import { USUAL_SCREEN_TEST } from './usage';

/**
 * Screen tests: a few seconds of a character, place or prop on film, drawn from its chosen picture like a shot is, so
 * a look can be tried out before any scene is made. What happens can be written; the person keeps the ones they like
 * as a reel and deletes the rest.
 * @param props.entity The character, place or prop.
 * @param props.studio State and actions.
 */
export function ScreenTests({ entity, studio }: { entity: Entity; studio: Studio }) {
  const { state, actions, making } = studio;
  const [what, setWhat] = useState('');
  const look = lookOf(entity);
  const tests = state.media.filter((m) => m.targetId === entity.id && m.capability === 'video');
  const live = tests.filter((m) => m.state !== 'failed' && m.state !== 'cancelled');
  const failed = tests.at(-1)?.state === 'failed' ? tests.at(-1) : undefined;
  const now = useNow(live.some((m) => ['approved', 'queued', 'running'].includes(m.state)));
  const voice = state.castVoices[entity.id]?.sample?.path;
  const kept = live.filter((m) => m.accepted && m.path);
  return (
    <section className="col star-part" style={{ gap: 8 }} aria-label="Screen tests">
      <h2 className="h2">Screen tests</h2>
      <p className="small muted" style={{ margin: 0 }}>
        A few seconds of {entity.name} on film, made from the chosen picture the way shots are, so
        you can see how {entity.kind === 'character' ? 'they' : 'it'} will come out before making a
        scene. They are quick drafts: make several and keep the ones you like.
      </p>
      <label className="col" style={{ gap: 4 }}>
        <span className="tiny muted">What happens (optional)</span>
        <textarea
          className="field"
          rows={2}
          value={what}
          placeholder={USUAL_SCREEN_TEST[entity.kind]}
          onChange={(event) => setWhat(event.target.value)}
        />
      </label>
      <div className="row wrap" style={{ gap: 8 }}>
        <button
          type="button"
          className="btn primary"
          disabled={!look}
          onClick={() => actions.screenTest(entity.id, what)}
        >
          {live.length === 0 ? 'Make a screen test' : 'Make another screen test'}
        </button>
        {!look && (
          <span className="small muted">
            Choose a picture of {entity.name} first: screen tests are made from it.
          </span>
        )}
      </div>
      {kept.length > 0 && <Reel name={entity.name} tests={kept} />}
      {failed && (
        <div className="notice col" role="alert" style={{ gap: 6 }}>
          <span className="small">The last screen test could not be made: {failed.error}</span>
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
      {live.length > 0 && (
        <div className="reel">
          {live.map((test) => (
            <ScreenTest
              key={test.jobId}
              test={test}
              status={takeStatus(
                { ...test, shotId: test.targetId, quality: 'draft' },
                now,
                making.showTimes,
              )}
              {...(voice !== undefined && { voice })}
              onKeep={() => actions.keep(test.jobId, !test.accepted)}
              onDelete={() =>
                actions.remove(
                  test.jobId,
                  test.accepted ? 'Delete this screen test from the reel?' : undefined,
                )
              }
            />
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * One screen test: the video once it exists (with the character's own voice to play along, when they have one), else
 * where it stands; "Keep" puts it in the reel; the red × deletes it or stops it.
 * @param props.test The screen test's take.
 * @param props.status Where it stands, while it has no video yet.
 * @param props.voice The character's chosen voice sample, if any.
 * @param props.onKeep Keeps it in the reel, or takes it out.
 * @param props.onDelete Deletes it (stops it first while it is being made).
 */
function ScreenTest({
  test,
  status,
  voice,
  onKeep,
  onDelete,
}: {
  test: MediaTake;
  status: string;
  voice?: string;
  onKeep(): void;
  onDelete(): void;
}) {
  const [withVoice, setWithVoice] = useState(false);
  if (!test.path) {
    return (
      <div className="screen-test pending has-x">
        <span className="small">{status}</span>
        <DeleteX label="Stop making this screen test" onDelete={onDelete} />
      </div>
    );
  }
  return (
    <div
      className="screen-test col has-x"
      data-kept={test.accepted || undefined}
      style={{ gap: 4 }}
    >
      <video
        controls
        loop
        src={mediaUrl(test.path)}
        preload="metadata"
        aria-label="Screen test"
        onPlay={(event) => {
          const audio = event.currentTarget.parentElement?.querySelector('audio');
          if (withVoice && audio) {
            audio.currentTime = 0;
            void audio.play();
          }
        }}
        onPause={(event) => event.currentTarget.parentElement?.querySelector('audio')?.pause()}
      />
      {voice && (
        <label className="check tiny" style={{ minHeight: 0 }}>
          <input
            type="checkbox"
            checked={withVoice}
            onChange={(event) => setWithVoice(event.target.checked)}
          />
          Play their voice with it
          <audio src={mediaUrl(voice)} preload="none" hidden />
        </label>
      )}
      <button
        type="button"
        className={`btn sm${test.accepted ? ' primary' : ''}`}
        aria-pressed={test.accepted}
        title={
          test.accepted
            ? 'In the reel, kept exactly as it is. Click to take it out of the reel.'
            : 'Keep it in the reel'
        }
        onClick={onKeep}
      >
        {test.accepted ? '✓ In the reel' : 'Keep in the reel'}
      </button>
      <DeleteX label="Delete this screen test" onDelete={onDelete} />
    </div>
  );
}

/**
 * The reel: the kept screen tests played one after another, the way a casting reel is watched.
 * @param props.name Whose reel it is.
 * @param props.tests The kept screen tests, oldest first (each has a file).
 */
function Reel({ name, tests }: { name: string; tests: readonly MediaTake[] }) {
  const [at, setAt] = useState<number | null>(null);
  const current = at === null ? undefined : tests[at];
  return (
    <div className="col reel-player" style={{ gap: 6 }} aria-label={`${name}'s reel`}>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn sm" onClick={() => setAt(at === null ? 0 : null)}>
          {at === null ? `▶ Play the reel (${tests.length})` : 'Close the reel'}
        </button>
        {current && (
          <span className="tiny muted">
            {(at ?? 0) + 1} of {tests.length}
          </span>
        )}
      </div>
      {current?.path && (
        <video
          key={current.jobId}
          src={mediaUrl(current.path)}
          autoPlay
          controls
          aria-label="Reel"
          onEnded={() => setAt((i) => (i !== null && i + 1 < tests.length ? i + 1 : null))}
        />
      )}
    </div>
  );
}
