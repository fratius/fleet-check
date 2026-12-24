import { comma, fmtTime, loc, sentences, t } from './i18n';
import { END_REASON, type Assignment } from './types';

/**
 * Lines that say what happened, as plain functions (tests/formats.test.mjs checks them in English). Blind test, 26 Nov
 * 2026, cause 5.4 and 5.5: each sentence starts with a capital, and the person a line is about reads "you".
 */

const day = (ms: number) => new Date(ms).toLocaleDateString(loc(), { day: 'numeric', month: 'short' });
export const sameDay = (x: number, y: number) => new Date(x).toDateString() === new Date(y).toDateString();

/**
 * When someone had a van, with the date once: "23 Dec, 06:45 – 17:31", "24 Dec, since 07:00". Both dates when it ran
 * over midnight (product owner, 24 Dec 2026: the history is kept short).
 */
export function spanText(a: Pick<Assignment, 'start' | 'end'>): string {
  if (a.end == null) return t('{date}, since {time}', { date: day(a.start), time: fmtTime(a.start) });
  if (sameDay(a.start, a.end)) return t('{date}, {from} – {to}', { date: day(a.start), from: fmtTime(a.start), to: fmtTime(a.end) });
  return t('{from} – {to}', { from: day(a.start) + comma() + fmtTime(a.start), to: day(a.end) + comma() + fmtTime(a.end) });
}

/**
 * The extra line of a history entry, only when it didn't end with the driver's own drop-off: "Made free by Jana
 * Becker", "Taken over by Ben". `endedName`: who ended it, when the reader may see that name.
 */
export function endText(a: Pick<Assignment, 'driverId' | 'end' | 'endReason' | 'endedBy'>, endedName?: string | null): string {
  if (a.end == null || !a.endReason || a.endReason === 'dropped off') return '';
  // The driver's own doing is a normal end, except deleting their account with the van still theirs.
  const own = a.endedBy === a.driverId;
  if (own && a.endReason !== 'account deleted') return '';
  const reason = t(END_REASON[a.endReason] || a.endReason);
  return sentences([endedName && !own ? t('{reason} by {name}', { reason, name: endedName }) : reason]);
}

/** The van's last odometer reading before this one: "(you)" when the reader took it, never their own name. */
export function lastReadingText(o: { km: string; when: string; name?: string | null; mine?: boolean }) {
  if (o.mine) return t('Last reading: {km}, {when} (you).', { km: o.km, when: o.when });
  return o.name ? t('Last reading: {km}, {when} ({name}).', { km: o.km, when: o.when, name: o.name }) : t('Last reading: {km}, {when}.', { km: o.km, when: o.when });
}
