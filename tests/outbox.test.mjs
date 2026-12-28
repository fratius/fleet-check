// The outbox's logic (src/lib/outboxcore.ts): uploads that wait on the phone and try again by themselves.
// Run: node --test tests/outbox.test.mjs (Node 22 runs the TypeScript file as it is).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FLAKY_TRIES, Outbox, STALE_MS, alreadyThere, staleRecord, startOrder, withWaiting, withoutEnded } from '../src/lib/outboxcore.ts';

const offline = () => Object.assign(new Error('Network request failed'), { kind: 'offline' });
const flaky = () => Object.assign(new Error('deadline-exceeded'), { kind: 'flaky' });
const refused = (m) => Object.assign(new Error(m), { kind: null });

/** Fake storage, Firestore and server: `plan` says which calls fail how. */
function world(plan = {}) {
  const w = {
    stored: new Set(), walks: new Set(), server: [], persisted: [], dropped: [], after: [], naps: 0, uploads: [], saves: [],
    fail: { upload: [...(plan.upload || [])], save: [...(plan.save || [])], server: [...(plan.server || [])] },
  };
  w.ops = {
    async upload(j, f, again, onBytes) {
      w.uploads.push({ path: f.path, again });
      const e = w.fail.upload.shift();
      if (e) throw e();
      onBytes(f.size || 1);
      w.stored.add(f.path);
    },
    async saveWalk(j, again) {
      w.saves.push({ id: j.id, again });
      const e = w.fail.save.shift();
      if (e) throw e();
      w.walks.add(j.id);
    },
    async server(j) {
      const e = w.fail.server.shift();
      if (e) throw e();
      w.server.push(`${j.then.fn}:${j.id}`);
    },
    after(j) { w.after.push(j.id); },
    async persist(jobs) { w.persisted.push(JSON.parse(JSON.stringify(jobs))); },
    async dropFiles(j) { w.dropped.push(j.id); },
    errKind: (e) => e.kind ?? null,
    message: (e) => e.message,
    async nap() { w.naps++; await new Promise((r) => setTimeout(r, 1)); },
  };
  return w;
}

const walkJob = (id, over = {}) => ({
  id, type: 'walk', what: 'pickup', orgId: 'o1', uid: 'u1', vehicleId: 'v1', vehicleName: 'Van 1', assignmentId: null,
  then: { fn: 'pickUpVan' }, createdAt: 1, status: 'queued', walk: { vehicleId: 'v1', photos: [] },
  files: [1, 2, 3, 4].map((n) => ({ key: `${id}/0${n}.jpg`, path: `orgs/o1/walkarounds/${id}/0${n}.jpg`, mime: 'image/jpeg', size: 100 })),
  ...over,
});

/** Waits until the outbox has nothing running. */
async function settle(ob, ms = 2000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    await new Promise((r) => setTimeout(r, 5));
    if (!ob.running && ![...ob.live.values()].some((l) => l.step && l.waiting)) {
      await new Promise((r) => setTimeout(r, 20));
      if (!ob.running) return;
    }
  }
}

test('uploads the photos, writes the walk-around, then picks up the van, and forgets the job', async () => {
  const w = world();
  const ob = new Outbox(w.ops);
  ob.start('u1');
  await ob.add(walkJob('w1'));
  await settle(ob);
  assert.equal(w.stored.size, 4);
  assert.ok(w.walks.has('w1'));
  assert.deepEqual(w.server, ['pickUpVan:w1']);
  assert.equal(ob.jobs.length, 0);
  assert.ok(ob.done.has('w1'));
  assert.deepEqual(w.dropped, ['w1']);
  assert.deepEqual(w.after, ['w1']);
  assert.deepEqual(w.persisted.at(-1), []);
});

test('no connection: waits and tries again by itself, nothing is asked again', async () => {
  const w = world({ upload: [offline, offline, offline], save: [offline], server: [offline, offline] });
  const ob = new Outbox(w.ops);
  const seen = [];
  ob.subscribe(() => { const l = ob.live.get('w2'); if (l) seen.push(l.waiting); });
  ob.start('u1');
  await ob.add(walkJob('w2'));
  await settle(ob);
  assert.equal(w.stored.size, 4);
  assert.deepEqual(w.server, ['pickUpVan:w2']);
  assert.ok(w.naps >= 6);
  assert.ok(seen.includes(true), 'it said it was waiting for the connection');
  assert.equal(ob.jobs.length, 0);
});

