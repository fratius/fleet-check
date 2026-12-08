import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

/**
 * Keeps the photos and videos of the outbox (lib/outbox.ts) on the phone until they're uploaded: in the app's
 * documents folder (the phone app), or in the browser's IndexedDB (the web app), so they survive the app being
 * closed. Keys are "jobId/name"; the folder is found again at run time (on iPhones its path changes with updates).
 */

const ROOT = 'outbox';
const isWeb = Platform.OS === 'web';

/* ---------- The phone app: files ---------- */
const fileOf = (key: string) => new File(Paths.document, ROOT, ...key.split('/'));
const dirOf = (jobId: string) => new Directory(Paths.document, ROOT, jobId);

/* ---------- The web app: IndexedDB, with a copy in memory for this session ---------- */
const mem = new Map<string, Blob>();
let dbp: Promise<IDBDatabase | null> | null = null;
function idb(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') { resolve(null); return; }
      const rq = indexedDB.open('fratius-outbox', 1);
      rq.onupgradeneeded = () => { rq.result.createObjectStore('files'); };
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => resolve(null);
      rq.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}
function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | null> {
  return idb().then((db) => new Promise<T | null>((resolve) => {
    if (!db) { resolve(null); return; }
    try {
      const t = db.transaction('files', mode);
      const r = fn(t.objectStore('files'));
      t.oncomplete = () => resolve(r ? (r.result as T) : null);
      t.onerror = () => resolve(null);
      t.onabort = () => resolve(null);
    } catch { resolve(null); }
  }));
}

/**
 * Keeps a file for a job and returns its key. `uri` is a local file (the phone app: moved or copied into the
 * outbox folder) or anything `fetch` can read (the web app: blob or data URL); `blob` is used as it is.
 */
export async function keepFile(jobId: string, name: string, src: { uri: string; move?: boolean } | { blob: Blob }): Promise<string> {
  const key = `${jobId}/${name}`;
  if (!isWeb) {
    const dir = dirOf(jobId);
    dir.create({ intermediates: true, idempotent: true });
    const to = fileOf(key);
    if (to.exists) to.delete();
    if ('blob' in src) {
      to.create();
      await to.write(new Uint8Array(await src.blob.arrayBuffer()));
    } else {
      const from = new File(src.uri);
      // A recording or a resized photo is a temporary file: moved, not copied. A photo from the library is copied.
      if (src.move) await from.move(to); else await from.copy(to);
    }
    return key;
  }
  const blob = 'blob' in src ? src.blob : await (await fetch(src.uri)).blob();
  mem.set(key, blob);
  await tx('readwrite', (s) => s.put(blob, key));
  return key;
}

/** The kept file, or null when it's gone. */
export async function keptBlob(key: string): Promise<Blob | null> {
  if (!isWeb) {
    const f = fileOf(key);
    if (!f.exists) return null;
    return (await fetch(f.uri)).blob();
  }
  const m = mem.get(key);
  if (m) return m;
  const b = await tx<Blob>('readonly', (s) => s.get(key));
  return b instanceof Blob ? b : null;
}

/** The kept file's size in bytes, or null. */
export async function keptSize(key: string): Promise<number | null> {
  if (!isWeb) {
    const f = fileOf(key);
    return f.exists ? f.size : null;
  }
  return (await keptBlob(key))?.size ?? null;
}

/** A local address to show the kept photo (the phone app), or null. */
export function keptUri(key: string): string | null {
  if (isWeb) return null;
  const f = fileOf(key);
  return f.exists ? f.uri : null;
}

/** Deletes a job's files. */
export async function dropKept(jobId: string, keys: string[]) {
  if (!isWeb) {
    const d = dirOf(jobId);
    if (d.exists) d.delete();
    return;
  }
  for (const k of keys) mem.delete(k);
  await tx('readwrite', (s) => { for (const k of keys) s.delete(k); });
}

/** A walk-around being taken (lib/walkdraft.ts) keeps its photos here too, under "draft-<id>": not an upload yet. */
const isDraft = (name: string) => name.startsWith('draft-');

/** Deletes files of jobs that aren't on the list (the app was closed while it was saving them). Drafts are left alone. */
export async function sweepKept(jobIds: Set<string>) {
  try {
    if (!isWeb) {
      const root = new Directory(Paths.document, ROOT);
      if (!root.exists) return;
      for (const d of root.list()) if (!isDraft(d.name) && !jobIds.has(d.name)) d.delete();
      return;
    }
    const keys = await tx<IDBValidKey[]>('readonly', (s) => s.getAllKeys());
    // (The saved copy of the data, lib/offline.ts, lives here too: not an upload.)
    const gone = (keys || []).map(String).filter((k) => !k.startsWith('cache/') && !isDraft(k) && !jobIds.has(k.split('/')[0]));
    if (gone.length) await tx('readwrite', (s) => { for (const k of gone) s.delete(k); });
  } catch { /* only tidying up */ }
}

