import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  collection, deleteDoc, doc, limit, onSnapshot, or, orderBy, query, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';

import { fb } from './firebase';
import { N_, t } from './i18n';
import { newId } from './images';
import { freeBytes } from './keep';
import { netKind, retrying } from './net';
import type { AccountCompany, Assignment, BillingConfig, BillingStarted, OfferInput, Org, BuyKind, Check, CheckUsage, CmpSummary, Compare, DashValues, Purchase, ReceiptRead, DriverRecord, IdentifyResult, Incident, Tour, VehicleCosts, VehicleDetails, DriverLink, Invite, InvitePeek, JoinDetails, Role, Routine, ReviewDone, RoutineDone, RoutineHow, RoutineTodo, Scan, ServiceAppointment, Spot, Station, Tier, Usage, Vehicle, Verdict, Video, Walkaround } from './types';

export interface Coll<T extends { id: string }> {
  /** `fromCache`: only what this phone has (no connection yet), not confirmed by the server. */
  subscribe(cb: (rows: T[], meta?: { fromCache: boolean }) => void, onError?: (e: unknown) => void): () => void;
  add(data: Omit<T, 'id'>, id?: string): Promise<string>;
  update(id: string, patch: Partial<T>): Promise<void>;
  remove(id: string): Promise<void>;
}

/* ---------- Firestore ---------- */
/**
 * Record writes go through the outbox once it's loaded (lib/outbox.ts sets this): shown at once, kept on the phone
 * and sent by themselves, also after the app was closed without a connection.
 */
type Writer = (op: 'set' | 'update' | 'delete', path: string[], data: Record<string, unknown> | null,
  about: { title: string; vehicleId?: string | null; personId?: string | null }) => Promise<unknown>;
let writer: Writer | null = null;
export function setWriter(w: Writer) { writer = w; }
const WRITE_TITLE: Record<string, string> = {
  vehicles: N_('A change to a van'), vehicleDetails: N_('A change to van details'), vehicleCosts: N_('A change to van costs'),
  driverRecords: N_('A change to a driver record'), incidents: N_('An incident'), checks: N_('A damage review'),
  scans: N_('An answer about the vehicle type'), walkarounds: N_('A walk-around'), stations: N_('A change to a station'),
  reviewDone: N_('A follow-up in Review'),
};
/** How many of a list the app reads, newest first. Follow-ups marked done hide open items, so more of them are kept. */
const MOST: Record<string, number> = { reviewDone: 1000 };
function aboutWrite(name: string, id: string, data: Record<string, unknown> | null) {
  const van = ['vehicles', 'vehicleDetails', 'vehicleCosts'].includes(name) ? id : typeof data?.vehicleId === 'string' ? data.vehicleId : null;
  const person = name === 'driverRecords' ? id : typeof data?.driverId === 'string' ? data.driverId : null;
  return { title: t(WRITE_TITLE[name] || N_('A change')), vehicleId: van, personId: person };
}
/**
 * A company collection. With `stations`, only records of those stations are read: managers and
 * drivers may only query their own stations (the rules check it), owners read everything.
 */
