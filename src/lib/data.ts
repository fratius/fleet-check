import { collection, limit, orderBy, query, where, type QueryConstraint } from 'firebase/firestore';
import { useEffect, useMemo, useRef, useState } from 'react';

import { fb } from './firebase';
import { listen } from './listen';
import { useUnsent } from './outbox';
import { withWaiting } from './outboxcore';
import { useSession } from './session';
import { t } from './i18n';
import { ai } from './store';
import type { Assignment, DamageLog, Incident, Purchase, ServiceRecord, Tour } from './types';

/**
 * Records for the Data tab and the driver pages, read straight from Firestore for a period. Owners read every
 * station; managers query their own (the rules check it); drivers only their own rows.
 */

const db = () => fb()!.db;
type Scope = { stations: string[] | null; driverId?: string | null };

/** (Whole lists only, `listen`: the numbers are added up from them.) */
function watch<T extends { id: string }>(orgId: string, name: string, scope: Scope, cons: QueryConstraint[], cb: (rows: T[]) => void, onError: () => void, max = 3000) {
  if (scope.stations && !scope.stations.length && !scope.driverId) { cb([]); return () => {}; }
  const base = collection(db(), 'orgs', orgId, name);
  const who: QueryConstraint[] = scope.driverId ? [where(name === 'damageLog' ? 'driverIds' : 'driverId', name === 'damageLog' ? 'array-contains' : '==', scope.driverId)]
    : scope.stations ? [where('stationId', 'in', scope.stations.slice(0, 30))] : [];
  return listen<T>(query(base, ...who, ...cons, limit(max)), cb,
    (e) => { console.warn(`The list ${name} was refused:`, e); onError(); }, true);
}

export interface PeriodData { tours: Tour[]; assignments: Assignment[]; logs: DamageLog[]; incidents: Incident[]; purchases: Purchase[]; services: ServiceRecord[]; loading: boolean; error: string | null }

/**
 * Everything the Data tab needs from `from` until now. In test mode it comes from the records on this phone.
 * Also asks the server once to fill in the damage log for checks reviewed before it existed.
 */
export function usePeriodData(from: number): PeriodData {
  const s = useSession();
  const orgId = s.org?.id;
  const firebase = s.mode === 'firebase';
  const scopeKey = s.role === 'owner' ? '*' : s.myStations.map((st) => st.id).join(',');
  const stations = scopeKey === '*' ? null : scopeKey ? scopeKey.split(',') : [];
  const [tours, setTours] = useState<Tour[] | null>(null);
  const [assignments, setAssignments] = useState<Assignment[] | null>(null);
  const [logs, setLogs] = useState<DamageLog[] | null>(null);
  const [incidents, setIncidents] = useState<Incident[] | null>(null);
  const [purchases, setPurchases] = useState<Purchase[] | null>(null);
  const [services, setServices] = useState<ServiceRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Local (test mode) copies.
  const [local, setLocal] = useState<{ tours: Tour[]; incidents: Incident[] }>({ tours: [], incidents: [] });
  const synced = useRef<string | null>(null);

  useEffect(() => {
    if (!orgId || !s.staff) return;
    // Which stations a fleet manager runs isn't known yet: still loading, not "nothing".
    if (firebase && !scopeKey && !s.loaded.stations) return;
    setError(null);
    if (!firebase) {
      const a = s.store!.tours.subscribe((r) => setLocal((l) => ({ ...l, tours: r })));
      const b = s.store!.incidents.subscribe((r) => setLocal((l) => ({ ...l, incidents: r })));
      return () => { a(); b(); };
    }
    setTours(null); setAssignments(null); setLogs(null); setIncidents(null); setPurchases(null); setServices(null);
    // A list the server refused (never the connection: without one the lists just wait).
    const fail = () => setError(t('Couldn\'t load all the numbers. Open the tab again.'));
    const sc = { stations: stations ? stations : null };
    const fromDay = new Date(from).toISOString().slice(0, 10);
    const subs = [
      watch<Tour>(orgId, 'tours', sc, [where('createdAt', '>=', from), orderBy('createdAt', 'desc')], setTours, fail),
      // Van history that started in the period, plus a month before (a driver can keep a van for weeks).
      watch<Assignment>(orgId, 'assignments', sc, [where('createdAt', '>=', from - 31 * 86_400_000), orderBy('createdAt', 'desc')], setAssignments, fail),
      watch<DamageLog>(orgId, 'damageLog', sc, [where('foundAt', '>=', from), orderBy('foundAt', 'desc')], setLogs, fail),
      watch<Incident>(orgId, 'incidents', sc, [where('day', '>=', fromDay), orderBy('day', 'desc')], setIncidents, fail),
      watch<Purchase>(orgId, 'purchases', sc, [where('createdAt', '>=', from), orderBy('createdAt', 'desc')], setPurchases, fail),
      // Service history (the day it was done falls in the period): the vans' services, tyres, repairs and TÜV.
      watch<ServiceRecord>(orgId, 'services', sc, [where('day', '>=', fromDay), orderBy('day', 'desc')], setServices, fail),
    ];
    // Checks reviewed before the damage log existed (or changed since) get theirs now. Once per period per visit.
    const key = `${orgId}:${from}`;
    if (synced.current !== key) {
      synced.current = key;
      ai.syncDamageLog({ orgId, since: from }).catch(() => {});
    }
    return () => subs.forEach((u) => u());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, firebase, scopeKey, from, s.staff, s.loaded.stations]);

  return useMemo(() => {
    if (!firebase) {
      return { tours: local.tours, assignments: s.assignments, logs: [], incidents: local.incidents, purchases: s.purchases.filter((p) => p.createdAt >= from), services: [], loading: false, error: null };
    }
    // Open van assignments from the session, in case one started before the window.
    const byId = new Map((assignments || []).map((a) => [a.id, a]));
    for (const a of s.assignments) if (!byId.has(a.id)) byId.set(a.id, a);
    return {
      tours: tours || [], assignments: [...byId.values()], logs: logs || [], incidents: incidents || [], purchases: purchases || [], services: services || [],
      loading: !tours || !assignments || !logs || !incidents || !purchases || !services, error,
    };
  }, [firebase, local, s.assignments, s.purchases, from, tours, assignments, logs, incidents, purchases, services, error]);
}

