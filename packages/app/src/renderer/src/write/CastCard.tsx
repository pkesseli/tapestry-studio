import { isLiveTake } from '@tapestry/core';
import type { Entity } from '@tapestry/core';
import type { ReactNode } from 'react';
import { mediaUrl } from '../../../shared/media-url';
import { LookSection, lookOf } from './LookSection';
import { VoiceSection } from './VoiceSection';
import { KIND_LABEL } from './format';
import type { Studio } from './useStudio';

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
  /** Shown under the card's head, open or not: the choice of costume or time of day for the scene. */
  children?: ReactNode;
}

/**
 * A character, place or prop of the scene. Closed, it shows its picture (or initial) and whether it has a look yet;
 * open, it is where the look is made: a description, pictures made from it to choose from, and for characters the
 * voice their lines are read in. The chosen picture is sent with every shot the entity is in, which is what keeps a
 * character looking the same from shot to shot.
 */
export function CastCard({ entity, mentions, open, onToggle, studio, children }: CastCardProps) {
  const look = lookOf(entity);
  const making = studio.state.media.some(
    (m) =>
      m.targetId === entity.id &&
      m.capability === 'image' &&
      isLiveTake(m.state) &&
      ['approved', 'queued', 'running'].includes(m.state),
  );
  const lookWords = look ? 'has a look' : making ? 'picture being made' : 'no look yet';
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
      {children}
      {open && (
        <div className="col cast-body" style={{ gap: 8 }}>
          <LookSection entity={entity} studio={studio} />
          {entity.kind === 'character' && <VoiceSection character={entity} studio={studio} />}
        </div>
      )}
    </div>
  );
}
