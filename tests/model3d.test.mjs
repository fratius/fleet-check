// The van's page: the real 3D model of measured vehicles (src/lib/exact, src/components/model3d), and the drawing of all
// others. The model's own camera must show every place where the damage dots are, and its files must be there.
// Run: node --import ./tests/alias.mjs --test tests/model3d.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import * as THREE from 'three';

import { plates } from '../src/components/model3d/plates.ts';
import { buildDamages } from '../src/lib/damage.ts';
import { Q3_SPORTBACK } from '../src/lib/exact/q3-sportback.ts';
import { skinOf } from '../src/lib/exact/skin.ts';
import { VITO } from '../src/lib/exact/vito.ts';
import { buildFrames, makeSpec } from '../src/lib/frames.ts';
import { PLATE, plateArt } from '../src/lib/plate.ts';
import { HOME_VIEW, VIEWS, WHOLE, camera, locateByPanel, pinch, shows, yawTo } from '../src/lib/van3d.ts';

const ROOT = new URL('..', import.meta.url).pathname;
const MEASURED = [VITO, Q3_SPORTBACK];
const vito = makeSpec('midsize_van', { make: 'Mercedes-Benz', model: 'Vito' }), q3 = makeSpec('suv', { make: 'Audi', model: 'Q3 Sportback' });
const sprinter = makeSpec('large_van', { make: 'Mercedes-Benz', model: 'Sprinter' });
const W = 354, H = 336;

test('which vehicles have a 3D model: the Vito with the normal roof (also eVito, V-Class body) and the Q3 Sportback, no others', () => {
  const id = (cls, make, model, extra = {}) => makeSpec(cls, { make, model, ...extra }).exact?.id ?? null;
  assert.equal(id('midsize_van', 'Mercedes-Benz', 'Vito'), 'vito');
  assert.equal(id('midsize_van', 'Mercedes', 'eVito 114'), 'vito');
  assert.equal(id('suv', 'Audi', 'Q3 Sportback'), 'q3-sportback');
  assert.equal(id('car', 'AUDI', 'q3 sportback 45 TFSI e'), 'q3-sportback');
  // The ordinary Q3 has another roof and rear; a Vito read as a large van gets the large van's frames.
  for (const v of [['suv', 'Audi', 'Q3'], ['suv', 'Audi', 'Q5 Sportback'], ['large_van', 'Mercedes-Benz', 'Vito'], ['midsize_van', 'Ford', 'Transit Custom'], ['large_van', 'Mercedes-Benz', 'Sprinter']]) assert.equal(id(...v), null, v.join(' '));
  assert.equal(id('midsize_van', 'Mercedes-Benz', 'Vito', { roof: 'high' }), null);
});

test('the model\'s camera shows every point where the app puts its dots, from every side and zoomed in', () => {
  for (const sp of [vito, q3]) {
    for (const [yaw, pitch] of [[HOME_VIEW.yaw, HOME_VIEW.pitch], ...Object.values(VIEWS).map((v) => [v.yaw, v.pitch]), [0.9, 0.7], [-2.2, 1.3]]) {
      for (const zoom of [WHOLE, { k: 2.4, x: -310, y: -120 }]) {
        const cam = camera(sp, yaw, pitch, W, H, zoom), s = cam.shot;
        // As components/model3d/stage.tsx sets it.
        const c = new THREE.PerspectiveCamera(s.fov, W / H, 0.5, 60);
        c.position.set(...s.eye); c.lookAt(...s.at);
        c.setViewOffset(s.full[0], s.full[1], s.off[0], s.off[1], W, H);
        c.updateMatrixWorld();
        for (const p of [[0, 0.6, 0], [sp.L, 1, 0.5], [2, 1.2, 0.95], [1.2, 1.2, -1.05], [3, sp.H, 0]]) {
          const v = new THREE.Vector3(...p).project(c), at = [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H], [x, y] = cam.project(p);
          assert.ok(Math.hypot(at[0] - x, at[1] - y) < 0.05, `${sp.exact.id} ${yaw.toFixed(2)}/${pitch.toFixed(2)} x${zoom.k}: ${p} is at ${at} on the model, the dot at ${[x, y]}`);
        }
      }
    }
  }
});

test('the whole vehicle fits below the view buttons from every side, and fills the box', () => {
  for (const sp of [vito, q3]) {
    const zs = [sp.exact.mirror.z1, -sp.exact.mirror.z1];
    for (let a = 0; a < 360; a += 15) for (const pitch of [0.05, 0.36, 0.9, 1.3]) {
      const cam = camera(sp, (a * Math.PI) / 180, pitch, W, H);
      const pts = [0, sp.L].flatMap((x) => [0, sp.H].flatMap((y) => zs.map((z) => cam.project([x, y, z]))));
      const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
      assert.ok(x0 > 0 && x1 < W && y0 > 38 && y1 < H - 26, `${a}°: ${[x0, x1, y0, y1].map(Math.round)}`);
      assert.ok(x1 - x0 > W * 0.95 || y1 - y0 > (H - 68) * 0.98, `${a}°: too small`);
    }
  }
});