/** mineField: the field that says it's the person's; with several, the records where any of them does. */
function fsColl<T extends { id: string }>(orgId: string, name: string, stations: string[] | null = null, mine: string | null = null, mineField: string | string[] = 'driverId'): Coll<T> {
  const f = fb()!;
  const base = collection(f.db, 'orgs', orgId, name);
  const most = MOST[name] || 500;
  return {
    subscribe(cb, onError) {
      if (stations && !stations.length && !mine) { cb([]); return () => {}; }
      const q = mine
        ? Array.isArray(mineField)
          ? query(base, or(...mineField.map((f) => where(f, '==', mine))), orderBy('createdAt', 'desc'), limit(most))
          : query(base, where(mineField, '==', mine), orderBy('createdAt', 'desc'), limit(most))
        : stations
          ? query(base, where('stationId', 'in', stations.slice(0, 30)), orderBy('createdAt', 'desc'), limit(most))
          : query(base, orderBy('createdAt', 'desc'), limit(most));
      // Asked with metadata changes, so the app hears when the server has confirmed a list it first got from this
      // phone's copy. Without them an unchanged list (no vans yet, or the same vans after the lists were asked
      // again in the same session) stays "from this phone" for good, and the app said "No connection" on a working
      // one. What changes neither the rows nor that (a write being confirmed) is left out.
      let fromCache: boolean | null = null;
      return onSnapshot(q, { includeMetadataChanges: true },
        (snap) => {
          const same = fromCache === snap.metadata.fromCache && !snap.docChanges().length;
          fromCache = snap.metadata.fromCache;
          if (!same) cb(snap.docs.map((d) => ({ ...(d.data() as Omit<T, 'id'>), id: d.id }) as T), { fromCache });
        },
        // The server refused the list (the rules, or an index that's missing in firestore.indexes.json): it never
        // comes by itself, so it's said in the console even where the screen has nothing to show for it.
        (e) => { console.warn(`The list ${name} was refused:`, e); onError?.(e); });
    },
    async add(data, id) {
      const ref = id ? doc(base, id) : doc(base);
      const d = stripUndefined(data as object) as Record<string, unknown>;
      if (writer) await writer('set', ['orgs', orgId, name, ref.id], d, aboutWrite(name, ref.id, d));
      else await setDoc(ref, d);
      return ref.id;
    },
    async update(id, patch) {
      const d = stripUndefined(patch as object) as Record<string, unknown>;
      if (writer) await writer('update', ['orgs', orgId, name, id], d, aboutWrite(name, id, d));
      else await updateDoc(doc(base, id), d);
    },
    async remove(id) {
      if (writer) await writer('delete', ['orgs', orgId, name, id], null, aboutWrite(name, id, null));
      else await deleteDoc(doc(base, id));
    },
  };
}
function stripUndefined<T extends object>(o: T): T {
  return JSON.parse(JSON.stringify(o)) as T;
}

/* ---------- this phone only (no Firebase config yet) ---------- */
const memo = new Map<string, Coll<any>>();
export const LOCAL_STATION = 'local';
function localColl<T extends { id: string } & { createdAt: number }>(name: string, seed: T[] = []): Coll<T> {
  const hit = memo.get(name);
  if (hit) return hit as Coll<T>;
  const key = 'fc.local.' + name;
  let rows: T[] | null = null;
  const subs = new Set<(r: T[]) => void>();
  const load = async () => {
    if (rows) return rows;
    try { rows = JSON.parse((await AsyncStorage.getItem(key)) || 'null') as T[] | null; } catch { rows = null; }
    if (!rows) rows = seed.slice();
    return rows;
  };
  const save = async () => {
    rows!.sort((a, b) => b.createdAt - a.createdAt);
    try { await AsyncStorage.setItem(key, JSON.stringify(rows)); } catch { /* storage full or blocked */ }
    subs.forEach((s) => s(rows!.slice()));
  };
  const c: Coll<T> = {
    subscribe(cb) { subs.add(cb); load().then((r) => cb(r.slice())); return () => { subs.delete(cb); }; },
    async add(data, id) { await load(); const row = { ...(data as object), id: id || newId() } as T; rows!.push(row); await save(); return row.id; },
    async update(id, patch) { await load(); rows = rows!.map((r) => (r.id === id ? { ...r, ...patch } : r)); await save(); },
    async remove(id) { await load(); rows = rows!.filter((r) => r.id !== id); await save(); },
  };
  memo.set(name, c);
  return c;
}

