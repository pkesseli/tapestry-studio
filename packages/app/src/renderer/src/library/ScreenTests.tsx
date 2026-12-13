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
              onDelete={() => actions.remove(test.jobId)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * One screen test: the video once it exists (with the character's own voice to play along, when they have one), else
 * where it stands; the red × deletes it or stops it.
 * @param props.test The screen test's take.
 * @param props.status Where it stands, while it has no video yet.
 * @param props.voice The character's chosen voice sample, if any.
 * @param props.onDelete Deletes it (stops it first while it is being made).
 */
function ScreenTest({
  test,
  status,
  voice,
  onDelete,
}: {
  test: MediaTake;
  status: string;
  voice?: string;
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
    <div className="screen-test col has-x" style={{ gap: 4 }}>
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
      <DeleteX label="Delete this screen test" onDelete={onDelete} />
    </div>
  );
}
