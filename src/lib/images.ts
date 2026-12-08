import { ImageManipulator, SaveFormat, type ImageManipulatorContext, type ImageRef } from 'expo-image-manipulator';
import { getDownloadURL, getMetadata, ref, uploadBytesResumable, type StorageReference } from 'firebase/storage';

import { fb } from './firebase';
import { dropTemp, fileThere, keepPicked, needSpace } from './keep';
import { photoError } from './photoerr';
import { onWake, retrying, setWaiting } from './net';

/** Longest edge sent to storage and to the AI. Claude's high-resolution tier reads up to 2576 px. */
export const MAX_EDGE = 2400;

export interface Prepared { uri: string; w: number; h: number }

/**
 * Shrinks a photo to at most `maxEdge` on its long side and re-encodes it as JPEG. The photo is opened already shrunk
 * (`maxWidth`/`maxHeight` of `manipulate`: the full-size photo is never decoded into memory; a 50 MP photo is 200 MB
 * opened whole) and the memory is let go as soon as the copy is written (`release()`), not whenever the phone gets
 * round to it (tester, 8 Dec 2026: photos "couldn't be opened" on a phone low on memory and storage). `w`/`h` are
 * the photo's size as reported, kept for the callers; the result says the size it has.
 */
export async function prepare(uri: string, _w: number, _h: number, maxEdge = MAX_EDGE, compress = 0.85): Promise<Prepared> {
  return manip(uri, maxEdge, null, compress);
}
/**
 * A photo taken with the phone held sideways (its top to the left) while the screen stayed upright comes out
 * lying on its side: this turns it a quarter anticlockwise, so it's stored the right way up. Shrunk to `maxEdge`
 * on the way, opened already shrunk like prepare().
 */
export async function upright(uri: string, maxEdge = MAX_EDGE): Promise<Prepared> {
  return manip(uri, maxEdge, -90, 0.9);
}
async function manip(uri: string, maxEdge: number, rotate: number | null, compress: number): Promise<Prepared> {
  needSpace();
  // Android's own message for a file that's gone is only "Could not load the image": asked first, so it's said as it is.
  if (!fileThere(uri)) throw Object.assign(new Error('The photo is not on this phone any more'), { code: 'photo/missing' });
  let ctx: ImageManipulatorContext | null = null;
  let img: ImageRef | null = null;
  try {
    ctx = ImageManipulator.manipulate(uri, { maxWidth: maxEdge, maxHeight: maxEdge });
    if (rotate) ctx.rotate(rotate);
    img = await ctx.renderAsync();
    const out = await img.saveAsync({ format: SaveFormat.JPEG, compress });
    return { uri: out.uri, w: out.width, h: out.height };
  } catch (e) {
    // Writing the shrunk copy fails when the phone is full, with no word of it in the error: asked after.
    needSpace();
    throw photoError(e);
  } finally {
    try { img?.release(); } catch { /* already gone */ }
    try { ctx?.release(); } catch { /* already gone */ }
  }
}
export { photoError } from './photoerr';

/**
 * Photos picked or taken on a screen that sends them later (Add vehicle, a fleet list from photos): each one is shrunk
 * right away, one after another, and the shrunk copy is moved to the app's own folder (lib/keep.ts keepPicked), so
 * Android can't empty it away while the person is still on the screen; the camera's or picker's full-size file is
 * deleted (tester, 8 Dec 2026). `first` is the number of the first one on the screen, for the message. Returns the
 * ones done, and the error that stopped the rest (the ones done stay).
 */
export async function shrinkPicked(assets: { uri: string; width: number; height: number }[], first = 1, maxEdge = MAX_EDGE, compress = 0.85): Promise<{ done: Prepared[]; error: Error | null }> {
  const done: Prepared[] = [];
  for (let i = 0; i < assets.length; i++) {
    const a = assets[i];
    try {
      const p = await prepare(a.uri, a.width, a.height, maxEdge, compress);
      dropTemp(a.uri);
      done.push({ ...p, uri: await keepPicked(p.uri) });
    } catch (e) { return { done, error: photoError(e, first + i) }; }
  }
  return { done, error: null };
}
/** Uploads photos kept by shrinkPicked, one after another; a photo that isn't on the phone any more says which. */
export async function sendPicked(uris: string[], pathOf: (i: number) => string): Promise<string[]> {
  const paths: string[] = [];
  for (let i = 0; i < uris.length; i++) {
    if (!fileThere(uris[i])) throw Object.assign(new Error('The photo is not on this phone any more'), { code: 'photo/missing', n: i + 1 });
    try { paths.push(await upload(uris[i], pathOf(i))); } catch (e) {
      if (String((e as { code?: unknown } | null)?.code || '').startsWith('photo/')) throw photoError(e, i + 1);
      throw e;
    }
  }
  return paths;
}

/**
 * Uploads a local image to Firebase Storage. Without a connection it waits and tries again by itself until it's
 * up (the strip above the tab bar says so), so nobody has to take the photo again.
 */
