import type { Entity, Scene } from '@tapestry/core';
import type { MediaTake, ShotTake } from '@tapestry/service';

/** Prefix Electron puts before an error thrown in the main process. */
const IPC_PREFIX = /^Error invoking remote method '[^']+': (?:[A-Za-z]*Error: )?/;

/**
 * The message of an error in words for the person: without Electron's "Error invoking remote method…" prefix, and with
 * the file-system codes Windows gives explained.
 * @param cause What was thrown.
 */
export function plainError(cause: unknown): string {
  const raw = cause instanceof Error ? cause.message : String(cause);
  const message = raw.replace(IPC_PREFIX, '');
  if (/^(EPERM|EBUSY|EACCES)\b/.test(message)) {
    return `A file in the project folder is in use by another program (often OneDrive or a virus scanner), so it could not be saved. Try again in a moment. (${message})`;
  }
  if (/^ENOSPC\b/.test(message)) return `The disk is full. (${message})`;
  return message;
}

/** Things that could not be made, grouped by why. */
export interface FailureGroup {
  /** Why they failed, as the provider said it. */
  reason: string;
  /** What failed, in words: "Maria's picture", "the line in scene 1, shot 2". */
  what: string[];
  jobIds: string[];
}

/**
 * Where a shot is, in words.
 * @param scenes The scenes.
 * @param shotId The shot.
 */
function shotWords(scenes: readonly Scene[], shotId: string): string {
  for (const [i, scene] of scenes.entries()) {
    const at = scene.shots.findIndex((shot) => shot.id === shotId);
    if (at >= 0) return `scene ${i + 1}, shot ${at + 1}`;
  }
  return 'a shot no longer in the script';
}

/**
 * What a failed job was meant to make, in words.
 * @param take The take.
 * @param scenes The scenes.
 * @param entities The cast.
 */
function whatWords(
  take: Pick<MediaTake, 'targetId' | 'capability'>,
  scenes: readonly Scene[],
  entities: readonly Entity[],
): string {
  switch (take.capability) {
    case 'image': {
      const name = entities.find((e) => e.id === take.targetId)?.name ?? 'someone';
      return `${name}'s picture`;
    }
    case 'speech': {
      const speaker = entities.find((e) => e.id === take.targetId);
      if (speaker) return `a sample of ${speaker.name}'s voice`;
      return `the line in ${shotWords(scenes, take.targetId)}`;
    }
    case 'music': {
      const at = scenes.findIndex((s) => s.id === take.targetId);
      return at >= 0 ? `the music of scene ${at + 1}` : 'music';
    }
    default: {
      const star = entities.find((e) => e.id === take.targetId);
      return star ? `a screen test of ${star.name}` : shotWords(scenes, take.targetId);
    }
  }
}

/**
 * The failures to tell the person about, grouped by reason: failed jobs that are still the latest attempt (a later
 * attempt at the same thing replaces the failure) and that the person has not dismissed.
 * @param state Takes, media, scenes and cast.
 * @param dismissed Job ids the person has dismissed (or that had already failed before the app started).
 */
export function failureGroups(
  state: {
    takes: readonly ShotTake[];
    media: readonly MediaTake[];
    scenes: readonly Scene[];
    entities: readonly Entity[];
  },
  dismissed: ReadonlySet<string>,
): FailureGroup[] {
  const all = [
    ...state.takes.map((t) => ({ ...t, targetId: t.shotId, capability: 'video' as const })),
    ...state.media,
  ];
  const latest = new Map<string, (typeof all)[number]>();
  for (const take of all) {
    const key = `${take.capability}:${take.targetId}`;
    const before = latest.get(key);
    if (!before || before.createdAt <= take.createdAt) latest.set(key, take);
  }
  const groups = new Map<string, FailureGroup>();
  for (const take of latest.values()) {
    if (take.state !== 'failed' || dismissed.has(take.jobId)) continue;
    const reason = take.error ?? 'No reason was given.';
    const group = groups.get(reason) ?? { reason, what: [], jobIds: [] };
    group.what.push(whatWords(take, state.scenes, state.entities));
    group.jobIds.push(take.jobId);
    groups.set(reason, group);
  }
  return [...groups.values()];
}
