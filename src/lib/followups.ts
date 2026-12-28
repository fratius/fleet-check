// Everything under "Follow up" in Review (product owner, 28 Dec 2026): what happened, to which van, and when. An item is
// open until an owner or the station's fleet manager marks it Done (reviewDone). Its id names the van, the kind and the
// occurrence, so the same thing happening again is a new item. Marking one done changes nothing else.
import { vanWarnings } from './stats';
import { vanName } from './vans';
import { missingHandovers } from './videos';
import type { Assignment, FollowAbout, FollowKind, Purchase, ReviewDone, RoutineDone, Station, Tour, Vehicle, Video, Walkaround } from './types';

const DAY = 86_400_000;
/** A follow-up stays until Done, for at most this many days. */
export const KEPT_DAYS = 30;
/** ...from the day that came in. Older ones go as before: a warning light after 3 days, the others after 7. */
export const KEPT_FROM = Date.parse('2026-12-28T00:00:00+01:00');

/** Still listed? `days`: how long it was listed before; one that was undone gets the longer time too. */
export function stillListed(at: number, days: number, now: number, undone = false) {
  const age = now - at;
  return age < days * DAY || ((undone || at >= KEPT_FROM) && age < KEPT_DAYS * DAY);
}

export interface FollowUp {
  /** The record that marks it done: orgs/{org}/reviewDone/{id}. */
  id: string; vehicleId: string; stationId: string | null; kind: FollowKind;
  /** When it happened. */
  at: number;
  /** The record's own name for the van, for when the van isn't listed. */
  vehicleName: string; plate: string | null;
  about: FollowAbout;
}

export interface FollowSources {
  assignments: Assignment[]; videos: Video[]; walks: Walkaround[]; stations: Station[]; tours: Tour[]; vehicles: Vehicle[];
  routineDone: RoutineDone[]; purchases: Purchase[]; marks: ReviewDone[];
}

/**
 * The open follow-ups: handovers without their photos or video, warning lights on a van's latest dashboard photo,
 * problems drivers reported, refuels, washes and parts with something to check, and km typed lower than the van's.
 * The lists come already narrowed to the stations the person runs. In that order, newest first within each.
 */
export function followUps(x: FollowSources, now = Date.now()): FollowUp[] {
  const done = new Set(x.marks.filter((m) => m.done).map((m) => m.id));
  const undone = new Set(x.marks.filter((m) => !m.done).map((m) => m.id));
  const out: FollowUp[] = [];
  /** `shown`: from when its time runs, and how many days it was listed before; null while it can't run out. */
  const add = (f: FollowUp, shown: { at: number; days: number } | null) => {
    if (done.has(f.id)) return;
    if (shown && !stillListed(shown.at, shown.days, now, undone.has(f.id))) return;
    out.push(f);
  };

  for (const m of missingHandovers(x.assignments, x.videos, x.walks, x.stations, now - KEPT_DAYS * DAY)) {
    const a = m.a;
    add({ id: `${a.vehicleId}~missing~${a.id}~${m.what}`, vehicleId: a.vehicleId, stationId: a.stationId, kind: 'missing', at: m.at,
      vehicleName: a.vehicleName, plate: a.plate, about: { what: m.what, driver: a.driverId, name: a.driverName, since: a.start } },
    // While they still have the van it stays; afterwards the time runs from when they gave it back.
    a.end == null ? null : { at: a.end, days: 7 });
  }
  for (const t of vanWarnings(x.tours, now, KEPT_DAYS)) {
    const at = t.end?.at || t.startAt;
    add({ id: `${t.vehicleId}~warn~${t.id}~${at}`, vehicleId: t.vehicleId, stationId: t.stationId, kind: 'warn', at, vehicleName: t.vehicleName, plate: t.plate,
      about: { lights: t.warnings, driver: t.end?.by || t.driverId, name: t.end?.byName || t.driverName } }, { at, days: 3 });
  }
  for (const d of [...x.routineDone].sort((a, b) => b.at - a.at)) {
    if (d.ok) continue;
    add({ id: `${d.vehicleId}~problem~${d.id}`, vehicleId: d.vehicleId, stationId: d.stationId, kind: 'problem', at: d.at, vehicleName: d.vehicleName, plate: d.plate,
      about: { routine: d.name, key: d.key, note: d.note, driver: d.by, name: d.byName } }, { at: d.at, days: 7 });
  }
  for (const p of [...x.purchases].sort((a, b) => b.createdAt - a.createdAt)) {
    if (p.status !== 'done' || !p.flags?.length) continue;
    add({ id: `${p.vehicleId}~buy~${p.id}`, vehicleId: p.vehicleId, stationId: p.stationId, kind: 'buy', at: p.createdAt, vehicleName: p.vehicleName, plate: p.plate,
      about: { buyKind: p.kind, flags: p.flags, litres: p.litres, driver: p.by, name: p.byName } }, { at: p.createdAt, days: 7 });
  }
  for (const v of [...x.vehicles].sort((a, b) => (b.kmLower?.at || 0) - (a.kmLower?.at || 0))) {
    const k = v.kmLower;
    if (!k || v.retired) continue;
    add({ id: `${v.id}~km~${k.at}`, vehicleId: v.id, stationId: v.stationId ?? null, kind: 'km', at: k.at, vehicleName: vanName(v), plate: v.plate,
      about: { typed: k.typed, kept: k.kept, driver: k.by } }, { at: k.at, days: 7 });
  }
  return out;
}
