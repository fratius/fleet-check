import AsyncStorage from '@react-native-async-storage/async-storage';
import { deleteDoc, doc, getDocFromServer, setDoc, updateDoc } from 'firebase/firestore';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { fb } from './firebase';
import { flash } from './flash';
import type { Ver } from './frames';
import { again, source, t, type Source } from './i18n';
import { newId, photoError, prepare, putBlob } from './images';
import { dropKept, keepFile, keptBlob, keptSize, needSpace, sweepKept, sweepPicked } from './keep';
import { pruneDrafts } from './walkdraft';
import { awake, nap, netKind, retrying } from './net';
import { Outbox, alreadyThere, staleRecord, startOrder, type Change, type Job, type Live, type OutFile, type Then } from './outboxcore';
import { AiError, ai, callServer, newRid, setWriter, whyFailed } from './store';
import type { Photo, Vehicle } from './types';
import { vanName } from './vans';
import type { Recorded } from './videos';
import type { LocalShot } from './walks';

export type { Change, Job, Then } from './outboxcore';

/**
 * The outbox (see outboxcore.ts) with the phone's storage and Firebase: walk-around photos and videos are kept on
 * the phone as soon as the person taps the button, then uploaded, the walk-around record written and the pick-up,
 * drop-off or handover sent to the server, each tried again by itself until it goes through.
 */

const KEY = 'fc.outbox.v1';
const missing = () => Object.assign(new Error('missing'), { code: 'outbox/missing' });
const refusedIsAbsent = (e: unknown) => { if ((e as { code?: string })?.code === 'permission-denied') return null; throw e; };

export const outbox = new Outbox({
  async upload(j, f, again, onBytes, onStall) {
    const blob = await keptBlob(f.key);
    if (!blob) throw missing();
    await putBlob(blob, f.path, f.mime, { again, onBytes: (sent) => onBytes(sent), onStall });
  },
  async saveWalk(j, again, onStall) {
    const f = fb();
    if (!f || !j.walk) throw new Error('Firebase is not configured');
    const r = doc(f.db, 'orgs', j.orgId, 'walkarounds', j.id);
    // Written by an earlier try? Only the server knows (this phone's cache may hold a write that never got there).
    // One that isn't there can't be read (the rules look at the record), so "refused" means: not written yet.
    if (again && (await getDocFromServer(r).catch(refusedIsAbsent))?.exists()) return;
    // Without a connection the write waits in Firestore and goes through when it's back.
    const slow = setTimeout(() => onStall(true), 10_000);
    try {
      await setDoc(r, JSON.parse(JSON.stringify(j.walk)));
    } catch (e) {
      // The same walk-around is already there (sent before under the same id, lib/walkdraft.ts): the rules refuse a
      // second write. Its own record by this person counts as saved; anything else is a real refusal.
      if ((e as { code?: string })?.code === 'permission-denied') {
        const there = await getDocFromServer(r).catch(() => null);
        if (there?.exists() && there.data()?.createdBy === j.uid) return;
        // Chosen photos (test photos) with the switch off by now: the rules can't say why they refused.
        if (j.walk.chosen) {
          const org = await getDocFromServer(doc(f.db, 'orgs', j.orgId)).catch(() => null);
          if (org?.exists() && org.data()?.testPhotos !== true) throw new AiError('failed-precondition', t('Chosen photos only work in the demo company while "Test photos" is on.'));
        }
      }
      throw e;
    } finally { clearTimeout(slow); onStall(false); }
  },
  async server(j, onStall) {
    if (j.change) return sendChange(j, onStall);
    const th = j.then!;
    // Once per request id (functions/src/once.ts); kept with the job, so a repeat after a restart counts as the same.
    if (!j.rid) j.rid = newRid();
    const media = j.type === 'walk' ? { walkId: j.id } : { videoId: j.id };
    const base = { orgId: j.orgId, rid: j.rid };
    if (th.fn === 'pickUpVan') {
      const pick = { ...(th.plate ? { plate: th.plate } : {}), ...(th.takeOver ? { takeOver: true } : {}), ...(th.expect !== undefined ? { expect: th.expect } : {}) };
      return callServer('pickUpVan', { ...base, vehicleId: j.vehicleId, ...media, ...pick }, 130000);
    }
    if (th.fn === 'dropOffVan') return callServer('dropOffVan', { ...base, vehicleId: j.vehicleId, ...media }, 130000);
    if (th.fn === 'addHandoverPhotos') return callServer('addHandoverPhotos', { ...base, assignmentId: th.assignmentId, kind: th.kind, walkId: j.id }, 70000);
    if (th.fn === 'addHandoverVideo') return callServer('addHandoverVideo', { ...base, assignmentId: th.assignmentId, kind: th.kind, videoId: j.id }, 130000);
    return callServer('addVanVideo', { ...base, vehicleId: j.vehicleId, videoId: j.id }, 130000);
  },
  after(j) {
    if (j.type === 'change') return;
    // The playback copy is made in the background; nobody waits for it.
    if (j.type === 'video') ai.processVideo({ orgId: j.orgId, videoId: j.id }).catch(() => {});
    flash(`van:${j.vehicleId}`, doneText(j));
  },
  async persist(jobs) {
    let list = jobs;
    if (Platform.OS === 'web') {
      // Other tabs of the web app share the list: keep the jobs they added (a tab only drops its own finished ones).
      try {
        const stored = JSON.parse((await AsyncStorage.getItem(KEY)) || '[]') as Job[];
        const have = new Set(jobs.map((j) => j.id));
        list = [...jobs, ...stored.filter((j) => j && j.id && !have.has(j.id) && !outbox.forgotten.has(j.id))];
      } catch { /* this tab's list as it is */ }
    }
    await AsyncStorage.setItem(KEY, JSON.stringify(list));
  },
  async dropFiles(j) { await dropKept(j.id, j.files.map((f) => f.key)); },
  errKind: netKind,
  // What stopped it, in words for the person (the same as on the screens, lib/store.ts), and the real reason in
  // the console.
  message(e) {
    console.warn('A waiting item stopped:', e);
    return whyFailed(e);
  },
  nap,
  awake,
  source,
  elsewhere: (j) => elsewhere(j),
});

