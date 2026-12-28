/**
 * Uploads that wait on the phone until they get through (the "outbox"): the walk-around photos and the videos,
 * with what they're for (a pick-up, a drop-off, a handover's missing proof, a walk-around). Saved on the phone as
 * soon as the person taps the button, so nothing has to be done again when the connection drops, the app is
 * closed or the phone restarts. Each one goes through three steps, each done once: the files to storage, the
 * walk-around record (photos only), then the server step (the pick-up or drop-off). A step that fails because
 * there's no connection is tried again by itself; one the server refuses stops and says why.
 *
 * This file is the logic only, without Firebase or the phone's storage (those are `Ops`, see outbox.ts), so it can
 * be tested in Node (tests/outbox.test.mjs). No imports on purpose.
 */

export type HandoverKind = 'pickup' | 'dropoff';
/** The server step after the upload. */
export type Then =
  /**
   * A pick-up carries the plate the driver gave and, when the van has another driver, their "take it over" and the
   * handover their screen showed (blind test, 26 Nov 2026, cause 3a; functions pickUpVan).
   */
  | { fn: 'pickUpVan'; plate?: string; takeOver?: boolean; expect?: string | null }
  | { fn: 'dropOffVan' }
  | { fn: 'addHandoverPhotos' | 'addHandoverVideo'; assignmentId: string; kind: HandoverKind }
  | { fn: 'addVanVideo' };

/** One file waiting to go to storage. `key` finds it on the phone; `tried` = an upload was started (maybe finished). */
export interface OutFile { key: string; path: string; mime: string; size: number | null; done?: boolean; tried?: boolean }

/** A change sent to the server: a call (with its request id inside `data.rid`) or a record written directly. */
export type Change =
  | { kind: 'call'; fn: string; data: Record<string, unknown> }
  | { kind: 'write'; op: 'set' | 'update' | 'delete'; path: string[]; data?: Record<string, unknown> | null; merge?: boolean };

export interface Job {
  /** The walk-around's or the video's id (a change: its own id). */
  id: string;
  type: 'walk' | 'video' | 'change';
  /** What it's for: the photos or video of a pick-up or drop-off, a walk-around, or a change. */
  what: 'pickup' | 'dropoff' | 'walkaround' | 'change';
  orgId: string;
  uid: string;
  vehicleId: string;
  vehicleName: string;
  /** For proof added to a handover afterwards (a van a manager gave the driver, a missing drop-off). */
  assignmentId: string | null;
  /** The handover a drop-off ends (withoutEnded). */
  ends?: string | null;
  then: Then | null;
  createdAt: number;
  files: OutFile[];
  /** The walk-around record, written once its photos are up. */
  walk?: Record<string, unknown> | null;
  walkTried?: boolean;
  walkSaved?: boolean;
  serverTried?: boolean;
  serverDone?: boolean;
  /** Shown on the van's page when it's done. */
  doneText?: string | null;
  status: 'queued' | 'failed';
  /** Why it stopped (in the person's language). */
  error?: string | null;
  /** The refusal's code (functions/already-exists: another driver has the van now, for a pick-up's "take it over"). */
  errorCode?: string | null;
  /** For a take-over: the handover the refusal saw (sent back as `expect`, so a newer one isn't ended by surprise). */
  errorExpect?: string | null;
  /** The server's values with its refusal (a stale give's question: who has the van now, and `expect`). */
  errorVars?: Record<string, unknown> | null;
  /** A change: what to send, and what it is in the person's words (when it was made). */
  change?: Change;
  title?: string;
  /**
   * What the title and the reason it stopped were made from (lib/i18n.ts source()), so they show in the language
   * chosen later, not the one of the moment they were made (cause 4.4).
   */
  titleSrc?: unknown;
  errorSrc?: unknown;
  /** The person it's about (shown on their page). */
  personId?: string | null;
  /** The request id of the server step of a walk-around or video (functions/src/once.ts). */
  rid?: string;
  /**
   * The web app in several tabs: the tab that made this record write and sends it itself while it's open (lib/outbox.ts).
   * The tab that runs the jobs only takes it over once that tab is gone, so it's never lost and never written twice.
   */
  tab?: string | null;
}

/** What's happening right now (not saved). */
export interface Live { sent: number; total: number; step: 'upload' | 'save' | 'server' | null; waiting: boolean }