export interface Store {
  mode: 'firebase' | 'local';
  orgId: string;
  stations: Coll<Station>;
  vehicles: Coll<Vehicle>;
  walks: Coll<Walkaround>;
  checks: Coll<Check>;
  scans: Coll<Scan>;
  /** Contract, insurance and deadlines of vans: owners and the station's managers only. */
  details: Coll<VehicleDetails>;
  /** What each van costs: owners only. */
  costs: Coll<VehicleCosts>;
  /** Driver records (licence, employment, briefings, emergency contact): owners and the station's managers. */
  records: Coll<DriverRecord>;
  /** Accidents, fines and complaints: owners and the station's managers. */
  incidents: Coll<Incident>;
  /** Tours from dashboard photos: the station's for owners and managers, their own for drivers. */
  tours: Coll<Tour>;
  /** AI speed and cost of damage checks: the app creator only. */
  usage: Coll<CheckUsage>;
  /** The automatic damage comparisons, frame by frame, with time and cost: the app creator only. */
  compares: Coll<Compare>;
  /** Recent van assignments: the station's for owners and managers, their own for drivers. */
  assignments: Coll<Assignment>;
  /** Recent handover videos: the station's for owners and managers, the ones they recorded for drivers. */
  videos: Coll<Video>;
  /** Refuels, washes and parts: the station's for owners and managers, their own for everyone else. */
  purchases: Coll<Purchase>;
  /** Checks for drivers: everyone in the company reads them; the server writes them. */
  routines: Coll<Routine>;
  /** Checks done: the station's for owners and managers, their own for drivers. */
  routineDone: Coll<RoutineDone>;
  /** Service appointments at the garage: owners and the station's managers (the rules refuse drivers). */
  appointments: Coll<ServiceAppointment>;
  /** Follow-ups marked done in Review: owners and the station's managers (the rules refuse drivers). */
  reviewDone: Coll<ReviewDone>;
}

/**
 * `scope`: the stations this person may read, or null for everything (owner, app creator).
 * `driverId`: set for drivers, who only read their own assignments.
 */
export function makeStore(orgId: string | null, scope: string[] | null = null, driverId: string | null = null): Store {
  if (fb() && orgId) {
    // Drivers: only the van they have, the walk-arounds they took and the checks of their own photos (blind test,
    // 26 Nov 2026, cause 3a; firestore.rules). The van's earlier walk-arounds and checks: useVanRecords.
    return { mode: 'firebase', orgId, stations: fsColl(orgId, 'stations'), vehicles: fsColl(orgId, 'vehicles', scope, driverId, 'assignedTo.driverId'),
      walks: fsColl(orgId, 'walkarounds', scope, driverId, 'createdBy'), checks: fsColl(orgId, 'checks', scope, driverId, ['walkBy', 'createdBy']), scans: fsColl(orgId, 'scans'), usage: fsColl(orgId, 'checkUsage'), compares: fsColl(orgId, 'compares'), details: fsColl(orgId, 'vehicleDetails', scope),
      costs: fsColl(orgId, 'vehicleCosts'), records: fsColl(orgId, 'driverRecords', scope), incidents: fsColl(orgId, 'incidents', scope),
      tours: fsColl(orgId, 'tours', scope, driverId),
      assignments: fsColl(orgId, 'assignments', scope, driverId), videos: fsColl(orgId, 'videos', scope, driverId, 'by'),
      purchases: fsColl(orgId, 'purchases', scope, driverId, 'by'), routines: fsColl(orgId, 'routines'),
      routineDone: fsColl(orgId, 'routineDone', scope, driverId, 'by'), appointments: fsColl(orgId, 'serviceAppointments', scope),
      reviewDone: fsColl(orgId, 'reviewDone', scope) };
  }
  return { mode: 'local', orgId: 'local', stations: localColl<Station>('stations', [{ id: LOCAL_STATION, name: 'Main station', code: '', createdAt: 0 }]),
    vehicles: localColl('vehicles'), walks: localColl('walkarounds'), checks: localColl('checks'), scans: localColl('scans'), usage: localColl('checkUsage'), compares: localColl('compares'), details: localColl('vehicleDetails'),
    costs: localColl('vehicleCosts'), records: localColl('driverRecords'), incidents: localColl('incidents'), tours: localColl('tours'),
    assignments: localColl('assignments'), videos: localColl('videos'), purchases: localColl('purchases'), routines: localColl('routines'),
    routineDone: localColl('routineDone'), appointments: localColl('serviceAppointments'), reviewDone: localColl('reviewDone') };
}