test('after the app was closed half way: only what is missing is done again, carefully', async () => {
  // Saved on the phone: two photos up, a third started, the walk-around write started.
  const saved = walkJob('w3');
  saved.files[0].done = true; saved.files[0].tried = true;
  saved.files[1].done = true; saved.files[1].tried = true;
  saved.files[2].tried = true;
  saved.walkTried = false;
  const w = world();
  const ob = new Outbox(w.ops);
  ob.load([saved]);
  ob.start('u1');
  await settle(ob);
  assert.deepEqual(w.uploads, [{ path: saved.files[2].path, again: true }, { path: saved.files[3].path, again: false }]);
  assert.deepEqual(w.server, ['pickUpVan:w3']);

  const s2 = walkJob('w4');
  s2.files.forEach((f) => { f.done = true; f.tried = true; });
  s2.walkTried = true;
  const w2 = world();
  const ob2 = new Outbox(w2.ops);
  ob2.load([s2]);
  ob2.start('u1');
  await settle(ob2);
  assert.deepEqual(w2.uploads, []);
  assert.deepEqual(w2.saves, [{ id: 'w4', again: true }]);
  assert.deepEqual(w2.server, ['pickUpVan:w4']);
});

test('the server refuses: it stops with the reason, the photos stay uploaded, and trying again sends only the step', async () => {
  const w = world({ server: [() => refused('Drop off Van 9 first, with its photos or a video.')] });
  const ob = new Outbox(w.ops);
  ob.start('u1');
  await ob.add(walkJob('w5'));
  await settle(ob);
  const j = ob.jobs.find((x) => x.id === 'w5');
  assert.equal(j.status, 'failed');
  assert.equal(j.error, 'Drop off Van 9 first, with its photos or a video.');
  assert.deepEqual(w.dropped, ['w5'], 'the files are up, so they are deleted from the phone');
  assert.equal(w.uploads.length, 4);
  assert.equal(w.saves.length, 1);
  ob.retry('w5');
  await settle(ob);
  assert.equal(w.uploads.length, 4, 'no upload again');
  assert.equal(w.saves.length, 1, 'no second walk-around');
  assert.deepEqual(w.server, ['pickUpVan:w5']);
  assert.equal(ob.jobs.length, 0);
});

// Blind test, 26 Nov 2026, cause 3a (1d): the van got another driver after the photos were taken.
test('a pick-up refused because another driver has the van now: "Take it over" sends it again with takeOver and the handover the refusal saw', async () => {
  const taken = () => Object.assign(new Error('Another driver has this van now. Take it over?'), { kind: null, code: 'functions/already-exists', details: { t: 'x', v: { expect: 'a9' } } });
  const w = world({ server: [taken] });
  const sent = [];
  const server = w.ops.server;
  w.ops.server = async (j) => { sent.push({ ...j.then }); return server(j); };
  const ob = new Outbox(w.ops);
  ob.start('u1');
  await ob.add(walkJob('w9', { then: { fn: 'pickUpVan', plate: 'B-DS 104' } }));
  await settle(ob);
  const j = ob.jobs.find((x) => x.id === 'w9');
  assert.deepEqual([j.status, j.errorCode, j.errorExpect], ['failed', 'functions/already-exists', 'a9']);
  assert.deepEqual(w.server, [], 'nothing happened');
  // Not for another kind of job; for this one: once, with the plate kept.
  ob.takeOver('nope');
  ob.takeOver('w9');
  await settle(ob);
  assert.deepEqual(sent.at(-1), { fn: 'pickUpVan', plate: 'B-DS 104', takeOver: true, expect: 'a9' });
  assert.deepEqual(w.server, ['pickUpVan:w9']);
  assert.equal(w.uploads.length, 4, 'the photos aren\'t uploaded again');
  assert.equal(ob.jobs.length, 0);
});