let loading: Promise<void> | null = null;
/** Resolves once the list saved on the phone is read (a screen that must know what's already waiting). */
export const outboxReady = () => ready();
/** Reads the list saved on the phone (once). */
function ready() {
  if (!loading) {
    loading = AsyncStorage.getItem(KEY).then(async (raw) => {
      const list = JSON.parse(raw || '[]');
      if (Array.isArray(list)) outbox.load(list as Job[]);
      await sweepKept(new Set(outbox.jobs.map((j) => j.id)));
      await pruneDrafts();
      sweepPicked();
    }).catch(() => {});
  }
  return loading;
}
/*
 * The web app can be open in several tabs. One of them runs the jobs (a browser lock, released when that tab
 * closes); the others add jobs and show the list as it's saved.
 */
let uidNow: string | null = null;
let runner = Platform.OS !== 'web';
/**
 * Changes this tab added while another tab runs the jobs, until this tab sees them in the saved list or hears they
 * went through: two tabs saving the list at the same moment can't drop one (blind test, cause 3b, F01). The tab that
 * runs the jobs is also told of each one directly ("add" below); a change sent twice is done once (its request id).
 */
const addedHere = new Map<string, Job>();
const withAddedHere = (list: Job[]) => {
  const ids = new Set(list.map((j) => j.id));
  for (const id of [...addedHere.keys()]) if (ids.has(id)) addedHere.delete(id);
  const keep = [...addedHere.values()].filter((j) => !outbox.forgotten.has(j.id));
  return keep.length ? [...list, ...keep] : list;
};
const readStored = async () => { try { const l = JSON.parse((await AsyncStorage.getItem(KEY)) || '[]'); return Array.isArray(l) ? (l as Job[]) : []; } catch { return []; } };
type Locks = { request: (name: string, cb: () => Promise<void>) => Promise<void> };
const locks = Platform.OS === 'web' && typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: Locks }).locks : undefined;
/**
 * This tab's name, a lock it holds while it's open (gone when it's closed or loaded again). A record write made in a tab
 * that doesn't run the jobs is sent by that tab itself, as long as it's open; its Firestore keeps the write in memory
 * only, so once the tab is gone the tab that runs the jobs sends it (blind test, 23 Dec 2026: a van renamed offline in
 * a second tab lost its new name when that tab was loaded again, and nothing said so).
 */
