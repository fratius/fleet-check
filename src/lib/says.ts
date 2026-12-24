import { sentences, t } from './i18n';
import { END_REASON, type Assignment, type VanMove } from './types';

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

/**
 * Where a handover happened. A van that moves takes its records along (functions/src/vanmove.ts: their station becomes
 * the new one), so a handover from before a move was at the station the van left then (blind test, 23 Dec 2026: "Given by
 * Morgan, Potsdam" for a van given out in Berlin).
 */
export function stationThen(a: Pick<Assignment, 'start' | 'stationId'>, moves: Pick<VanMove, 'at' | 'fromName'>[], nameOf: (id: string | null | undefined) => string) {
  const left = moves.filter((m) => m.at > a.start).sort((x, y) => x.at - y.at)[0];
  return left ? left.fromName || t('another station') : nameOf(a.stationId);
}

/** The van's last odometer reading before this one: "(you)" when the reader took it, never their own name. */
export function lastReadingText(o: { km: string; when: string; name?: string | null; mine?: boolean }) {
  if (o.mine) return t('Last reading: {km}, {when} (you).', { km: o.km, when: o.when });
  return o.name ? t('Last reading: {km}, {when} ({name}).', { km: o.km, when: o.when, name: o.name }) : t('Last reading: {km}, {when}.', { km: o.km, when: o.when });
}
