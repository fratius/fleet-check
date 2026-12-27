import {
  collection, deleteDoc, doc, getCountFromServer, getDoc, getDocs, limit, onSnapshot, orderBy, query, setDoc, updateDoc, where,
} from 'firebase/firestore';

import { useEffect, useState } from 'react';

import { standing } from './billing';
import { fb } from './firebase';
import { t } from './i18n';
import { listen } from './listen';
import { readCache, writeCache } from './offline';
import { sendWrite } from './outbox';
import type { Assignment, Check, DamageNote, DriverLink, Invite, JoinRequest, KmCorrection, Member, Org, VanMove, Walkaround } from './types';

/** People, stations and invite links of a company. Firestore only; test mode has none of this. */

const db = () => fb()!.db;
/**
 * A list the server refused (the rules, or an index missing in firestore.indexes.json). It never comes by itself and
 * isn't the connection (without one a list just waits), so it's said in the console, then the screen does its part.
 */
const refused = (what: string, then?: () => void) => (e: unknown) => { console.warn(`The list ${what} was refused:`, e); then?.(); };
/**
 * The people of a company: owners and the app creator all of them (stationIds null), fleet managers only those of
 * their stations (the rules refuse the rest: firestore.rules, members). Use `peopleScope(s)`.
 */
export function watchMembers(orgId: string, stationIds: string[] | null, cb: (rows: Member[]) => void, onError?: () => void) {
  if (stationIds && !stationIds.length) { cb([]); return () => {}; }
  // Without a connection: the people this phone saw last (lib/offline.ts), until the server answers.
  const uid = fb()?.auth.currentUser?.uid;
  const key = uid ? `${uid}-${orgId}-members${stationIds ? '-' + stationIds.join(',') : ''}` : null;
  let live = false, gone = false;
  if (key) readCache<Member[]>(key).then((rows) => { if (!live && !gone && rows) cb(rows); });
  const col = collection(db(), 'orgs', orgId, 'members');
  const q = stationIds ? query(col, where('stationIds', 'array-contains-any', stationIds.slice(0, 30))) : col;
  const off = onSnapshot(q, (snap) => {
    const rows = snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<Member, 'uid'>) }));
    if (!snap.metadata.fromCache) { live = true; if (key) writeCache(key, rows); }
    else if (!live && !rows.length) return;
    cb(rows);
  }, refused('members', onError));
  return () => { gone = true; off(); };
}

/** Whose people a screen may list: null (everyone) for owners and the app creator, else the person's stations. */
export const peopleScope = (s: { role: string | null; myStations: { id: string }[] }): string[] | null =>
  s.role === 'owner' ? null : s.myStations.map((st) => st.id);

/**
 * One record by its id, live, for a page opened by link (blind test, 26 Nov 2026, cause 5): the record, or null once
 * the server says it isn't there or this person may not read it (the same answer for both, so a link can't tell what
 * exists). Nothing while it can't be asked: without a connection a record this phone doesn't have is unknown, not gone.
 */
export function watchOne<T extends { id: string }>(path: string[], cb: (x: T | null) => void) {
  // With metadata changes: the server confirming "not there" after the phone's copy said nothing comes as a change of
  // metadata only, and would otherwise never be heard (a page left saying "Loading…").
  return onSnapshot(doc(db(), path.join('/')), { includeMetadataChanges: true }, (d) => {
    if (!d.exists()) { if (!d.metadata.fromCache) cb(null); return; }
    cb({ id: d.id, ...d.data() } as T);
  }, (e) => {
    if ((e as { code?: string })?.code === 'permission-denied') cb(null);
    else console.warn(`${path.slice(2).join('/')} couldn't be read:`, e);
  });
}

/**
 * When the photos or video behind a history link were taken, for ones older than what the app keeps loaded: read once.
 * Null when the reader may not read it (a driver, photos a manager added) or there's no connection.
 */
export async function takenTime(orgId: string, coll: 'walkarounds' | 'videos', id: string): Promise<number | null> {
  try {
    const x = (await getDoc(doc(db(), 'orgs', orgId, coll, id))).data() as { createdAt?: number; recordedAt?: number | null } | undefined;
    return x?.recordedAt || x?.createdAt || null;
  } catch { return null; }
}

/** One walk-around by id, for history links to photos older than the ones the app keeps loaded. */
export const watchWalk = (orgId: string, id: string, cb: (w: Walkaround | null) => void) => watchOne<Walkaround>(['orgs', orgId, 'walkarounds', id], cb);