/** No connection (try again whenever), the server was slow or busy (a few times), or anything else (stop). */
export type ErrKind = 'offline' | 'flaky' | null;

export interface Ops {
  /** Puts one file in storage. `again`: an earlier try may have finished it already. */
  upload(job: Job, f: OutFile, again: boolean, onBytes: (sent: number) => void, onStall: (stalled: boolean) => void): Promise<void>;
  /** Writes the walk-around record. `again`: an earlier try may have written it. */
  saveWalk(job: Job, again: boolean, onStall: (stalled: boolean) => void): Promise<void>;
  /** The pick-up, drop-off or handover step, or a change. The server answers a repeat of a step that went through with success. */
  server(job: Job, onStall: (stalled: boolean) => void): Promise<unknown>;
  /** After it all went through: the video's playback copy, the message on the van's page. */
  after?(job: Job): void;
  /** Saves the list (the jobs, not the files). */
  persist(jobs: Job[]): Promise<void>;
  /** Deletes a job's files from the phone. */
  dropFiles(job: Job): Promise<void>;
  errKind(e: unknown): ErrKind;
  message(e: unknown): string;
  /** What a text of the app was made from, to show it again in another language (lib/i18n.ts source()). */
  source?(text: string): unknown;
  /** Waits, or less when the connection may be back. */
  nap(ms: number): Promise<void>;
  /** Did the connection just come back (lib/net.ts wake)? Then a try is shown as sending. */
  awake?(): boolean;
  /** Is the tab that sends this one itself (`tab`) still open? Then it isn't sent from here. */
  elsewhere?(job: Job): boolean;
}

/** How long to wait before trying again: 2, 4, 8, 16, then every 30 seconds. */
export const backoff = (n: number) => Math.min(30_000, 2000 * 2 ** Math.max(0, n));
/**
 * A change (a give, a retire, a licence check) is small and someone waits to see it go through: tried at least every
 * 8 s, so it goes within seconds of the connection coming back also where the phone doesn't say so (blind test,
 * cause 3b: the strip stayed up to 17 s).
 */
export const CHANGE_NAP = 8000;
/** A slow or busy server is tried this many times, then the job stops with its reason (it can be tried again). */
export const FLAKY_TRIES = 5;

/**
 * Records the rules only take with the server's time on them (firestore.rules: `createdAt` within ten minutes of
 * the server's clock, so nobody dates an incident or a comment on damage back).
 */
const TIMED = new Set(['incidents', 'damageNotes']);
/** Older than this, a refused record of that kind is taken to have waited too long. */
export const STALE_MS = 5 * 60_000;
/**
 * Was this record refused only because it waited on the phone (no connection, or the app was closed) for longer
 * than the rules allow between the time on it and the server's? Then it's sent once more as made now: like every
 * change made without a connection, it counts from when it reaches the server, and nobody has to write it again.
 */
export function staleRecord(c: Change, e: unknown, now: number): boolean {
  const code = String((e as { code?: unknown } | null)?.code || '');
  if (c.kind !== 'write' || c.op !== 'set' || !TIMED.has(c.path[2]) || (code !== 'permission-denied' && code !== 'firestore/permission-denied')) return false;
  const at = c.data?.createdAt;
  return typeof at === 'number' && now - at > STALE_MS;
}

/** The value at a field's name, or at a path of names ("review.at"), as Firestore reads the names of an update. */
function valueAt(o: unknown, name: string): unknown {
  if (o && typeof o === 'object' && name in o) return (o as Record<string, unknown>)[name];
  return name.split('.').reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined), o);
}
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => k in b && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
/**
 * Does the server's record (`there`, null: there's none) already say exactly what this write says? Then a refusal only
 * means it went through before and the rules take it once (an incident, a finished review): the page was loaded again
 * before it was told so.
 */
export function alreadyThere(c: Change, there: Record<string, unknown> | null): boolean {
  if (c.kind !== 'write') return false;
  if (c.op === 'delete') return there == null;
  const data = c.data || {};
  // A "Done" in Review that came after someone else's: the rules keep the first one's name and time. The item is
  // cleared, which is what was asked, so nothing stopped and there is nothing to try again.
  if (c.path[2] === 'reviewDone' && data.done === true && there?.done === true) return true;
  return there != null && Object.keys(data).length > 0 && Object.keys(data).every((k) => same(data[k], valueAt(there, k)));
}