/** What the server read from a dashboard photo, before the person confirms it. */
export interface DashRead {
  /** The van's km now (they never go down): a photo read lower is typed by the driver instead. */
  vanKm?: number | null;
  readId: string;
  values: DashValues;
  confidence: number | null;
  readable: boolean;
  issue: string | null;
  /** What saving it will do: start a tour, end one (whose), or just record the odometer. */
  will: 'start' | 'end' | 'end-start' | 'none';
  /** Whose tour it ends: owners and the station's managers only. */
  tourDriver: string | null;
  /** It ends another driver's tour (drivers get this, not the name). Missing from servers before 2026-11-20. */
  endsOther?: boolean;
  /** It ends the person's own tour with this photo (so the refuelling question applies). */
  endsMine: boolean;
  /** mine: the reader took it ("(you)", never their own name: blind test, cause 5.4). */
  last: { km: number; at: number; byName: string; mine?: boolean } | null;
  usage?: Usage;
}

/** What the server read from a photo of a document: what it is, and the details the record keeps (by field key). */
export interface DocRead {
  kind: string;
  title: string | null;
  readable: boolean;
  /** Drivers' documents: whether the name on it matches the person. */
  sameName: 'yes' | 'no' | 'unclear' | 'not shown' | null;
  notes: string | null;
  fields: { key: string; value: unknown; confidence: number | null; evidence: string }[];
  usage?: Usage;
}

/**
 * A fleet list read for adding the whole fleet at once (functions/src/fleetfile.ts, readFleetFile). Nothing is saved
 * yet: addVans saves the vans the person ticks. Values are by field key, as on the van's record (documents.ts).
 */
export interface FleetRow {
  /** The row's number in the reading (what addVans gets back), and where it is in the file. */
  i: number;
  at?: { table: string; row: number };
  plate: string;
  name: string | null;
  /** The station as the file writes it, and the station it matches (by name or code), if any. */
  station: string | null;
  stationId: string | null;
  /** Make, model and body as the file writes them; the type the AI gave that model (null: the person picks). */
  desc: string | null;
  make: string | null;
  model: string | null;
  cls: string | null;
  values: Record<string, unknown>;
  /** The van with this plate already in the fleet (it only gets the details it doesn't have yet). */
  have: string | null;
  retired: boolean;
  /** A van with this plate is at a station this person doesn't run: left out. */
  elsewhere: boolean;
}
export interface FleetRead {
  importId: string;
  kind: 'xlsx' | 'csv' | 'pdf' | 'image';
  rows: FleetRow[];
  /** The file's headings that were used, by field key. */
  columns: { key: string; heading: string }[];
  noPlate: number;
  twice: number;
  drivers: boolean;
  /** A PDF or photos with more than 300 vans: only the first 300 were read. */
  more: boolean;
  notes: string[];
  usage?: Usage;
}
export interface FleetAdded { added: number; filled: number; unchanged: number; elsewhere: number; stations: string[] }

/** Who to call about a refuel: the station's fleet managers (or the owners). */
export interface Contact { name: string; phone: string | null }
/** `why` in English; whyT and whyV to show it in the person's language: t(whyT, whyV). */
export type CardAnswer =
  | { result: 'match' | 'retake'; why: string; whyT?: string; whyV?: Record<string, string | number> }
  | { result: 'mismatch' | 'unclear' | 'missing'; why: string; whyT?: string; whyV?: Record<string, string | number>; people: Contact[] };