/** Deletes the photos of drafts that aren't on the list (thrown away or too old: lib/walkdraft.ts pruneDrafts). */
export async function sweepDrafts(draftDirs: Set<string>) {
  try {
    if (!isWeb) {
      const root = new Directory(Paths.document, ROOT);
      if (!root.exists) return;
      for (const d of root.list()) if (isDraft(d.name) && !draftDirs.has(d.name)) d.delete();
      return;
    }
    const keys = await tx<IDBValidKey[]>('readonly', (s) => s.getAllKeys());
    const gone = (keys || []).map(String).filter((k) => isDraft(k) && !draftDirs.has(k.split('/')[0]));
    if (gone.length) await tx('readwrite', (s) => { for (const k of gone) s.delete(k); });
  } catch { /* only tidying up */ }
}

/* ---------- Room on the phone, and the camera's and the picker's own files ---------- */

/**
 * Below this much free storage nothing new is written (a shrunk photo is about 1 MB): the person is told the phone is
 * almost full, instead of a photo that "couldn't be opened" (tester, 8 Dec 2026).
 */
export const MIN_FREE = 30 * 1024 * 1024;
/** Free storage on this phone in bytes, or null where it isn't known (the web app). */
export function freeBytes(): number | null {
  if (isWeb) return null;
  try { const n = Paths.availableDiskSpace; return typeof n === 'number' && n >= 0 ? n : null; } catch { return null; }
}
/** Throws `photo/nospace` (with `free`) when the phone has less than `need` bytes free. */
export function needSpace(need = MIN_FREE) {
  const free = freeBytes();
  if (free != null && free < need) throw Object.assign(new Error('The phone is almost full'), { code: 'photo/nospace', free });
}
/**
 * Deletes a file the camera, the photo picker or the image tools wrote to the app's temporary folder, once a shrunk copy
 * is kept: Android empties that folder by itself when storage runs low (tester, 8 Dec 2026: only the newest photo of a
 * walk-around was still there), so nothing is left there to be needed later, and full-size files don't fill the phone.
 * Anything outside that folder (a photo in the gallery) is never touched.
 */
export function dropTemp(uri: string | null | undefined) {
  if (isWeb || !uri) return;
  try {
    const tmp = Paths.cache.uri;
    if (!uri.startsWith(tmp)) return;
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch { /* only tidying up */ }
}
/** Whether a local photo is still there (always yes in the web app, where it's in memory). */
export function fileThere(uri: string): boolean {
  if (isWeb || !/^file:/.test(uri)) return true;
  try { return new File(uri).exists; } catch { return true; }
}

/* ---------- Photos picked on a screen (Add vehicle, a fleet list from photos) until they're sent ---------- */

const PICKED = 'picked';
/**
 * Moves a shrunk photo into the app's own folder (the documents folder, which Android doesn't empty) and returns
 * its address there. The web app keeps it as it is.
 */
export async function keepPicked(uri: string): Promise<string> {
  if (isWeb) return uri;
  const dir = new Directory(Paths.document, PICKED);
  dir.create({ intermediates: true, idempotent: true });
  const to = new File(Paths.document, PICKED, `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.jpg`);
  await new File(uri).move(to);
  return to.uri;
}
/** Deletes a picked photo (removed, sent, or the screen left). */
export function dropPicked(uri: string | null | undefined) {
  if (isWeb || !uri) return;
  try {
    if (!uri.startsWith(new Directory(Paths.document, PICKED).uri)) return;
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch { /* only tidying up */ }
}
/** On start: picked photos older than a day (the app was closed on that screen) go. */
export function sweepPicked(maxAgeMs = 24 * 60 * 60_000) {
  if (isWeb) return;
  try {
    const dir = new Directory(Paths.document, PICKED);
    if (!dir.exists) return;
    for (const f of dir.list()) {
      const t = f instanceof File ? (f.info().modificationTime ?? f.info().creationTime ?? 0) : 0;
      if (!t || Date.now() - t > maxAgeMs) f.delete();
    }
  } catch { /* only tidying up */ }
}

/* ---------- The web app's other things kept in the same IndexedDB (lib/offline.ts) ---------- */
export const idbGet = <T>(key: string) => tx<T>('readonly', (s) => s.get(key));
export const idbPut = (key: string, value: unknown) => tx('readwrite', (s) => s.put(value, key)).then(() => undefined);
export const idbDeleteWhere = async (drop: (key: string) => boolean) => {
  const keys = (await tx<IDBValidKey[]>('readonly', (s) => s.getAllKeys())) || [];
  const gone = keys.map(String).filter(drop);
  if (gone.length) await tx('readwrite', (s) => { for (const k of gone) s.delete(k); });
};