/** A record with an update's fields, also those named by a path ("review.at"), as Firestore writes them. */
function patched<T extends object>(row: T, data: Record<string, unknown>): T {
  const out = { ...row } as Record<string, unknown>;
  for (const [name, v] of Object.entries(data)) {
    const path = name in out || !name.includes('.') ? [name] : name.split('.');
    let at = out;
    for (const k of path.slice(0, -1)) { at[k] = at[k] && typeof at[k] === 'object' ? { ...(at[k] as object) } : {}; at = at[k] as Record<string, unknown>; }
    at[path[path.length - 1]] = v;
  }
  return out as T;
}
/**
 * One list of a company (`name`: the collection) with the record writes that wait on this phone laid over it, in their
 * order. Firestore shows a write at once only where it has the record: not in an app opened without a connection, nor in
 * another tab. There a decision in a review stayed as it was, and "Finish review" then saved the old one (blind test,
 * 23 Dec 2026). The very same list when nothing of it waits.
 */
export function withWaiting<T extends { id: string }>(rows: T[], jobs: Job[], orgId: string | null | undefined, name: string): T[] {
  const mine = jobs.filter((j) => j.status === 'queued' && j.change?.kind === 'write' && j.change.path.length === 4 && j.change.path[1] === orgId && j.change.path[2] === name);
  if (!mine.length) return rows;
  const out = new Map(rows.map((r) => [r.id, r]));
  let added = false;
  for (const j of mine) {
    const w = j.change as Extract<Change, { kind: 'write' }>;
    const id = w.path[3], old = out.get(id), data = w.data || {};
    if (w.op === 'delete') out.delete(id);
    else if (w.op === 'update' || w.merge) { if (old) out.set(id, patched(old, data)); }
    else { if (!old) added = true; out.set(id, { ...data, id } as unknown as T); }
  }
  const list = [...out.values()];
  // Newest first, as the lists come.
  const at = (r: T) => Number((r as { createdAt?: number }).createdAt) || 0;
  return added ? list.sort((a, b) => at(b) - at(a)) : list;
}

/**
 * A driver's vans without the ones dropped off from this phone, by the handover each drop-off ended. The server has
 * said yes, but the app's list can be behind: the page then said "You dropped off …" and still offered "Drop off"
 * (blind tester, 27 Dec 2026). Given the van again it's a new handover, so it shows. The very same list when none of
 * them is in it.
 */
export function withoutEnded<T extends { assignedTo?: { assignmentId: string; driverId: string } | null }>(rows: T[], ended: ReadonlySet<string>, driverId: string | null): T[] {
  if (!driverId || !ended.size) return rows;
  const out = rows.filter((r) => !(r.assignedTo?.driverId === driverId && ended.has(r.assignedTo.assignmentId)));
  return out.length === rows.length ? rows : out;
}

/** Is `b` about the record `a` writes: another write of it, or a call that names it? Then it goes after `a`. */
function follows(a: Job, b: Job): boolean {
  const w = a.change, c = b.change;
  if (w?.kind !== 'write' || !c) return false;
  // (A company's own record is named by every call: not that one.)
  return c.kind === 'write' ? c.path.join('/') === w.path.join('/') : w.path.length >= 4 && Object.values(c.data).includes(w.path[w.path.length - 1]);
}

/**
 * A new record write and the older ones of the same record that still wait: which of them this tab starts first, in their
 * order (`first`), and whether it starts the new one itself (`now`), or leaves it to whoever sends the list. What's
 * started goes out in that order, so a write mustn't be started before an older one: those made before the page was
 * loaded again wait in the list and only the oldest is started by itself, and another tab may be sending one. ("Finish
 * review" overtook the decisions before it, which were then refused; blind test, 23 Dec 2026, round 3.)
 */
export function startOrder(jobs: Job[], uid: string, path: string[], o: { runner: boolean; started: (id: string) => boolean; elsewhere: (j: Job) => boolean }): { first: Job[]; now: boolean } {
  const older = jobs.filter((j) => j.status === 'queued' && !j.serverDone && j.uid === uid && j.change?.kind === 'write' && j.change.path.join('/') === path.join('/') && !o.started(j.id));
  if (!o.runner || older.some((j) => o.elsewhere(j))) return { first: [], now: !older.length };
  return { first: older, now: true };
}