export async function upload(uri: string, path: string, onProgress?: (f: number) => void): Promise<string> {
  // Reading the file is on the phone too (no connection involved).
  const blob = await fetch(uri).then((r) => r.blob()).catch((e) => { throw photoError(e); });
  let tried = false;
  const key = `u:${path}`;
  await retrying(async () => {
    const again = tried;
    tried = true;
    await putBlob(blob, path, 'image/jpeg', { again, onBytes: (sent, total) => onProgress?.(total ? sent / total : 0), onStall: (on) => setWaiting(key, on) });
  }).finally(() => setWaiting(key, false));
  return path;
}

/** No bytes moved for this long: the connection is probably gone. */
const STALL_MS = 8000;
/** Then the request is tried again this often (instead of the SDK's own wait of up to a minute). */
const KICK_MS = 15_000;
/**
 * And after this long without any progress, the upload starts over (the SDK can get stuck when the sign-in token
 * can't be renewed offline). Longer once bytes went up, since starting over loses them.
 */
const RESTART_MS = 60_000, RESTART_PART_MS = 180_000;

/**
 * Puts a file in storage, resuming where it stopped when the connection comes and goes. `again`: an earlier try
 * may already have finished it (storage only creates files, see storage.rules, so a second upload of the same path
 * is refused; then it's checked whether the file is there). Reports bytes, and whether it's stuck.
 */
export async function putBlob(blob: Blob, path: string, contentType: string, o: {
  again?: boolean; onBytes?: (sent: number, total: number) => void; onStall?: (stalled: boolean) => void;
} = {}): Promise<void> {
  const f = fb();
  if (!f) throw new Error('Firebase is not configured');
  const r = ref(f.storage, path);
  if (o.again && await isThere(r)) return;
  try {
    await putOnce(r, blob, contentType, o);
  } catch (e) {
    if ((e as { code?: string })?.code === 'storage/unauthorized' && await isThere(r)) return;
    throw e;
  }
}
async function isThere(r: StorageReference) {
  try { await getMetadata(r); return true; } catch (e) {
    if ((e as { code?: string })?.code === 'storage/object-not-found') return false;
    throw e;
  }
}
function putOnce(r: StorageReference, blob: Blob, contentType: string, o: { onBytes?: (sent: number, total: number) => void; onStall?: (stalled: boolean) => void }) {
  return new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(r, blob, { contentType });
    let bytes = -1, moved = Date.now(), kicked = Date.now(), stalled = false, over = false;
    const stall = (on: boolean) => { if (on !== stalled) { stalled = on; o.onStall?.(on); } };
    // The SDK waits up to a minute between its own tries; retry the stuck request sooner, keeping what's uploaded.
    const kick = () => {
      kicked = Date.now();
      if (task.snapshot.state === 'running' && task.pause()) task.resume();
    };
    const timer = setInterval(() => {
      const idle = Date.now() - moved;
      if (idle > STALL_MS) stall(true);
      if (idle > (bytes > 0 ? RESTART_PART_MS : RESTART_MS)) { finish(); task.cancel(); reject(Object.assign(new Error('Upload stalled'), { net: 'offline' })); return; }
      if (idle > KICK_MS && Date.now() - kicked > KICK_MS) kick();
    }, 2000);
    const offWake = onWake(() => { if (Date.now() - moved > 2000) kick(); });
    const finish = () => { over = true; clearInterval(timer); offWake(); stall(false); };
    task.on('state_changed', (s) => {
      if (over) return;
      if (s.bytesTransferred !== bytes) { bytes = s.bytesTransferred; moved = Date.now(); stall(false); }
      o.onBytes?.(s.bytesTransferred, s.totalBytes);
    }, (e) => { if (!over) { finish(); reject(e); } }, () => { if (!over) { finish(); resolve(); } });
  });
}

const urlCache = new Map<string, Promise<string>>();
/** Paths the storage says aren't there (deleted by the monthly clean-up, see lib/media.ts). */
const goneCache = new Set<string>();
/** A displayable URL for a stored path, or the local uri as is. */
export function photoUrl(p: { uri?: string; path?: string } | string | null | undefined): Promise<string | null> {
  return photoLookup(p).then((u) => (u === GONE ? null : u));
}
export const GONE = 'gone';
/** Like photoUrl, but says GONE when the file was deleted (rather than not loading for another reason). */
export function photoLookup(p: { uri?: string; path?: string } | string | null | undefined): Promise<string | null> {
  if (!p) return Promise.resolve(null);
  if (typeof p === 'string') p = /^(file|data|blob|https?|content|ph|assets-library):/.test(p) ? { uri: p } : { path: p };
  if (p.uri) return Promise.resolve(p.uri);
  const f = fb();
  if (!p.path || !f) return Promise.resolve(null);
  const path = p.path;
  if (goneCache.has(path)) return Promise.resolve(GONE);
  let u = urlCache.get(path);
  if (!u) {
    u = getDownloadURL(ref(f.storage, path));
    urlCache.set(path, u);
    u.catch(() => urlCache.delete(path));
  }
  return u.catch((e: { code?: string }) => {
    if (e?.code === 'storage/object-not-found') { goneCache.add(path); return GONE; }
    return null;
  });
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
