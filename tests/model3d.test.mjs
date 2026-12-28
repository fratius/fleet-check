// The van's page: every vehicle as a 3D model (src/lib/looks, src/lib/exact, src/components/model3d), with pictures of it
// for the moment it loads. The model's own camera must show every place where the damage dots are, the dots must sit on
// the model, and its files must be there. (A1 to A7: "All vehicles in 3D", 27 Dec 2026. What only a browser can show is
// in tests/offline.e2e.mjs; which vehicle gets which model in tests/looks.test.mjs.)
// Run: node --import ./tests/alias.mjs --test tests/model3d.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { test } from 'node:test';

import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { plates } from '../src/components/model3d/plates.ts';
import { buildDamages } from '../src/lib/damage.ts';
import { buildFrames, makeSpec } from '../src/lib/frames.ts';
import { LOOKS } from '../src/lib/looks/registry.ts';
import { PLATE, plateArt, plateDrawing } from '../src/lib/plate.ts';
import { HOME_VIEW, STILLS, VIEWS, WHOLE, camera, locateByPanel, locateInFrame, onLook, pinch, plateOn, shows, viewOf, yawTo } from '../src/lib/van3d.ts';

const ROOT = new URL('..', import.meta.url).pathname;
/** A vehicle that has each of the models. */
const NAMES = {
  'sprinter-rwd': ['large_van', 'Mercedes-Benz', 'Sprinter'], sprinter: ['large_van', 'Mercedes-Benz', 'eSprinter'], 'sprinter-long': ['large_van_long', 'Mercedes-Benz', 'Sprinter'],
  transit: ['large_van', 'Ford', 'Transit'], 'transit-long': ['large_van_long', 'Ford', 'Transit'], crafter: ['large_van', 'VW', 'Crafter'], 'crafter-long': ['large_van_long', 'VW', 'Crafter'],
  'ducato-l2': ['large_van', 'Fiat', 'Ducato L2H2'], ducato: ['large_van', 'Fiat', 'Ducato'], 'ducato-long': ['large_van_long', 'Fiat', 'Ducato'],
  master: ['large_van', 'Renault', 'Master L2H2'], 'master-long': ['large_van', 'Renault', 'Master'], 'master-l4': ['large_van_long', 'Renault', 'Master'],
  vito: ['midsize_van', 'Mercedes-Benz', 'Vito'], custom: ['midsize_van', 'Ford', 'Transit Custom'], 'custom-long': ['midsize_van', 'Ford', 'Transit Custom L2'],
  t6: ['midsize_van', 'VW', 'Transporter'], 't6-long': ['midsize_van', 'VW', 'Transporter L2'], trafic: ['midsize_van', 'Renault', 'Trafic'], 'trafic-long': ['midsize_van', 'Renault', 'Trafic L2'],
  expert: ['midsize_van', 'Peugeot', 'Expert'], 'expert-long': ['midsize_van', 'Peugeot', 'Expert L3'],
  caddy: ['compact_van', 'VW', 'Caddy'], 'caddy-long': ['compact_van', 'VW', 'Caddy Maxi'], berlingo: ['compact_van', 'Citroën', 'Berlingo'], 'berlingo-long': ['compact_van', 'Citroën', 'Berlingo XL'],
  kangoo: ['compact_van', 'Renault', 'Kangoo'], 'kangoo-long': ['compact_van', 'Renault', 'Kangoo L2'],
  daily: ['large_van', 'Iveco', 'Daily'], 'daily-long': ['large_van_long', 'Iveco', 'Daily'], connect: ['compact_van', 'Ford', 'Transit Connect'], 'connect-long': ['compact_van', 'Ford', 'Transit Connect L2'],
  transporter: ['midsize_van', 'VW', 'Transporter', { modelYear: 2025 }], 'transporter-long': ['midsize_van', 'VW', 'Transporter L2', { modelYear: 2026 }], buzz: ['midsize_van', 'VW', 'ID. Buzz Cargo'],
  edv: ['step_van', 'Rivian', 'EDV 500'], 'edv-long': ['step_van', 'Rivian', 'EDV 700'], transitbox: ['box_truck', 'Ford', 'Transit'], dailybox: ['box_truck', 'Iveco', 'Daily'],
  amarok: ['pickup', 'VW', 'Amarok'], golf: ['car', 'VW', 'Golf'], ignis: ['car', 'Suzuki', 'Ignis'], 'q3-sportback': ['suv', 'Audi', 'Q3 Sportback'],
};
const spec = (cls, make, model, extra = {}) => makeSpec(cls, { make, model, ...extra });
const ALL = Object.fromEntries(Object.entries(NAMES).map(([id, v]) => [id, spec(...v)]));
const { vito, 'q3-sportback': q3, 'sprinter-rwd': sprinter } = ALL;
const W = 354, H = 336;

