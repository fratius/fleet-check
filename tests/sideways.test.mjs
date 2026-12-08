// Sideways frames on Android (tester, 8 Dec 2026): a photo taken with the phone held sideways, as the frame asks, was
// turned twice and stored lying on its side, and the review showed it upright under a sideways outline. The cause and
// the fix: src/lib/sideways.ts. The repair of photos already stored that way: scripts/turn-sideways.mjs (on the
// emulators: tests/sideways.e2e.mjs). Run: node --import ./tests/alias.mjs --test tests/sideways.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { buildFrames, makeSpec } from '@/lib/frames';
import { liesOnSide, sidewaysPhotos, turnBox } from '@/lib/sideways';
import { crosswise, pickRefs } from '../functions/src/compare.ts';

const scan = readFileSync(new URL('../src/app/scan/[id].tsx', import.meta.url), 'utf8');
const shoot = scan.slice(scan.indexOf('const shoot = async () => {'), scan.indexOf('const use = () => {'));

test('A1/A4 (Android and iPhone): turned only when the photo, as it opens, lies on its side', () => {
  // Android: the camera's photo opens upright (wider than tall) though the camera reports it taller: not turned again.
  assert.equal(liesOnSide(true, 2400, 1800), false);
  // iPhone: the photo really lies on its side: turned, as before.
  assert.equal(liesOnSide(true, 1800, 2400), true);
  // An upright frame is never turned.
  assert.equal(liesOnSide(false, 1800, 2400), false);
  // The decision is made on the shrunk photo as it opened, not on the camera's numbers (p.width, p.height).
  assert.doesNotMatch(shoot, /p\.width < p\.height/);
  assert.match(shoot, /shot = await prepare\(p\.uri, p\.width, p\.height\);\n\s+turned = liesOnSide\(land, shot\.w, shot\.h\);\n\s+if \(turned\) \{ const up = await upright\(shot\.uri\)/);
});

test('A2: the review shows the photo as the camera did: a sideways frame\'s upright photo turned a quarter clockwise in the upright box', () => {
  const review = scan.slice(scan.indexOf("{phase === 'review' && pending ? ("), scan.indexOf('<View pointerEvents="none" style={StyleSheet.absoluteFill}><Svg xml={xml}'));
  assert.match(review, /land && !wide && \(Platform\.OS !== 'web' \|\| pending\.turned\)/, 'phones always; a browser only when its picture came lying on its side');
  assert.match(review, /width: boxH, height: boxW, left: \(boxW - boxH\) \/ 2, top: \(boxH - boxW\) \/ 2, transform: \[\{ rotate: '90deg' \}\]/);
  assert.doesNotMatch(review, /pending\.view/, 'the stored photo, not the camera\'s file (which Android shows upright)');
  // The other way round from upright(): that turns a photo lying on its side a quarter anticlockwise.
  assert.match(readFileSync(new URL('../src/lib/images.ts', import.meta.url), 'utf8'), /return manip\(uri, maxEdge, -90, 0\.9\);/);
});

test('A3: upright frames and the iPhone\'s photos are handled as before', () => {
  const frames = buildFrames(makeSpec('large_van', { make: 'Ford', model: 'Transit' }, 4));
  const land = frames.filter((f) => f.orient === 'landscape').map((f) => f.label);
  assert.deepEqual(land, ['Front left corner', 'Rear left corner', 'Rear right corner', 'Front right corner']);
  // The van's front, rear and side sections stay upright frames: their photos are taller than wide and never turned.
  const upright = frames.filter((x) => x.orient === 'portrait').map((f) => f.label);
  assert.ok(upright.includes('Front') && upright.includes('Rear doors'), upright.join(', '));
  for (const label of upright) assert.equal(liesOnSide(frames.find((f) => f.label === label).orient === 'landscape', 1800, 2400), false, label);
});

test('A4: a box moves with its photo turned a quarter clockwise', () => {
  // A 300 × 400 photo: the point (30, 80) is at (320, 30) on the 400 × 300 turned one.
  assert.deepEqual(turnBox([0.1, 0.2, 0.3, 0.4]), [0.6, 0.1, 0.8, 0.3]);
  assert.deepEqual(turnBox([0, 0, 1, 1]), [0, 0, 1, 1]);
  // Four turns are no turn.
  assert.deepEqual(turnBox(turnBox(turnBox(turnBox([0.12, 0.34, 0.56, 0.78])))), [0.12, 0.34, 0.56, 0.78]);
});

test('A4: only a sideways frame\'s photo taller than wide is repaired', () => {
  const land = new Set(['Front left corner', 'Front right corner']);
  const photos = [
    { n: 1, label: 'Front', path: 'a', w: 1800, h: 2400 },
    { n: 2, label: 'Front left corner', path: 'b', w: 1800, h: 2400 },
    { n: 3, label: 'Front right corner', path: 'c', w: 2400, h: 1800 },
    { n: 4, label: 'Front left corner', w: 1800, h: 2400 },
  ];
  assert.deepEqual(sidewaysPhotos(photos, land).map((p) => p.n), [2]);
  const deploy = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
  assert.match(deploy, /run: node --import \.\/tests\/alias\.mjs scripts\/turn-sideways\.mjs/, 'Deploy runs the repair');
});

test('A5: the comparison never compares a photo lying on its side with an upright one of the same frame', () => {
  const upright = { n: 2, label: 'Front left corner', path: 'x', w: 2400, h: 1800 };
  const onSide = { n: 2, label: 'Front left corner', path: 'y', w: 1800, h: 2400 };
  assert.equal(crosswise(upright, onSide), true);
  assert.equal(crosswise(upright, upright), false);
  assert.equal(crosswise({ n: 1, label: 'Front' }, onSide), false, 'sizes unknown: compared as before');
  const walk = (id, at, p) => ({ id, createdAt: at, source: 'camera', photos: [p] });
  // The newest earlier photo lies on its side: an older upright one is used.
  assert.equal(pickRefs(walk('now', 30, upright), [walk('a', 20, { ...onSide, path: 'a.jpg' }), walk('b', 10, { ...upright, path: 'b.jpg' })])[0].walkId, 'b');
  // None faces the same way: the frame isn't compared.
  assert.deepEqual(pickRefs(walk('now', 30, upright), [walk('a', 20, { ...onSide, path: 'a.jpg' })]), [null]);
  // A photo from an app not yet updated (lying on its side) isn't compared with an upright one either.
  assert.deepEqual(pickRefs(walk('now', 30, onSide), [walk('b', 10, { ...upright, path: 'b.jpg' })]), [null]);
});