class Stopped extends Error { constructor() { super('stopped'); } }

export class Outbox {
  jobs: Job[] = [];
  live = new Map<string, Live>();
  /** Jobs that went through in this session (so a screen waiting for one knows). */
  done = new Set<string>();
  /** Handovers that ended with a drop-off sent from here (withoutEnded). A new set each time, for the screens. */
  ended: ReadonlySet<string> = new Set();
  /** Jobs this outbox finished or removed (another tab's copy of the list may still have them). */
  forgotten = new Set<string>();
  /** What the server answered to jobs that went through in this session. */
  results = new Map<string, unknown>();
  private subs = new Set<() => void>();
  private lanes = { media: false, change: false };
  private again = { media: false, change: false };
  /** Is anything being sent right now? */
  get running() { return this.lanes.media || this.lanes.change; }
  private uid: string | null = null;
  private stopped = new Set<string>();
  version = 0;
  private ops: Ops;

  constructor(ops: Ops) { this.ops = ops; }

  subscribe(cb: () => void) { this.subs.add(cb); return () => { this.subs.delete(cb); }; }
  private emit() { this.version++; this.subs.forEach((f) => f()); }
  private save() { return this.ops.persist(this.jobs.map((j) => ({ ...j, files: j.files.map((f) => ({ ...f })) }))).catch(() => {}); }

  /** The saved list, read when the app starts (or added by another tab of the web app). */
  load(jobs: Job[]) {
    const have = new Set(this.jobs.map((j) => j.id));
    for (const j of jobs) if (j && j.id && !have.has(j.id) && !this.forgotten.has(j.id)) this.jobs.push(j);
    this.emit();
  }

  /** Shows the list as another tab saved it (a tab that doesn't run the jobs itself). */
  replace(jobs: Job[]) {
    if (this.running) return;
    this.jobs = jobs.filter((j) => j && j.id && !this.forgotten.has(j.id));
    this.emit();
  }

  /** Adds a job (its files are already kept on the phone) and starts it. */
  async add(job: Job) {
    this.jobs.push(job);
    this.emit();
    await this.save();
    this.kick();
  }

  /** A pick-up that stopped because another driver has the van now: the driver takes it over, and it goes again. */
  takeOver(id: string) {
    const j = this.jobs.find((x) => x.id === id);
    if (!j || j.status !== 'failed' || j.then?.fn !== 'pickUpVan') return;
    j.then = { fn: 'pickUpVan', plate: j.then.plate, takeOver: true, expect: j.errorExpect ?? null };
    this.retry(id);
  }

  /** A job that stopped: try it again. */
  /**
   * A give or make-free refused because someone has the van now (blind test, cause 3b): the person says "anyway", and
   * it goes again, the same request, with the handover the question named.
   */
  anyway(id: string) {
    const j = this.jobs.find((x) => x.id === id);
    const ex = j?.errorVars?.expect;
    if (!j || j.status !== 'failed' || j.change?.kind !== 'call' || !/already-exists/.test(j.errorCode || '') || typeof ex !== 'string') return;
    j.change = { ...j.change, data: { ...j.change.data, expect: ex } };
    this.retry(id);
  }

  retry(id: string) {
    const j = this.jobs.find((x) => x.id === id);
    if (!j || j.status !== 'failed') return;
    j.status = 'queued';
    j.error = null;
    j.errorSrc = null;
    this.emit();
    this.save();
    this.kick();
  }

  /** A record write its own tab couldn't get through (the server refused it later): from here on it's sent like any other. */
  release(id: string) {
    const j = this.jobs.find((x) => x.id === id);
    if (!j?.tab) return;
    j.tab = null;
    this.save();
    this.kick();
  }

  /** Removes a job and its files (a stopped one, or one the person doesn't want any more). */
  async remove(id: string) {
    const j = this.jobs.find((x) => x.id === id);
    if (!j) return;
    this.stopped.add(id);
    this.forgotten.add(id);
    this.jobs = this.jobs.filter((x) => x !== j);
    this.live.delete(id);
    this.emit();
    await this.save();
    await this.ops.dropFiles(j).catch(() => {});
  }

  /** Removes everything of one person (their account was deleted). */
  async forget(uid: string) {
    for (const j of this.jobs.filter((x) => x.uid === uid)) await this.remove(j.id);
  }

