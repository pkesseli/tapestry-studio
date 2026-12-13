import type { FilmPlan } from '@tapestry/service';
import { useEffect, useRef, useState } from 'react';
import { mediaUrl } from '../../shared/media-url';
import type { FilmResult } from '../../shared/api';
import { lengthWords } from './write/take-words';
import { plainError } from './write/failure-words';

/** Where putting the film together stands. */
type Stage =
  | { step: 'idle' }
  | { step: 'check'; plan: FilmPlan }
  | { step: 'making'; done: number; total: number }
  | { step: 'ready'; film: FilmResult }
  | { step: 'failed'; reason: string };

/**
 * What is still missing, as sentences, so nobody is surprised by black gaps or silent lines in the film.
 * @param plan The film plan.
 */
export function missingWords(plan: FilmPlan): string[] {
  const shots = plan.scenes.reduce((sum, scene) => sum + scene.shots.length, 0);
  const words: string[] = [];
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  if (plan.missingVideo > 0) {
    words.push(
      `${n(plan.missingVideo, 'shot', 'shots')} of ${shots} not made yet: shown as black for their planned length.`,
    );
  }
  if (plan.missingSpeech > 0)
    words.push(
      `${n(plan.missingSpeech, 'spoken line', 'spoken lines')} not read aloud yet: silent.`,
    );
  if (plan.missingMusic > 0)
    words.push(`${n(plan.missingMusic, 'scene', 'scenes')} with a music note but no music yet.`);
  return words;
}

/**
 * Putting the film together: one button in the top bar. It first says what the film will be made of (and what is
 * still missing), then shows progress, then offers the finished film to watch in the app or find in its folder. The
 * film is always made from what exists, so it can be watched at any stage, as a rough cut early on.
 */
export function FilmButton() {
  const [stage, setStage] = useState<Stage>({ step: 'idle' });
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(
    () =>
      window.tapestry.onFilmProgress((done, total) => setStage({ step: 'making', done, total })),
    [],
  );
  useEffect(() => {
    if (stage.step === 'idle') dialog.current?.close();
    else if (!dialog.current?.open) dialog.current?.showModal();
  }, [stage.step]);

  const check = () =>
    window.tapestry.filmPlan().then(
      (plan) => setStage({ step: 'check', plan }),
      (cause: unknown) => setStage({ step: 'failed', reason: plainError(cause) }),
    );
  const make = () => {
    setStage({ step: 'making', done: 0, total: 1 });
    window.tapestry.makeFilm().then(
      (film) => setStage({ step: 'ready', film }),
      (cause: unknown) => setStage({ step: 'failed', reason: plainError(cause) }),
    );
  };
  const close = () => setStage({ step: 'idle' });

  return (
    <>
      <button type="button" className="btn sm primary film-button" onClick={() => void check()}>
        Make the film
      </button>
      <dialog
        ref={dialog}
        className="film-dialog"
        aria-label="The film"
        onCancel={(event) => {
          if (stage.step === 'making') event.preventDefault();
          else close();
        }}
      >
        {stage.step === 'check' && (
          <div className="col" style={{ gap: 10 }}>
            <h2 className="h2">Put the film together</h2>
            <p className="small" style={{ margin: 0 }}>
              Every shot in script order, with its spoken line and the scene's music, as one video
              file in your project's exports folder.
            </p>
            {missingWords(stage.plan).map((line) => (
              <p className="small look-warning" style={{ margin: 0 }} key={line}>
                {line}
              </p>
            ))}
            <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
              <button type="button" className="btn sm" onClick={close}>
                Cancel
              </button>
              <button type="button" className="btn sm primary" onClick={make} autoFocus>
                {missingWords(stage.plan).length > 0 ? 'Make it anyway' : 'Make the film'}
              </button>
            </div>
          </div>
        )}
        {stage.step === 'making' && (
          <div className="col" style={{ gap: 10 }} role="status">
            <h2 className="h2">Putting the film together…</h2>
            <progress value={stage.done} max={stage.total} />
            <span className="tiny muted">
              Step {stage.done} of {stage.total}
            </span>
          </div>
        )}
        {stage.step === 'ready' && (
          <div className="col" style={{ gap: 10 }}>
            <h2 className="h2">Your film is ready · {lengthWords(stage.film.seconds)}</h2>
            <video className="film-player" src={mediaUrl(stage.film.path)} controls autoPlay />
            <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn sm"
                onClick={() => void window.tapestry.showFilm(stage.film.path)}
              >
                Show in folder
              </button>
              <button type="button" className="btn sm primary" onClick={close}>
                Close
              </button>
            </div>
          </div>
        )}
        {stage.step === 'failed' && (
          <div className="col" style={{ gap: 10 }}>
            <h2 className="h2">The film could not be made</h2>
            <p className="small" style={{ margin: 0 }}>
              {stage.reason}
            </p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn sm" onClick={close}>
                Close
              </button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
