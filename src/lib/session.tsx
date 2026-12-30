import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import {
  EmailAuthProvider, createUserWithEmailAndPassword, onAuthStateChanged, reauthenticateWithCredential, sendPasswordResetEmail, signInWithEmailAndPassword, signOut as fbSignOut,
  updateProfile, type User,
} from 'firebase/auth';
import { collection, doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { signupDone, signupIntent } from './billing';
import { fb } from './firebase';
import { t } from './i18n';
import { vanName } from './vans';
import { useLang } from './lang';
import { nap, netKind, retrying, wake } from './net';
import { clearCaches, keepCachesOf, overlay, readCache, readSession, writeCache, writeSession } from './offline';
import { outbox, sendWrite, startOutbox, useEndedHandovers, useUnsent } from './outbox';
import { withoutEnded, withWaiting } from './outboxcore';
import { loadWebUrl } from './people';
import { forgetPush, refreshPush } from './push';
import { LOCAL_STATION, ai, makeStore, type Store } from './store';
import { roleOf, type NameRow, type Assignment, type Check, type Purchase, type ReviewDone, type Routine, type RoutineDone, type ServiceAppointment, type CheckUsage, type Compare, type DriverRecord, type Tour, type VehicleCosts, type VehicleDetails, type Video, type JoinDetails, type Member, type Org, type Role, type Scan, type Station, type Tier, type Vehicle, type Walkaround } from './types';

type Status = 'loading' | 'signedOut' | 'needsOrg' | 'ready';

/** A company this person belongs to, for the company switcher. */
export interface Company { id: string; name: string; role: Role }

/** The app creator viewing the open company as an owner, fleet manager or driver (of one station). */
export interface ViewAs { org: string; role: Role; st: string | null }
/** The company and role kept on the phone for an offline start (lib/offline.ts). */
interface SavedSession { companies: Company[]; org: Org; member: Member; viewAs: ViewAs | null; creator: boolean }
/** The lists kept on the phone for an offline start (lib/offline.ts). */
type CacheName = 'stations' | 'vehicles' | 'walks' | 'checks' | 'assignments' | 'videos' | 'tours' | 'purchases' | 'routines' | 'routineDone' | 'details' | 'records' | 'costs' | 'names' | 'appointments' | 'reviewDone';

function parseViewAs(v: unknown): ViewAs | null {
  const x = v as { org?: unknown; role?: unknown; st?: unknown } | null | undefined;
  if (!x || typeof x.org !== 'string') return null;
  const role: Role = x.role === 'owner' ? 'owner' : x.role === 'manager' ? 'manager' : 'driver';
  return { org: x.org, role, st: role !== 'owner' && typeof x.st === 'string' ? x.st : null };
}

export interface CreateOrgOptions { payments?: boolean; plan?: string | null; interval?: 'month' | 'year'; name?: string; open?: boolean }

export interface Session {
  status: Status;
  mode: 'firebase' | 'local';
  user: { uid: string; email: string; name: string } | null;
  /** The app creator: sees and manages every company. False while viewing the app as someone else. */
  creator: boolean;
  /** Can switch to viewing the app as an owner, manager or driver: the app creator (and test mode). */
  canViewAs: boolean;
  /**
   * The app creator's sign-in, also while they view the company as a role: the one account that may be on both sides
   * (given a van as a driver, allowing its own stopped refuel as a fleet manager), to try the app without signing
   * out. The server decides (Who.claim in the functions); this only shows what it allows. ROLES.md, "View as".
   */
  tryOut: boolean;
  /** Sees AI speed and cost and the test log: the app creator as themselves (and test mode, as the owner). */
  seesAiStats: boolean;
  /** Viewing the open company as this role; null when being yourself. The server and the rules apply it too. */
  viewAs: ViewAs | null;
  /** View the open company as this role (managers and drivers at a station), or null to be yourself again. */
  setViewAs(role: Role | null, stationId?: string | null): Promise<void>;
  companies: Company[];
  org: Org | null;
  member: Member | null;
  /** Role in the open company. The app creator acts as owner in any company. */
  role: Role | null;
  /** Owner or manager: can manage vans and people and review damage. */
  staff: boolean;
  /** Stations this person works at; every station for owners. */
  myStations: Station[];
  stations: Station[];
  stationName(id: string | null | undefined): string;
  /**
   * What to call a van (its number plate, lib/vans.ts): for a van, or for a record about one (by its vehicleId,
   * so older records with the van's old name show its plate too; else what the record saved).
   */
  vanName(x: { id?: string; vehicleId?: string | null; plate?: string | null; name?: string | null; vehicleName?: string | null } | null | undefined): string;
  /** Can this person manage vans, drivers and damage at this station? */
  runs(stationId: string | null | undefined): boolean;
  store: Store | null;
  vehicles: Vehicle[]; walks: Walkaround[]; checks: Check[]; scans: Scan[];
  /** Recent assignments (the latest 500 in scope). Full history per van or person: watchHistory. */
  assignments: Assignment[];
  /** Recent handover videos (the latest 500 in scope; drivers: their own). */
  videos: Video[];
  /** Contract, insurance and deadlines of the vans in scope: owners and managers only (empty for drivers). */
  details: VehicleDetails[];
  /** What each van costs: owners only (empty for everyone else). */
  costs: VehicleCosts[];
  /** Driver records in scope (owners and managers); a driver gets only their own. */
  records: DriverRecord[];
  /** Recent tours (the latest 500 in scope; drivers: their own). */
  tours: Tour[];
  /** Recent refuels, washes and parts (the latest 500 in scope; drivers: their own). */
  purchases: Purchase[];
  /** Checks for drivers in this company, and the recent checks done this person may read. */
  routines: Routine[];
  routineDone: RoutineDone[];
  /** This person's own driver record, if there is one. */
  myRecord: DriverRecord | null;
  /**
   * The names of the company's people, also of those who left (orgs/{org}/names; functions/src/names.ts): owners and
   * managers only. Drivers get none: they don't see other drivers' names (use lib/names.ts to show who did something).
   */
  names: NameRow[];
  /** Service appointments at the garage (booked, moved, cancelled, done; the latest 500): owners and managers only. */
  appointments: ServiceAppointment[];
  /** Follow-ups marked done in Review (the latest 1000; lib/followups.ts): owners and managers only. */
  reviewDone: ReviewDone[];
  /** Owners change company settings: dashboard photos on tours, how often licences are checked. */
  setOrgSettings(patch: Partial<Pick<Org, 'dashScans' | 'licenceCheckMonths'>>): Promise<void>;
  /** The van this person drives now, if any. */
  myVan: Vehicle | null;
  /** Shown from this phone's saved copy (no connection since the app opened): when that copy was made. */
  offlineAt: number | null;
  loaded: { vehicles: boolean; walks: boolean; checks: boolean; scans: boolean; stations: boolean };
  dataError: string | null;
  /** AI model for this company's checks. The owner sets it for everyone. */
  tier: Tier;
  setTier(t: Tier): Promise<void>;
  /** The automatic damage comparison after every walk-around: on unless the app creator switched it off. */
  aiCompare: boolean;
  setAiCompare(on: boolean): Promise<void>;
  /** "Choose photo" next to the camera: in a demo company while the app creator has test photos on (ROLES.md). */
  testPhotos: boolean;
  setTestPhotos(on: boolean): Promise<void>;
  /** The comparisons, frame by frame, with time and cost (the app creator only; empty for everyone else). */
  compares: Compare[];
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, name: string): Promise<void>;
  /** A new company (the server's createCompany); its id. With payments: made, then opened once the card is in. */
  createOrg(company: string, station: string, acceptedTerms?: string | null, o?: CreateOrgOptions): Promise<string>;
  /** Uses an invite link (one person, 24 hours) with the person's details. */
  joinWithLink(token: string, details: JoinDetails): Promise<{ orgName: string; role: string; stationName: string }>;
  /** Makes (or reopens) the person's demo company with made-up stations, people, vans and checks. `fresh` starts it over. */
  openDemo(fresh?: boolean): Promise<void>;
  /** Removes the open demo company. */
  removeDemo(): Promise<void>;
  switchOrg(orgId: string): Promise<void>;
  /** The reset email; `back`: the page the link in it returns to after the new password (a driver link). */
  resetPassword(email: string, back?: string): Promise<void>;
  signOut(): Promise<void>;
  /** Deletes the person's account after they entered their password again (deleteAccount on the server). */
  deleteAccount(password: string): Promise<void>;
}