  /** Runs the jobs of this person (null: nobody signed in, nothing runs). */
  start(uid: string | null) {
    this.uid = uid;
    this.kick();
  }

  /**
   * Works through the waiting jobs, oldest first, one at a time per lane: photos and videos in one (a drop-off
   * before the next pick-up), changes in the other, so a change doesn't wait for someone's video to upload. A change
   * about a van waits for that van's photos or video sent before it (a check done after the pick-up).
   */
  kick() {
    this.runLane('media');
    this.runLane('change');
  }
  private laneOf(j: Job): 'media' | 'change' { return j.type === 'change' ? 'change' : 'media'; }
  /**
   * The next job of a lane, oldest first. A change about a van waits while that van's photos or video sent before it
   * are still going up; later changes about the same van or person wait behind it (their order stays), others go. The
   * same behind a record that another open tab is still sending itself (`tab`), also for what names that record.
   */
  private next(lane: 'media' | 'change', uid: string): Job | undefined {
    const heldVans = new Set<string>(), heldPeople = new Set<string>();
    const away: Job[] = [];
    for (let i = 0; i < this.jobs.length; i++) {
      const j = this.jobs[i];
      if (j.status !== 'queued' || j.uid !== uid || this.laneOf(j) !== lane) continue;
      // Through already (a record write Firestore sent): only taken off the list, nothing to wait for.
      if (lane === 'change' && j.serverDone) return j;
      if (lane === 'change') {
        const elsewhere = !!j.tab && !!this.ops.elsewhere?.(j);
        const waits = elsewhere || (j.vehicleId && (heldVans.has(j.vehicleId)
          || this.jobs.slice(0, i).some((x) => x.status === 'queued' && x.uid === uid && x.type !== 'change' && x.vehicleId === j.vehicleId)))
          || (j.personId && heldPeople.has(j.personId)) || away.some((x) => follows(x, j));
        if (waits) {
          if (elsewhere) away.push(j);
          if (j.vehicleId) heldVans.add(j.vehicleId);
          if (j.personId) heldPeople.add(j.personId);
          continue;
        }
      }
      return j;
    }
    return undefined;
  }
  private runLane(lane: 'media' | 'change') {
    if (this.lanes[lane]) { this.again[lane] = true; return; }
    this.lanes[lane] = true;
    (async () => {
      try {
        do {
          this.again[lane] = false;
          for (;;) {
            const uid = this.uid;
            const j = uid ? this.next(lane, uid) : undefined;
            if (!j) break;
            await this.run(j);
            // Its van's change may have been waiting for it.
            if (lane === 'media') this.runLane('change');
          }
        } while (this.again[lane]);
      } finally { this.lanes[lane] = false; }
    })();
  }

  /** A change already reached the server outside the runner (a record write Firestore sent): not sent again. */
  async sent(id: string) {
    const j = this.jobs.find((x) => x.id === id);
    if (!j || j.serverDone) return;
    j.serverDone = true;
    await this.save();
    this.kick();
  }

  private liveOf(j: Job): Live {
    let l = this.live.get(j.id);
    if (!l) { l = { sent: 0, total: 0, step: null, waiting: false }; this.live.set(j.id, l); }
    return l;
  }

  /** Runs a step until it goes through: without a connection it waits and tries again, as long as it takes. */
  private async attempt<T>(j: Job, fn: () => Promise<T>): Promise<T> {
    const l = this.liveOf(j);
    let n = 0, flaky = 0;
    for (;;) {
      if (this.stopped.has(j.id) || j.uid !== this.uid) throw new Stopped();
      // Tried again right after the connection may be back: shown as being sent, not as "no connection".
      if (l.waiting && this.ops.awake?.()) { l.waiting = false; this.emit(); }
      try {
        const out = await fn();
        if (l.waiting) { l.waiting = false; this.emit(); }
        return out;
      } catch (e) {
        if (e instanceof Stopped) throw e;
        const kind = this.ops.errKind(e);
        if (!kind || (kind === 'flaky' && ++flaky >= FLAKY_TRIES)) throw e;
        if (!l.waiting) { l.waiting = true; this.emit(); }
        await this.ops.nap(j.type === 'change' ? Math.min(CHANGE_NAP, backoff(n++)) : backoff(n++));
      }
    }
  }