test('a slow server is tried a few times, then it stops (and can be tried again)', async () => {
  const w = world({ server: Array(FLAKY_TRIES).fill(flaky) });
  const ob = new Outbox(w.ops);
  ob.start('u1');
  await ob.add({ ...walkJob('v6'), type: 'video', what: 'dropoff', then: { fn: 'dropOffVan' }, walk: null, files: [{ key: 'v6/original.mp4', path: 'orgs/o1/videos/u1/v6/original.mp4', mime: 'video/mp4', size: 1000 }] });
  await settle(ob);
  assert.equal(ob.jobs[0].status, 'failed');
  ob.retry('v6');
  await settle(ob);
  assert.deepEqual(w.server, ['dropOffVan:v6']);
  assert.deepEqual(w.saves, [], 'a video has no walk-around record');
});

test('only the signed-in person\'s jobs run, oldest first (the drop-off before the next pick-up)', async () => {
  const w = world();
  const ob = new Outbox(w.ops);
  ob.load([
    walkJob('a', { what: 'dropoff', then: { fn: 'dropOffVan' }, createdAt: 1 }),
    walkJob('b', { createdAt: 2 }),
    walkJob('c', { uid: 'someone-else', createdAt: 3 }),
  ]);
  ob.start(null);
  await settle(ob);
  assert.deepEqual(w.server, []);
  ob.start('u1');
  await settle(ob);
  assert.deepEqual(w.server, ['dropOffVan:a', 'pickUpVan:b']);
  assert.deepEqual(ob.jobs.map((j) => j.id), ['c']);
});

test('removing a waiting job stops it and deletes its files', async () => {
  const w = world({ upload: Array(100000).fill(offline) });
  const ob = new Outbox(w.ops);
  ob.start('u1');
  await ob.add(walkJob('w7'));
  await new Promise((r) => setTimeout(r, 30));
  await ob.remove('w7');
  await settle(ob);
  assert.equal(ob.jobs.length, 0);
  assert.ok(w.dropped.includes('w7'));
  assert.deepEqual(w.server, []);
  assert.ok(!ob.done.has('w7'));
});

const changeJob = (id, over = {}) => ({
  id, type: 'change', what: 'change', orgId: 'o1', uid: 'u1', vehicleId: 'v1', vehicleName: 'Van 1', assignmentId: null, then: null,
  createdAt: 1, status: 'queued', files: [], title: 'Give Van 1 to Ali',
  change: { kind: 'call', fn: 'assignVan', data: { orgId: 'o1', vehicleId: 'v1', driverId: 'ali', rid: 'rid-abc12345' } }, ...over,
});

test('a change (giving a van) waits without a connection, is sent once, and its answer is kept for the screen', async () => {
  const w = world({ server: [offline, offline] });
  w.ops.server = async (j) => {
    const e = w.fail.server.shift();
    if (e) throw e();
    w.server.push(`${j.change.fn}:${j.change.data.rid}`);
    return { assignmentId: 'a9' };
  };
  const ob = new Outbox(w.ops);
  ob.start('u1');
  await ob.add(changeJob('c1'));
  await settle(ob);
  assert.deepEqual(w.server, ['assignVan:rid-abc12345'], 'the same request id each time');
  assert.deepEqual(ob.results.get('c1'), { assignmentId: 'a9' });
  assert.equal(ob.jobs.length, 0);
  assert.deepEqual(w.uploads, [], 'a change has no files');
  assert.deepEqual(w.saves, []);
});

// Blind test, 26 Nov 2026, cause 3b (1): a give that waited offline while someone else gave the van.
test('a give refused because someone has the van now: "Give it anyway" sends it again with the handover the question named', async () => {
  const w = world();
  const sent = [];
  let refuse = true;
  w.ops.server = async (j) => {
    sent.push({ ...j.change.data });
    if (refuse) { refuse = false; throw Object.assign(new Error('Ali Driver has this van now. Give it to Ben Driver anyway?'), { kind: null, code: 'already-exists', details: { t: 'x', v: { expect: 'a7' } } }); }
    return { assignmentId: 'a9' };
  };
  const ob = new Outbox(w.ops);
  ob.start('u1');
  await ob.add(changeJob('c9', { change: { kind: 'call', fn: 'assignVan', data: { orgId: 'o1', vehicleId: 'v1', driverId: 'ben', expect: null, rid: 'rid-c9c9c9c9' } } }));
  await settle(ob);
  const j = ob.jobs.find((x) => x.id === 'c9');
  assert.deepEqual([j.status, j.errorCode, j.errorVars?.expect], ['failed', 'already-exists', 'a7']);
  ob.anyway('nope');
  ob.anyway('c9');
  await settle(ob);
  assert.deepEqual(sent.map((d) => d.expect), [null, 'a7']);
  assert.equal(sent[1].rid, 'rid-c9c9c9c9', 'the same request');
  assert.deepEqual(ob.results.get('c9'), { assignmentId: 'a9' });
  assert.equal(ob.jobs.length, 0);
});