test('two fingers zoom: what is between them stays there, never smaller than the whole van and never past its edge', () => {
  const mid = [120, 200], z = pinch(WHOLE, { gap: 60, mid }, { gap: 150, mid }, W, H);
  assert.equal(z.k, 2.5);
  assert.ok(Math.abs(mid[0] * z.k + z.x - mid[0]) < 1e-9 && Math.abs(mid[1] * z.k + z.y - mid[1]) < 1e-9);
  // Both fingers move on: the picture goes with them.
  const m = pinch(z, { gap: 100, mid: [100, 100] }, { gap: 100, mid: [80, 90] }, W, H);
  assert.deepEqual([m.k, Math.round(m.x - z.x), Math.round(m.y - z.y)], [2.5, -20, -10]);
  assert.deepEqual(pinch(z, { gap: 200, mid }, { gap: 20, mid }, W, H), { k: 1, x: 0, y: 0 });
  assert.equal(pinch(WHOLE, { gap: 1, mid }, { gap: 999, mid }, W, H).k, 5);
  const far = pinch(z, { gap: 100, mid: [0, 0] }, { gap: 100, mid: [5000, 5000] }, W, H);
  assert.ok(far.x === 0 && far.y === 0, 'the picture\'s edge stays at the box\'s edge');
});

test('damage on a mirror: its dot shows from the mirror\'s own side, and not through the van', () => {
  for (const sp of [vito, q3, sprinter]) {
    for (const panel of ['Left mirror', 'Right mirror', 'Left mirror glass', 'Right mirror glass']) {
      const pos = locateByPanel(sp, panel), side = pos.mirror === 'left' ? 1 : -1;
      const seen = (yaw, pitch = 0.22) => shows(sp, pos, camera(sp, yaw, pitch, W, H)), view = (k) => seen(VIEWS[k].yaw, VIEWS[k].pitch);
      // The button of its own side shows the whole mirror, so its cover's damage too (blind test, 23 Dec 2026: no dot there).
      assert.ok(view(side > 0 ? 'left' : 'right'), `${sp.name} ${panel}: no dot in the view from its own side`);
      if (!/glass/.test(panel)) assert.ok(view('front') && !view('rear'), `${sp.name} ${panel}: a cover shows from the front, not from the rear`);
      else assert.ok(!view('front'), `${sp.name} ${panel}: the glass doesn't show from the front`);
      assert.ok(seen(yawTo(pos)), `${sp.name} ${panel}: hidden when the page turns to it`);
      // From the other side the cab stands in between (a large van's mirror shows over its bonnet, as it really does).
      if (sp.exact) assert.ok(!seen((-side * Math.PI) / 2), `${sp.name} ${panel}: seen through the van from the other side`);
    }
  }
});

test('the damage record puts a mirror photo\'s spot on that mirror, and other spots on the measured body', () => {
  const v = { id: 'v1', name: '', plate: 'M-FR 1', cls: 'midsize_van', make: 'Mercedes-Benz', model: 'Vito', roof: 'unknown', slideL: 'no', slideR: 'yes', rear: 'unknown', stationId: 's1', createdAt: 1, createdBy: 'o' };
  const frames = buildFrames(vito);
  const walk = { id: 'w1', vehicleId: 'v1', vehicleName: 'M-FR 1', cls: v.cls, stationId: 's1', source: 'camera', createdAt: 5, createdBy: 'd', totalMs: null, frames: frames.length, taken: frames.length, skipped: 0, retakes: 0, overlay: 5,
    photos: frames.map((f) => ({ n: f.n, label: f.label, path: `p/${f.n}.jpg`, takenAt: 5 })) };
  const spot = (label, box) => ({ photo: frames.findIndex((f) => f.label === label), photoLabel: label, box, panel: 'x', type: 'crack', sizeCm: 5, conf: 0.9, mightBe: null, closeup: '', refPath: null, closeups: [], verdict: null, feedback: null, markPath: null });
  const spots = [spot('Right mirror, glass', [0.45, 0.45, 0.55, 0.55]), spot('Left cargo side panel', [0.45, 0.45, 0.55, 0.55])];
  const yes = { damage: true, note: '', by: 'm', byName: 'M', at: 11, known: null };
  const check = { id: 'k1', vehicleId: 'v1', vehicleName: 'M-FR 1', cls: v.cls, walkId: 'w1', stationId: 's1', createdAt: 10, status: 'reviewed', tier: 'quick', model: 'm', photos: 16, spots, notVisible: [], missedNote: '',
    review: { decisions: { 0: yes, 1: yes }, manual: [{ panel: 'Left mirror', type: 'scratch', note: '', by: 'm', byName: 'M', at: 11, known: null }], by: 'm', byName: 'M', at: 11 } };
  const d = Object.fromEntries(buildDamages(v, [check], [walk]).map((x) => [x.key, x]));
  assert.equal(d['k1:0'].pos.mirror, 'right');
  assert.equal(d['k1:0'].pos.n[0], 1, 'on its glass');
  const side = d['k1:1'].pos;
  assert.ok(!side.mirror && side.p[2] > 0.85 && side.p[2] < 1 && side.p[0] > 2.3 && side.p[0] < 4, `on the left side: ${side.p}`);
  // Added by a manager without a photo: shown with that mirror's own close-up.
  assert.equal(d['k1:m0'].pos.mirror, 'left');
  assert.equal(d['k1:m0'].afterPhoto.label, 'Left mirror, front');
});

