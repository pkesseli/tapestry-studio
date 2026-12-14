import { VOICES } from './compose-media';
import { MAX_SCREEN_TEST_TEXT } from './screen-tests';
import type { TakeAction } from './shot-actions';
import { MAX_VOICE_TEXT } from './voice-actions';

/** The longest list of shots one action may name. */
const MAX_SHOTS = 500;

/** The longest name of a character, place or prop. */
const MAX_NAME = 200;

/** The longest description of a character, place or prop. */
const MAX_TEXT = 4000;

/**
 * Checks an action that came from outside (the renderer is sandboxed, but its messages are validated at the boundary).
 * @param value Anything.
 * @returns The action, or undefined when it is not a valid one.
 */
export function parseTakeAction(value: unknown): TakeAction | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  const isId = (id: unknown): id is string => typeof id === 'string' && id.length > 0;
  const ids = (list: unknown): list is string[] =>
    Array.isArray(list) && list.length <= MAX_SHOTS && list.every(isId);
  const isVersion = (name: unknown): name is string => isId(name) && name.length <= MAX_NAME;
  switch (v['kind']) {
    case 'speech':
      if (!ids(v['shotIds']) || (v['again'] !== undefined && typeof v['again'] !== 'boolean'))
        return undefined;
      return { kind: 'speech', shotIds: v['shotIds'], ...(v['again'] === true && { again: true }) };
    case 'music':
      return isId(v['sceneId']) ? { kind: 'music', sceneId: v['sceneId'] } : undefined;
    case 'look':
    case 'angles':
    case 'delete-star':
    case 'voice-sample':
      return isId(v['entityId']) ? { kind: v['kind'], entityId: v['entityId'] } : undefined;
    case 'describe-voice':
      return isId(v['entityId']) &&
        typeof v['text'] === 'string' &&
        v['text'].length <= MAX_VOICE_TEXT
        ? { kind: 'describe-voice', entityId: v['entityId'], text: v['text'] }
        : undefined;
    case 'screen-test':
      return isId(v['entityId']) &&
        typeof v['text'] === 'string' &&
        v['text'].length <= MAX_SCREEN_TEST_TEXT
        ? { kind: 'screen-test', entityId: v['entityId'], text: v['text'] }
        : undefined;
    case 'add-version':
    case 'describe-version':
      return isId(v['entityId']) &&
        isVersion(v['version']) &&
        typeof v['text'] === 'string' &&
        v['text'].length <= MAX_TEXT
        ? { kind: v['kind'], entityId: v['entityId'], version: v['version'], text: v['text'] }
        : undefined;
    case 'delete-version':
    case 'version-picture':
      return isId(v['entityId']) && isVersion(v['version'])
        ? { kind: v['kind'], entityId: v['entityId'], version: v['version'] }
        : undefined;
    case 'rename':
      return isId(v['entityId']) && typeof v['name'] === 'string' && v['name'].length <= MAX_NAME
        ? { kind: 'rename', entityId: v['entityId'], name: v['name'] }
        : undefined;
    case 'merge':
      return isId(v['entityId']) && isId(v['otherId'])
        ? { kind: 'merge', entityId: v['entityId'], otherId: v['otherId'] }
        : undefined;
    case 'keep':
      return isId(v['jobId']) && typeof v['keep'] === 'boolean'
        ? { kind: 'keep', jobId: v['jobId'], keep: v['keep'] }
        : undefined;
    case 'voice':
      return isId(v['entityId']) && VOICES.some((voice) => voice.id === v['voiceId'])
        ? { kind: 'voice', entityId: v['entityId'], voiceId: v['voiceId'] as string }
        : undefined;
    case 'describe':
      return isId(v['entityId']) && typeof v['text'] === 'string' && v['text'].length <= MAX_TEXT
        ? { kind: 'describe', entityId: v['entityId'], text: v['text'] }
        : undefined;
  }
  if (v['kind'] === 'make') {
    const { shotIds, quality, onlyMissing } = v;
    if (!Array.isArray(shotIds) || shotIds.length > MAX_SHOTS || !shotIds.every(isId))
      return undefined;
    if (quality !== 'draft' && quality !== 'final') return undefined;
    if (onlyMissing !== undefined && typeof onlyMissing !== 'boolean') return undefined;
    return { kind: 'make', shotIds, quality, ...(onlyMissing !== undefined && { onlyMissing }) };
  }
  if (!isId(v['jobId'])) return undefined;
  const jobId = v['jobId'];
  switch (v['kind']) {
    case 'accept':
      if (v['replace'] !== undefined && typeof v['replace'] !== 'boolean') return undefined;
      return { kind: 'accept', jobId, ...(v['replace'] === true && { replace: true }) };
    case 'use-look':
    case 'drop-look':
    case 'main-look':
    case 'use-voice':
    case 'drop-voice':
    case 'final':
    case 'another':
    case 'retry':
    case 'stop':
    case 'delete':
      return { kind: v['kind'], jobId };
    default:
      return undefined;
  }
}
