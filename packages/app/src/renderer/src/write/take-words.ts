import type { Estimate } from '@tapestry/core';
import type { ShotTake } from '@tapestry/service';

/**
 * How long something takes, as a person would say it.
 * @param seconds Wall time in seconds.
 */
export function aboutTime(seconds: number): string {
  if (seconds < 60) return 'under a minute';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `about ${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const h = `${hours} hour${hours === 1 ? '' : 's'}`;
  return rest === 0 ? `about ${h}` : `about ${h} ${rest} min`;
}

/**
 * The length of a finished film or clip: "45 seconds", "3 min 20 s".
 * @param seconds Length in seconds.
 */
export function lengthWords(seconds: number): string {
  const total = Math.round(seconds);
  if (total < 60) return `${total} seconds`;
  const rest = total % 60;
  return rest === 0 ? `${total / 60} min` : `${Math.floor(total / 60)} min ${rest} s`;
}

/**
 * What something costs, as a sentence fragment (doc/readme/ux.md: costs are written as sentences).
 * @param cost Cost in US dollars.
 */
export function costWords(cost: number): string {
  return cost <= 0 ? 'costs nothing' : `costs about $${cost.toFixed(2)}`;
}

/**
 * The expected time and cost of making some shots, for a button's explanation: "About 12 minutes, costs nothing".
 * Shots are made one after another on a local machine, so times add up.
 * @param count How many shots.
 * @param estimate What one typical shot takes, if known.
 * @param showTimes False in practice mode, where times mean nothing.
 * @returns The sentence, or undefined when there is nothing useful to say.
 */
export function planWords(
  count: number,
  estimate: Estimate | undefined,
  showTimes: boolean,
): string | undefined {
  if (!showTimes || estimate?.seconds === undefined || count === 0) return undefined;
  const time = aboutTime(estimate.seconds * count);
  return `${time.charAt(0).toUpperCase()}${time.slice(1)}, ${costWords((estimate.cost ?? 0) * count)}`;
}

/**
 * Where a take stands, in the words of doc/readme/ux.md, with the time it took or should still take.
 * @param take The take.
 * @param now Current time in milliseconds, for the time left on a take being made.
 * @param showTimes False in practice mode, where times mean nothing.
 */
export function takeStatus(take: ShotTake, now: number, showTimes: boolean): string {
  const estimate = showTimes ? take.estimateSeconds : undefined;
  switch (take.state) {
    case 'draft':
      return 'Needs your approval';
    case 'approved':
    case 'queued':
      return estimate === undefined ? 'Waiting' : `Waiting · then ${aboutTime(estimate)}`;
    case 'running': {
      if (estimate === undefined || !take.startedAt) return 'Making it…';
      const left = estimate - (now - Date.parse(take.startedAt)) / 1000;
      return left > 30 ? `Making it… ${aboutTime(left)} left` : 'Making it… nearly done';
    }
    case 'rendered':
      return showTimes && take.seconds !== undefined
        ? `Ready to review · made in ${aboutTime(take.seconds).replace('about ', '')}`
        : 'Ready to review';
    case 'accepted':
    case 'enhanced':
      return 'Accepted';
    case 'redone':
      return 'Replaced by another take';
    case 'cancelled':
      return 'Stopped';
    case 'failed':
      return take.error ? `Something went wrong: ${take.error}` : 'Something went wrong';
  }
}

/**
 * Seconds of work still ahead for some takes: the full estimate of each waiting take plus what is left of each take
 * being made. Takes are made one after another, so this is when the last one should be ready.
 * @param takes Takes of any state; only waiting and running ones count.
 * @param now Current time in milliseconds.
 */
export function secondsLeft(takes: readonly ShotTake[], now: number): number {
  return takes.reduce((sum, take) => {
    const estimate = take.estimateSeconds ?? 0;
    if (take.state === 'approved' || take.state === 'queued') return sum + estimate;
    if (take.state !== 'running') return sum;
    const spent = take.startedAt ? (now - Date.parse(take.startedAt)) / 1000 : 0;
    return sum + Math.max(0, estimate - spent);
  }, 0);
}