// Blind test, 27 Nov 2026, cause 3b round 2, F01: the strip stayed up to 17 s after the connection came back while a
// change waited. A change is tried at least every 8 s, and the try right after the connection is back shows as
// being sent, not as "no connection".
test('a change without a connection is tried at least every 8 s, and shows as being sent once the connection may be back', async () => {
  const w = world({ server: [offline, offline, offline, offline, offline, offline] });
  const naps = [];
  let back = false;
  w.ops.nap = async (ms) => { naps.push(ms); if (naps.length === 6) back = true; await new Promise((r) => setTimeout(r, 1)); };
  w.ops.awake = () => back;
  const during = [];
  w.ops.server = async (j) => {
    during.push(ob.live.get(j.id)?.waiting);
    const e = w.fail.server.shift();
    if (e) throw e();
    return { ok: true };
  };
  const ob = new Outbox(w.ops);
  ob.start('u1');
  await ob.add(changeJob('c8'));
  await settle(ob);
  assert.equal(ob.jobs.length, 0, 'sent');
  assert.equal(naps.length, 6);
  assert.ok(naps.every((ms) => ms <= 8000), `naps of at most 8 s: ${naps.join(', ')}`);
  assert.equal(during.at(-1), false, 'the try after the connection came back shows as being sent');
  assert.ok(during.slice(1, -1).every((x) => x === true), 'before that, as waiting for the connection');
  // Photos and videos keep the longer waits (they're big; nobody watches each try).
  const w2 = world({ server: [offline, offline, offline, offline, offline, offline] });
  const naps2 = [];
  w2.ops.nap = async (ms) => { naps2.push(ms); await new Promise((r) => setTimeout(r, 1)); };
  const ob2 = new Outbox(w2.ops);
  ob2.start('u1');
  await ob2.add(walkJob('w8'));
  await settle(ob2);
  assert.ok(Math.max(...naps2) > 8000, 'uploads back off further');
});

test('a change with a photo (a check done with its photo): the photo goes up first, then the change', async () => {
  const w = world();
  const order = [];
  const up = w.ops.upload;
  w.ops.upload = async (...a) => { order.push('photo'); return up(...a); };
  w.ops.server = async () => { order.push('change'); return { id: 'd1' }; };
  const ob = new Outbox(w.ops);
  ob.start('u1');
  await ob.add(changeJob('c2', { files: [{ key: 'c2/1.jpg', path: 'orgs/o1/routines/u1/x.jpg', mime: 'image/jpeg', size: 10 }],
    change: { kind: 'call', fn: 'routineDone', data: { orgId: 'o1', vehicleId: 'v1', routineId: 'r1', ok: true, path: 'orgs/o1/routines/u1/x.jpg', rid: 'rid-def67890' } } }));
  await settle(ob);
  assert.deepEqual(order, ['photo', 'change']);
  assert.ok(w.dropped.includes('c2'));
});

test('a refused change stops with the server\'s reason; jobs after it still go', async () => {
  const w = world();
  let n = 0;
  w.ops.server = async (j) => { if (n++ === 0) throw refused('While this was waiting to be sent, someone else changed who has Van 1.'); return { ok: true, id: j.id }; };
  const ob = new Outbox(w.ops);
  ob.start('u1');
  await ob.add(changeJob('c3'));
  await ob.add(changeJob('c4', { change: { kind: 'write', op: 'update', path: ['orgs', 'o1', 'vehicles', 'v1'], data: { name: 'Van One' } } }));
  await settle(ob);
  assert.equal(ob.jobs.find((j) => j.id === 'c3').status, 'failed');
  assert.match(ob.jobs.find((j) => j.id === 'c3').error, /someone else changed/);
  assert.deepEqual(ob.results.get('c4'), { ok: true, id: 'c4' });
});