test('number plates: the number as saved, every letter and digit drawn, and it fits on the plate; no number, no plate', () => {
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789') {
    const [q] = plateArt(c).chars;
    assert.ok(q.ch === c && q.d, `${c} has no lines of its own`);
  }
  const read = (n) => { const a = plateArt(n); return [a.chars.map((q) => q.ch).join(''), a.country, a.seal !== null]; };
  // A German number, however it was typed: the seal stands where the dash is written.
  for (const n of ['M-FR 2026', 'm-fr 2026', 'M FR 2026', ' M - FR2026 ', 'M–FR 2026']) assert.deepEqual(read(n), ['MFR2026', 'D', true], n);
  assert.deepEqual(read('TÜ-VS 96E'), ['TÜVS96E', 'D', true]);
  const g = plateArt('M-FR 2026');
  assert.ok(g.seal > g.chars[0].x + g.chars[0].w + PLATE.seal / 2 && g.seal < g.chars[1].x - PLATE.seal / 2, 'the seal is between the two parts');
  // Other countries' numbers as they're written, without Germany's letter and seal.
  assert.deepEqual(read('B 123 ABC'), ['B123ABC', null, false]);
  assert.deepEqual(read('AB-123-CD'), ['AB-123-CD', null, false]);
  assert.deepEqual(read('1234 BCD'), ['1234BCD', null, false]);
  assert.deepEqual(read('СВ 1234 АК'), ['CB1234AK', null, false], 'Bulgarian letters');
  assert.deepEqual(read('IKA-1234'), read('ΙΚΑ-1234'), 'Greek letters');
  // Up to the 14 characters the app saves: always on the white part, evenly in the middle, narrower only when it must be.
  for (const n of ['M-K 7', 'M-FR 2026', 'EBE-CL 212', 'GAP-DX 1234E', 'QUIET 4', 'WWWWWWWWWWWWWW', '1']) {
    const a = plateArt(n), z = a.chars.at(-1), from = a.x, to = a.x + (z.x + z.w) * a.squeeze;
    assert.ok(from >= PLATE.band + PLATE.free - 0.01 && to <= PLATE.w - PLATE.free + 0.01, `${n}: ${from} to ${to}`);
    assert.ok(Math.abs(from - PLATE.band - (PLATE.w - to)) < 0.01, `${n}: not in the middle`);
    assert.equal(a.squeeze < 1, n.length > 10, `${n}: ${a.squeeze}`);
  }
  for (const n of ['', '  ', ' - ', null, undefined]) assert.equal(plateArt(n), null);
});

