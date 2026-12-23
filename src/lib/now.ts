import { useSyncExternalStore } from 'react';

/**
 * The time, again every half minute, for "12 min ago" on a page that stays open. A Date.now() in the page itself is
 * worked out once: the React Compiler keeps the text as long as nothing it was made from changes, so a driver "stopped
 * 19 min ago" for as long as the fleet manager looked at it (blind test, 23 Dec 2026, round 3).
 */
const EVERY = 30_000;
let clock = Date.now();
function look() {
  const t = Date.now();
  if (Math.abs(t - clock) >= EVERY) clock = t;
  return clock;
}
const pages = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
function subscribe(cb: () => void) {
  pages.add(cb);
  timer ??= setInterval(() => pages.forEach((f) => f()), EVERY);
  return () => {
    pages.delete(cb);
    if (!pages.size && timer) { clearInterval(timer); timer = null; }
  };
}
export const useNow = () => useSyncExternalStore(subscribe, look, look);