test('two lanes: a change about another van goes while a video waits for the connection; one about the same van waits for it', async () => {
  const w = world();
  const order = [];
  let signal = false;
  // The walk-around's photos can't go up until there's a signal again.
  w.ops.upload = async (j, f, again, onBytes) => {
    if (!signal) throw offline();
    onBytes(f.size || 1);
    w.stored.add(f.path);
  };
  w.ops.server = async (j) => { order.push(j.type === 'change' ? `${j.change.fn}:${j.id}` : `${j.then.fn}:${j.id}`); return { ok: true }; };
  const ob = new Outbox(w.ops);
  ob.start('u1');
  await ob.add(walkJob('w9'));
  await ob.add(changeJob('c-same', { change: { kind: 'call', fn: 'routineDone', data: { orgId: 'o1', vehicleId: 'v1', rid: 'rid-same0001' } } }));
  await ob.add(changeJob('c-other', { vehicleId: 'v2', vehicleName: 'Van 2', change: { kind: 'call', fn: 'assignVan', data: { orgId: 'o1', vehicleId: 'v2', rid: 'rid-othr0001' } } }));
  // Without a signal, only the change about the other van can go (it needs no upload).
  for (let i = 0; i < 200 && !order.length; i++) await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(order, ['assignVan:c-other']);
  assert.ok(ob.jobs.some((j) => j.id === 'c-same'), 'the change about Van 1 waits for its photos');
  signal = true;
  await settle(ob, 4000);
  assert.deepEqual(order, ['assignVan:c-other', 'pickUpVan:w9', 'routineDone:c-same']);
  assert.equal(ob.jobs.length, 0);
});

test('a record write that already reached the server (Firestore sent it) is not sent again', async () => {
  const w = world({ server: [offline] });
  let sends = 0;
  w.ops.server = async () => { sends++; const e = w.fail.server.shift(); if (e) throw e(); return null; };
  const ob = new Outbox(w.ops);
  ob.start('u1');
  await ob.add(changeJob('c-w', { change: { kind: 'write', op: 'update', path: ['orgs', 'o1', 'vehicles', 'v1'], data: { name: 'Van One' } } }));
  await ob.sent('c-w');
  await settle(ob);
  assert.ok(sends <= 1, 'at most the one try that was already under way');
  assert.equal(ob.jobs.length, 0);
});

test('an incident or a comment on damage that waited too long is sent once more as made now; nothing else is', () => {
  const now = 1_800_000_000_000;
  const denied = Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
  const write = (coll, createdAt, op = 'set') => ({ kind: 'write', op, path: ['orgs', 'o1', coll, 'x1'], data: { note: 'n', createdAt } });
  // Made twenty minutes ago without a connection: the rules refuse a time that far from the server's.
  assert.equal(staleRecord(write('incidents', now - 20 * 60_000), denied, now), true);
  assert.equal(staleRecord(write('damageNotes', now - STALE_MS - 1), { code: 'firestore/permission-denied' }, now), true);
  // Just made and refused: refused for another reason (not the person's to add), told as it is.
  assert.equal(staleRecord(write('incidents', now - 1000), denied, now), false);
  // A phone whose clock runs ahead: sending it again as "now" wouldn't help.
  assert.equal(staleRecord(write('incidents', now + 30 * 60_000), denied, now), false);
  // Another failure, another kind of record, a correction, a call: never.
  assert.equal(staleRecord(write('incidents', now - 20 * 60_000), { code: 'unavailable' }, now), false);
  assert.equal(staleRecord(write('vehicles', now - 20 * 60_000), denied, now), false);
  assert.equal(staleRecord(write('incidents', now - 20 * 60_000, 'update'), denied, now), false);
  assert.equal(staleRecord({ kind: 'call', fn: 'assignVan', data: { createdAt: now - 20 * 60_000 } }, denied, now), false);
  assert.equal(staleRecord({ kind: 'write', op: 'set', path: ['orgs', 'o1', 'incidents', 'x1'], data: null }, denied, now), false);
});