const Ctx = createContext<Session | null>(null);
export const useSession = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
};

export function authMessage(e: unknown): string {
  const code = (e as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-email': return t('That email address doesn\'t look right.');
    case 'auth/missing-password': return t('Enter your password.');
    case 'auth/weak-password': return t('Use at least 6 characters for the password.');
    case 'auth/email-already-in-use': return t('An account with this email already exists. Sign in instead.');
    case 'auth/invalid-credential': case 'auth/wrong-password': case 'auth/user-not-found': return t('Email or password is wrong.');
    case 'auth/too-many-requests': return t('Too many attempts. Wait a minute, then try again.');
    case 'auth/network-request-failed': return t('No connection. Check your internet and try again.');
    case 'auth/operation-not-allowed': return t('Email sign-in isn\'t turned on in Firebase yet.');
    // Messages from the server and the app are written for people already; translated where the app has them.
    case 'permission-denied': return (e as Error)?.message ? t((e as Error).message) : t('You don\'t have access to that.');
    default: return (e as Error)?.message ? t((e as Error).message) : t('Something went wrong. Try again.');
  }
}

const LOCAL_ORG: Org = { id: 'local', name: 'This phone', createdBy: 'local', stationsReady: true };
const TEST_ROLE = (Constants.expoConfig?.extra as { testRole?: string } | undefined)?.testRole;
const LOCAL_MEMBER: Member = TEST_ROLE === 'manager' || TEST_ROLE === 'driver'
  ? { uid: 'local', role: TEST_ROLE, stationIds: [LOCAL_STATION], email: '', name: 'You' }
  : { uid: 'local', role: 'owner', stationIds: [], email: '', name: 'You' };

const displayName = (u: User) => u.displayName || (u.email || '').split('@')[0];