/** One damage check by id, live; null when it isn't there or can't be read. */
export function watchCheck(orgId: string, id: string, cb: (k: Check | null) => void) {
  return watchOne<Check>(['orgs', orgId, 'checks', id], cb);
}

/** Whether someone was ever in the company (their name stays when they leave: lib/names.ts). */
export const watchName = (orgId: string, uid: string, cb: (n: { id: string; name: string } | null) => void) => watchOne(['orgs', orgId, 'names', uid], cb);

/** One person's membership; null once they've left the company. */
export function watchMember(orgId: string, uid: string, cb: (m: Member | null) => void, onError?: () => void) {
  // With metadata changes, as watchOne: the server's "not a member" after the phone's copy said nothing.
  return onSnapshot(doc(db(), 'orgs', orgId, 'members', uid), { includeMetadataChanges: true },
    // Not on this phone isn't "left the company": only the server says that (blind test, cause 3b, round 2, F05).
    (d) => { if (!d.exists() && d.metadata.fromCache) return; cb(d.exists() ? ({ uid: d.id, ...(d.data() as Omit<Member, 'uid'>) }) : null); },
    refused('member', onError));
}

export function watchInvites(orgId: string, cb: (rows: Invite[]) => void, onError?: () => void) {
  return onSnapshot(query(collection(db(), 'invites'), where('orgId', '==', orgId), orderBy('createdAt', 'desc')),
    (snap) => cb(snap.docs.map((d) => d.data() as Invite)),
    refused('invites', onError));
}

/** The company's driver link (owners and managers read it; the server makes it). null while there's none yet. */
export function watchDriverLink(orgId: string, cb: (l: DriverLink | null) => void, onError?: () => void) {
  // Without a connection the phone says there is none: not an answer (the card asked the server for one, with a spinner
  // that never ended: blind test, 23 Dec 2026, round 3).
  return onSnapshot(doc(db(), 'orgs', orgId, 'links', 'drivers'), { includeMetadataChanges: true },
    (d) => { if (d.exists() || !d.metadata.fromCache) cb(d.exists() ? (d.data() as DriverLink) : null); }, refused('driver link', onError));
}

/**
 * Drivers waiting for approval: owners see every station's (stationIds null), managers their stations'. Newest first;
 * requests older than 14 days are left out (the server can't approve them any more).
 */
export function watchJoinRequests(orgId: string, stationIds: string[] | null, cb: (rows: JoinRequest[]) => void, onError?: () => void) {
  if (stationIds && !stationIds.length) { cb([]); return () => {}; }
  const q = stationIds
    ? query(collection(db(), 'orgs', orgId, 'joinRequests'), where('status', '==', 'pending'), where('stationId', 'in', stationIds.slice(0, 30)))
    : query(collection(db(), 'orgs', orgId, 'joinRequests'), where('status', '==', 'pending'));
  return onSnapshot(q, (snap) => {
    const now = Date.now();
    cb(snap.docs.map((d) => d.data() as JoinRequest).filter((r) => r.expiresAt > now).sort((a, b) => b.createdAt - a.createdAt));
  }, refused('join requests', onError));
}

/** The signed-in person's own sign-up request in a company, while they wait. */
export function watchMyJoinRequest(orgId: string, uid: string, cb: (r: JoinRequest | null) => void) {
  return onSnapshot(doc(db(), 'orgs', orgId, 'joinRequests', uid), (d) => cb(d.exists() ? (d.data() as JoinRequest) : null), () => cb(null));
}

/** What the signed-in person waits for: the company they asked to join (users/{uid}.pendingJoin), and which companies they're in. */
export interface MyProfile {
  pendingJoin: { orgId: string; orgName: string; stationName: string; at: number } | null;
  /** A request that ended without them joining: rejected (they can ask again from againAt) or expired. */
  joinDecided: { orgId: string; orgName: string; status: 'rejected' | 'expired'; at: number; againAt: number } | null;
  orgIds: string[];
  /** Came in through a company's driver link (written by the server): no "Create a company" for them. */
  driver: boolean;
}
/**
 * Whether this account came in through a driver link (or waits on one): those see no "Create a company". null until
 * the profile has been read, so the option doesn't flash up first.
 */