// Blind test, 23 Dec 2026, F01: a van renamed offline in a second browser tab lost its new name when that tab was loaded
// again: the change was only in that tab's memory. Now it waits in the shared list with the name of its tab.
test('two tabs: a record another open tab sends itself isn\'t sent from here, what follows it waits, other changes go; once that tab is gone it\'s sent, in order', async () => {
  const w = world();
  const open = new Set(['tab2']);
  w.ops.server = async (j) => { w.server.push(j.id); return null; };
  w.ops.elsewhere = (j) => open.has(j.tab);
  const ob = new Outbox(w.ops);
  ob.start('u1');
  const change = (id, change, over = {}) => ({ id, type: 'change', what: 'change', orgId: 'o1', uid: 'u1', vehicleId: '', vehicleName: '', assignmentId: null, then: null, createdAt: 1, files: [], status: 'queued', change, ...over });
  ob.load([
    change('rename', { kind: 'write', op: 'update', path: ['orgs', 'o1', 'vehicles', 'v1'], data: { name: 'Van One' } }, { vehicleId: 'v1', tab: 'tab2' }),
    change('review', { kind: 'write', op: 'update', path: ['orgs', 'o1', 'checks', 'k1'], data: { status: 'reviewed' } }, { tab: 'tab2' }),
    change('sameVan', { kind: 'call', fn: 'assignVan', data: { orgId: 'o1', vehicleId: 'v1', driverId: 'd1' } }, { vehicleId: 'v1' }),
    change('itsLog', { kind: 'call', fn: 'logReview', data: { orgId: 'o1', checkId: 'k1' } }, { vehicleId: 'v9' }),
    change('sameRecord', { kind: 'write', op: 'update', path: ['orgs', 'o1', 'checks', 'k1'], data: { status: 'submitted' } }),
    change('other', { kind: 'call', fn: 'assignVan', data: { orgId: 'o1', vehicleId: 'v2', driverId: 'd2' } }, { vehicleId: 'v2' }),
  ]);
  ob.kick();
  await settle(ob);
  assert.deepEqual(w.server, ['other']);
  assert.equal(ob.jobs.length, 5, 'the rest waits');
  // The review went through in its own tab: that tab takes it off the list; what followed it goes.
  await ob.remove('review');
  ob.kick();
  await settle(ob);
  assert.deepEqual(w.server, ['other', 'itsLog', 'sameRecord']);
  // The tab is gone (loaded again, or closed): its change is sent from here, before the give of the same van.
  open.clear();
  ob.kick();
  await settle(ob);
  assert.deepEqual(w.server, ['other', 'itsLog', 'sameRecord', 'rename', 'sameVan']);
  assert.equal(ob.jobs.length, 0);
});

test('two tabs: a record its own tab couldn\'t get through is tried once more here and stops with the reason', async () => {
  const w = world({ server: [() => refused('This change was refused.')] });
  w.ops.elsewhere = (j) => j.tab === 'tab2';
  const ob = new Outbox(w.ops);
  ob.start('u1');
  ob.load([{ id: 'r1', type: 'change', what: 'change', orgId: 'o1', uid: 'u1', vehicleId: 'v1', vehicleName: '', assignmentId: null, then: null, createdAt: 1, files: [], status: 'queued', tab: 'tab2',
    change: { kind: 'write', op: 'update', path: ['orgs', 'o1', 'vehicles', 'v1'], data: { name: 'Van One' } } }]);
  ob.kick();
  await settle(ob);
  assert.equal(ob.jobs[0].status, 'queued');
  ob.release('r1');
  await settle(ob);
  assert.equal(ob.jobs[0].status, 'failed');
  assert.equal(ob.jobs[0].error, 'This change was refused.');
  assert.equal(w.persisted.at(-1)[0].tab, null);
});