/** A short name for a list of stations (the saved copy's file name). */
function shortHash(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const f = fb();
  const mode: 'firebase' | 'local' = f ? 'firebase' : 'local';
  const [status, setStatus] = useState<Status>(f ? 'loading' : 'ready');
  const [user, setUser] = useState<Session['user']>(f ? null : { uid: 'local', email: '', name: 'You' });
  const [creator, setCreator] = useState(false);
  const [companies, setCompanies] = useState<Company[]>(f ? [] : [{ id: 'local', name: LOCAL_ORG.name, role: roleOf(LOCAL_MEMBER)! }]);
  const [org, setOrg] = useState<Org | null>(f ? null : LOCAL_ORG);
  const [member, setMember] = useState<Member | null>(f ? null : LOCAL_MEMBER);
  const [localTier, setLocalTier] = useState<Tier>('quick');
  const [viewAs, setViewAsState] = useState<ViewAs | null>(null);
  const fbUser = useRef<User | null>(null);
  const orgRef = useRef<Org | null>(null);
  const isCreator = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem('fc.tier').then((t) => { if (t === 'quick' || t === 'default' || t === 'complex') setLocalTier(t); }).catch(() => {});
    // Test mode: the role picked in the Account tab stays on this phone.
    if (!f) {
      AsyncStorage.getItem('fc.viewAs').then((t) => {
        const va = t ? parseViewAs(JSON.parse(t)) : null;
        if (va) { setViewAsState(va); setMember({ ...LOCAL_MEMBER, role: va.role, stationIds: va.st ? [va.st] : [] }); }
      }).catch(() => {});
    }
  }, [f]);

  /** Reads the person's companies and opens `want` (or the one they had open last). */
  // Several loads can overlap (sign-in, joining, switching); only the latest one may set the state.
  const loadSeq = useRef(0);
  const langCtx = useLang();
  const langRef = useRef(langCtx);
  langRef.current = langCtx;
  const load = useCallback(async (u: User, want?: string) => {
    const f2 = fb()!;
    const my = ++loadSeq.current;
    const prof = await getDoc(doc(f2.db, 'users', u.uid));
    const p = (prof.exists() ? prof.data() : {}) as { orgIds?: string[]; orgId?: string; viewAs?: unknown; lang?: unknown; appLang?: unknown };
    // The language on the profile follows the person to this phone.
    langRef.current.fromProfile(u.uid, p);
    // The app creator viewing a company as someone else: only that company, with that role and station.
    const va = isCreator.current ? parseViewAs(p.viewAs) : null;
    if (va) {
      const [o, real] = await Promise.all([getDoc(doc(f2.db, 'orgs', va.org)).catch(() => null), getDoc(doc(f2.db, 'orgs', va.org, 'members', u.uid)).catch(() => null)]);
      if (my !== loadSeq.current) return;
      if (o?.exists()) {
        const org: Org = { id: va.org, ...(o.data() as Omit<Org, 'id'>) };
        const mem: Member = { uid: u.uid, role: va.role, stationIds: va.st ? [va.st] : [], email: u.email || '', name: (real?.data() as Member | undefined)?.name || displayName(u) };
        setViewAsState(va);
        setCompanies([{ id: org.id, name: org.name, role: va.role }]);
        setOrg(org);
        setMember(mem);
        setStatus('ready');
        writeSession(u.uid, { companies: [{ id: org.id, name: org.name, role: va.role }], org, member: mem, viewAs: va, creator: isCreator.current } satisfies SavedSession);
        return;
      }
      // The company is gone (for example a removed demo): be yourself again.
      await setDoc(doc(f2.db, 'users', u.uid), { viewAs: null }, { merge: true }).catch(() => {});
    }
    setViewAsState(null);
    const ids = Array.from(new Set([...(p.orgIds || []), ...(p.orgId ? [p.orgId] : [])]));
    let netErr: unknown = null;
    const rows = (await Promise.all(ids.map(async (id) => {
      try {
        const [o, m] = await Promise.all([getDoc(doc(f2.db, 'orgs', id)), getDoc(doc(f2.db, 'orgs', id, 'members', u.uid))]);
        if (!o.exists() || !m.exists()) return null;
        return { org: { id, ...(o.data() as Omit<Org, 'id'>) }, member: { uid: u.uid, ...(m.data() as Omit<Member, 'uid'>) } };
      } catch (e) { if (netKind(e)) netErr = e; return null; }
    }))).filter(Boolean) as { org: Org; member: Member }[];
    if (my !== loadSeq.current) return;
    // No company came back because the connection dropped: not "no company" (the saved copy is used instead).
    if (!rows.length && netErr) throw netErr;
    // What this phone kept of companies the person has left (or was removed from) goes.
    if (!netErr) keepCachesOf(u.uid, rows.map((r) => r.org.id));
    setCompanies(rows.map((r) => ({ id: r.org.id, name: r.org.name, role: roleOf(r.member)! })));
    const target = want || p.orgId;
    let pick = rows.find((r) => r.org.id === target) || rows[0] || null;
    // The app creator can open any company, member or not.
    if (target && !rows.some((r) => r.org.id === target) && isCreator.current) {
      const o = await getDoc(doc(f2.db, 'orgs', target)).catch(() => null);
      if (o?.exists()) pick = { org: { id: target, ...(o.data() as Omit<Org, 'id'>) }, member: { uid: u.uid, role: 'owner', stationIds: [], email: u.email || '', name: u.displayName || 'App creator' } };
    }
    if (my !== loadSeq.current) return;
    if (!pick) { setOrg(null); setMember(null); setStatus('needsOrg'); return; }
    setOrg(pick.org);
    setMember(pick.member);
    setStatus('ready');
    writeSession(u.uid, { companies: rows.map((r) => ({ id: r.org.id, name: r.org.name, role: roleOf(r.member)! })), org: pick.org, member: pick.member, viewAs: null, creator: isCreator.current } satisfies SavedSession);
    if (p.orgId !== pick.org.id) setDoc(doc(f2.db, 'users', u.uid), { orgId: pick.org.id }, { merge: true }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!f) return;
    return onAuthStateChanged(f.auth, async (u) => {
      fbUser.current = u;
      if (!u) { setUser(null); setOrg(null); setMember(null); setCompanies([]); setCreator(false); setViewAsState(null); isCreator.current = false; setStatus('signedOut'); return; }
      setUser({ uid: u.uid, email: u.email || '', name: u.displayName || (u.email || '').split('@')[0] });
      // Without a connection: the company and role this phone had open, and the data it saw (lib/offline.ts),
      // after a moment, until the server answers; then everything loads again when the connection is back.
      const saved = await readSession<SavedSession>(u.uid);
      let fromSaved = false;
      const useSaved = () => {
        if (!saved || fbUser.current?.uid !== u.uid) return;
        fromSaved = true;
        isCreator.current = saved.creator; setCreator(saved.creator);
        setViewAsState(saved.viewAs); setCompanies(saved.companies); setOrg(saved.org); setMember(saved.member); setStatus('ready');
      };
      const early = setTimeout(useSaved, 3000);
      // Refresh the sign-in token so a newly given app creator claim shows up straight away.
      try { const t = await u.getIdTokenResult(true); isCreator.current = t.claims.creator === true; } catch { isCreator.current = saved?.creator ?? false; }
      if (!fromSaved) setCreator(isCreator.current);
      try {
        await load(u);
        clearTimeout(early);
      } catch (e) {
        clearTimeout(early);
        if (saved && netKind(e)) {
          if (!fromSaved) useSaved();
          // Load properly once the connection is back: tried every 30 s, sooner when the phone says it may be back.
          let seq = loadSeq.current;
          (async () => {
            for (;;) {
              await nap(30_000);
              // Signed out, or loaded since (switching company, joining): nothing left to do.
              if (fbUser.current?.uid !== u.uid || loadSeq.current !== seq) return;
              try { await load(u); return; } catch (e2) { if (!netKind(e2)) return; seq = loadSeq.current; }
            }
          })();
        } else if (!fromSaved) setStatus('needsOrg');
      }
      // If this phone has notifications on, they go to whoever is signed in now.
      refreshPush(u.uid);
      loadWebUrl();
    });
  }, [f, load]);

  // Without a connection, signing in (or up) waits and tries again by itself: nothing is typed twice.
  const signIn = useCallback(async (email: string, password: string) => {
    await retrying(() => signInWithEmailAndPassword(fb()!.auth, email.trim(), password));
  }, []);
  const signUp = useCallback(async (email: string, password: string, name: string) => {
    let lost = false;
    const cred = await retrying(() => createUserWithEmailAndPassword(fb()!.auth, email.trim(), password), { onWait: (on) => { if (on) lost = true; } })
      .catch(async (e) => {
        // Made by a try whose answer got lost: sign in to it.
        if (lost && (e as { code?: string })?.code === 'auth/email-already-in-use') return signInWithEmailAndPassword(fb()!.auth, email.trim(), password);
        throw e;
      });
    if (name.trim()) await updateProfile(cred.user, { displayName: name.trim() });
    setUser({ uid: cred.user.uid, email: cred.user.email || '', name: name.trim() || (cred.user.email || '').split('@')[0] });
  }, []);

  /**
   * A new company with its first station and 30 days free; the person becomes its owner. Made by the server
   * (createCompany), which records the trial and the accepted terms and tells the app creator.
   */
  const createOrg = useCallback(async (company: string, station: string, accepted: string | null = null, o: CreateOrgOptions = {}) => {
    const u = fb()!.auth.currentUser || fbUser.current!;
    const r = await ai.createCompany({
      company: company.trim(), station: station.trim(), mainStation: t('Main station'), name: o.name || displayName(u),
      source: signupIntent.signup ? 'website' : 'app', plan: o.plan ?? signupIntent.plan, terms: accepted,
      ...(o.payments ? { payments: true, interval: o.interval || 'month' } : {}),
    });
    // With payments the card comes next (components/plansetup.tsx), and the company opens after it.
    if (o.open === false) return r.orgId;
    signupDone();
    await load(u, r.orgId);
    return r.orgId;
  }, [load]);

  const joinWithLink = useCallback(async (token: string, details: JoinDetails) => {
    const u = fb()!.auth.currentUser || fbUser.current!;
    const r = await ai.acceptInvite({ token, details });
    // The server set the display name; refresh so the app shows it.
    await u.reload().catch(() => {});
    setUser({ uid: u.uid, email: u.email || '', name: u.displayName || [details.firstName, details.lastName].join(' ') });
    await load(u, r.orgId);
    return r;
  }, [load]);

  const openDemo = useCallback(async (fresh = false) => {
    const u = fb()!.auth.currentUser || fbUser.current!;
    if (fresh) setStatus('loading');
    const r = await ai.createDemoCompany(fresh ? { fresh: true } : {}).catch(async (e) => { if (fresh) await load(u).catch(() => setStatus('needsOrg')); throw e; });
    await load(u, r.orgId);
  }, [load]);

  const removeDemoFn = useCallback(async () => {
    const u = fbUser.current!;
    if (!orgRef.current?.demo) return;
    setStatus('loading');
    try { await ai.deleteDemoCompany({ orgId: orgRef.current.id }); } finally { await load(u).catch(() => setStatus('needsOrg')); }
  }, [load]);

  const switchOrg = useCallback(async (orgId: string) => {
    const u = fbUser.current;
    if (!u) return;
    setStatus('loading');
    try { await load(u, orgId); } catch { setStatus('needsOrg'); }
  }, [load]);

  const setViewAs = useCallback(async (r: Role | null, stationId?: string | null) => {
    const next: ViewAs | null = r && orgRef.current ? { org: orgRef.current.id, role: r, st: r === 'owner' ? null : stationId || null } : null;
    if (next && next.role !== 'owner' && !next.st) throw new Error(t('Pick a station.'));
    if (!fb()) {
      setViewAsState(next);
      setMember(next ? { ...LOCAL_MEMBER, role: next.role, stationIds: next.st ? [next.st] : [] } : LOCAL_MEMBER);
      AsyncStorage.setItem('fc.viewAs', JSON.stringify(next)).catch(() => {});
      return;
    }
    const u = fbUser.current, o = orgRef.current;
    if (!u || !o || !isCreator.current) return;
    setStatus('loading');
    try {
      await setDoc(doc(fb()!.db, 'users', u.uid), { viewAs: next }, { merge: true });
    } finally {
      await load(u, o.id).catch(() => setStatus('needsOrg'));
    }
  }, [load]);

  const resetPassword = useCallback(async (email: string, back?: string) => {
    const send = (url?: string) => retrying(() => sendPasswordResetEmail(fb()!.auth, email.trim(), url ? { url } : undefined));
    // A page Firebase doesn't allow to return to (its address isn't an authorised domain) still gets the email, without the way back.
    // The same answer whether or not the email has an account: the screen must not tell who is registered.
    const quiet = (e: unknown) => { if ((e as { code?: string })?.code !== 'auth/user-not-found') throw e; };
    await send(back).catch((e) => {
      if (back && /unauthorized-continue-uri|invalid-continue-uri/.test(String((e as { code?: string })?.code))) return send().catch(quiet);
      return quiet(e);
    });
  }, []);
  const signOut = useCallback(async () => {
    if (!fb()) return;
    const uid = fbUser.current?.uid;
    // Whatever goes wrong before it, the person is signed out (product owner, 2026-11-22), within a few seconds.
    try {
      // This phone stops getting this person's notifications (without a connection it can't say so: not waited for).
      if (uid) await Promise.race([forgetPush(uid).catch(() => {}), nap(3000)]);
      // What this phone kept for an offline start goes too (a shared phone). Unsent changes stay for their next sign-in.
      if (uid) await Promise.race([clearCaches(uid), nap(3000)]);
    } catch { /* signed out below all the same */ }
    await fbSignOut(fb()!.auth);
  }, []);

  const deleteAccount = useCallback(async (password: string) => {
    const f2 = fb(), u = f2?.auth.currentUser;
    // Never no answer at all (blind test, cause 5.6): signed out meanwhile, or an account without an email.
    if (!f2 || !u?.email) throw new Error('Something went wrong. Try again.');
    // A fresh sign-in, so the server knows the password was entered just now.
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, password));
    await ai.deleteAccount({});
    // Photos, videos and changes still waiting on this phone would never go anywhere now; the saved copy goes too.
    await outbox.forget(u.uid).catch(() => {});
    await clearCaches(u.uid).catch(() => {});
    await fbSignOut(f2.auth).catch(() => {});
  }, []);

  // Photos and videos waiting on this phone (lib/outbox.ts) go up for the person signed in.
  const uid = user?.uid ?? null;
  useEffect(() => { if (mode === 'firebase') startOutbox(uid); }, [mode, uid]);

  orgRef.current = org;
  const role = roleOf(member);
  const tier: Tier = mode === 'local' ? localTier : (org?.aiTier || 'quick');
  const setTier = useCallback(async (tier: Tier) => {
    if (mode === 'local') { setLocalTier(tier); AsyncStorage.setItem('fc.tier', tier).catch(() => {}); return; }
    if (!org || role !== 'owner') return;
    await sendWrite('update', ['orgs', org.id], { aiTier: tier }, { title: t('The AI model') });
    setOrg((o) => (o && o.id === org.id ? { ...o, aiTier: tier } : o));
  }, [mode, org, role]);
  // Only the app creator switches the comparison (the rules refuse it from anyone else).
  const aiCompare = mode === 'firebase' && org?.aiCompare !== false;
  const setAiCompare = useCallback(async (on: boolean) => {
    if (mode !== 'firebase' || !org || !creator || viewAs) return;
    await sendWrite('update', ['orgs', org.id], { aiCompare: on }, { title: t('Automatic damage comparison') });
    setOrg((o) => (o && o.id === org.id ? { ...o, aiCompare: on } : o));
  }, [mode, org, creator, viewAs]);
  // Test photos (ROLES.md): only in a demo company, switched by the app creator (the rules and the server agree).
  const testPhotos = mode === 'firebase' && org?.demo === true && org.testPhotos === true;
  const setTestPhotos = useCallback(async (on: boolean) => {
    if (mode !== 'firebase' || org?.demo !== true || !creator || viewAs) return;
    await sendWrite('update', ['orgs', org.id], { testPhotos: on }, { title: t('Test photos') });
    setOrg((o) => (o && o.id === org.id ? { ...o, testPhotos: on } : o));
  }, [mode, org, creator, viewAs]);
  const staff = role === 'owner' || role === 'manager';
  const seesAiStats = mode === 'local' ? !viewAs : creator && !viewAs;
  // Owners (and the app creator) read every station; managers and drivers only their own.
  const scopeKey = role === 'owner' ? '*' : (member?.stationIds || []).join(',');
  const driverOnly = role === 'driver' ? user?.uid || null : null;
  const store = useMemo(() => {
    if (status !== 'ready') return null;
    if (mode === 'local') return makeStore(null);
    return makeStore(org?.id || null, scopeKey === '*' ? null : scopeKey ? scopeKey.split(',') : [], driverOnly);
  }, [status, mode, org?.id, scopeKey, driverOnly]);

  // The lists the app writes itself come with what waits on this phone laid over them (outboxcore.ts), so a change shows
  // at once also where Firestore doesn't have the record: the app opened without a connection, or a change in another tab.
  const unsent = useUnsent();
  const orgNow = org?.id;
  const [stations0, setStations] = useState<Station[]>([]);
  const stations = useMemo(() => { const l = withWaiting(stations0, unsent, orgNow, 'stations'); return l === stations0 ? l : [...l].sort((a, b) => a.createdAt - b.createdAt); }, [stations0, unsent, orgNow]);
  const [vehicles0, setVehicles] = useState<Vehicle[]>([]);
  // A van the driver dropped off isn't theirs any more, also while the list is behind.
  const ended = useEndedHandovers();
  const vehicles = useMemo(() => withoutEnded(withWaiting(vehicles0, unsent, orgNow, 'vehicles'), ended, driverOnly), [vehicles0, unsent, orgNow, ended, driverOnly]);
  const [walks, setWalks] = useState<Walkaround[]>([]);
  const [checks0, setChecks] = useState<Check[]>([]);
  const checks = useMemo(() => withWaiting(checks0, unsent, orgNow, 'checks'), [checks0, unsent, orgNow]);
  const [scans, setScans] = useState<Scan[]>([]);
  const [usage, setUsage] = useState<CheckUsage[]>([]);
  const [compares, setCompares] = useState<Compare[]>([]);
  const [details0, setDetails] = useState<VehicleDetails[]>([]);
  const details = useMemo(() => withWaiting(details0, unsent, orgNow, 'vehicleDetails'), [details0, unsent, orgNow]);
  const [costs0, setCosts] = useState<VehicleCosts[]>([]);
  const costs = useMemo(() => withWaiting(costs0, unsent, orgNow, 'vehicleCosts'), [costs0, unsent, orgNow]);
  const [records0, setRecords] = useState<DriverRecord[]>([]);
  const records = useMemo(() => withWaiting(records0, unsent, orgNow, 'driverRecords'), [records0, unsent, orgNow]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [routineDone, setRoutineDone] = useState<RoutineDone[]>([]);
  const [appointments, setAppointments] = useState<ServiceAppointment[]>([]);
  const [reviewDone0, setReviewDone] = useState<ReviewDone[]>([]);
  const reviewDone = useMemo(() => withWaiting(reviewDone0, unsent, orgNow, 'reviewDone'), [reviewDone0, unsent, orgNow]);
  const [ownRecord, setOwnRecord] = useState<DriverRecord | null>(null);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [videos, setVideos] = useState<Video[]>([]);
  const [names, setNames] = useState<NameRow[]>([]);
  const [loaded, setLoaded] = useState({ vehicles: false, walks: false, checks: false, scans: false, stations: false });
  const [dataError, setDataError] = useState<string | null>(null);
  // Shown from this phone's saved copy (no connection yet): when that copy was made (lib/offline.ts).
  const [offlineAt, setOfflineAt] = useState<number | null>(null);
  // Per person, company, role and stations: a copy saved with other rights is never shown.
  const cacheKey = store?.mode === 'firebase' && user?.uid && role ? `${user.uid}-${store.orgId}-${role}-${shortHash(scopeKey)}` : null;
  const liveData = useRef(false);
  useEffect(() => {
    setStations([]); setVehicles([]); setWalks([]); setChecks([]); setScans([]); setUsage([]); setDetails([]); setAssignments([]); setVideos([]);
    setCosts([]); setRecords([]); setTours([]); setPurchases([]); setRoutines([]); setRoutineDone([]); setOwnRecord(null); setNames([]); setAppointments([]); setReviewDone([]);
    setLoaded({ vehicles: false, walks: false, checks: false, scans: false, stations: false });
    setDataError(null);
    setOfflineAt(null);
    liveData.current = false;
    if (!store) return;
    // A list the server refused: it answered, so that isn't "No connection" (the strip isn't shown for it).
    let refused = false;
    const err = () => { refused = true; setOfflineAt(null); setDataError(t('Couldn\'t load the fleet data. Reopen the app.')); };
    // Until the server answers, what this phone saw last is shown, with what Firestore has here laid over it.
    const saved: Partial<Record<CacheName, { id: string }[]>> = {};
    const now: Partial<Record<CacheName, { id: string }[]>> = {};
    const sets: Partial<Record<CacheName, (rows: never[]) => void>> = {};
    // Lists the server has answered: the saved copy never goes over them (it may arrive after them).
    const live = new Set<CacheName>();
    let gone = false;
    // The connection lost while the app is open (blind test, 26 Nov 2026, cause 3b: the strip didn't come): the vans'
    // list goes back to this phone's copy (Firestore says so once it knows) or the browser says it's offline. Said
    // after 2 s, so a blip isn't; gone as soon as the server answers again or the browser is back online, and what
    // waits on the phone is tried at once (wake).
    let lostTimer: ReturnType<typeof setTimeout> | null = null;
    let wasLost = false;
    const lost = () => {
      if (lostTimer || gone) return;
      lostTimer = setTimeout(() => {
        lostTimer = null;
        if (gone || refused) return;
        wasLost = true;
        setOfflineAt((x) => x ?? Date.now());
      }, 2000);
    };
    const back = (live: boolean) => {
      if (lostTimer) { clearTimeout(lostTimer); lostTimer = null; }
      if (wasLost && live) wake();
      wasLost = false;
      setOfflineAt(null);
    };
    const take = <T extends { id: string }>(name: CacheName, set: (rows: T[]) => void, done?: () => void) => {
      sets[name] = set as (rows: never[]) => void;
      return (rows: T[], meta?: { fromCache: boolean }) => {
        if (meta?.fromCache && name === 'vehicles' && liveData.current) lost();
        if (!meta?.fromCache) {
          live.add(name);
          delete saved[name];
          if (name === 'vehicles') { liveData.current = true; back(true); }
        }
        now[name] = rows;
        const s0 = saved[name] as T[] | undefined;
        set(s0 ? overlay(s0, rows) : rows);
        if (!meta?.fromCache || s0) done?.();
      };
    };
    if (cacheKey) {
      readCache<{ at: number; data: Partial<Record<CacheName, { id: string }[]>> }>(cacheKey).then((c) => {
        if (gone || !c || liveData.current) return;
        for (const name of Object.keys(c.data) as CacheName[]) {
          const rows = c.data[name];
          if (!rows || !sets[name] || live.has(name)) continue;
          saved[name] = rows;
          (sets[name] as (r: { id: string }[]) => void)(overlay(rows, now[name] || []));
        }
        setLoaded({ vehicles: true, walks: true, checks: true, scans: true, stations: true });
        // Said only when the server doesn't answer soon (not for the moment before it does). It goes as soon as the
        // server has confirmed the vans, also when they are the same as on this phone (lib/store.ts asks to hear that).
        setTimeout(() => { if (!gone && !liveData.current && !refused) setOfflineAt(c.at); }, 4000);
      });
    }
    const subs = [
      store.stations.subscribe(take('stations', (r: Station[]) => setStations(r.slice().sort((a, b) => a.createdAt - b.createdAt)), () => setLoaded((l) => ({ ...l, stations: true }))), err),
      store.vehicles.subscribe(take('vehicles', setVehicles, () => setLoaded((l) => ({ ...l, vehicles: true }))), err),
      store.walks.subscribe(take('walks', setWalks, () => setLoaded((l) => ({ ...l, walks: true }))), err),
      store.checks.subscribe(take('checks', setChecks, () => setLoaded((l) => ({ ...l, checks: true }))), err),
      store.assignments.subscribe(take('assignments', setAssignments), () => {}),
      store.videos.subscribe(take('videos', setVideos), () => {}),
      store.tours.subscribe(take('tours', setTours), () => {}),
      store.purchases.subscribe(take('purchases', setPurchases), () => {}),
      store.routines.subscribe(take('routines', setRoutines), () => {}),
      store.routineDone.subscribe(take('routineDone', setRoutineDone), () => {}),
    ];
    // The business side of the vans and the driver records: owners and managers (the rules refuse drivers).
    if (staff) {
      subs.push(store.details.subscribe(take('details', setDetails), () => {}));
      subs.push(store.records.subscribe(take('records', setRecords), () => {}));
      subs.push(store.appointments.subscribe(take('appointments', setAppointments), () => {}));
      subs.push(store.reviewDone.subscribe(take('reviewDone', setReviewDone), () => {}));
    }
    // The people's names (also of those who left), to show who had a van or did a check: owners and managers only.
    if (staff && store.mode === 'firebase') {
      const got = take<NameRow>('names', setNames);
      let fromCache: boolean | null = null;
      subs.push(onSnapshot(collection(fb()!.db, 'orgs', store.orgId, 'names'), { includeMetadataChanges: true }, (snap) => {
        const same = fromCache === snap.metadata.fromCache && !snap.docChanges().length;
        fromCache = snap.metadata.fromCache;
        if (!same) got(snap.docs.map((d) => ({ id: d.id, name: String(d.data().name || '') })), { fromCache });
      }, (e) => console.warn('The list names was refused:', e)));
    }
    // What the vans cost: owners only.
    if (role === 'owner') subs.push(store.costs.subscribe(take('costs', setCosts), () => {}));
    // Everyone reads their own driver record (licence checks and briefings are about them).
    const uid = user?.uid;
    if (store.mode === 'firebase' && uid && !staff) {
      const got = take<DriverRecord>('records', (rows) => setOwnRecord(rows.find((r) => r.id === uid) || null));
      subs.push(onSnapshot(doc(fb()!.db, 'orgs', store.orgId, 'driverRecords', uid), { includeMetadataChanges: true },
        (d) => got(d.exists() ? [{ ...(d.data() as Omit<DriverRecord, 'id'>), id: d.id }] : [], { fromCache: d.metadata.fromCache }), () => setOwnRecord(null)));
    }
    // The company's plan (billing, which the server writes from Stripe) and the vans counted for it, as they change.
    // Test photos too: switched off, "Choose photo" goes from phones that are already open.
    if (store.mode === 'firebase') {
      const orgId = store.orgId;
      subs.push(onSnapshot(doc(fb()!.db, 'orgs', orgId), (d) => {
        const x = d.data() as Partial<Org> | undefined;
        if (x) setOrg((o) => (o && o.id === orgId && (o.billing !== x.billing || o.fleetSize !== x.fleetSize || o.testPhotos !== x.testPhotos) ? { ...o, billing: x.billing, fleetSize: x.fleetSize, testPhotos: x.testPhotos } : o));
      }, () => {}));
    }
    // Type scans and AI speed and cost: only the app creator reads them (the rules refuse everyone else).
    if (seesAiStats) {
      subs.push(store.scans.subscribe((r) => { setScans(r); setLoaded((l) => ({ ...l, scans: true })); }, err));
      subs.push(store.usage.subscribe((r) => setUsage(r), () => {}));
      if (store.mode === 'firebase') subs.push(store.compares.subscribe((r) => setCompares(r), () => {}));
    } else { setLoaded((l) => ({ ...l, scans: true })); setCompares([]); }
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.addEventListener) {
      const off = () => lost();
      const on = () => back(false);
      window.addEventListener('offline', off);
      window.addEventListener('online', on);
      subs.push(() => { window.removeEventListener('offline', off); window.removeEventListener('online', on); });
    }
    return () => { gone = true; if (lostTimer) clearTimeout(lostTimer); subs.forEach((u) => u()); };
  }, [store, seesAiStats, staff, role, user?.uid, cacheKey]);
  // The saved copy follows the live data (only once the server answered, so an empty start never overwrites it).
  useEffect(() => {
    if (!cacheKey || !liveData.current) return;
    const timer = setTimeout(() => {
      const cut = <T,>(rows: T[]) => rows.slice(0, 300);
      writeCache(cacheKey, { at: Date.now(), data: {
        stations, vehicles, walks: cut(walks), checks: cut(checks), assignments: cut(assignments), videos: cut(videos), tours: cut(tours),
        purchases: cut(purchases), routines, routineDone: cut(routineDone), details, records: ownRecord ? [ownRecord] : records, costs, names, appointments: cut(appointments),
        // All of the follow-ups marked done: a shortened list would bring cleared items back on an offline start.
        reviewDone,
      } });
    }, 3000);
    return () => clearTimeout(timer);
  }, [cacheKey, stations, vehicles, walks, checks, assignments, videos, tours, purchases, routines, routineDone, details, records, ownRecord, costs, names, appointments, reviewDone]);
  // For the app creator: each check with its AI speed and cost filled in.
  const checksShown = useMemo(() => {
    if (!seesAiStats || !usage.length) return checks;
    const by = new Map(usage.map((u) => [u.checkId || u.id, u]));
    return checks.map((k) => {
      const u = by.get(k.id);
      if (!u) return k;
      return { ...k, pass1: u.pass1, pass2: u.pass2, spots: k.spots.map((p, j) => (p.verdict ? { ...p, verdict: { ...p.verdict, ms: u.spotMs?.[j] ?? null } } : p)) };
    });
  }, [checks, usage, seesAiStats]);

  // A company made before stations existed: the owner's first visit moves it onto a "Main station".
  const migrating = useRef<string | null>(null);
  useEffect(() => {
    if (mode !== 'firebase' || status !== 'ready' || !org || org.stationsReady || role !== 'owner' || migrating.current === org.id) return;
    migrating.current = org.id;
    ai.setupStations({ orgId: org.id })
      .then(() => { setOrg((o) => (o && o.id === org.id ? { ...o, stationsReady: true } : o)); if (fbUser.current) load(fbUser.current, org.id).catch(() => {}); })
      .catch(() => { migrating.current = null; });
  }, [mode, status, org, role, load]);

  const myStations = useMemo(() => {
    if (mode === 'local' || role === 'owner') return stations;
    const ids = member?.stationIds || [];
    return stations.filter((st) => ids.includes(st.id));
  }, [stations, member, role, mode]);
  const stationName = useCallback((id: string | null | undefined) => {
    const st = stations.find((x) => x.id === (id || (mode === 'local' ? LOCAL_STATION : '')));
    return st ? st.name : id ? t('Unknown station') : t('No station');
  }, [stations, mode]);
  const runs = useCallback((stationId: string | null | undefined) => {
    if (role === 'owner') return true;
    return role === 'manager' && !!stationId && (member?.stationIds || []).includes(stationId);
  }, [role, member]);

  const setOrgSettings = useCallback(async (patch: Partial<Pick<Org, 'dashScans' | 'licenceCheckMonths'>>) => {
    if (!org || role !== 'owner') return;
    const full: Record<string, unknown> = { ...patch };
    if ('dashScans' in patch) { full.dashScansBy = user?.name || ''; full.dashScansAt = Date.now(); }
    if (mode === 'firebase') await sendWrite('update', ['orgs', org.id], full, { title: t('A company setting') });
    setOrg((o) => (o && o.id === org.id ? { ...o, ...full } : o));
  }, [org, role, mode, user?.name]);
  const myRecord = useMemo(() => (staff ? records.find((r) => r.id === user?.uid) || null : ownRecord), [staff, records, ownRecord, user?.uid]);
  const myVan = useMemo(() => vehicles.find((v) => !v.retired && v.assignedTo?.driverId === user?.uid) || null, [vehicles, user?.uid]);
  const vanById = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);
  const vanNameOf = useCallback<Session['vanName']>((x) => {
    if (!x) return '';
    const v = x.vehicleId ? vanById.get(x.vehicleId) : undefined;
    if (v) return vanName(v);
    return x.vehicleId !== undefined ? vanName({ plate: x.plate, name: x.vehicleName ?? x.name }) : vanName(x);
  }, [vanById]);
  const value: Session = {
    status, mode, user, creator: creator && !viewAs, canViewAs: mode === 'local' || creator, tryOut: mode === 'firebase' && creator, viewAs, setViewAs, companies, org, member, role, staff, myStations, stations, stationName, vanName: vanNameOf, runs,
    store, vehicles, walks, checks: checksShown, scans, seesAiStats, details, costs, records, tours, purchases, routines, routineDone, myRecord, names, appointments, reviewDone, setOrgSettings, assignments, videos, myVan, offlineAt, loaded, dataError, tier, setTier,
    aiCompare, setAiCompare, testPhotos, setTestPhotos, compares: seesAiStats ? compares : [],
    signIn, signUp, createOrg, joinWithLink, openDemo, removeDemo: removeDemoFn, switchOrg, resetPassword, signOut, deleteAccount,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
