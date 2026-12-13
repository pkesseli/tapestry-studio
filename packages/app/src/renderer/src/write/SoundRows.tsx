import { isLiveTake } from '@tapestry/core';
import type { Capability } from '@tapestry/core';
import type { MediaTake } from '@tapestry/service';
import { mediaUrl } from '../../../shared/media-url';
import { DeleteX } from '../DeleteX';
import { takeStatus } from './take-words';
import { useNow } from './useNow';

/**
 * The newest live take of a target and capability: the one being made, ready or in use.
 * @param media All looks, lines and music.
 * @param targetId The shot or scene.
 * @param capability `speech` or `music`.
 */
export function latestTake(
  media: readonly MediaTake[],
  targetId: string,
  capability: Capability,
): MediaTake | undefined {
  return media
    .filter((m) => m.targetId === targetId && m.capability === capability && isLiveTake(m.state))
    .at(-1);
}

/** Properties of {@link SoundRow}. */
interface SoundRowProps {
  /** What the row is, such as "Spoken line" or "Music". */
  label: string;
  /** The newest reading or piece, if any. */
  take: MediaTake | undefined;
  /** False in practice mode. */
  showTimes: boolean;
  /** Text of the button that makes it (the first time). */
  makeLabel: string;
  /** Text of the button that makes it again. */
  againLabel: string;
  /** Starts making it. */
  onMake(): void;
  /** Disabled with this reason, when it cannot be made. */
  blocked?: string;
  /** Deletes a take (stops it first while it is being made); the one before it, if any, is used again. */
  onDelete(jobId: string): void;
}

/**
 * A sound that belongs to a shot or a scene (a spoken line, the scene's music): a player once it exists, where it
 * stands while it is made, and a button to make it or make it again. The newest one is what goes into the film.
 */
export function SoundRow({
  label,
  take,
  showTimes,
  makeLabel,
  againLabel,
  onMake,
  blocked,
  onDelete,
}: SoundRowProps) {
  const now = useNow(take?.state === 'running');
  const busy = take !== undefined && ['approved', 'queued', 'running'].includes(take.state);
  return (
    <div className="col sound-row has-x" style={{ gap: 4 }}>
      {take && (
        <DeleteX
          label={busy ? `Stop making this (${label})` : `Delete this (${label})`}
          onDelete={() => onDelete(take.jobId)}
        />
      )}
      <span className="tiny muted">{label}</span>
      {take?.path && take.state !== 'failed' && (
        <audio controls src={mediaUrl(take.path)} preload="none" aria-label={label} />
      )}
      <div className="row wrap" style={{ gap: 6 }}>
        {take && !take.path && (
          <span className="small grow">
            {takeStatus({ ...take, shotId: take.targetId, quality: 'final' }, now, showTimes)}
          </span>
        )}
        {blocked ? (
          <span className="tiny muted">{blocked}</span>
        ) : (
          <button type="button" className="btn sm" disabled={busy} onClick={onMake}>
            {take ? againLabel : makeLabel}
          </button>
        )}
      </div>
    </div>
  );
}
