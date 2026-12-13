import { isLiveTake } from '@tapestry/core';
import type { ShotTake } from '@tapestry/service';
import { mediaUrl } from '../../../shared/media-url';
import { DeleteX } from '../DeleteX';
import { planWords, takeStatus } from './take-words';
import type { MakingSettings, ShotActions } from './useStudio';
import { useNow } from './useNow';

/** Properties of {@link TakesList}. */
interface TakesListProps {
  /** Id of the saved shot, if the script has been saved far enough to have one. */
  shotId: string | undefined;
  /** Every attempt at the shot, oldest first. */
  takes: readonly ShotTake[];
  making: MakingSettings;
  /** The take shown in the player, when the person picked one. */
  viewing: string | undefined;
  /**
   * Shows a take in the player.
   * @param jobId The take.
   */
  onView(jobId: string): void;
  actions: ShotActions;
}

/** States in which a take can still be stopped. */
const STOPPABLE = ['draft', 'approved', 'queued', 'running'];

/**
 * The attempts at one shot and what can be done with each. Two ways of working share it: straight to the final (the
 * default; drafts are out of sight), or a quick draft first, whose framing the final keeps once the draft is accepted.
 * Several takes can be made and compared; any one can be accepted in place of another, which is never deleted.
 */
export function TakesList({ shotId, takes, making, viewing, onView, actions }: TakesListProps) {
  const { useDrafts, estimates, showTimes } = making;
  const shown = takes.filter(
    (t) => t.state !== 'redone' && t.state !== 'cancelled' && (useDrafts || t.quality === 'final'),
  );
  const now = useNow(shown.some((t) => t.state === 'running'));
  const acceptedDraft = takes.find((t) => t.quality === 'draft' && t.accepted);
  const draftFollowed =
    acceptedDraft !== undefined &&
    takes.some((t) => t.sourceJobId === acceptedDraft.jobId && isLiveTake(t.state));
  const keepsDraft = acceptedDraft !== undefined && !draftFollowed;
  const hasFinal = takes.some((t) => t.quality === 'final' && isLiveTake(t.state));
  const acceptedOf = (take: ShotTake) =>
    takes.some((t) => t.jobId !== take.jobId && t.quality === take.quality && t.accepted);
  const make = (quality: 'draft' | 'final') => shotId && actions.make([shotId], quality);
  const finalHint = planWords(1, estimates.final, showTimes);

  return (
    <div className="col takes" style={{ gap: 6 }}>
      <span className="label">Takes</span>
      {shown.length === 0 && (
        <span className="tiny muted">
          {useDrafts
            ? 'Nothing made yet. A draft is a quick preview of framing and movement.'
            : 'Nothing made yet.'}
        </span>
      )}
      {shown.map((take) => (
        <div
          className="take has-x"
          key={take.jobId}
          data-state={take.state}
          data-viewing={viewing === take.jobId || undefined}
        >
          <div className="row" style={{ gap: 6 }}>
            {take.path && (
              <button
                type="button"
                className="take-thumb"
                aria-label="Show this take in the player"
                title="Show this take in the player"
                aria-pressed={viewing === take.jobId}
                onClick={() => onView(take.jobId)}
              >
                <video src={mediaUrl(take.path)} muted preload="metadata" />
              </button>
            )}
            {useDrafts && (
              <span className={`chip ${take.quality === 'final' ? 'teal' : ''}`}>
                {take.quality === 'final' ? 'Final' : 'Draft'}
              </span>
            )}
            <span className="small grow">
              {take.accepted ? '🔒 ' : ''}
              {takeStatus(take, now, showTimes)}
            </span>
          </div>
          {!STOPPABLE.includes(take.state) && (
            <DeleteX
              label={take.accepted ? 'Delete this take (it is in the film)' : 'Delete this take'}
              onDelete={() =>
                actions.remove(
                  take.jobId,
                  take.accepted
                    ? 'Delete this accepted take? It leaves the film and its file is deleted.'
                    : undefined,
                )
              }
            />
          )}
          <div className="row wrap" style={{ gap: 6 }}>
            {take.state === 'rendered' &&
              (acceptedOf(take) ? (
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => actions.accept(take.jobId, true)}
                >
                  Use this one instead
                </button>
              ) : (
                <button type="button" className="btn sm" onClick={() => actions.accept(take.jobId)}>
                  Accept
                </button>
              ))}
            {take.state === 'rendered' && (
              <button type="button" className="btn sm" onClick={() => actions.another(take.jobId)}>
                Try again
              </button>
            )}
            {take.state === 'failed' && (
              <>
                <button type="button" className="btn sm" onClick={() => actions.retry(take.jobId)}>
                  Try again
                </button>
              </>
            )}
            {STOPPABLE.includes(take.state) && (
              <button type="button" className="btn sm" onClick={() => actions.stop(take.jobId)}>
                Stop
              </button>
            )}
          </div>
        </div>
      ))}
      <div className="row wrap" style={{ gap: 6 }}>
        {useDrafts && (
          <button
            type="button"
            className="btn sm"
            disabled={shotId === undefined}
            onClick={() => make('draft')}
          >
            {takes.some((t) => t.quality === 'draft') ? 'Make another draft' : 'Make a draft'}
          </button>
        )}
        <button
          type="button"
          className="btn sm primary"
          disabled={shotId === undefined}
          onClick={() => make('final')}
        >
          {useDrafts ? 'Make the final' : hasFinal ? 'Make another take' : 'Make this shot'}
        </button>
      </div>
      {(keepsDraft || finalHint) && (
        <span className="tiny muted">
          {[keepsDraft && "The final keeps your accepted draft's framing.", finalHint]
            .filter(Boolean)
            .join(' ')}
        </span>
      )}
    </div>
  );
}
