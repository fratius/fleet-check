import { sentences, t } from './i18n';
import { END_REASON, type Assignment } from './types';

/**
 * Lines that say what happened, as plain functions (tests/formats.test.mjs checks them in English). Blind test, 26 Nov
 * 2026, cause 5.4 and 5.5: each sentence starts with a capital, and the person a line is about reads "you".
 */

/**
 * Who started and ended a time with a van, and where: "Given by Jana Becker. Made free by Jana Becker. Berlin".
 * `endedName`: who ended it, when the reader may see that name; `station`: the station's name, when it says something.
 */
export function handoverText(
  a: Pick<Assignment, 'driverId' | 'startedBy' | 'startedByName' | 'pickupRequested' | 'end' | 'endReason'>,
  o: { endedName?: string | null; station?: string | null },
) {
  const reason = a.end != null && a.endReason ? t(END_REASON[a.endReason] || a.endReason) : '';
  return sentences([
    a.startedBy === a.driverId && !a.pickupRequested ? t('Picked up by the driver') : t('Given by {name}', { name: a.startedByName }),
    reason && o.endedName ? t('{reason} by {name}', { reason, name: o.endedName }) : reason,
    o.station,
  ]);
}

/** The van's last odometer reading before this one: "(you)" when the reader took it, never their own name. */
export function lastReadingText(o: { km: string; when: string; name?: string | null; mine?: boolean }) {
  if (o.mine) return t('Last reading: {km}, {when} (you).', { km: o.km, when: o.when });
  return o.name ? t('Last reading: {km}, {when} ({name}).', { km: o.km, when: o.when, name: o.name }) : t('Last reading: {km}, {when}.', { km: o.km, when: o.when });
}