const tabId = newId();
const tabLock = (id: string) => `fratius-tab-${id}`;
const goneTabs = new Set<string>(), askedTabs = new Set<string>();
function elsewhere(j: Job): boolean {
  const id = j.tab;
  if (!id || id === tabId || goneTabs.has(id) || !locks?.request) return false;
  if (!askedTabs.has(id)) {
    askedTabs.add(id);
    // Given to this tab the moment the other one is gone.
    const gone = async () => { goneTabs.add(id); outbox.kick(); };
    locks.request(tabLock(id), gone).catch(gone);
  }
  return true;
}
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  if (locks?.request) {
    locks.request(tabLock(tabId), () => new Promise<void>(() => {})).catch(() => {});
    locks.request('fratius-outbox', async () => {
      runner = true;
      await ready();
      const stored = await readStored();
      const all = withAddedHere(stored);
      addedHere.clear();
      outbox.replace(all);
      if (all.length !== stored.length) await AsyncStorage.setItem(KEY, JSON.stringify(all)).catch(() => {});
      outbox.start(uidNow);
      await new Promise<void>(() => {}); // held while this tab is open
    }).catch(() => { runner = true; outbox.start(uidNow); });
  } else runner = true;
  window.addEventListener('storage', (e) => {
    if (e.key !== null && !e.key.endsWith(KEY)) return;
    readStored().then((list) => { if (runner) { outbox.load(list); outbox.kick(); } else outbox.replace(withAddedHere(list)); });
  });
}

/*
 * The tabs talk (blind test, cause 3b): a change made in a tab that doesn't run the jobs waits in the shared list like
 * any other (a reload of that tab doesn't lose it), the tab that runs them says when one went through and with what
 * answer, and "Try again", "Remove", "Take it over" and "Give it anyway" pressed in another tab are done by it.
 */
type Act = 'retry' | 'remove' | 'takeOver' | 'anyway' | 'release';
const tabs = Platform.OS === 'web' && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('fratius-outbox') : null;
/** Went through in the tab that runs the jobs: its answer, for a screen in this tab still waiting for it. */
const doneElsewhere = new Map<string, unknown>();
/** A record write this tab sent itself went through, or was refused while the person waited: off the list everywhere. */
let dropHere = (id: string): Promise<void> => outbox.remove(id);
if (tabs) {
  const own = { retry: outbox.retry.bind(outbox), remove: outbox.remove.bind(outbox), takeOver: outbox.takeOver.bind(outbox), anyway: outbox.anyway.bind(outbox), release: outbox.release.bind(outbox) };
  for (const op of Object.keys(own) as Act[]) {
    (outbox as unknown as Record<Act, (id: string) => unknown>)[op] = (id: string) => {
      if (runner) return own[op](id);
      tabs.postMessage({ type: 'act', op, id });
      return undefined;
    };
  }
  // Off the list of this tab and of the one that runs the jobs, whichever that is by now.
  dropHere = (id) => {
    addedHere.delete(id);
    if (!runner) tabs.postMessage({ type: 'act', op: 'remove', id });
    return own.remove(id);
  };
  const told = new Set<string>();
  outbox.subscribe(() => {
    if (!runner) return;
    for (const id of outbox.done) {
      if (told.has(id)) continue;
      told.add(id);
      try { tabs.postMessage({ type: 'done', id, result: outbox.results.get(id) ?? null }); } catch { tabs.postMessage({ type: 'done', id, result: null }); }
    }
  });
  tabs.onmessage = (e: MessageEvent) => {
    const m = e.data as { type?: string; op?: Act; id?: string; result?: unknown; job?: Job };
    if (m?.type === 'add' && m.job?.id) { if (runner) { outbox.load([m.job]); outbox.kick(); } return; }
    if (!m?.id) return;
    if (m.type === 'act' && runner && m.op && m.op in own) own[m.op](m.id);
    else if (m.type === 'done' && !runner) { addedHere.delete(m.id); doneElsewhere.set(m.id, m.result); outbox.kick(); }
  };
}