export function useSignedUpAsDriver(uid: string | null | undefined, on = true): boolean | null {
  const [driver, setDriver] = useState<{ uid: string; v: boolean } | null>(null);
  useEffect(() => {
    if (!uid || !on || !fb()) return;
    return watchMyProfile(uid, (p) => setDriver({ uid, v: p.driver }));
  }, [uid, on]);
  if (!uid || !on || !fb()) return false;
  return driver && driver.uid === uid ? driver.v : null;
}
export function watchMyProfile(uid: string, cb: (p: MyProfile) => void) {
  return onSnapshot(doc(db(), 'users', uid), (d) => {
    const x = d.data() || {};
    const pendingJoin = x.pendingJoin && typeof x.pendingJoin.orgId === 'string' ? x.pendingJoin : null;
    const joinDecided = x.joinDecided && typeof x.joinDecided.orgId === 'string' ? x.joinDecided : null;
    cb({ pendingJoin, joinDecided, orgIds: Array.isArray(x.orgIds) ? x.orgIds : [], driver: x.signedUpAs === 'driver' || !!pendingJoin });
  }, (e) => console.warn('Profile not read', e));
}

// Changes go through the outbox (lib/outbox.ts): kept on the phone and sent by themselves without a connection.
export const deleteInvite = (token: string) => sendWrite('delete', ['invites', token], null, { title: t('Cancel an invite link') });

/**
 * Where the web app is: https://app.fratius.com once that domain is connected, the project's own address until then.
 * The Deploy workflow checks and writes it to config/web (functions/scripts/set-web-url.cjs); read once per sign-in.
 */
let webOrigin: string | null = null;
export async function loadWebUrl() {
  try {
    const u = (await getDoc(doc(db(), 'config', 'web'))).data()?.url;
    if (typeof u === 'string' && /^https:\/\/[a-z0-9.-]+$/.test(u)) webOrigin = u;
  } catch { /* offline: the address below */ }
}
/** The web app's address, also where the phone apps get the 3D models from (components/model3d). */
export function webAppUrl() {
  const here = typeof window !== 'undefined' && window.location?.origin?.startsWith('http') ? window.location.origin : null;
  return webOrigin || here || `https://${fb()?.app.options.projectId}.web.app`;
}
/** The web address of an invite link. It opens the join page of the web app. */
export function inviteUrl(token: string) {
  return `${webAppUrl()}/join/${token}`;
}
/** The token from a pasted invite link (or the bare token). */
export function tokenFrom(text: string) {
  const t = text.trim();
  const m = t.match(/join\/([A-Za-z0-9_-]{16,64})/);
  return m ? m[1] : /^[A-Za-z0-9_-]{16,64}$/.test(t) ? t : null;
}


export async function addStation(orgId: string, name: string, code: string) {
  const ref = doc(collection(db(), 'orgs', orgId, 'stations'));
  await sendWrite('set', ['orgs', orgId, 'stations', ref.id], { name: name.trim().slice(0, 40), code: code.trim().toUpperCase().slice(0, 12), createdAt: Date.now() },
    { title: t('Add the station {name}', { name: name.trim().slice(0, 40) }) });
  return ref.id;
}
export const renameStation = (orgId: string, id: string, name: string, code: string) =>
  sendWrite('update', ['orgs', orgId, 'stations', id], { name: name.trim().slice(0, 40), code: code.trim().toUpperCase().slice(0, 12) }, { title: t('Change the station {name}', { name: name.trim().slice(0, 40) }) });
export const deleteStation = (orgId: string, id: string) => sendWrite('delete', ['orgs', orgId, 'stations', id], null, { title: t('Remove a station') });

/** For the app creator: every company with a few numbers. */
export interface CompanyRow { id: string; name: string; createdAt: number; vans: number; people: number; checks: number; trial: ReturnType<typeof standing>; closed: Org['closed'] }
export async function allCompanies(): Promise<CompanyRow[]> {
  const snap = await getDocs(query(collection(db(), 'orgs'), orderBy('createdAt', 'desc')));
  const count = async (orgId: string, c: string) => {
    try { return (await getCountFromServer(collection(db(), 'orgs', orgId, c))).data().count; } catch { return -1; }
  };
  return Promise.all(snap.docs.map(async (d) => {
    const o = d.data() as Org;
    const [vans, people, checks] = await Promise.all([count(d.id, 'vehicles'), count(d.id, 'members'), count(d.id, 'checks')]);
    return { id: d.id, name: o.name, createdAt: o.createdAt || 0, vans, people, checks, trial: standing(o), closed: o.closed || null };
  }));
}

/**
 * Assignment history of one van or one person, newest first. Owners read everything; managers only their
 * stations (the rules check it); drivers only their own.
 */
