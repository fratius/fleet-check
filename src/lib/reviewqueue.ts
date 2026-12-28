import { useEffect, useState } from 'react';

import { useSession } from './session';
import { CHECK_MONTHS, fleetDue, peopleDue, pressing } from './fleet';
import { followUps } from './followups';
import { apptState, openAppointments } from './service';
import { peopleScope, watchJoinRequests, watchMembers } from './people';
import { tourGaps } from './stats';
import { dueOn } from '@/components/routines';
import { STALE_BUY } from '@/components/buy';
import type { JoinRequest, Member } from './types';

/**
 * Everything on the fleet manager's Review tab, in one place, so the tab's badge and "To do" on the page count the same
 * things (blind test, fix plan 6.2: the badge said 13 while the chips added up to 9).
 *
 * The badge is what needs the manager: to decide (drivers at the pump, damage checks, sign-ups), to follow up (not yet
 * marked done; lib/followups.ts) and due soon (overdue or due within 7 days, `pressing`; what comes later is listed
 * under "Later" and not counted). Tours missing a dashboard photo and what drivers haven't finished are information.
 */
export function useReviewQueue() {
  const s = useSession();
  const orgId = s.org?.id;
  const live = !!orgId && s.mode === 'firebase' && s.staff;
  const scopeKey = (peopleScope(s) || ['*']).join(',');
  // The people (for whose licence and briefing dates still count) and the drivers waiting for approval.
  const [members, setMembers] = useState<Member[] | null>(null);
  const [joins, setJoins] = useState<JoinRequest[]>([]);
  useEffect(() => {
    if (!live) return;
    return watchMembers(orgId!, peopleScope(s), setMembers);
  }, [live, orgId, scopeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!live) return;
    return watchJoinRequests(orgId!, peopleScope(s), setJoins, () => setJoins([]));
  }, [live, orgId, scopeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const now = Date.now();
  const weekAgo = now - 7 * 86400_000;
  const runs = <T extends { stationId?: string | null }>(xs: T[]) => xs.filter((x) => s.runs(x.stationId));
  const checks = runs(s.checks);
  const waiting = checks.filter((k) => k.status === 'submitted').sort((a, b) => (a.submittedAt || a.createdAt) - (b.submittedAt || b.createdAt));
  const atVan = checks.filter((k) => k.status === 'checking');
  // The one decided last comes first (not the one started last).
  const done = checks.filter((k) => k.status === 'reviewed').sort((a, b) => (b.review?.at || b.createdAt) - (a.review?.at || a.createdAt));
  const assignments = runs(s.assignments);
  // Tours without their start or end photo (where dashboard photos are on): information, not missing proof (fix plan
  // 6.2, blind QA round 1: "Missing proof is only a takeover without a drop-off, a van still out after 14 hours, or
  // pick-up photos missing after 2 hours").
  const gaps = s.org?.dashScans ? tourGaps(runs(s.tours), assignments, weekAgo, s.org.dashScansAt || 0) : [];
  // To follow up (and what was marked done): handovers without their photos or video, warning lights, problems drivers
  // reported, refuels with something to check and km typed lower than the van's.
  const marks = runs(s.reviewDone);
  const sources = { assignments, videos: s.videos, walks: s.walks, stations: s.stations, tours: runs(s.tours), vehicles: runs(s.vehicles),
    routineDone: runs(s.routineDone), purchases: runs(s.purchases) };
  const follow = followUps({ ...sources, marks }, now);
  const cleared = marks.filter((m) => m.done).sort((a, b) => b.at - a.at);
  // What "Undo" would bring back. An older warning light or typed km that a newer one replaced, a handover whose photos
  // came since, and anything past its 30 days don't come back, so they get no "Undo" (blind test, 28 Dec 2026).
  const undoable = () => new Set(followUps({ ...sources, marks: marks.map((m) => ({ ...m, done: false })) }, now).map((f) => f.id));
  // Service appointments in the next week, and the ones whose time has come and the service isn't filled in yet.
  const appts = openAppointments(s.appointments).filter((a) => s.runs(a.stationId) && apptState(a).days <= 7);
  // Inspections, service, tax, insurance and contract ends; drivers' licence checks, licences and safety briefings.
  const due = fleetDue(runs(s.vehicles), s.details);
  const known = new Map([...s.assignments.map((a) => [a.driverId, a.driverName] as const), ...s.tours.map((x) => [x.driverId, x.driverName] as const)]);
  const pdue = peopleDue(runs(s.records), members, s.org?.licenceCheckMonths || CHECK_MONTHS, now, known);
  // Drivers stopped at the pump (not the van's fuel card, or none), oldest first.
  const pump = s.purchases.filter((p) => p.status === 'waiting' && s.runs(p.stationId) && (p.by !== s.user?.uid || s.tryOut))
    .sort((a, b) => (a.card.at || a.createdAt) - (b.card.at || b.createdAt));
  // Checks for drivers due now (oldest first), and the last week's refuels, washes and parts they haven't finished.
  const todo = runs(s.vehicles).flatMap((v) => dueOn(v).map((x) => ({ v, x }))).sort((a, b) => a.x.since - b.x.since);
  const unfinished = runs(s.purchases).filter((p) => p.createdAt > weekAgo && (p.status === 'refused' || (p.status === 'open' && now - p.createdAt > STALE_BUY)))
    .sort((a, b) => b.createdAt - a.createdAt);

  const counts = {
    decide: pump.length + waiting.length + joins.length,
    follow: follow.length,
    due: appts.length + due.filter((d) => pressing(d.x)).length + pdue.filter((d) => pressing(d.x)).length,
  };
  const badge = s.staff ? counts.decide + counts.follow + counts.due : 0;
  return { waiting, atVan, done, gaps, follow, cleared, undoable, appts, due, pdue, pump, unfinished, todo, joins, counts, badge };
}