test('a refused write that\'s on the server already, exactly as written, went through before; anything else is a real refusal', () => {
  const upd = (data) => ({ kind: 'write', op: 'update', path: ['orgs', 'o1', 'checks', 'k1'], data });
  const there = { status: 'reviewed', reviewedAt: 5, review: { by: 'u1', at: 5, decisions: { 0: { damage: true, known: null } }, manual: [] }, plate: 'B-XY 1' };
  assert.equal(alreadyThere(upd({ status: 'reviewed', reviewedAt: 5, review: { by: 'u1', at: 5, decisions: { 0: { damage: true, known: null } }, manual: [] } }), there), true);
  assert.equal(alreadyThere(upd({ status: 'reviewed', reviewedAt: 6 }), there), false, 'someone finished it at another moment');
  assert.equal(alreadyThere(upd({ 'review.by': 'u1' }), there), true, 'a field by its path');
  assert.equal(alreadyThere(upd({ review: { by: 'u1' } }), there), false);
  assert.equal(alreadyThere(upd({}), there), false);
  assert.equal(alreadyThere(upd({ status: 'reviewed' }), null), false);
  assert.equal(alreadyThere({ kind: 'write', op: 'set', path: ['orgs', 'o1', 'incidents', 'i1'], data: { note: 'x', createdAt: 1 } }, { note: 'x', createdAt: 1 }), true);
  assert.equal(alreadyThere({ kind: 'write', op: 'set', path: ['orgs', 'o1', 'incidents', 'i1'], data: { note: 'x', createdAt: 1 } }, { note: 'y', createdAt: 1 }), false);
  assert.equal(alreadyThere({ kind: 'write', op: 'delete', path: ['invites', 't1'] }, null), true);
  assert.equal(alreadyThere({ kind: 'write', op: 'delete', path: ['invites', 't1'] }, { a: 1 }), false);
  assert.equal(alreadyThere({ kind: 'call', fn: 'x', data: { a: 1 } }, { a: 1 }), false);
});

// Blind test, 23 Dec 2026, round 2 (F01, F02): in an app opened without a connection a decision in a review didn't show,
// and "Finish review" then saved the old one. What waits on the phone is laid over the lists.
test('what waits on this phone shows on the lists, in its order: a change, a new record, one taken away', () => {
  const w = (id, op, path, data, over = {}) => ({ id, status: 'queued', change: { kind: 'write', op, path: ['orgs', 'o1', ...path], data, ...over } });
  const rows = [{ id: 'k2', createdAt: 20, status: 'submitted', review: { decisions: { 0: { damage: true } }, manual: [] } }, { id: 'k1', createdAt: 10, status: 'submitted', review: null }];
  // Nothing of this list waits: the very same list, so nothing is drawn again.
  assert.equal(withWaiting(rows, [], 'o1', 'checks'), rows);
  assert.equal(withWaiting(rows, [w('a', 'update', ['vehicles', 'k2'], { name: 'x' })], 'o1', 'checks'), rows);
  assert.equal(withWaiting(rows, [w('a', 'update', ['checks', 'k2'], { status: 'x' })], 'o2', 'checks'), rows, 'another company');
  // The decision, then the review finished with it.
  const got = withWaiting(rows, [w('a', 'update', ['checks', 'k2'], { review: { decisions: { 0: { damage: false } }, manual: [] } }), w('b', 'update', ['checks', 'k2'], { status: 'reviewed', 'review.by': 'u1' })], 'o1', 'checks');
  assert.deepEqual(got[0], { id: 'k2', createdAt: 20, status: 'reviewed', review: { decisions: { 0: { damage: false } }, manual: [], by: 'u1' } });
  assert.equal(got[1], rows[1]);
  assert.equal(rows[0].status, 'submitted', 'the list it came from is as it was');
  // A stopped one doesn't show (the server refused it), one for a record that isn't here neither.
  assert.equal(withWaiting(rows, [{ ...w('a', 'update', ['checks', 'k2'], { status: 'reviewed' }), status: 'failed' }], 'o1', 'checks'), rows);
  assert.deepEqual(withWaiting(rows, [w('a', 'update', ['checks', 'k9'], { status: 'reviewed' })], 'o1', 'checks').map((r) => r.id), ['k2', 'k1']);
  // A new record in its place, newest first; one taken away.
  assert.deepEqual(withWaiting(rows, [w('a', 'set', ['checks', 'k3'], { createdAt: 15 }), w('b', 'delete', ['checks', 'k1'], null)], 'o1', 'checks'), [rows[0], { id: 'k3', createdAt: 15 }]);
});