export function watchHistory(orgId: string, by: { vehicleId?: string; driverId?: string }, stations: string[] | null,
  cb: (rows: Assignment[]) => void, onError?: () => void) {
  const base = collection(db(), 'orgs', orgId, 'assignments');
  const f = by.vehicleId ? where('vehicleId', '==', by.vehicleId) : where('driverId', '==', by.driverId);
  const q = stations ? query(base, f, where('stationId', 'in', stations.slice(0, 30)), orderBy('start', 'desc'), limit(300))
    : query(base, f, orderBy('start', 'desc'), limit(300));
  return listen<Assignment>(q, cb, refused('history', onError));
}

/**
 * All walk-arounds and damage checks of one van, newest first (up to 300 each), for its damage record. Owners
 * read everything; managers and drivers what's at their stations.
 */
export function watchVanRecords(orgId: string, vehicleId: string, stations: string[] | null,
  cb: (r: { walks: Walkaround[] | null; checks: Check[] | null }) => void, onError?: () => void) {
  let walks: Walkaround[] | null = null, checks: Check[] | null = null;
  const q = (name: string) => {
    const base = collection(db(), 'orgs', orgId, name);
    return stations ? query(base, where('vehicleId', '==', vehicleId), where('stationId', 'in', stations.slice(0, 30)), orderBy('createdAt', 'desc'), limit(300))
      : query(base, where('vehicleId', '==', vehicleId), orderBy('createdAt', 'desc'), limit(300));
  };
  if (stations && !stations.length) { cb({ walks: [], checks: [] }); return () => {}; }
  const a = listen<Walkaround>(q('walkarounds'), (rows) => { walks = rows; cb({ walks, checks }); }, refused('walk-arounds of the van', onError));
  const b = listen<Check>(q('checks'), (rows) => { checks = rows; cb({ walks, checks }); }, refused('damage checks of the van', onError));
  return () => { a(); b(); };
}

/** Comments on a van's damage, oldest first. Owners and the station's managers only. */
export function watchDamageNotes(orgId: string, vehicleId: string, stations: string[] | null, cb: (rows: DamageNote[]) => void, onError?: () => void) {
  const base = collection(db(), 'orgs', orgId, 'damageNotes');
  if (stations && !stations.length) { cb([]); return () => {}; }
  const q = stations ? query(base, where('vehicleId', '==', vehicleId), where('stationId', 'in', stations.slice(0, 30)), orderBy('createdAt', 'asc'), limit(500))
    : query(base, where('vehicleId', '==', vehicleId), orderBy('createdAt', 'asc'), limit(500));
  return listen<DamageNote>(q, cb, refused('damage comments', onError));
}
/** A van's moves between stations, newest first: owners all, managers what's at their stations (never drivers). */
export function watchVanMoves(orgId: string, vehicleId: string, stations: string[] | null, cb: (rows: VanMove[]) => void, onError?: () => void) {
  const base = collection(db(), 'orgs', orgId, 'vanMoves');
  if (stations && !stations.length) { cb([]); return () => {}; }
  const q = stations ? query(base, where('vehicleId', '==', vehicleId), where('stationId', 'in', stations.slice(0, 30)), orderBy('at', 'desc'), limit(100))
    : query(base, where('vehicleId', '==', vehicleId), orderBy('at', 'desc'), limit(100));
  return listen<VanMove>(q, cb, refused('moves of the van', onError));
}
export async function addDamageNote(orgId: string, n: Omit<DamageNote, 'id' | 'createdAt'>) {
  const ref = doc(collection(db(), 'orgs', orgId, 'damageNotes'));
  await sendWrite('set', ['orgs', orgId, 'damageNotes', ref.id], { ...n, text: n.text.trim().slice(0, 1000), createdAt: Date.now() },
    { title: t('A comment on damage'), vehicleId: (n as { vehicleId?: string }).vehicleId || null });
}

/**
 * A van's km corrections (correctKm, server only), for owners and the station's managers. Equality filters only, so no
 * index is needed; the screen sorts them.
 */
export function watchKmCorrections(orgId: string, vehicleId: string, stations: string[] | null, cb: (rows: KmCorrection[]) => void) {
  const base = collection(db(), 'orgs', orgId, 'kmCorrections');
  const q = stations ? query(base, where('vehicleId', '==', vehicleId), where('stationId', 'in', stations.slice(0, 30)), limit(100))
    : query(base, where('vehicleId', '==', vehicleId), limit(100));
  return listen<KmCorrection>(q, cb, refused('km corrections', () => cb([])));
}

/** How many fleet owners a company has (the app creator's owner link is for a company with none). */
export async function ownerCount(orgId: string): Promise<number> {
  return (await getDocs(query(collection(db(), 'orgs', orgId, 'members'), where('role', 'in', ['owner', 'admin']), limit(5)))).size;
}