/* ---------- AI, through Cloud Functions so the API key stays on the server ---------- */
export class AiError extends Error {
  /** 'offline': the request didn't get through (no connection); 'flaky': the server was slow or busy. See lib/net.ts. */
  constructor(public code: string, message: string, public net: 'offline' | 'flaky' | null = null,
    /** The server's template and values (a take-over's refusal carries the handover it saw: outbox takeOver). */
    public details: { t?: unknown; v?: unknown } | null = null) { super(message); }
}
/** Sends one call to the server, once (no retry). Errors as AiError; `net` says whether the connection was the problem. */
export async function callServer<O>(name: string, input: object, timeout = 180000): Promise<O> {
  const f = fb();
  if (!f) throw new AiError('not-configured', t('AI checks need the Firebase backend. Finish the setup first.'));
  try {
    const res = await httpsCallable<object, O>(f.functions, name, { timeout })(input);
    return res.data;
  } catch (e) {
    const err = e as { code?: string; message?: string; details?: { t?: unknown; v?: unknown } };
    const code = (err.code || 'unknown').replace(/^functions\//, '');
    // The server sends its message's template and values, so it shows in the person's language.
    const d = err.details;
    const msg = d && typeof d.t === 'string' ? t(d.t, (d.v && typeof d.v === 'object' ? d.v : {}) as Record<string, string | number>) : aiMessage(code, err.message);
    // The SDK says "internal" with HTTP status 0 when the request never got an answer (no connection).
    // A repeat that found the first try still running (functions/src/once.ts) is asked again like without a connection.
    const stillRunning = !!(d?.v && typeof d.v === 'object' && (d.v as { wait?: unknown }).wait);
    const net = (code === 'internal' && /\[0\]\s*$/.test(err.message || '')) || stillRunning ? 'offline' : code === 'unavailable' || code === 'deadline-exceeded' ? 'flaky' : null;
    // What the server really said, for whoever looks into it (the person reads the text below).
    if (net !== 'offline') console.warn(`${name} failed:`, code, err.message || '');
    throw new AiError(code, net === 'offline' ? t('No connection. Try again when you have a signal.') : msg, net, d || null);
  }
}
/** A request id for a call (functions/src/once.ts): the server does a call with the same id only once. */
export const newRid = () => `r${newId()}${Math.random().toString(36).slice(2, 6)}`;
/**
 * A server call. It carries a request id and, without a connection, is sent again by itself (the same id, so the
 * server does it once) until it goes through: nobody has to tap twice. The strip above the tab bar says it's waiting.
 */
function call<I, O>(name: string, timeout = 180000) {
  return (input: I): Promise<O> => {
    const data = { ...(input as object), rid: (input as { rid?: string }).rid || newRid() };
    // A busy or slow server is asked once more (an AI reading costs each time), then the person hears about it.
    return retrying(() => callServer<O>(name, data, timeout), { flaky: 2 });
  };
}
export function aiMessage(code: string, raw?: string): string {
  // The functions send messages written for the driver (translated by their English text); the SDK's own messages
  // are just the code.
  if (raw && raw.length > 24 && !/^[a-z -]+$/i.test(raw)) return t(raw);
  switch (code) {
    case 'not-found': return t('The AI functions aren\'t deployed yet. Check that the GitHub deploy ran.');
    case 'unauthenticated': return t('Sign in again, then try again.');
    case 'permission-denied': return t('Your account isn\'t a member of this company.');
    case 'resource-exhausted': return t('Too many AI checks in a short time, or the Anthropic credit has run out.');
    case 'failed-precondition': return raw ? t(raw) : t('The AI service isn\'t set up. Add the ANTHROPIC_API_KEY secret.');
    case 'deadline-exceeded': return t('The AI took too long to answer. Try again.');
    // The server answered that it failed or is too busy: not the connection (a call that never got an answer is
    // 'offline' in callServer, with its own text, and is sent again by itself).
    case 'unavailable': case 'internal': return t('Something went wrong on the server. Try again.');
    // The SDK's own messages are just the code ("cancelled"): nothing to show a person.
    default: return raw && !/^[a-z _-]+$/i.test(raw) ? t(raw) : t('Something went wrong. Try again.');
  }
}

/**
 * What to tell the person when something they did failed. Never "check the connection" unless it is the connection:
 * without one, changes wait on the phone and uploads and readings try again by themselves (lib/outbox.ts,
 * lib/net.ts), so what does fail on a screen is nearly always something else: the server refused it, a photo
 * couldn't be opened, or the server itself failed.
 */
export function whyFailed(e: unknown): string {
  if (e instanceof AiError) return e.message;
  const code = String((e as { code?: unknown } | null)?.code || '');
  if (code.startsWith('photo/')) {
    const n = (e as { n?: unknown }).n;
    const num = typeof n === 'number' ? n : null;
    if (code === 'photo/nospace') {
      const free = typeof (e as { free?: unknown }).free === 'number' ? (e as { free: number }).free : freeBytes();
      return free != null
        ? t('Your phone is almost full ({mb} MB free). Free up some space, then try again.', { mb: Math.max(0, Math.round(free / 1048576)) })
        : t('Your phone is almost full. Free up some space, then try again.');
    }
    if (code === 'photo/missing') return num != null ? t('Photo {n} isn\'t on this phone any more. Take or add it again.', { n: num }) : t('A photo isn\'t on this phone any more. Take or add it again.');
    return num != null ? t('Couldn\'t open photo {n}.', { n: num }) : t('Couldn\'t open the photos.');
  }
  if (code === 'outbox/missing') return t('The photos or the video aren\'t on this phone any more.');
  if (code === 'permission-denied' || code === 'firestore/permission-denied') return t('This change was refused. Check that you still belong to this company and may change it.');
  if (code === 'not-found' || code === 'firestore/not-found') return t('What this change was for isn\'t there any more.');
  if (code === 'storage/unauthorized') return t('The upload was refused. Check that you still belong to this company, then try again.');
  if (code === 'storage/unauthenticated' || code === 'unauthenticated') return t('Sign in again, then try again.');
  if (code === 'storage/quota-exceeded') return t('The company\'s storage is full. Tell your fleet manager.');
  if (netKind(e) === 'offline') return t('No connection. Try again when you have a signal.');
  return t('Something went wrong. Try again.');
}
/** The same for a screen: the text for the person, and the real reason in the console for whoever looks into it. */
/**
 * The phone's own reason, shortened, when a photo couldn't be opened or kept (lib/images.ts photoError): shown in
 * small print under the message, so a report says what happened (tester, 8 Dec 2026). Null for everything else.
 */
export function failDetail(e: unknown): string | null {
  const c = e as { code?: unknown; detail?: unknown } | null;
  return c && typeof c.code === 'string' && c.code.startsWith('photo/') && c.code !== 'photo/nospace' && typeof c.detail === 'string' && c.detail ? c.detail : null;
}

export function failText(e: unknown, where: string): string {
  console.warn(`${where} failed:`, e);
  return whyFailed(e);
}

export const ai = {
  identify: call<{ orgId: string; scanId: string; paths: string[]; tier: Tier; stationId: string | null }, IdentifyResult>('identifyVehicle', 130000),
  findDamage: call<{ orgId: string; walkId: string; tier: Tier }, { checkId: string; spots: Spot[]; notVisible: string[]; usage?: Usage; model: string }>('findDamage', 310000),
  createInvite: call<{ orgId: string; role: 'manager' | 'driver'; stationId: string; count: number }, { invites: Invite[] }>('createInvite', 40000),
  peekInvite: call<{ token: string }, InvitePeek>('peekInvite', 20000),
  acceptInvite: call<{ token: string; details: JoinDetails }, { orgId: string; orgName: string; role: string; stationName: string; already: boolean }>('acceptInvite', 40000),
  driverLink: call<{ orgId: string; reset?: boolean }, DriverLink>('driverLink', 30000),
  reopenCompany: call<{ orgId: string }, { ok: true }>('reopenCompany', 30000),
  ownerLink: call<{ orgId: string }, { invite: { token: string; expiresAt: number } }>('ownerLink', 30000),
  requestToJoin: call<{ token: string; stationId: string; details: JoinDetails; lang?: string }, { orgId: string; orgName: string; stationName: string; again: boolean }>('requestToJoin', 40000),
  decideJoinRequest: call<{ orgId: string; uid: string; approve: boolean }, { ok: boolean; approved: boolean }>('decideJoinRequest', 30000),
  withdrawJoinRequest: call<{ orgId: string }, { ok: boolean }>('withdrawJoinRequest', 30000),
  createDemoCompany: call<{ fresh?: boolean }, { orgId: string; existed: boolean }>('createDemoCompany', 130000),
  createCompany: call<{ company: string; station: string; mainStation: string; name: string; source: 'website' | 'app'; plan: string | null; terms: string | null; payments?: boolean; interval?: 'month' | 'year' }, { orgId: string; trialEnd: number; needsCard?: boolean }>('createCompany', 40000),
  /** Payments (functions/src/payments.ts), on the web only. */
  billingConfig: call<{ offer?: string | null; orgId?: string | null }, BillingConfig>('billingConfig', 20000),
  billingTrial: call<{ orgId: string; offer: string; plan: string; interval: 'month' | 'year' }, { billing: NonNullable<Org['billing']>; trialEnd: number }>('billingTrial', 40000),
  billingStart: call<{ orgId: string; plan: string; interval: 'month' | 'year'; addon: boolean; offer: string | null; address: unknown; vatId: string }, BillingStarted>('billingStart', 70000),
  billingConfirm: call<{ orgId: string; setupIntent?: string | null }, { billing: Org['billing'] | null; next: { kind: 'setup' | 'payment'; clientSecret: string; amount: number } | null }>('billingConfirm', 70000),
  billingPortal: call<{ orgId: string }, { url: string }>('billingPortal', 40000),
  changePlan: call<{ orgId: string; plan?: string; interval?: 'month' | 'year'; addon?: boolean }, { billing: Org['billing'] | null; next: { kind: 'payment'; clientSecret: string; amount: number } | null }>('changePlan', 70000),
  setLaunchOffer: call<{ on?: boolean; yearly?: boolean }, { launchOffer: boolean; yearly: boolean }>('setLaunchOffer', 20000),
  saveOffer: call<Partial<OfferInput> & { code?: string; ended?: boolean }, { code: string; url: string }>('saveOffer', 20000),
  /** The AI test, app creator only (lib/aitestdata.ts has each action's input and answer). */
  aiTest: call<{ action: string } & Record<string, unknown>, unknown>('aiTest', 190000),
  assignVan: call<{ orgId: string; vehicleId: string; driverId: string | null }, { assignmentId: string | null; unchanged?: boolean; notified?: number }>('assignVan', 30000),
  retireVan: call<{ orgId: string; vehicleId: string; restore?: boolean }, { ok: boolean }>('retireVan', 30000),
  moveVan: call<{ orgId: string; vehicleId: string; stationId: string }, { ok: boolean }>('moveVan', 30000),
  removePerson: call<{ orgId: string; uid: string }, { ok: boolean }>('removePerson', 30000),
  setSelfAssign: call<{ orgId: string; stationId: string; on: boolean }, { ok: boolean }>('setSelfAssign', 30000),
  pickUpVan: call<{ orgId: string; vehicleId: string; walkId?: string; videoId?: string }, { assignmentId: string; unchanged?: boolean; tookOver?: boolean }>('pickUpVan', 130000),
  vanByPlate: call<{ orgId: string; plate?: string; path?: string; chosen?: boolean }, { id: string; plate: string; name: string; cls: Vehicle['cls']; make: string | null; model: string | null; fuel: Vehicle['fuel'] | null;
    roof: string | null; slideL: string | null; slideR: string | null; rear: string | null; stationId: string | null; mine: boolean; taken: boolean; expect: string | null }>('vanByPlate', 70000),
  dropOffVan: call<{ orgId: string; vehicleId: string; walkId?: string; videoId?: string }, { ok: boolean }>('dropOffVan', 130000),
  addHandoverVideo: call<{ orgId: string; assignmentId: string; kind: 'pickup' | 'dropoff'; videoId: string }, { ok: boolean }>('addHandoverVideo', 130000),
  addHandoverPhotos: call<{ orgId: string; assignmentId: string; kind: 'pickup' | 'dropoff'; walkId: string }, { ok: boolean }>('addHandoverPhotos', 70000),
  addVanVideo: call<{ orgId: string; vehicleId: string; videoId: string }, { ok: boolean }>('addVanVideo', 130000),
  processVideo: call<{ orgId: string; videoId: string }, { started: boolean }>('processVideo', 560000),
  changePerson: call<{ orgId: string; uid: string; role?: Role; stationId?: string }, { ok: boolean }>('changePerson', 30000),
  deleteDemoCompany: call<{ orgId: string }, { ok: boolean }>('deleteDemoCompany', 130000),
  submitCheck: call<{ orgId: string; checkId: string; missedNote: string }, { ok: boolean }>('submitCheck', 40000),
  setupStations: call<{ orgId: string }, { done: boolean; stationId?: string }>('setupStations', 130000),
  readDashboard: call<{ orgId: string; vehicleId: string; path: string; chosen?: boolean }, DashRead>('readDashboard', 130000),
  saveReading: call<{ orgId: string; readId: string; values: DashValues; refuel: { litres: number | null; kwh: number | null; unknown: boolean } | null; sure?: boolean; typed?: boolean },
    { readingId: string; tourId: string | null; role: 'start' | 'end' | 'none'; tour: Tour | null; kmKept?: number | null }>('saveReading', 40000),
  recordLicenceCheck: call<{ orgId: string; uid: string; ok: boolean; note: string; day: string }, { ok: boolean }>('recordLicenceCheck', 30000),
  readDocument: call<{ orgId: string; target: 'van' | 'driver'; id: string; paths: string[] }, DocRead>('readDocument', 190000),
  readFleetFile: call<{ orgId: string; paths: string[]; name: string | null }, FleetRead>('readFleetFile', 310000),
  logReview: call<{ orgId: string; checkId: string }, { ok: boolean }>('logReview', 40000),
  syncDamageLog: call<{ orgId: string; since: number }, { updated: number }>('syncDamageLog', 130000),
  markDamage: call<{ orgId: string; kind: 'walk' | 'video'; id: string; on: boolean }, { keepUntil: number | null }>('markDamage', 30000),
  /** Runs the automatic damage comparison of a walk-around again (it failed, or it was taken before comparisons started). */
  compareWalk: call<{ orgId: string; walkId: string }, { cmp: CmpSummary }>('compareWalk', 560000),
  /** check: what deleting the account would do in each company; without it, deletes it (after a fresh sign-in). */
  accountPlan: call<{ check: true }, { companies: AccountCompany[] }>('deleteAccount', 60000),
  deleteAccount: call<Record<string, never>, { ok: boolean; closed: string[] }>('deleteAccount', 310000),
  /** Refuel, wash and parts, step by step (one function, so it stays warm between the steps). */
  buy: {
    start: call<{ orgId: string; action: 'start'; kind: BuyKind; vehicleId: string; path: string; chosen?: boolean }, { id: string; needsCard: boolean; lastKm: number | null }>('purchase', 60000),
    dash: call<{ orgId: string; action: 'dash'; id: string }, { values: DashValues | null; readable: boolean; confidence: number | null; issue: string | null }>('purchase', 130000),
    card: call<{ orgId: string; action: 'card'; id: string; path?: string; missing?: boolean; chosen?: boolean }, CardAnswer>('purchase', 130000),
    decide: call<{ orgId: string; action: 'decide'; id: string; allow: boolean; note: string }, { ok: boolean; notified: number }>('purchase', 40000),
    receipt: call<{ orgId: string; action: 'receipt'; id: string; path: string; parts?: string[]; note?: string; chosen?: boolean }, { receipt: ReceiptRead; litres: number | null }>('purchase', 130000),
    finish: call<{ orgId: string; action: 'finish'; id: string; values: { odometerKm: number; fuelPct: number | null; litres: number | null; total: number }; typed?: boolean }, { flags: Purchase['flags']; notified: number }>('purchase', 60000),
    cancel: call<{ orgId: string; action: 'cancel'; id: string; reason?: string }, { ok: boolean }>('purchase', 40000),
    contacts: call<{ orgId: string; action: 'contacts'; id: string }, { people: Contact[] }>('purchase', 40000),
  },
  checkSpot: call<{ orgId: string; checkId: string; spot: number; closeups: string[]; tier: Tier; chosen?: boolean }, { verdict: Verdict; usage?: Usage; ms?: number; model: string }>('checkSpot'),
  /** Checks for drivers: an owner or fleet manager adds, changes or removes one. */
  routine: {
    save: call<{ orgId: string; action: 'save'; id?: string; key: string | null; name: string; how: RoutineHow; days: number | null; vans: Routine['vans']; stationId: string | null; photo: boolean }, { id: string }>('routine', 60000),
    remove: call<{ orgId: string; action: 'delete'; id: string }, { ok: boolean }>('routine', 60000),
  },
  /** A check done by the driver who has the van (or the station's fleet manager): fine, or a problem with a note. */
  routineDone: call<{ orgId: string; vehicleId: string; routineId: string; ok: boolean; note?: string; path?: string | null; id?: string; chosen?: boolean }, { id: string; todo: RoutineTodo[]; notified: number }>('routineDone', 60000),
};