test('23 Dec, round 3: a record write never overtakes an older one of the same record', () => {
  const path = ['orgs', 'o1', 'checks', 'k1'];
  const w = (id, over = {}) => ({ id, type: 'change', uid: 'u1', status: 'queued', change: { kind: 'write', op: 'update', path, data: {} }, ...over });
  const order = (jobs, { runner = true, started = [], away = [] } = {}) => {
    const r = startOrder(jobs, 'u1', path, { runner, started: (id) => started.includes(id), elsewhere: (j) => away.includes(j.id) });
    return [r.first.map((j) => j.id).join(), r.now];
  };
  assert.deepEqual(order([]), ['', true]);
  // Made before the page was loaded again: only the oldest is started by itself. "Finish review" went out before the
  // others, which were then refused; a van's older name would have come after the newer one.
  assert.deepEqual(order([w('a'), w('b'), w('c')], { started: ['a'] }), ['b,c', true]);
  assert.deepEqual(order([w('a'), w('b')], { started: ['a', 'b'] }), ['', true]);
  // Another open tab is sending one: this one waits its turn.
  assert.deepEqual(order([w('a'), w('b')], { away: ['a'] }), ['', false]);
  // A tab that doesn't send what waits: behind its own it goes itself, behind anything else the other tab sends it.
  assert.deepEqual(order([w('a')], { runner: false, started: ['a'] }), ['', true]);
  assert.deepEqual(order([w('a'), w('b')], { runner: false, started: ['a'] }), ['', false]);
  // Nobody waits for another record, another person's, a stopped one, one that's through, or a call.
  const others = [w('x', { change: { kind: 'write', op: 'update', path: ['orgs', 'o1', 'checks', 'k2'], data: {} } }), w('y', { uid: 'u2' }), w('z', { status: 'failed' }),
    w('q', { serverDone: true }), w('r', { change: { kind: 'call', fn: 'assignVan', data: { id: 'k1' } } })];
  assert.deepEqual(order(others), ['', true]);
  assert.deepEqual(order(others, { runner: false }), ['', true]);
});

test('a drop-off that went through ends that handover, whatever the list still says', async () => {
  const dropOff = (id, ends) => walkJob(id, { what: 'dropoff', then: { fn: 'dropOffVan' }, ends });
  const w = world({ server: [() => refused('You don\'t have this van.')] });
  const ob = new Outbox(w.ops);
  ob.start('u1');
  // Refused: nothing ended.
  await ob.add(dropOff('d1', 'a1'));
  await settle(ob);
  assert.equal(ob.ended.size, 0);
  await ob.add(dropOff('d2', 'a2'));
  await settle(ob);
  assert.deepEqual([...ob.ended], ['a2']);

  const van = (id, assignmentId, driverId = 'u1') => ({ id, assignedTo: { assignmentId, driverId } });
  const rows = [van('v1', 'a2'), van('v2', 'a5', 'u2'), { id: 'v3', assignedTo: null }];
  assert.deepEqual(withoutEnded(rows, ob.ended, 'u1').map((v) => v.id), ['v2', 'v3']);
  // The same list when there's nothing to take out: not a driver's app, another person's van, or the van given again.
  assert.equal(withoutEnded(rows, ob.ended, null), rows);
  assert.equal(withoutEnded(rows, ob.ended, 'u2'), rows);
  const again = [van('v1', 'a3')];
  assert.equal(withoutEnded(again, ob.ended, 'u1'), again);
});

// Blind test, 28 Dec 2026: a "Done" in Review made without a connection replaced who had cleared the item first. The
// rules keep the first one now, so the later one is refused: it counts as through, since the item is cleared.
test('a "Done" in Review refused because someone cleared the item already counts as through; an "Undo" doesn\'t', () => {
  const done = (data) => ({ kind: 'write', op: 'set', path: ['orgs', 'o1', 'reviewDone', 'v1~warn~t1~5'], data });
  const first = { done: true, by: 'olga', byName: 'Olga', at: 5 };
  const later = { done: true, by: 'mia', byName: 'Mia', at: 9 };
  assert.equal(alreadyThere(done(later), first), true);
  assert.equal(alreadyThere(done(later), { ...first, done: false }), false, 'it was undone: that refusal is something else');
  assert.equal(alreadyThere(done(later), null), false);
  assert.equal(alreadyThere(done({ ...later, done: false }), first), false, 'an Undo is not "cleared already"');
});
