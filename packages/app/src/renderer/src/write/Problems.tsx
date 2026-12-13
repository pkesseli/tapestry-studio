import { useState } from 'react';
import { failureGroups } from './failure-words';
import type { Studio } from './useStudio';

/**
 * What went wrong, above the script: an action that was refused, and anything that failed while being made in the
 * background (a picture, a shot, a line, music), said once with the reason and a way to try again. Failures from before
 * the app started are not repeated here; they stay visible where the thing is.
 */
export function Problems({ studio }: { studio: Studio }) {
  const { state, actions, error, clearError } = studio;
  const [dismissed, setDismissed] = useState(
    () =>
      new Set(
        [...state.takes, ...state.media].filter((t) => t.state === 'failed').map((t) => t.jobId),
      ),
  );
  const groups = failureGroups(state, dismissed);
  const dismiss = (jobIds: readonly string[]) =>
    setDismissed((current) => new Set([...current, ...jobIds]));
  if (!error && groups.length === 0) return null;
  return (
    <div className="col" style={{ gap: 8 }}>
      {error && (
        <div className="notice row" role="alert" style={{ gap: 8 }}>
          <span className="grow">{error}</span>
          <button type="button" className="btn sm" onClick={clearError}>
            Dismiss
          </button>
        </div>
      )}
      {groups.map((group) => (
        <div key={group.reason} className="notice col" role="alert" style={{ gap: 6 }}>
          <span>Could not be made: {group.what.join(', ')}.</span>
          <span className="small" style={{ fontWeight: 400 }}>
            {group.reason}
          </span>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                for (const jobId of group.jobIds) actions.retry(jobId);
              }}
            >
              {group.jobIds.length === 1 ? 'Try again' : `Try all ${group.jobIds.length} again`}
            </button>
            <button type="button" className="btn sm" onClick={() => dismiss(group.jobIds)}>
              Dismiss
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