/** One driver's tours, incidents and damage log (their page). Drivers get their own. */
export function useDriverData(uid: string | undefined) {
  const s = useSession();
  const orgId = s.org?.id;
  const firebase = s.mode === 'firebase';
  const own = uid === s.user?.uid && !s.staff;
  const scopeKey = s.role === 'owner' ? '*' : s.myStations.map((st) => st.id).join(',');
  const [tours, setTours] = useState<Tour[] | null>(null);
  const [incidents, setIncidents] = useState<Incident[] | null>(null);
  const [logs, setLogs] = useState<DamageLog[] | null>(null);
  const [localRows, setLocalRows] = useState<{ tours: Tour[]; incidents: Incident[] }>({ tours: [], incidents: [] });
  useEffect(() => {
    if (!orgId || !uid) return;
    if (!firebase) {
      const a = s.store!.tours.subscribe((r) => setLocalRows((l) => ({ ...l, tours: r.filter((t) => t.driverId === uid) })));
      const b = s.store!.incidents.subscribe((r) => setLocalRows((l) => ({ ...l, incidents: r.filter((i) => i.driverId === uid) })));
      return () => { a(); b(); };
    }
    if (!s.staff && !own) return;
    setTours(null); setIncidents(null); setLogs(null);
    const stations = scopeKey === '*' ? null : scopeKey ? scopeKey.split(',') : [];
    // No stations (yet: a page opened by its address before the company's stations have loaded): nothing to ask.
    // A query "in" no stations throws, and the page went blank (blind QA, PR #29).
    if (stations && !stations.length && !own) { if (s.loaded.stations) { setTours([]); setIncidents([]); setLogs([]); } return; }
    const base = (name: string) => collection(db(), 'orgs', orgId, name);
    const mine = (field: string, op: '==' | 'array-contains' = '==') => where(field, op, uid);
    const st = stations && !own ? [where('stationId', 'in', stations.slice(0, 30))] : [];
    const subs = [
      listen<Tour>(query(base('tours'), mine('driverId'), ...st, orderBy('createdAt', 'desc'), limit(300)), setTours, (e) => { console.warn('The list tours of the person was refused:', e); setTours([]); }),
      listen<Incident>(query(base('incidents'), mine('driverId'), ...st, orderBy('createdAt', 'desc'), limit(200)), setIncidents, (e) => { console.warn('The list incidents of the person was refused:', e); setIncidents([]); }),
      // Managers read the damage log of their station and keep this driver's lines; owners and the driver ask by driver.
      stations && !own
        ? listen<DamageLog>(query(base('damageLog'), ...st, orderBy('foundAt', 'desc'), limit(500)), (r) => setLogs(r.filter((l) => l.driverIds?.includes(uid))), (e) => { console.warn('The list damage log of the person was refused:', e); setLogs([]); })
        : listen<DamageLog>(query(base('damageLog'), mine('driverIds', 'array-contains'), orderBy('foundAt', 'desc'), limit(300)), setLogs, (e) => { console.warn('The list damage log of the person was refused:', e); setLogs([]); }),
    ];
    return () => subs.forEach((u) => u());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, uid, firebase, own, scopeKey, s.staff, s.loaded.stations]);
  // Without a connection: the person's tours this phone has, and an incident that waits on it to be sent.
  const unsent = useUnsent();
  const offline = s.offlineAt != null;
  const toursNow = useMemo(() => tours ?? (offline ? s.tours.filter((x) => x.driverId === uid) : null), [tours, offline, s.tours, uid]);
  const incidentsNow = useMemo(() => {
    const l = withWaiting(incidents || [], unsent, orgId, 'incidents').filter((x) => x.driverId === uid);
    return incidents || l.length ? l : null;
  }, [incidents, unsent, orgId, uid]);
  if (!firebase) return { tours: localRows.tours, incidents: localRows.incidents, logs: [] as DamageLog[] };
  return { tours: toursNow, incidents: incidentsNow, logs };
}