/** Starts the uploads of the person signed in (null: none run). Called by the session. */
export async function startOutbox(uid: string | null) {
  uidNow = uid;
  await ready();
  outbox.load([]); // the screens look again: what waits is this person's now (useUnsent)
  outbox.start(runner ? uid : null);
}

/** What a screen shows: a copy made at each change (the React Compiler keeps results while an object stays the same). */
export interface OutboxView { version: number; jobs: Job[]; live: Map<string, Live>; done: Set<string> }
let view: OutboxView | null = null;
function snapshot(): OutboxView {
  if (!view || view.version !== outbox.version) {
    view = {
      version: outbox.version,
      jobs: outbox.jobs.map((j) => ({ ...j, files: j.files.map((f) => ({ ...f })) })),
      live: new Map([...outbox.live].map(([k, l]) => [k, { ...l }])),
      done: new Set(outbox.done),
    };
  }
  return view;
}
const subscribe = (cb: () => void) => outbox.subscribe(cb);
/** The outbox as it is now, re-rendering when it changes. Changes go through `outbox` (retry, remove). */
export function useOutbox(): OutboxView {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/**
 * The record writes of the person signed in that wait on this phone, made here or in another tab, for the lists that show
 * them (withWaiting in outboxcore.ts). The same array until one is added, sent or stops: an upload tells its progress
 * many times a second, and the lists aren't made anew for that.
 */
let unsent: { key: string; jobs: Job[] } = { key: '', jobs: [] };
function unsentNow(): Job[] {
  const jobs = outbox.jobs.filter((j) => j.uid === uidNow && j.status === 'queued' && !j.serverDone && j.change?.kind === 'write');
  const key = jobs.map((j) => j.id).join();
  if (key !== unsent.key) unsent = { key, jobs };
  return unsent.jobs;
}
export const useUnsent = () => useSyncExternalStore(subscribe, unsentNow, unsentNow);

/** The handovers a drop-off from this phone has ended (withoutEnded in outboxcore.ts). */
const endedNow = () => outbox.ended;
export const useEndedHandovers = () => useSyncExternalStore(subscribe, endedNow, endedNow);

/** What it is, for lists: "Pick-up photos of eSprinter 02". */
export function jobTitle(j: Job) {
  if (j.type === 'change') return j.title ? again(j.title, j.titleSrc as Source | null) : t('A change');
  const van = j.vehicleName;
  if (j.type === 'walk') return j.what === 'pickup' ? t('Pick-up photos of {van}', { van }) : j.what === 'dropoff' ? t('Drop-off photos of {van}', { van }) : t('Walk-around of {van}', { van });
  return j.what === 'pickup' ? t('Pick-up video of {van}', { van }) : j.what === 'dropoff' ? t('Drop-off video of {van}', { van }) : t('Video of {van}', { van });
}

/** The message on the van's page once it went through. */
export function doneText(j: Job) {
  const van = j.vehicleName;
  const fn = j.then?.fn;
  if (j.type === 'walk') {
    if (fn === 'pickUpVan') return t('You picked up {van}. The photos are kept with its history.', { van });
    if (fn === 'dropOffVan') return t('You dropped off {van}. The photos are kept with its history.', { van });
    if (fn === 'addHandoverPhotos') return j.what === 'pickup' ? t('The pick-up photos of {van} are saved with its history.', { van }) : t('The drop-off photos of {van} are saved with its history.', { van });
    return t('The walk-around of {van} is uploaded.', { van });
  }
  if (fn === 'pickUpVan') return t('You picked up {van}. The video is kept with its history.', { van });
  if (fn === 'dropOffVan') return t('You dropped off {van}. The video is kept with its history.', { van });
  if (fn === 'addHandoverVideo') return j.what === 'pickup' ? t('The pick-up video of {van} is saved with its history.', { van }) : t('The video was added.');
  return t('The video of {van} is saved with the van.', { van });
}

/** The photos or video waiting for this van's pick-up or drop-off (or for a handover, with `assignmentId`). */
export function pendingHandover(jobs: Job[], uid: string | null | undefined, vehicleId: string, what: Job['what'], assignmentId?: string | null) {
  return jobs.find((j) => j.uid === uid && j.vehicleId === vehicleId && j.what === what && (j.assignmentId || null) === (assignmentId || null)) || null;
}

/** A driver's pick-up: the plate they gave, and their "take it over" with the handover their screen showed. */
export interface PickInfo { plate: string; takeOver?: boolean; expect?: string | null }
const thenFor = (what: 'pickup' | 'dropoff' | 'walkaround', assignmentId: string | null, video: boolean, pick?: PickInfo | null): Then | null => {
  if (what === 'walkaround') return video ? { fn: 'addVanVideo' } : null;
  if (assignmentId) return { fn: video ? 'addHandoverVideo' : 'addHandoverPhotos', assignmentId, kind: what };
  if (what === 'dropoff') return { fn: 'dropOffVan' };
  return { fn: 'pickUpVan', ...(pick ? { plate: pick.plate, ...(pick.takeOver ? { takeOver: true, expect: pick.expect ?? null } : {}) } : {}) };
};
/** The handover a drop-off ends: once it's through, the van isn't shown as the driver's (withoutEnded). */
const endsOf = (then: Then | null, v: Vehicle) => (then?.fn === 'dropOffVan' ? v.assignedTo?.assignmentId ?? null : null);

/**
 * Keeps a walk-around's photos on the phone (made smaller first, as they'll be uploaded) and puts it in the outbox,
 * with its pick-up, drop-off or handover. Returns the walk-around's id; the outbox does the rest.
 */
export async function queueWalk(o: {
  orgId: string; uid: string; v: Vehicle; shots: LocalShot[]; what: 'pickup' | 'dropoff' | 'walkaround'; assignmentId?: string | null;
  meta: { source: 'camera' | 'library'; frames: number; skipped: number; retakes: number; totalMs: number | null; overlay?: Ver; chosen?: boolean };
  /** The walk-around's id, made on the phone when the first photo was taken (lib/walkdraft.ts): sent once, whatever is pressed. */
  id?: string;
  pick?: PickInfo | null;
}, onPrep?: (done: number, total: number) => void): Promise<string> {
  await ready();
  const id = o.id || newId();
  // Already on its way or through (a second press, or the same draft after a reload): the same walk-around, not a copy.
  if (o.id && (outbox.jobs.some((j) => j.id === id) || outbox.done.has(id))) return id;
  const files: OutFile[] = [];
  const photos: Photo[] = [];
  try {
    needSpace();
    for (let i = 0; i < o.shots.length; i++) {
      const s = o.shots[i];
      const name = `${String(s.n).padStart(2, '0')}.jpg`;
      let p: { uri: string; w: number; h: number }, key: string;
      try {
        // Shrunk when it was taken (`small`): copied as it is from the draft, which goes once this is queued.
        p = s.small ? { uri: s.uri, w: s.w, h: s.h } : await prepare(s.uri, s.w, s.h);
        key = await keepFile(id, name, { uri: p.uri, move: !s.small });
      } catch (e) { throw photoError(e, s.n); }
      const path = `orgs/${o.orgId}/walkarounds/${id}/${name}`;
      files.push({ key, path, mime: 'image/jpeg', size: await keptSize(key) });
      photos.push({ n: s.n, label: s.label, w: p.w, h: p.h, takenAt: s.takenAt, path, ...(s.q ? { q: s.q } : {}) });
      onPrep?.(i + 1, o.shots.length);
    }
  } catch (e) {
    await dropKept(id, files.map((f) => f.key)).catch(() => {});
    throw e;
  }
  const v = o.v, now = Date.now();
  const then = thenFor(o.what, o.assignmentId || null, false, o.pick);
  await outbox.add({
    id, type: 'walk', what: o.what, orgId: o.orgId, uid: o.uid, vehicleId: v.id, vehicleName: vanName(v), assignmentId: o.assignmentId || null,
    then, ends: endsOf(then, v), createdAt: now, files, status: 'queued', rid: newRid(),
    walk: {
      vehicleId: v.id, vehicleName: vanName(v), cls: v.cls, stationId: v.stationId, source: o.meta.source, createdAt: now, createdBy: o.uid,
      totalMs: o.meta.totalMs, frames: o.meta.frames, taken: o.shots.length, skipped: o.meta.skipped, retakes: o.meta.retakes, photos,
      ...(o.meta.overlay ? { overlay: o.meta.overlay } : {}),
      ...(o.meta.chosen ? { chosen: true } : {}),
      // Says the pick-up or drop-off step follows, so the AI comparison waits for it (functions/src/index.ts
      // handoverKind) and tells this driver the result. Only a hint: the server marks the handover itself (handover).
      ...(o.what !== 'walkaround' ? { forHandover: o.what } : {}),
    },
  });
  return id;
}

/** Keeps a recorded video on the phone and puts it in the outbox with what it's for. Returns the video's id. */
export async function queueVideo(o: { orgId: string; uid: string; v: Vehicle; rec: Recorded; what: 'pickup' | 'dropoff' | 'walkaround'; assignmentId?: string | null; pick?: PickInfo | null }): Promise<string> {
  await ready();
  const id = newId();
  const name = `original.${o.rec.ext}`;
  // The phone app's recording is a temporary file: moved. The web app's is a file object.
  const key = await keepFile(id, name, o.rec.file ? { blob: o.rec.file } : { uri: o.rec.uri, move: Platform.OS !== 'web' });
  const then = thenFor(o.what, o.assignmentId || null, true, o.pick);
  await outbox.add({
    id, type: 'video', what: o.what, orgId: o.orgId, uid: o.uid, vehicleId: o.v.id, vehicleName: vanName(o.v), assignmentId: o.assignmentId || null,
    then, ends: endsOf(then, o.v), createdAt: Date.now(), status: 'queued', rid: newRid(),
    files: [{ key, path: `orgs/${o.orgId}/videos/${o.uid}/${id}/${name}`, mime: o.rec.mime, size: o.rec.size ?? (await keptSize(key)) }],
  });
  return id;
}

/* ---------- Changes: calls and record writes that wait on the phone ---------- */

/** Record writes started in this session (Firestore shows them at once and sends them when it can). */
const writing = new Map<string, Promise<void>>();
function startWrite(id: string, c: Extract<Change, { kind: 'write' }>) {
  const f = fb();
  if (!f) return Promise.reject(new Error('Firebase is not configured'));
  const [col, ...rest] = c.path;
  const ref = doc(f.db, col, ...rest);
  const data = c.data ? JSON.parse(JSON.stringify(c.data)) : {};
  const p = c.op === 'delete' ? deleteDoc(ref) : c.op === 'update' ? updateDoc(ref, data) : setDoc(ref, data, c.merge ? { merge: true } : {});
  // Kept until the outbox has used it, so a write that already reached the server is never sent again.
  writing.set(id, p);
  p.catch(() => {});
  return p;
}
/** The outbox's step for a change. */
async function sendChange(j: Job, onStall: (stalled: boolean) => void): Promise<unknown> {
  const c = j.change!;
  if (c.kind === 'call') return callServer(c.fn, c.data, 180000);
  // Started already in this session: wait for it (without a connection Firestore sends it when it's back).
  const slow = setTimeout(() => onStall(true), 5000);
  try {
    try { await (writing.get(j.id) || startWrite(j.id, c)); } catch (e) {
      if (await wasSent(c, e)) return null;
      // An incident or a comment on damage that waited here longer than the rules allow between its time and the
      // server's (outboxcore.ts): once more, as made now, so nobody has to write it again.
      if (!staleRecord(c, e, Date.now())) throw e;
      c.data = { ...c.data, createdAt: Date.now() };
      await startWrite(j.id, c);
    }
  } finally { clearTimeout(slow); onStall(false); writing.delete(j.id); }
  return null;
}
/** Refused, but the server has it already, exactly as it was written (it went through before the page was loaded again). */
async function wasSent(c: Extract<Change, { kind: 'write' }>, e: unknown): Promise<boolean> {
  const f = fb();
  if (!f || !/permission-denied/.test(String((e as { code?: unknown } | null)?.code || ''))) return false;
  const [col, ...rest] = c.path;
  const there = await getDocFromServer(doc(f.db, col, ...rest)).catch(() => null);
  return !!there && alreadyThere(c, there.exists() ? there.data() : null);
}

/** Sent with `send()` and still waiting (no connection, or something before it is still on its way). */
export const QUEUED = Symbol('queued');
/**
 * How long a screen waits for a change to go through before carrying on without it. A record write shows at once
 * anyway, so only a refusal is waited for; a call's answer is waited for longer (a server that starts cold).
 */
const FAST_MS = { call: 20_000, write: 1500 };

/**
 * Sends a change through the outbox: kept on the phone at once, sent as soon as it can, and again by itself without
 * a connection (the server does it once, by its request id). Online it's done before this returns, with the
 * server's answer (or its refusal, thrown, as before). Without a connection it returns QUEUED: the change waits on
 * the phone and goes through by itself, also after the app was closed; the strip and the van or person page show it.
 * A record write shows on the screen at once either way.
 */
export async function send<O = unknown>(o: {
  title: string; change: Change; orgId?: string; vehicleId?: string | null; vehicleName?: string | null; personId?: string | null;
  /** Photos uploaded first (kept on the phone until they're up), for example a check's photo. */
  files?: { uri: string; path: string; mime: string }[];
}): Promise<O | typeof QUEUED> {
  await ready();
  const uid = fb()?.auth.currentUser?.uid || uidNow;
  if (!uid) throw new Error('Not signed in');
  const id = newId();
  const files: OutFile[] = [];
  for (const [i, f] of (o.files || []).entries()) {
    const key = await keepFile(id, `${i + 1}.${f.path.split('.').pop() || 'jpg'}`, { uri: f.uri, move: Platform.OS !== 'web' });
    files.push({ key, path: f.path, mime: f.mime, size: await keptSize(key) });
  }
  const change: Change = o.change.kind === 'call' ? { ...o.change, data: { ...o.change.data, rid: (o.change.data.rid as string) || newRid() } } : o.change;
  // A write shows on the screen straight away (Firestore keeps it until it's sent); once it reached the server the
  // job is marked as sent, so it's never written again (also after a restart). Never before an older one of the same
  // record (startOrder): then it's sent in its turn, and shows from the list meanwhile (withWaiting).
  let written: Promise<void> | null = null;
  if (change.kind === 'write') {
    const order = startOrder(outbox.jobs, uid, change.path, { runner, started: (x) => writing.has(x), elsewhere });
    for (const j of order.first) if (j.change?.kind === 'write') startWrite(j.id, j.change);
    if (order.now) written = startWrite(id, change);
  }
  // Another tab of the web app runs the jobs. What's made here waits in the shared list like any other; that tab sends a
  // call (see "The tabs talk" above), and this one its own record writes while it's open (see `tabId`).
  const here = !runner && !files.length && !!written;
  const orgId = o.orgId || (change.kind === 'call' ? String(change.data.orgId || '') : change.path[0] === 'orgs' ? change.path[1] : '');
  const job: Job = {
    id, type: 'change', what: 'change', orgId, uid, vehicleId: o.vehicleId || '', vehicleName: o.vehicleName || '', assignmentId: null,
    then: null, createdAt: Date.now(), files, status: 'queued', change, title: o.title, titleSrc: source(o.title), personId: o.personId || null,
    ...(here ? { tab: tabId } : {}),
  };
  await outbox.add(job);
  if (!runner && tabs) {
    addedHere.set(id, job);
    try { tabs.postMessage({ type: 'add', job }); } catch { /* the saved list carries it */ }
  }
  if (here && written) {
    const out = written.then(() => null, async (e: unknown) => (change.kind === 'write' && (await wasSent(change, e)) ? null : { e }));
    const now = await Promise.race([out, new Promise<'slow'>((r) => setTimeout(() => r('slow'), FAST_MS.write))]);
    const settle = (r: { e: unknown } | null) => {
      // This tab runs the jobs meanwhile (the other one was closed): the outbox waits for the same write itself.
      if (runner) { if (!r) void outbox.sent(id); return; }
      writing.delete(id);
      // Refused after the person went on: the tab that runs the jobs tries it once more, and shows why it stopped.
      if (r && now === 'slow') outbox.release(id); else void dropHere(id);
    };
    if (now === 'slow') { void out.then(settle); return QUEUED; }
    settle(now);
    if (now) throw now.e;
    return null as O;
  }
  written?.then(() => { if (runner) void outbox.sent(id); }).catch(() => {});
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    let off = () => {};
    const check = () => {
      if (outbox.done.has(id)) { off(); resolve(outbox.results.get(id) as O); return; }
      if (doneElsewhere.has(id)) { off(); resolve(doneElsewhere.get(id) as O); doneElsewhere.delete(id); return; }
      const j = outbox.jobs.find((x) => x.id === id);
      if (!j) { off(); resolve(QUEUED); return; }
      if (j.status === 'failed') {
        // Refused while the person waits: shown on the screen as before, not kept as a stopped item.
        off();
        const err = j.error || t('Something went wrong. Try again.');
        // With what the server said (a stale give asks "… anyway?" and names the handover: cause 3b).
        const code = (j.errorCode || 'refused').replace(/^functions\//, '');
        void outbox.remove(id)?.catch?.(() => {});
        reject(new AiError(code, err, null, j.errorVars ? { v: j.errorVars } : null));
        return;
      }
      // No connection, or it waits behind something that has none, or it's slow: carry on, it goes through by itself.
      const l = outbox.live.get(id);
      const stuck = l?.waiting || (!l?.step && Date.now() - t0 > 2000 && outbox.jobs.some((x) => x.id !== id && x.uid === uid && outbox.live.get(x.id)?.waiting));
      if (stuck || Date.now() - t0 > FAST_MS[change.kind]) { off(); resolve(QUEUED); }
    };
    off = outbox.subscribe(check);
    const timer = setInterval(check, 500);
    const stop = off;
    off = () => { stop(); clearInterval(timer); };
    check();
  });
}

/** A server call as a change (see send). */
export function sendCall<O = unknown>(fn: string, data: Record<string, unknown>, about: {
  title: string; vehicleId?: string | null; vehicleName?: string | null; personId?: string | null; files?: { uri: string; path: string; mime: string }[];
}) {
  return send<O>({ ...about, change: { kind: 'call', fn, data } });
}
/** A record write as a change (see send). `path`: ['orgs', orgId, collection, id]. */
export function sendWrite(op: 'set' | 'update' | 'delete', path: string[], data: Record<string, unknown> | null, about: { title: string; vehicleId?: string | null; vehicleName?: string | null; personId?: string | null; merge?: boolean }) {
  return send({ ...about, change: { kind: 'write', op, path, data, merge: about.merge } });
}

// Record writes from the store (lib/store.ts) go through here.
setWriter((op, path, data, about) => sendWrite(op, path, data, about));

/** A change still on its way that matches (for example this check on this van), so the screen shows it instead of the buttons. */
export function pendingChange(jobs: Job[], uid: string | null | undefined, match: (c: Change) => boolean) {
  return jobs.find((j) => j.uid === uid && j.type === 'change' && j.change && match(j.change)) || null;
}