test('number plates: at the front and the rear, on the body, and they read the right way round from outside', () => {
  // Only where the plates are is looked at here; what is painted on them needs a browser (tests/offline.e2e.mjs, A9).
  globalThis.Path2D = class { moveTo() {} arcTo() {} closePath() {} };
  globalThis.document = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
  try {
    for (const sp of [vito, q3]) {
      const e = sp.exact, made = plates('M-FR 2026', e.model.plates, 1), W2 = PLATE.w / 2000, H2 = PLATE.h / 2000;
      made.group.updateMatrixWorld(true);
      assert.equal(made.group.children.length, 2);
      made.group.children.forEach((one, i) => {
        const at = (x, y) => new THREE.Vector3(x, y, 0).applyMatrix4(one.matrixWorld).toArray(), mid = at(0, 0), end = i ? 1 : -1, name = `${e.id} ${i ? 'rear' : 'front'}`;
        assert.deepEqual(mid.map((v) => +v.toFixed(3)), e.model.plates[i].at);
        const cam = camera(sp, VIEWS[i ? 'rear' : 'front'].yaw, 0.1, W, H), [l, r, up, low] = [at(-W2, 0), at(W2, 0), at(0, H2), at(0, -H2)].map((p) => cam.project(p));
        assert.ok(l[0] < r[0] - 40 && Math.abs(l[1] - r[1]) < 2 && up[1] < low[1] - 5, `${name}: mirrored or upside down`);
        assert.ok(cam.facing(mid, e.model.plates[i].n) > 0.95, `${name}: faces the wrong way`);
        assert.ok(mid[1] > 0.4 && mid[1] < 1.1 && Math.abs(mid[2]) + W2 < e.W / 2, `${name}: ${mid}`);
        // In front of the body everywhere (its surface is known to about a centimetre), and never far from it.
        for (const [x, y] of [[0, 0], [-W2, H2], [W2, H2], [-W2, -H2], [W2, -H2]]) {
          const p = at(x, y), s = skinOf(e)[i ? 'rear' : 'front'](p[1], p[2]), gap = (p[0] - s) * end;
          assert.ok(gap > -0.012 && gap < 0.1, `${name}: ${(gap * 1000).toFixed(0)} mm from the body at ${p.map((v) => v.toFixed(2))}`);
        }
      });
      made.free();
      assert.equal(plates('', e.model.plates, 1), null);
    }
  } finally { delete globalThis.Path2D; delete globalThis.document; }
});

/** The parts of a GLB: its description, and the box round all its points in metres. */
function glb(file) {
  const b = readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString('utf8'));
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (const node of j.nodes) {
    if (node.mesh == null) continue;
    const s = node.scale || [1, 1, 1], t = node.translation || [0, 0, 0];
    for (const p of j.meshes[node.mesh].primitives) {
      const a = j.accessors[p.attributes.POSITION], k = a.normalized ? { 5122: 1 / 32767, 5120: 1 / 127, 5123: 1 / 65535, 5121: 1 / 255 }[a.componentType] : 1;
      for (let i = 0; i < 3; i++) for (const v of [a.min[i], a.max[i]]) { const x = v * k * s[i] + t[i]; lo[i] = Math.min(lo[i], x); hi[i] = Math.max(hi[i], x); }
    }
  }
  return { j, lo, hi };
}

test('the models\' files are there, are the ones the app names, and stand where the app expects them', () => {
  for (const e of MEASURED) {
    const file = ROOT + 'public' + e.model.file, bytes = readFileSync(file);
    assert.equal(bytes.length, e.model.bytes, e.id);
    // Kept for good by phones and browsers, so a changed model needs a new name: the name holds its own fingerprint.
    assert.ok(e.model.file.includes(createHash('sha256').update(bytes).digest('hex').slice(0, 8)), `${e.model.file} was changed without a new name`);
    assert.ok(existsSync(ROOT + 'public' + e.model.shadow), e.model.shadow);
    assert.ok(bytes.length < 3e6, 'small enough for a phone');
    const { j, lo, hi } = glb(file);
    // Metres: x from the front bumper back, y up from the ground, z across.
    assert.ok(Math.abs(lo[0]) < 0.03 && Math.abs(hi[0] - e.L) < 0.05, `${e.id}: ${lo[0]} to ${hi[0]} m long, ${e.L} expected`);
    assert.ok(Math.abs(lo[1]) < 0.03 && hi[1] > e.H - 0.03 && hi[1] < e.H + 0.15, `${e.id}: ${hi[1]} m high`);
    assert.ok(Math.abs(hi[2] + lo[2]) < 0.05 && Math.abs(hi[2] - e.mirror.z1) < 0.06, `${e.id}: ${lo[2]} to ${hi[2]} m across, the mirrors at ${e.mirror.z1}`);
    assert.ok(!(j.extensionsRequired || []).some((x) => /draco|meshopt|basisu/i.test(x)), 'opens without a decoder of its own');
  }
});

test('the web app lets the phone apps load the models, and keeps them for when there is no connection', () => {
  const app = JSON.parse(readFileSync(ROOT + 'firebase.json', 'utf8')).hosting.find((h) => h.target === 'app');
  const h = Object.fromEntries(app.headers.find((x) => x.source === '/models/**').headers.map((x) => [x.key, x.value]));
  assert.equal(h['Access-Control-Allow-Origin'], '*');
  assert.match(h['Cache-Control'], /immutable/);
  assert.match(readFileSync(ROOT + 'public/sw.js', 'utf8'), /_expo\|assets\|fonts\|models/);
});
