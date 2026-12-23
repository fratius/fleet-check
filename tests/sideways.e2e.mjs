// The one-off repair of walk-around photos an Android bug stored lying on their side (scripts/turn-sideways.mjs;
// tester, 8 Dec 2026), on the emulators, as Deploy runs it. Run with the history test (tests/package.json "history").
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const HOST = '127.0.0.1';
const PROJECT = 'demo-fleet-check', BUCKET = 'demo-fleet-check.appspot.com';
process.env.FIRESTORE_EMULATOR_HOST ||= `${HOST}:8080`;
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= `${HOST}:9199`;
const fnRequire = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp } = fnRequire('firebase-admin/app');
const { getFirestore } = fnRequire('firebase-admin/firestore');
const { getStorage } = fnRequire('firebase-admin/storage');
const sharp = fnRequire('sharp');
const app = initializeApp({ projectId: PROJECT, storageBucket: BUCKET }, 'sideways');
const db = getFirestore(app), bucket = getStorage(app).bucket();

const run = () => execFileSync(process.execPath, ['--import', './tests/alias.mjs', 'scripts/turn-sideways.mjs'], {
  cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8',
  env: { ...process.env, PROJECT, BUCKET },
});
// A 300 × 400 photo with a red square in its top left corner.
const photo = () => sharp({ create: { width: 300, height: 400, channels: 3, background: '#808080' } })
  .composite([{ input: { create: { width: 60, height: 60, channels: 3, background: '#ff0000' } }, left: 0, top: 0 }]).jpeg().toBuffer();
const red = async (buf, x, y) => {
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return data[i] > 200 && data[i + 1] < 80 && data[i + 2] < 80;
};

test('A4: a sideways frame\'s photo lying on its side is turned upright once, with the damage spots marked on it; nothing else changes', async () => {
  const org = db.collection('orgs').doc(`sideways-${Date.now().toString(36)}`);
  await org.set({ name: 'Sideways GmbH' });
  const van = org.collection('vehicles').doc('v1');
  await van.set({ name: 'BH 99 RML', plate: 'BH 99 RML', cls: 'large_van', make: 'Ford', model: 'Transit' });
  const path = (n) => `orgs/${org.id}/walkarounds/w1/${String(n).padStart(2, '0')}.jpg`;
  for (const n of [1, 2, 3]) await bucket.file(path(n)).save(await photo(), { contentType: 'image/jpeg', resumable: false });
  const walk = org.collection('walkarounds').doc('w1');
  await walk.set({ vehicleId: 'v1', stationId: 's1', overlay: 4, createdAt: Date.now(), photos: [
    { n: 1, label: 'Front', path: path(1), w: 300, h: 400, takenAt: 1 }, // an upright frame: portrait is right
    { n: 2, label: 'Front left corner', path: path(2), w: 300, h: 400, takenAt: 2 }, // sideways frame, lying on its side
    { n: 3, label: 'Rear left corner', path: path(3), w: 400, h: 300, takenAt: 3 }, // sideways frame, already upright
  ] });
  // An older walk-around (version 3 outlines: every frame upright) is never touched.
  await org.collection('walkarounds').doc('w0').set({ vehicleId: 'v1', overlay: 3, createdAt: 0, photos: [{ n: 2, label: 'Front left corner', path: path(1), w: 300, h: 400 }] });
  const check = org.collection('checks').doc('c1');
  await check.set({ walkId: 'w1', vehicleId: 'v1', spots: [{ photo: 2, box: [0.1, 0.2, 0.3, 0.4] }, { photo: 1, box: [0.1, 0.2, 0.3, 0.4] }] });

  const out = run();
  assert.match(out, /Turned 1 photo of 1 walk-around upright; moved 1 damage spot with them/);

  const [buf] = await bucket.file(path(2)).download();
  const meta = await sharp(buf).metadata();
  assert.deepEqual([meta.width, meta.height], [400, 300], 'the file now wider than tall');
  assert.ok(await red(buf, 370, 30), 'turned a quarter clockwise: its top left corner is now top right');
  const [front] = await bucket.file(path(1)).download();
  assert.equal((await sharp(front).metadata()).width, 300, 'the upright frame\'s photo is left alone');

  const w = (await walk.get()).data();
  assert.deepEqual(w.photos.map((p) => [p.n, p.w, p.h]), [[1, 300, 400], [2, 400, 300], [3, 400, 300]]);
  assert.ok(w.photos[1].turnedAt && !w.photos[0].turnedAt && !w.photos[2].turnedAt);
  assert.ok(w.sidewaysChecked);
  const c = (await check.get()).data();
  assert.deepEqual(c.spots[0].box, [0.6, 0.1, 0.8, 0.3], 'the spot on the turned photo moved with it');
  assert.deepEqual(c.spots[1].box, [0.1, 0.2, 0.3, 0.4], 'a spot on another photo is unchanged');
  assert.equal((await org.collection('walkarounds').doc('w0').get()).data().sidewaysChecked, undefined, 'older outlines never looked at');

  // Run again: each walk-around once, nothing turned twice.
  assert.match(run(), /No photos lying on their side/);
  const [again] = await bucket.file(path(2)).download();
  assert.equal((await sharp(again).metadata()).width, 400);
});
