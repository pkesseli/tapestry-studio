import { useEffect, useState } from 'react';

/** How often a clock that is needed moves on. */
const TICK_MS = 5000;

/**
 * The current time, refreshed every few seconds while `active`, so "3 minutes left" counts down. It stands still when
 * nothing is being made, so an idle panel does not re-render.
 * @param active Whether anything shown depends on the time.
 */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const tick = () => setNow(Date.now());
    // Catch up at once after standing still, then move on every few seconds.
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, TICK_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [active]);
  return now;
}
