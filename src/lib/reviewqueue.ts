import { useEffect, useState } from 'react';

import { useSession } from './session';
import { missingHandovers } from './videos';
import { CHECK_MONTHS, fleetDue, peopleDue, pressing } from './fleet';
import { apptState, openAppointments } from './service';
import { peopleScope, watchJoinRequests, watchMembers } from './people';
import { tourGaps, vanWarnings } from './stats';
import { dueOn } from '@/components/routines';
import type { JoinRequest, Member } from './types';

/**
 * Everything on the fleet manager's Review tab, in one place, so the tab's badge and the chips on the page count the
 * same things (blind test, fix plan 6.2: the badge said 13 while the chips added up to 9).
 *
 * The badge is the sum of what needs the manager: At the pump, To review, Sign-ups, Missing proof, Warning lights and
 * Due soon. Due soon counts what is overdue or due within 7 days (`pressing`); what comes later is listed under
 * "Later" and not counted. Tours missing a dashboard photo, checks for drivers, refuels, checks at the van and reviewed
 * ones are information only.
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
  // Handovers in the last 7 days without the driver's pick-up or drop-off video or photos, and vans still out after a shift.
  const missing = missingHandovers(assignments, s.videos, s.walks, s.stations, weekAgo);
  // Tours without their start or end photo (where dashboard photos are on): information, not missing proof (fix plan
  // 6.2, blind QA round 1: "Missing proof is only a takeover without a drop-off, a van still out after 14 hours, or
  // pick-up photos missing after 2 hours").
  const gaps = s.org?.dashScans ? tourGaps(runs(s.tours), assignments, weekAgo, s.org.dashScansAt || 0) : [];
  // Warning lights on the latest dashboard photo of a van, and km typed lower than the van's in the last 7 days.
  const warn = vanWarnings(runs(s.tours));
  const lowKm = s.vehicles.filter((v) => v.kmLower && !v.retired && s.runs(v.stationId) && now - v.kmLower.at < 7 * 86400_000);
  // Service appointments in the next week, and the ones whose time has come and the service isn't filled in yet.
  const appts = openAppointments(s.appointments).filter((a) => s.runs(a.stationId) && apptState(a).days <= 7);
  // Inspections, service, tax, insurance and contract ends; drivers' licence checks, licences and safety briefings.
  const due = fleetDue(runs(s.vehicles), s.details);
  const known = new Map([...s.assignments.map((a) => [a.driverId, a.driverName] as const), ...s.tours.map((x) => [x.driverId, x.driverName] as const)]);
  const pdue = peopleDue(runs(s.records), members, s.org?.licenceCheckMonths || CHECK_MONTHS, now, known);
  // Drivers stopped at the pump (not the van's fuel card, or none), oldest first; and the last week's refuels,
  // washes and parts, the ones to check first.
  const pump = s.purchases.filter((p) => p.status === 'waiting' && s.runs(p.stationId) && (p.by !== s.user?.uid || s.tryOut))
    .sort((a, b) => (a.card.at || a.createdAt) - (b.card.at || b.createdAt));
  const buys = s.purchases.filter((p) => p.status !== 'waiting' && s.runs(p.stationId) && p.createdAt > weekAgo && (p.status !== 'open' || now - p.createdAt > 6 * 3600_000))
    .sort((a, b) => (b.flags?.length ? 1 : 0) - (a.flags?.length ? 1 : 0) || b.createdAt - a.createdAt);
  // Checks for drivers due now (oldest first), and the problems drivers found in the last week.
  const todo = runs(s.vehicles).flatMap((v) => dueOn(v).map((x) => ({ v, x }))).sort((a, b) => a.x.since - b.x.since);
  const problems = s.routineDone.filter((d) => !d.ok && s.runs(d.stationId) && d.at > weekAgo).sort((a, b) => b.at - a.at);

  const counts = {
    pump: pump.length,
    review: waiting.length,
    joins: joins.length,
    missing: missing.length,
    warn: warn.length + lowKm.length,
    due: appts.length + due.filter((d) => pressing(d.x)).length + pdue.filter((d) => pressing(d.x)).length,
  };
  const badge = s.staff ? counts.pump + counts.review + counts.joins + counts.missing + counts.warn + counts.due : 0;
  return {
    waiting, atVan, done, missing, gaps, warn, lowKm, appts, due, pdue, pump, buys, todo, problems, joins,
    // Whether sign-ups can be asked at all (not in test mode on the device).
    joinsLive: live, counts, badge,
  };
}
