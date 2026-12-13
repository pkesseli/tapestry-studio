import { shotNeeds } from '@tapestry/core';
import type { Quality, Scene } from '@tapestry/core';
import type { MediaTake } from '@tapestry/service';
import { SoundRow, latestTake } from './SoundRows';
import { aboutTime, planWords, secondsLeft } from './take-words';
import type { ShotView } from './shots-view';
import type { MakingSettings, ShotActions } from './useStudio';
import { useNow } from './useNow';

/** Properties of {@link SceneMaking}. */
interface SceneMakingProps {
  /** The shots of the scene, in order. */
  shots: readonly ShotView[];
  making: MakingSettings;
  actions: ShotActions;
  /** Looks, spoken lines and music of the project. */
  media: readonly MediaTake[];
  /** The scene as saved (its id and music note), once saved. */
  scene: Scene | undefined;
  /** Writes a music note for the scene into the script. */
  onAddMusic(): void;
}

/**
 * Making a whole scene at once: one button starts every shot that has nothing yet (so pressing it again only fills
 * the gaps left by failed or stopped takes), with the time and cost said before, and the time left while it runs. Here
 * too is the switch between the two ways of working: straight to the final, or a draft first.
 */
export function SceneMaking({
  shots,
  making,
  actions,
  media,
  scene,
  onAddMusic,
}: SceneMakingProps) {
  const { useDrafts, setUseDrafts, estimates, showTimes } = making;
  const saved = shots.filter((s): s is ShotView & { id: string } => s.id !== undefined);
  const needing = (quality: Quality) => saved.filter((s) => shotNeeds(s.takes, quality));
  const finals = needing('final');
  const drafts = needing('draft');
  const fromDrafts = finals.filter((s) => s.takes.some((t) => t.quality === 'draft' && t.accepted));
  const busy = shots.flatMap((s) =>
    s.takes.filter((t) => ['approved', 'queued', 'running'].includes(t.state)),
  );
  const now = useNow(busy.length > 0);
  const left = secondsLeft(busy, now);
  const start = (list: readonly { id: string }[], quality: Quality) => {
    actions.make(
      list.map((s) => s.id),
      quality,
      true,
    );
    // The finals of a scene come with its music, made once.
    if (quality === 'final' && scene?.music && !latestTake(media, scene.id, 'music'))
      actions.music(scene.id);
  };
  const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
  const finalLabel =
    finals.length === saved.length
      ? `Make all ${count(finals.length, 'shot')}`
      : `Make the ${count(finals.length, 'missing shot')}`;
  const hint = useDrafts
    ? planWords(drafts.length, estimates.draft, showTimes)
    : planWords(finals.length, estimates.final, showTimes);

  return (
    <div className="col scene-making" style={{ gap: 6 }}>
      <span className="label">This scene</span>
      {busy.length > 0 && (
        <span className="small" role="status">
          {count(busy.length, 'shot')} being made
          {showTimes && left > 0 ? ` · ${aboutTime(left)} left` : ''}
        </span>
      )}
      <div className="row wrap" style={{ gap: 6 }}>
        {useDrafts && drafts.length > 0 && (
          <button type="button" className="btn sm" onClick={() => start(drafts, 'draft')}>
            Draft {count(drafts.length, 'shot')}
          </button>
        )}
        {finals.length > 0 && (
          <button
            type="button"
            className={`btn sm${useDrafts ? '' : ' primary'}`}
            onClick={() => start(finals, 'final')}
          >
            {useDrafts ? `Make ${count(finals.length, 'final')}` : finalLabel}
          </button>
        )}
        {finals.length === 0 && saved.length > 0 && (
          <span className="tiny muted">Every shot is made or being made.</span>
        )}
      </div>
      {(hint || (useDrafts && fromDrafts.length > 0)) && (
        <span className="tiny muted">
          {[
            hint,
            useDrafts &&
              fromDrafts.length > 0 &&
              `${fromDrafts.length} of the finals keep the framing of an accepted draft.`,
          ]
            .filter(Boolean)
            .join('. ')}
        </span>
      )}
      {scene?.music ? (
        <SoundRow
          label={`Music · ${scene.music}`}
          take={latestTake(media, scene.id, 'music')}
          showTimes={showTimes}
          makeLabel="Make the music"
          againLabel="Make other music"
          onMake={() => actions.music(scene.id)}
          onDelete={(jobId) => actions.remove(jobId)}
        />
      ) : (
        <div className="row wrap" style={{ gap: 6 }}>
          <button type="button" className="btn sm" onClick={onAddMusic} disabled={!scene}>
            Add music
          </button>
          <span className="tiny muted">
            Writes a music note into the script; say what it should be.
          </span>
        </div>
      )}
      <label className="row tiny" style={{ gap: 6 }}>
        <input
          type="checkbox"
          checked={useDrafts}
          onChange={(event) => setUseDrafts(event.target.checked)}
        />
        <span>
          Work with drafts first
          <span className="muted">
            {' '}
            · a quick preview of each shot; the final keeps its framing
          </span>
        </span>
      </label>
    </div>
  );
}