test('A2: every model of the app belongs to a vehicle, by its make and model, and every vehicle has one', () => {
  assert.deepEqual(LOOKS.map((l) => l.id).sort(), Object.keys(NAMES).sort());
  for (const [id, sp] of Object.entries(ALL)) assert.deepEqual([sp.look.id, sp.like], [id, null], NAMES[id].join(' '));
  for (const cls of ['car', 'suv', 'pickup', 'compact_van', 'midsize_van', 'large_van', 'large_van_long', 'step_van', 'box_truck']) assert.ok(makeSpec(cls).look && makeSpec(cls).like, cls);
});

test('which vehicles have walk-around lines from their own 3D model: the Vito with the normal roof and the Q3 Sportback, no others', () => {
  const id = (cls, make, model, extra = {}) => makeSpec(cls, { make, model, ...extra }).exact?.id ?? null;
  assert.equal(id('midsize_van', 'Mercedes-Benz', 'Vito'), 'vito');
  assert.equal(id('midsize_van', 'Mercedes', 'eVito 114'), 'vito');
  assert.equal(id('suv', 'Audi', 'Q3 Sportback'), 'q3-sportback');
  assert.equal(id('car', 'AUDI', 'q3 sportback 45 TFSI e'), 'q3-sportback');
  // The ordinary Q3 has another roof and rear; a Vito read as a large van gets the large van's frames.
  for (const v of [['suv', 'Audi', 'Q3'], ['suv', 'Audi', 'Q5 Sportback'], ['large_van', 'Mercedes-Benz', 'Vito'], ['midsize_van', 'Ford', 'Transit Custom'], ['large_van', 'Mercedes-Benz', 'Sprinter']]) assert.equal(id(...v), null, v.join(' '));
  assert.equal(id('midsize_van', 'Mercedes-Benz', 'Vito', { roof: 'high' }), null);
});

test('A3: the model\'s camera shows every point where the app puts its dots, from every side and zoomed in', () => {
  for (const sp of Object.values(ALL)) {
    const { L, H: high } = sp.look;
    for (const [yaw, pitch] of [[HOME_VIEW.yaw, HOME_VIEW.pitch], ...Object.values(VIEWS).map((v) => [v.yaw, v.pitch]), [0.9, 0.7], [-2.2, 1.3]]) {
      for (const zoom of [WHOLE, { k: 2.4, x: -310, y: -120 }]) {
        const cam = camera(sp, yaw, pitch, W, H, zoom), s = cam.shot;
        // As components/model3d/stage.tsx sets it.
        const c = new THREE.PerspectiveCamera(s.fov, W / H, 0.5, 60);
        c.position.set(...s.eye); c.lookAt(...s.at);
        c.setViewOffset(s.full[0], s.full[1], s.off[0], s.off[1], W, H);
        c.updateMatrixWorld();
        for (const p of [[0, 0.6, 0], [L, 1, 0.5], [2, 1.2, 0.95], [1.2, 1.2, -1.05], [3, high, 0]]) {
          const v = new THREE.Vector3(...p).project(c), at = [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H], [x, y] = cam.project(p);
          assert.ok(Math.hypot(at[0] - x, at[1] - y) < 0.05, `${sp.look.id} ${yaw.toFixed(2)}/${pitch.toFixed(2)} x${zoom.k}: ${p} is at ${at} on the model, the dot at ${[x, y]}`);
        }
      }
    }
  }
});