  private async run(j: Job) {
    const l = this.liveOf(j);
    try {
      // 1. The files, three at a time.
      const sizes = (f: OutFile) => f.size || 1;
      l.total = j.files.reduce((n, f) => n + sizes(f), 0);
      l.sent = j.files.filter((f) => f.done).reduce((n, f) => n + sizes(f), 0);
      l.step = 'upload';
      this.emit();
      const todo = j.files.filter((f) => !f.done);
      const moving = new Map<OutFile, number>();
      const stalls = new Set<OutFile>();
      let failed: unknown = null;
      let next = 0;
      await Promise.all(Array.from({ length: Math.min(3, todo.length) }, async () => {
        while (next < todo.length && !failed) {
          const f = todo[next++];
          try {
            await this.attempt(j, async () => {
              const again = !!f.tried;
              if (!f.tried) { f.tried = true; await this.save(); }
              await this.ops.upload(j, f, again, (sent) => {
                moving.set(f, Math.min(sent, sizes(f)));
                l.sent = j.files.filter((x) => x.done).reduce((n, x) => n + sizes(x), 0) + [...moving.values()].reduce((a, b) => a + b, 0);
                if (stalls.delete(f) && !stalls.size) l.waiting = false;
                this.emit();
              }, (stalled) => {
                if (stalled) stalls.add(f); else stalls.delete(f);
                const w = stalls.size > 0;
                if (w !== l.waiting) { l.waiting = w; this.emit(); }
              });
            });
            stalls.delete(f);
            moving.delete(f);
            f.done = true;
            l.sent = j.files.filter((x) => x.done).reduce((n, x) => n + sizes(x), 0) + [...moving.values()].reduce((a, b) => a + b, 0);
            await this.save();
            this.emit();
          } catch (e) { failed = failed || e; }
        }
      }));
      if (failed) throw failed;

      // 2. The walk-around record.
      if (j.type === 'walk' && !j.walkSaved) {
        l.step = 'save'; this.emit();
        await this.attempt(j, async () => {
          const again = !!j.walkTried;
          if (!j.walkTried) { j.walkTried = true; await this.save(); }
          await this.ops.saveWalk(j, again, (stalled) => { if (stalled !== l.waiting) { l.waiting = stalled; this.emit(); } });
        });
        j.walkSaved = true;
        await this.save();
      }

      // 3. The pick-up, drop-off or handover, or the change itself.
      if ((j.then || j.change) && !j.serverDone) {
        l.step = 'server'; this.emit();
        const out = await this.attempt(j, async () => {
          // Reached the server meanwhile by another way (a record write Firestore sent itself): done.
          if (j.serverDone) return this.results.get(j.id) ?? null;
          if (!j.serverTried) { j.serverTried = true; await this.save(); }
          return this.ops.server(j, (stalled) => { if (stalled !== l.waiting) { l.waiting = stalled; this.emit(); } });
        });
        this.results.set(j.id, out);
        j.serverDone = true;
      }

      // Done: off the list, files deleted.
      this.jobs = this.jobs.filter((x) => x !== j);
      this.live.delete(j.id);
      this.done.add(j.id);
      this.forgotten.add(j.id);
      if (j.ends) this.ended = new Set([...this.ended, j.ends]);
      await this.save();
      this.emit();
      // Said first, so a page says "You dropped off …" at the moment the van goes.
      try { this.ops.after?.(j); } catch { /* only extras */ }
      await this.ops.dropFiles(j).catch(() => {});
    } catch (e) {
      if (e instanceof Stopped) { l.waiting = false; this.emit(); return; }
      j.status = 'failed';
      j.error = this.ops.message(e);
      j.errorSrc = this.ops.source?.(j.error) ?? null;
      j.errorCode = typeof (e as { code?: unknown } | null)?.code === 'string' ? (e as { code: string }).code : null;
      const ex = (e as { details?: { v?: { expect?: unknown } } } | null)?.details?.v?.expect;
      j.errorExpect = typeof ex === 'string' ? ex : null;
      const vars = (e as { details?: { v?: unknown } } | null)?.details?.v;
      j.errorVars = vars && typeof vars === 'object' ? { ...(vars as Record<string, unknown>) } : null;
      l.waiting = false;
      l.step = null;
      // Files that are up aren't needed on the phone any more.
      if (j.files.every((f) => f.done)) await this.ops.dropFiles(j).catch(() => {});
      await this.save();
      this.emit();
    }
  }
}
