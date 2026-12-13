import type { ShotTake } from '@tapestry/service';
import { expect, test } from 'vitest';
import {
  aboutTime,
  costWords,
  lengthWords,
  planWords,
  secondsLeft,
  takeStatus,
} from './take-words';

/**
 * A take with defaults.
 * @param over Fields to set.
 */
const take = (over: Partial<ShotTake>): ShotTake => ({
  jobId: 'job_1',
  shotId: 'sht_1',
  quality: 'final',
  state: 'rendered',
  accepted: false,
  sample: false,
  createdAt: '2026-12-12T10:00:00.000Z',
  ...over,
});

const START = '2026-12-12T10:00:00.000Z';
const at = (seconds: number) => Date.parse(START) + seconds * 1000;

test('times and costs read as plain words', () => {
  expect(aboutTime(20)).toBe('under a minute');
  expect(aboutTime(90)).toBe('about 2 minutes');
  expect(aboutTime(60)).toBe('about 1 minute');
  expect(aboutTime(3600)).toBe('about 1 hour');
  expect(aboutTime(4500)).toBe('about 1 hour 15 min');
  expect(costWords(0)).toBe('costs nothing');
  expect(costWords(1.2)).toBe('costs about $1.20');
});

test('a plan says how long several shots take and what they cost, except in practice mode', () => {
  const estimate = { cost: 0, seconds: 170, notes: '' };
  expect(planWords(4, estimate, true)).toBe('About 11 minutes, costs nothing');
  expect(planWords(4, estimate, false)).toBeUndefined();
  expect(planWords(0, estimate, true)).toBeUndefined();
  expect(planWords(4, undefined, true)).toBeUndefined();
});

test('a take says where it stands and how long it took or still takes', () => {
  expect(takeStatus(take({ state: 'queued', estimateSeconds: 170 }), at(0), true)).toBe(
    'Waiting · then about 3 minutes',
  );
  const running = take({ state: 'running', estimateSeconds: 170, startedAt: START });
  expect(takeStatus(running, at(50), true)).toBe('Making it… about 2 minutes left');
  expect(takeStatus(running, at(160), true)).toBe('Making it… nearly done');
  expect(takeStatus(running, at(50), false)).toBe('Making it…');
  expect(takeStatus(take({ seconds: 190 }), at(0), true)).toBe(
    'Ready to review · made in 3 minutes',
  );
  expect(takeStatus(take({ state: 'failed', error: 'Out of memory' }), at(0), true)).toBe(
    'Something went wrong: Out of memory',
  );
});

test('the time left for a scene adds the waiting takes to what is left of the running one', () => {
  const takes = [
    take({ state: 'running', estimateSeconds: 170, startedAt: START }),
    take({ state: 'queued', estimateSeconds: 170 }),
    take({ state: 'rendered', estimateSeconds: 170 }),
  ];
  expect(secondsLeft(takes, at(70))).toBe(270);
});

test('a film length is said exactly', () => {
  expect(lengthWords(31.4)).toBe('31 seconds');
  expect(lengthWords(200)).toBe('3 min 20 s');
  expect(lengthWords(120)).toBe('2 min');
});