test('A3: the whole vehicle fits below the view buttons from every side, and fills the box; with the line "Similar model" under it too', () => {
  for (const sp of [...Object.values(ALL), spec('pickup', 'Ford', 'Ranger')]) {
    const e = sp.look, zs = [e.mirror.z1, -e.mirror.z1], under = sp.like ? 40 : 28;
    for (let a = 0; a < 360; a += 15) for (const pitch of [0.05, 0.36, 0.9, 1.3]) {
      const cam = camera(sp, (a * Math.PI) / 180, pitch, W, H);
      const pts = [0, e.L].flatMap((x) => [0, e.H].flatMap((y) => zs.map((z) => cam.project([x, y, z]))));
      const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
      assert.ok(x0 > 0 && x1 < W && y0 > 38 && y1 < H - under + 2, `${e.id} ${a}°: ${[x0, x1, y0, y1].map(Math.round)}`);
      assert.ok(x1 - x0 > W * 0.95 || y1 - y0 > (H - 40 - under) * 0.98, `${e.id} ${a}°: too small`);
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

test('A3: damage on a mirror: its dot shows from the mirror\'s own side, and not through the van', () => {
  for (const [id, sp] of Object.entries(ALL)) {
    for (const panel of ['Left mirror', 'Right mirror', 'Left mirror glass', 'Right mirror glass']) {
      const pos = onLook(sp, locateByPanel(sp, panel)), side = pos.mirror === 'left' ? 1 : -1;
      const seen = (yaw, pitch = 0.22) => shows(sp, pos, camera(sp, yaw, pitch, W, H)), view = (k) => seen(VIEWS[k].yaw, VIEWS[k].pitch);
      const m = sp.look.mirror, [x, y, z] = pos.p;
      assert.ok(x > m.x0 - 0.03 && x < m.x1 + 0.03 && y > m.y0 - 0.01 && y < m.y1 + 0.01 && side * z > m.z0 - 0.01 && side * z < m.z1 + 0.01, `${id} ${panel}: not on the model's mirror`);
      // The button of its own side shows the whole mirror, so its cover's damage too (blind test, 23 Dec 2026: no dot there).
      assert.ok(view(side > 0 ? 'left' : 'right'), `${id} ${panel}: no dot in the view from its own side`);
      if (!/glass/.test(panel)) assert.ok(view('front') && !view('rear'), `${id} ${panel}: a cover shows from the front, not from the rear`);
      else assert.ok(!view('front'), `${id} ${panel}: the glass doesn't show from the front`);
      assert.ok(seen(yawTo(pos)), `${id} ${panel}: hidden when the page turns to it`);
      // From the other side the cab stands in between (a large van's mirror shows over its bonnet, as it really does).
      if (sp === vito || sp === q3) assert.ok(!seen((-side * Math.PI) / 2), `${id} ${panel}: seen through the van from the other side`);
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
  for (const n of ['', '  ', ' - ', null, undefined]) { assert.equal(plateArt(n), null); assert.equal(plateDrawing(n), null); }
  // Drawn for the pictures: every character once, in its place; a letter without lines of its own is written, never as code.
  for (const n of ['M-FR 2026', 'WWWWWWWWWWWWWW', 'B 123 ABC']) {
    const a = plateArt(n), d = plateDrawing(n);
    for (const q of a.chars) assert.ok(d.includes(`<path transform="translate(${q.x},0)" d="${q.d}"/>`), `${n}: ${q.ch}`);
    assert.equal(d.match(/<path transform/g).length, a.chars.length + (a.country ? 1 : 0), n);
  }
  assert.match(plateDrawing('<Я&'), />&#60;<.*>Я<.*>&#38;</);
});

/** Every triangle of a model as the app loads it (metres: x from the front bumper back, y up from the ground, z across). */
async function triangles(e) {
  const b = readFileSync(ROOT + 'public' + e.model.file);
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  scene.updateMatrixWorld(true);
  const out = [], v = new THREE.Vector3();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const at = o.geometry.getAttribute('position'), ix = o.geometry.index;
    for (let i = 0; i < (ix ? ix.count : at.count); i++) { v.fromBufferAttribute(at, ix ? ix.getX(i) : i).applyMatrix4(o.matrixWorld); out.push(v.x, v.y, v.z); }
  });
  return new Float32Array(out);
}
/** Where the line n through p crosses the model: how far from p along n each time, in metres. */
function along(t, p, n) {
  const out = [];
  for (let i = 0; i < t.length; i += 9) {
    // Moeller and Trumbore: where the line crosses the triangle.
    const ax = t[i + 3] - t[i], ay = t[i + 4] - t[i + 1], az = t[i + 5] - t[i + 2], bx = t[i + 6] - t[i], by = t[i + 7] - t[i + 1], bz = t[i + 8] - t[i + 2];
    const hx = n[1] * bz - n[2] * by, hy = n[2] * bx - n[0] * bz, hz = n[0] * by - n[1] * bx, det = ax * hx + ay * hy + az * hz;
    if (Math.abs(det) < 1e-12) continue;
    const sx = p[0] - t[i], sy = p[1] - t[i + 1], sz = p[2] - t[i + 2], u = (sx * hx + sy * hy + sz * hz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, w = (n[0] * qx + n[1] * qy + n[2] * qz) / det;
    if (w < 0 || u + w > 1) continue;
    out.push((bx * qx + by * qy + bz * qz) / det);
  }
  return out;
}
/** How far a point is from the model's nearest triangle, in metres (Ericson, "Real-Time Collision Detection", 5.1.5). */
function offModel(t, p) {
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), P = new THREE.Vector3(...p), Q = new THREE.Vector3(), tri = new THREE.Triangle(A, B, C);
  let near = Infinity;
  for (let i = 0; i < t.length; i += 9) {
    // Its box is further away than what was found already: skipped (nearly all are).
    let d = 0;
    for (let k = 0; k < 3; k++) { const a = Math.min(t[i + k], t[i + 3 + k], t[i + 6 + k]) - p[k], b = p[k] - Math.max(t[i + k], t[i + 3 + k], t[i + 6 + k]), o = Math.max(a, b, 0); d += o * o; }
    if (d >= near) continue;
    A.set(t[i], t[i + 1], t[i + 2]); B.set(t[i + 3], t[i + 4], t[i + 5]); C.set(t[i + 6], t[i + 7], t[i + 8]);
    d = tri.closestPointToPoint(P, Q).distanceToSquared(P);
    if (d < near) near = d;
  }
  return Math.sqrt(near);
}
const models = new Map();
const modelOf = async (e) => { if (!models.has(e.id)) models.set(e.id, await triangles(e)); return models.get(e.id); };

test('A1, A2: number plates on every model: at the front and the rear, on the body, and they read the right way round from outside; its pictures have them in the same place', async () => {
  // Only where the plates are is looked at here; what is painted on them needs a browser (tests/offline.e2e.mjs, A9).
  globalThis.Path2D = class { moveTo() {} arcTo() {} closePath() {} };
  globalThis.document = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
  try {
    for (const sp of Object.values(ALL)) {
      const e = sp.look, t = await modelOf(e), made = plates('M-FR 2026', e.model.plates, 1), W2 = PLATE.w / 2000, H2 = PLATE.h / 2000;
      made.group.updateMatrixWorld(true);
      assert.equal(made.group.children.length, 2);
      made.group.children.forEach((one, i) => {
        const at = (x, y) => new THREE.Vector3(x, y, 0).applyMatrix4(one.matrixWorld).toArray(), mid = at(0, 0), name = `${e.id} ${i ? 'rear' : 'front'}`;
        assert.deepEqual(mid.map((v) => +v.toFixed(3)), e.model.plates[i].at);
        const cam = camera(sp, VIEWS[i ? 'rear' : 'front'].yaw, 0.1, W, H), [l, r, up, low] = [at(-W2, 0), at(W2, 0), at(0, H2), at(0, -H2)].map((p) => cam.project(p));
        assert.ok(l[0] < r[0] - 40 && Math.abs(l[1] - r[1]) < 2 && up[1] < low[1] - 5, `${name}: mirrored or upside down`);
        assert.ok(cam.facing(mid, e.model.plates[i].n) > 0.95, `${name}: faces the wrong way`);
        assert.ok(mid[1] > 0.35 && mid[1] < 1.1 && Math.abs(mid[2]) + W2 < e.W / 2, `${name}: ${mid}`);
        // On the body: nothing of the van stands in front of it, and the body is right behind its middle (its holder fills the rest).
        const behind = [-1, -0.5, 0, 0.5, 1].flatMap((a) => [-1, -0.6, -0.2, 0.2, 0.6, 1].map((b) => [a * W2, b * H2])).map(([x, y]) => Math.max(...along(t, at(x, y), e.model.plates[i].n).filter((d) => d < 0.4))).sort((a, b) => b - a);
        // (The end of a hinge may reach over a corner.)
        assert.ok(behind[1] < 0.005 && behind[0] < 0.02, `${name}: the body is ${behind.slice(0, 2).map((d) => (d * 1000).toFixed(0))} mm in front of the plate`);
        assert.ok(behind[1] > -0.04, `${name}: the plate is ${(-behind[1] * 1000).toFixed(0)} mm off the body`);
      });
      // The pictures have it too, exactly where the model has it (nothing appears when the model takes over): the front one
      // at the start and from the front, the rear one from the rear; none where neither shows, or without a number.
      for (const view of Object.keys(STILLS)) {
        const on = plateOn(sp, view, 'M-FR 2026'), one = made.group.children[{ home: 0, front: 0, rear: 1 }[view]];
        assert.equal(!!on, !!one, `${e.id} ${view}`);
        assert.equal(plateOn(sp, view, ''), null);
        if (!on) continue;
        const cam = camera(sp, STILLS[view].yaw, STILLS[view].pitch, W, H), [x0, y0] = cam.place(on.box[0], on.box[3]), [x1, y1] = cam.place(on.box[2], on.box[1]);
        const [wide, high] = on.xml.match(/viewBox="0 0 (\S+) (\S+)"/).slice(1).map(Number), m = on.xml.match(/matrix\(([^)]+)\)/)[1].split(',').map(Number);
        for (const [a, b] of [[0, 0], [PLATE.w, 0], [0, PLATE.h], [PLATE.w, PLATE.h]]) {
          const x = x0 + ((m[0] * a + m[2] * b + m[4]) / wide) * (x1 - x0), y = y0 + ((m[1] * a + m[3] * b + m[5]) / high) * (y1 - y0);
          const [u, v] = cam.project(new THREE.Vector3(a / 1000 - W2, H2 - b / 1000, 0).applyMatrix4(one.matrixWorld).toArray());
          assert.ok(Math.hypot(x - u, y - v) < 0.6, `${e.id} ${view}: a corner of the plate is ${Math.hypot(x - u, y - v).toFixed(2)} px off`);
        }
      }
      made.free();
      assert.equal(plates('', e.model.plates, 1), null);
    }
  } finally { delete globalThis.Path2D; delete globalThis.document; }
});

test('A2, A5: the models\' files are there under the names the app has, stand where the app expects them, and are a third of the size', async () => {
  let all = 0;
  for (const e of LOOKS) {
    const file = ROOT + 'public' + e.model.file, bytes = readFileSync(file), base = e.model.file.replace(/\.glb$/, '');
    assert.equal(bytes.length, e.model.bytes, e.id);
    // Kept for good by phones and browsers, so a changed model or picture needs a new name: the name holds the files' own fingerprint.
    const print = createHash('sha256').update(bytes);
    for (const f of [`${ROOT}public${base}-shadow.png`, `${ROOT}assets/vans/${e.id}.webp`, ...Object.keys(VIEWS).map((k) => `${ROOT}public${base}-${k}.webp`)]) print.update(readFileSync(f));
    assert.equal(base, `/models/${e.id}-${print.digest('hex').slice(0, 8)}`, 'a file was changed without a new name');
    assert.equal(e.model.shadow, `${base}-shadow.png`);
    assert.ok(existsSync(`${ROOT}assets/vans/${e.id}-side.webp`), `${e.id}: no picture for the Fleet list`);
    // Before (23 Dec 2026): 2.3 MB each.
    assert.ok(bytes.length < 1.1e6, `${e.id}: ${bytes.length} bytes`);
    all += bytes.length;
    const t = await modelOf(e), lo = [9, 9, 9], hi = [-9, -9, -9];
    for (let i = 0; i < t.length; i++) { lo[i % 3] = Math.min(lo[i % 3], t[i]); hi[i % 3] = Math.max(hi[i % 3], t[i]); }
    assert.ok(Math.abs(lo[0]) < 0.04 && Math.abs(hi[0] - e.L) < 0.045, `${e.id}: ${lo[0]} to ${hi[0]} m long, ${e.L} expected`);
    assert.ok(Math.abs(lo[1]) < 0.03 && hi[1] > e.H - 0.03 && hi[1] < e.H + 0.35, `${e.id}: ${hi[1]} m high, ${e.H} expected (and its aerial)`);
    assert.ok(Math.abs(hi[2] + lo[2]) < 0.05 && Math.abs(hi[2] - e.mirror.z1) < 0.06, `${e.id}: ${lo[2]} to ${hi[2]} m across, the mirrors at ${e.mirror.z1}`);
  }
  assert.ok(all / LOOKS.length < 2.3e6 / 2.6, `${Math.round(all / LOOKS.length / 1000)} kB on average`);
  // Nothing else is served: the models before, or one that was replaced.
  const used = new Set(LOOKS.flatMap((e) => { const b = e.model.file.slice(8, -4); return [`${b}.glb`, `${b}-shadow.png`, ...Object.keys(VIEWS).map((k) => `${b}-${k}.webp`)]; }));
  assert.deepEqual(readdirSync(ROOT + 'public/models').filter((f) => !used.has(f)), []);
  assert.deepEqual(readdirSync(ROOT + 'assets/vans').filter((f) => !LOOKS.some((e) => f === `${e.id}.webp` || f === `${e.id}-side.webp`)), []);
});

test('A3: each dot sits on the new model, in the same place: three places of every photo, on every vehicle', async () => {
  for (const [id, sp] of Object.entries(ALL)) {
    const t = await modelOf(sp.look), e = sp.look, wheels = e.axles || sp.b.wheels;
    for (const f of buildFrames(sp)) for (const [u, v] of [[0.5, 0.5], [0.35, 0.4], [0.65, 0.55]]) {
      const was = locateInFrame(sp, f, u, v), pos = onLook(sp, was), { p } = pos, name = `${id}, "${f.label}" at ${u}, ${v}: ${p.map((x) => x.toFixed(2))}`;
      const off = offModel(t, p);
      assert.ok(off < (was.mirror ? 0.13 : 0.09), `${name}: ${(off * 100).toFixed(0)} cm from the model`);
      assert.ok(shows(sp, pos, camera(sp, yawTo(pos), 0.22, W, H)), `${name}: hidden when the page turns to it`);
      if (was.mirror) { assert.equal(pos.mirror, was.mirror); continue; }
      // The same side, and there the same part along the van: the wheels are where the photos had them. At the ends the same height.
      if (Math.abs(was.n[2]) > 0.7) {
        const at = (x, w, L) => (x < w[0] ? x / w[0] : x < w[1] ? 1 + (x - w[0]) / (w[1] - w[0]) : 2 + (x - w[1]) / (L - w[1])), from = at(was.p[0], sp.b.wheels, sp.L), to = at(p[0], wheels, e.L);
        assert.ok(Math.abs(from - to) < 0.22, `${name}: along the van at ${to.toFixed(2)}, ${from.toFixed(2)} in the photo`);
      }
      assert.ok(Math.abs(p[1] / e.H - was.p[1] / sp.H) < 0.16, `${name}: ${(p[1] / e.H).toFixed(2)} of its height, ${(was.p[1] / sp.H).toFixed(2)} in the photo`);
      if (Math.abs(was.p[2]) > 0.3) assert.equal(Math.sign(p[2]), Math.sign(was.p[2]), `${name}: on the other side`);
    }
  }
});

test('A3: a dot shows only where its place can be seen, never through the van', async () => {
  const PARTS = ['Left front wheel', 'Right front wheel', 'Left rear wheel', 'Right rear wheel', 'Left front door', 'Right rear quarter', 'Left headlight', 'Right tail light'];
  for (const [id, sp] of Object.entries(ALL)) {
    const t = await modelOf(sp.look);
    for (const part of PARTS) {
      const pos = onLook(sp, locateByPanel(sp, part)), seen = [];
      for (const [k, v] of Object.entries(STILLS)) {
        const cam = camera(sp, v.yaw, v.pitch, W, H);
        if (!shows(sp, pos, cam)) continue;
        seen.push(k);
        // From just off the place to the eye: how much of the van is in between?
        const from = pos.p.map((x, i) => x + pos.n[i] * 0.05), way = cam.eye.map((x, i) => x - from[i]), far = Math.hypot(...way);
        const hit = along(t, from, way.map((x) => x / far)).filter((x) => x > 0.1 && x < far);
        assert.ok(!hit.length || Math.max(...hit) - Math.min(...hit) < 0.6, `${id}, ${part}, from ${k}: ${(Math.max(...hit) - Math.min(...hit)).toFixed(1)} m of van in front of it`);
      }
      // (Blind test, 28 Dec 2026: an Audi's front wheels had their dots at its tail lights.)
      assert.ok(seen.includes(part.startsWith('Left') ? 'left' : 'right') || /light/.test(part), `${id}, ${part}: shows from ${seen}`);
      assert.ok(!seen.includes(/front|head/.test(part) ? 'rear' : 'front'), `${id}, ${part}: shows from ${seen}`);
    }
  }
});

test('A3: damage added by hand sits on the part that is named, and shows from its side: rear doors, load bed, lights, bumpers, a truck\'s box', () => {
  for (const [id, sp] of Object.entries(ALL)) {
    const e = sp.look, [front, rear] = e.axles || sp.b.wheels;
    const is = (part, view, ok) => {
      const pos = onLook(sp, locateByPanel(sp, part)), { p: [x, y, z], n } = pos, says = `${id}, ${part}: ${[x, y, z].map((v) => v.toFixed(2))}, facing ${n.map((v) => v.toFixed(1))}`;
      assert.ok(ok({ x, y, z, n }), says);
      assert.ok(shows(sp, pos, camera(sp, VIEWS[view].yaw, VIEWS[view].pitch, W, H)), `${says}: not to be seen from ${view}`);
    };
    is('Left front door', 'left', (q) => q.x > front && q.x < e.L / 2 && q.n[2] > 0.6);
    is('Right front wheel', 'right', (q) => Math.abs(q.x - front) < 0.3 && q.n[2] < -0.6);
    is('Left headlight', 'front', (q) => q.x < front && q.z > 0.4 && q.y > 0.5);
    is('Right tail light', 'rear', (q) => q.x > rear && q.z < -0.4);
    is('Rear bumper', 'rear', (q) => q.x > e.L - 0.5 && q.y < 0.75);
    is('Front bumper, right corner', 'front', (q) => q.x < front && q.z < -0.3 && q.y < 0.8);
    is('Windscreen', 'front', (q) => q.y > e.H * 0.4 && q.x < e.L * 0.45);
    is('Roof', 'top', (q) => q.y > e.H * 0.85);
    for (const part of ['Left rear door', 'Rear left door']) {
      // A car, an SUV and a pickup: behind the front door. A van: at its end (blind test, 28 Dec 2026: at a car's tailgate).
      if (['car', 'suv', 'pickup'].includes(sp.body)) is(part, 'left', (q) => q.n[2] > 0.6 && q.x > (front + rear) / 2 && q.x < rear);
      else is(part, 'rear', (q) => q.n[0] > 0.6 && q.z > 0);
    }
    if (sp.body === 'pickup') {
      // (It was on the cab's rear door.)
      for (const part of ['Load bed, left side', 'Left load bed side']) is(part, 'left', (q) => q.n[2] > 0.6 && q.x > e.L * 0.65);
      is('Load bed', 'top', (q) => q.n[1] > 0.6 && q.x > e.L * 0.6);
    }
    if (sp.body === 'box') { is('Left box side', 'left', (q) => q.n[2] > 0.6 && q.y > 1.2 && q.x > e.L * 0.4); is('Rear shutter', 'rear', (q) => q.n[0] > 0.6 && q.y > 1.2); }
  }
});

test('A3: "Show on the van" turns the vehicle so that the damage shows, wherever it is', () => {
  for (const [id, sp] of Object.entries(ALL)) {
    const places = ['Left front wheel', 'Rear bumper, right corner', 'Bonnet', 'Roof', 'Left sill', 'Right rear quarter', 'Left mirror', 'Right mirror glass'].map((part) => [part, locateByPanel(sp, part)]);
    for (const f of buildFrames(sp)) for (const u of [0.2, 0.5, 0.8]) for (const v of [0.3, 0.5, 0.65]) places.push([`${f.label} ${u} ${v}`, locateInFrame(sp, f, u, v)]);
    for (const [name, raw] of places) {
      const pos = onLook(sp, raw), to = viewOf(sp, pos, HOME_VIEW.yaw);
      assert.ok(shows(sp, pos, camera(sp, to.yaw, to.pitch, W, H)), `${id}, ${name}: ${pos.p.map((x) => x.toFixed(2))}, facing ${pos.n.map((x) => x.toFixed(1))}`);
    }
  }
});

test('A4: the picture behind each button shows the van exactly where the model does, so its dots fit both', async () => {
  for (const [id, sp] of Object.entries(ALL)) {
    const e = sp.look, t = await modelOf(e);
    for (const [k, v] of Object.entries(STILLS)) {
      const cam = camera(sp, v.yaw, v.pitch, W, H), [u0, v0, u1, v1] = e.still[k], [x0, y0] = cam.place(u0, v1), [x1, y1] = cam.place(u1, v0);
      let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
      for (let i = 0; i < t.length; i += 9) { const [x, y] = cam.project([t[i], t[i + 1], t[i + 2]]); a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y); }
      const say = `${id} ${k}: the van from ${[a0, b0, a1, b1].map(Math.round)}, the picture ${[x0, y0, x1, y1].map(Math.round)}`;
      // The whole van is in the picture; beside it there's only room for its shadow.
      assert.ok(a0 > x0 - 1 && a1 < x1 + 1 && b0 > y0 - 1 && b1 < y1 + 1, say);
      assert.ok(x1 - x0 < (a1 - a0) * 2 && y1 - y0 < (b1 - b0) * 2, say);
    }
    for (const k of Object.keys(VIEWS)) assert.ok(statSync(`${ROOT}public${e.model.file.replace(/\.glb$/, '')}-${k}.webp`).size < 60_000, `${id} ${k}: too big to keep ahead`);
  }
});

test('the web app lets the phone apps load the models, and keeps them for when there is no connection', () => {
  const app = JSON.parse(readFileSync(ROOT + 'firebase.json', 'utf8')).hosting.find((h) => h.target === 'app');
  const h = Object.fromEntries(app.headers.find((x) => x.source === '/models/**').headers.map((x) => [x.key, x.value]));
  assert.equal(h['Access-Control-Allow-Origin'], '*');
  assert.match(h['Cache-Control'], /immutable/);
  assert.match(readFileSync(ROOT + 'public/sw.js', 'utf8'), /_expo\|assets\|fonts\|models/);
});
