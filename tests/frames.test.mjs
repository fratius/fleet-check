// Walk-around outlines drawn from the app's own 3D models (src/lib/exact, AGENTS.md "Exact frames"): A1 to A8, approved
// 28 Dec 2026. The models are read as the app shows them (public/models), and looked at through each photo's own camera:
// where is the van's edge in the picture, and where is the line? What a phone shows is in tests/offline.e2e.mjs.
// Run: node --import ./tests/alias.mjs --test tests/frames.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { buildDamages } from '../src/lib/damage.ts';
import { Q3_SPORTBACK } from '../src/lib/exact/q3-sportback.ts';
import { VITO } from '../src/lib/exact/vito.ts';
import { VER, buildFrames, makeSpec, overlaySVG } from '../src/lib/frames.ts';
import { LOOKS } from '../src/lib/looks/registry.ts';
import { frameCam } from '../src/lib/outline.ts';
import { locateInFrame, onLook } from '../src/lib/van3d.ts';
import { VEHICLES } from './vehicles.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const { vito, 'q3-sportback': q3, ...DRAWN } = VEHICLES;
/** A vehicle for each set of frames, by the 3D model it's drawn from: two models have a second one. */
const VANS = { ...DRAWN, 'transit H3': ['large_van', 'Ford', 'Transit L3H3'], 'buzz compact': ['compact_van', 'VW', 'ID. Buzz Cargo'] };
const spec = ([cls, make, model, more], extra = {}, ver = VER) => makeSpec(cls, { make, model, slideL: 'no', slideR: 'yes', ...more, ...extra }, ver);
const names = (sp) => buildFrames(sp).map((f) => f.label);
/** All that a driver gets for each photo: its name, how to hold the phone, how far to stand, the hint and the outline. */
const shown = (sp) => buildFrames(sp).map((f) => [f.label, f.orient, f.dist, f.hint, overlaySVG(sp, f, 3 / 4, 300)]);

/* ---------- the models, seen through a photo's camera ---------- */

const models = new Map();
/** A model's triangles by the part they belong to (metres, as in lib/outline.ts). */
async function partsOf(e) {
  if (models.has(e.id)) return models.get(e.id);
  const b = readFileSync(ROOT + 'public' + e.model.file), out = [], v = new THREE.Vector3();
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const at = o.geometry.getAttribute('position'), P = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) { v.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld); P.set([v.x, v.y, v.z], 3 * i); }
    out.push({ name: (/^mesh_/.test(o.name) ? o.parent.name : o.name).replace(/_/g, ' '), mat: o.material.name, P, I: o.geometry.index ? o.geometry.index.array : Uint32Array.from({ length: at.count }, (_, i) => i) });
  });
  models.set(e.id, out);
  return out;
}
/** What the outline leaves out on purpose: small parts that stand out, and what is under or inside the body. */
const SMALL = /mirror|wiper|antenna|hinge|latch|roof lamp|side step|Cooling unit|Third brake light|marker lamp|roof rails|Box vent/i;
const UNDER = /Wheel houses|Underbody|Inner shell|Interior|tyre|(front|rear) wheel$|Chassis|mudguard|side guard/i;
const BOX = /^(Box (front|roof|rear|panel)|(Left|Right) box (side|rear panel)|Rear shutter)/;
/** A van whose roof is lower than its model's (Exact.roof): heights on the van from the model's, and back. */
const lower = (e) => (y) => (e.roof && y > e.roof[0] ? e.roof[0] + ((y - e.roof[0]) * (e.roof[1] - e.roof[0])) / (e.H - e.roof[0]) : y);
const higher = (e) => (y) => (e.roof && y > e.roof[0] ? e.roof[0] + ((y - e.roof[0]) * (e.H - e.roof[0])) / (e.roof[1] - e.roof[0]) : y);
const K = 1.5; // picture points per unit of the drawing
/** The model as a photo's camera sees it: per picture point 1 = body, 2 = what is under it, 0 = nothing, and how near (1 / metres). */
function look(parts, c, isBody, W, H, y) {
  const what = new Uint8Array(W * H), near = new Float32Array(W * H);
  for (const { name, P, I } of parts) {
    if (SMALL.test(name)) continue;
    const kind = isBody(name) ? 1 : 2, n = P.length / 3, U = new Float32Array(n), V = new Float32Array(n), Z = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const d = [P[3 * i] - c.eye[0], y(P[3 * i + 1]) - c.eye[1], P[3 * i + 2] - c.eye[2]], on = (a) => d[0] * a[0] + d[1] * a[1] + d[2] * a[2], z = on(c.fwd);
      Z[i] = 1 / z; U[i] = (0.5 + (c.fx * on(c.right)) / z + c.du) * W; V[i] = (0.5 - (c.fy * on(c.up)) / z + c.dv) * H;
    }
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], d = I[t + 2];
      if (Math.min(Z[a], Z[b], Z[d]) <= 0 || Math.max(Z[a], Z[b], Z[d]) > 5) continue;
      const area = (U[b] - U[a]) * (V[d] - V[a]) - (U[d] - U[a]) * (V[b] - V[a]);
      if (Math.abs(area) < 1e-9) continue;
      const i1 = Math.min(W - 1, Math.floor(Math.max(U[a], U[b], U[d]) - 0.5)), j1 = Math.min(H - 1, Math.floor(Math.max(V[a], V[b], V[d]) - 0.5));
      for (let j = Math.max(0, Math.ceil(Math.min(V[a], V[b], V[d]) - 0.5)); j <= j1; j++) for (let i = Math.max(0, Math.ceil(Math.min(U[a], U[b], U[d]) - 0.5)); i <= i1; i++) {
        const x = i + 0.5, q = j + 0.5;
        const wa = ((U[b] - x) * (V[d] - q) - (U[d] - x) * (V[b] - q)) / area, wb = ((U[d] - x) * (V[a] - q) - (U[a] - x) * (V[d] - q)) / area, wd = 1 - wa - wb;
        if (wa < 0 || wb < 0 || wd < 0) continue;
        const z = wa * Z[a] + wb * Z[b] + wd * Z[d], at = j * W + i;
        if (z > near[at]) { near[at] = z; what[at] = kind; }
      }
    }
  }
  return { what, near };
}
/** Where a side is cut (at the gap behind the front door, before a pickup's bed, behind a box van's cab) at a height: there the body has no edge. */
function cutOf(parts, sp) {
  const e = sp.exact;
  if (sp.body === 'pickup' || sp.body === 'box') return () => e.gap;
  const door = parts.filter((p) => p.name === 'Left front door' && p.mat === 'paint').flatMap(({ P }) => Array.from({ length: P.length / 3 }, (_, i) => [P[3 * i], P[3 * i + 1]])).filter(([x]) => x < e.gap + 0.3), at = [];
  for (let y = 0.3; y < e.H; y += 0.04) { const q = door.filter((p) => Math.abs(p[1] - y) < 0.035).map((p) => p[0]).sort((a, b) => b - a); if (q.length > 2) at.push([y, (q[0] + q[1] + q[2]) / 3]); }
  // Above the door it goes on as it ended.
  const top = at.filter(([y]) => y > at.at(-1)[0] - 0.35 && y < at.at(-1)[0] - 0.08), [a, b] = [top[0], top.at(-1)], k = (b[1] - a[1]) / (b[0] - a[0]);
  return (y) => (y >= b[0] ? b[1] + (y - b[0]) * k : (at.find(([h]) => h >= y) || at[0])[1]);
}
/** A drawn line's points, about one unit apart, and whether it's closed. */
function trace(d) {
  const n = d.match(/[MCLZ]|-?\d+(?:\.\d+)?/g), P = [];
  let i = 0, c = null, closed = false, last = null;
  const next = () => [+n[i++], +n[i++]];
  while (i < n.length) {
    const k = n[i++];
    if (k === 'M') P.push((c = next()));
    else if (k === 'Z') closed = true;
    else if (k === 'L') { const e = next(); for (let t = 1; t <= 80; t++) P.push([0, 1].map((j) => c[j] + ((e[j] - c[j]) * t) / 80)); c = e; }
    else do {
      const a = next(), b = next(), e = next();
      for (let t = 1; t <= 120; t++) { const u = t / 120, v = 1 - u; P.push([0, 1].map((j) => v ** 3 * c[j] + 3 * v * v * u * a[j] + 3 * v * u * u * b[j] + u ** 3 * e[j])); }
      c = e;
    } while (i < n.length && !/[A-Z]/.test(n[i]));
  }
  const end = P.at(-1), out = P.filter((p) => { if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 1) return false; last = p; return true; });
  return { P: [...out, end], closed };
}
const lineOf = (sp, f, kind) => sp.exact.frames[f.key].lines.find((l) => l[0] === kind)?.[1];
const share = (list, q) => list[Math.min(list.length - 1, Math.floor(list.length * q))];

/** The right side is the left one's mirror image: looked at on these six. */
const BOTH = ['sprinter-rwd', 'transit', 'custom', 'caddy', 'golf', 'dailybox'];
let done = null;
/** Every photo but the mirrors' of every vehicle, with the model in it (looked at once, for A2, A4 and A7). */
const photos = () => (done ??= (async () => {
  const rows = [];
  for (const [id, v] of Object.entries(VANS)) {
    // (Without a sliding door: its joint isn't an edge of the body.)
    const sp = spec(v, { slideR: 'no' }), e = sp.exact, parts = await partsOf(sp.look), y = lower(e), up = higher(e), gap = cutOf(parts, sp);
    for (const f of buildFrames(sp)) {
      if (f.kind === 'mirror' || (!BOTH.includes(id) && (f.side === 'right' || f.corner?.endsWith('r')))) continue;
      const c = frameCam(sp, f), [w, h] = c.land ? [400, 300] : [300, 400], W = w * K, H = h * K, cab = ['front', 'fl', 'fr', 'left-0', 'right-0'].includes(f.key);
      const { what, near } = look(parts, c, sp.body === 'box' && !cab ? (n) => BOX.test(n) : (n) => !UNDER.test(n), W, H, y);
      const on = (p, a) => p[0] * a[0] + p[1] * a[1] + p[2] * a[2];

      // How far the line round the van is from the body's edge in the picture, in cm at that place (not where the side is cut).
      const edge = new Uint8Array(W * H), cut = [], off = [];
      for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const at = j * W + i; if (what[at] === 1 && (what[at - 1] !== 1 || what[at + 1] !== 1 || what[at - W] !== 1 || what[at + W] !== 1)) edge[at] = 1; }
      if (f.kind === 'side' || f.kind === 'corner') for (let q = 0.1; q < e.H + 0.1; q += 0.02) for (const s of [1, -1]) {
        const lean = q > e.H * 0.55 ? 1 - (0.12 * (q - e.H * 0.55)) / (e.H * 0.45) : 1, p = [gap(q) - c.eye[0], y(q) - c.eye[1], (s * e.W * lean) / 2 - c.eye[2]], z = on(p, c.fwd);
        if (z > 0.3) cut.push([(0.5 + (c.fx * on(p, c.right)) / z + c.du) * w, (0.5 - (c.fy * on(p, c.up)) / z + c.dv) * h]);
      }
      for (const [a, b] of trace(lineOf(sp, f, 'body')).P) {
        if (a < 4 || b < 4 || a > w - 4 || b > h - 4 || cut.some(([p, q]) => Math.hypot(p - a, q - b) < 16)) continue;
        const ci = Math.floor(a * K), cj = Math.floor(b * K), R = 30;
        let best = R * R, z = c.dist + 0.5;
        for (let j = Math.max(0, cj - R); j <= Math.min(H - 1, cj + R); j++) for (let i = Math.max(0, ci - R); i <= Math.min(W - 1, ci + R); i++) {
          const d = edge[j * W + i] ? (i + 0.5 - a * K) ** 2 + (j + 0.5 - b * K) ** 2 : best;
          if (d < best) { best = d; z = 1 / near[j * W + i]; }
        }
        off.push((100 * z * Math.sqrt(best)) / K / (c.fx * w));
      }
      off.sort((p, q) => p - q);

      // How far the camera is from the nearest part of the van in the photo, along the ground.
      let least = Infinity;
      for (let j = 6; j < H; j += 6) for (let i = 6; i < W; i += 6) {
        const at = j * W + i, z = 1 / near[at], X = (((i + 0.5) / W - c.du - 0.5) / c.fx) * z;
        if (what[at]) least = Math.min(least, Math.hypot(c.fwd[0] * z + c.right[0] * X, c.fwd[2] * z + c.right[2] * X));
      }

      // Every 25 units: what the photo shows there is this place on the model, and here the app puts a spot marked there.
      const spots = [];
      for (let b = 25; b < h; b += 25) for (let a = 25; a < w; a += 25) {
        const i = Math.floor(a * K), j = Math.floor(b * K), at = j * W + i, u = (i + 0.5) / W, t = (j + 0.5) / H;
        if (what[at] !== 1) continue;
        const z = 1 / near[at], X = ((u - c.du - 0.5) / c.fx) * z, Y = ((0.5 - (t - c.dv)) / c.fy) * z, p = [0, 1, 2].map((k) => c.eye[k] + c.fwd[k] * z + c.right[k] * X + c.up[k] * Y);
        p[1] = up(p[1]);
        const q = onLook(sp, locateInFrame(sp, f, u, t)).p;
        spots.push({ d: Math.hypot(...p.map((n, k) => n - q[k])), at: `${id} ${f.key}: ${p.map((n) => n.toFixed(2))} came back as ${q.map((n) => n.toFixed(2))}` });
      }
      rows.push({ at: `${id} ${f.key}`, body: sp.body, dist: f.dist, least, n: off.length, cm: share(off, 0.95), mid: share(off, 0.5), spots });
    }
  }
  return rows;
})());

test('A1: every vehicle with its own 3D model gets outlines drawn from it, in every photo; the Vito and the Q3 Sportback keep theirs', () => {
  const drawn = Object.values(VANS).map((v) => spec(v));
  // (No model is left out: the list above has every one of the app's.)
  assert.deepEqual([...new Set(drawn.map((sp) => sp.look.id))].sort(), LOOKS.map((l) => l.id).filter((id) => id !== 'vito' && id !== 'q3-sportback').sort());
  Object.entries(VANS).forEach(([id, v], i) => {
    const sp = drawn[i];
    assert.equal(sp.exact?.from, sp.look, `${id}: ${v.join(' ')} has no outlines of its own`);
    assert.equal(sp.look.id, id.split(' ')[0]);
    for (const f of buildFrames(sp)) assert.ok(overlaySVG(sp, f, 3 / 4, 300).includes(`d="${lineOf(sp, f, 'body')}"`), `${id} ${f.label}: another outline is drawn`);
  });
  // The Transit of 6.0 m comes with two roofs: the lower one, unless its name says H3. The ID. Buzz has two or three photos per side, by its class.
  assert.deepEqual([spec(VANS.transit).exact.roof, spec(VANS['transit H3']).exact.roof], [[2.05, 2.52], undefined]);
  assert.deepEqual([spec(vito).exact, spec(q3).exact], [VITO, Q3_SPORTBACK]);
  for (const v of [vito, ['midsize_van', 'Mercedes-Benz', 'V-Klasse'], q3]) assert.deepEqual(shown(spec(v)), shown(spec(v, {}, 5)), v.join(' '));
});

test('A1: the vans of a demo company get their own outlines too, all twelve (blind test, 28 Dec 2026: the walk-in van and the box van had the old ones, their length on record was another van\'s)', () => {
  const src = readFileSync(ROOT + 'functions/src/demo.ts', 'utf8'), length = Object.fromEntries([...src.match(/const LENGTH[^=]*= \{([^}]*)\}/)[1].matchAll(/'?([\w. ]+?)'?: ([\d.]+)/g)].map((m) => [m[1].trim(), +m[2]]));
  const vans = [...src.matchAll(/^ {2}\['[^']+', '([^']+)', '(\w+)', \d, '([^']+)', '([^']+)', \{ roof: '(\w+)', slideL: '(\w+)', slideR: '(\w+)', rear: '(\w+)' \}\]/gm)];
  assert.equal(vans.length, 12);
  assert.match(src, /modelYear: 2022 \+ \(n % 3\)/);
  vans.forEach(([, plate, cls, make, model, roof, slideL, slideR, rear], i) => {
    const at = `${plate}, ${make} ${model}, ${length[model]} m`;
    assert.ok(length[model], at);
    assert.ok(makeSpec(cls, { make, model, roof, slideL, slideR, rear, modelYear: 2022 + (i % 3), lengthM: length[model] }).exact, at);
  });
  // A demo company from before, or a wrong number typed in: an EDV 700 is as long as its name says.
  assert.equal(spec(VEHICLES['edv-long'], { lengthM: 5.93 }).exact?.id, 'edv-long');
});

test('A2: the line sits within 3 cm of the van in 9 of 10 photos, measured on the models', async () => {
  // (A photo's line counts as within 3 cm when 95% of it is.)
  const rows = [...await photos()].sort((a, b) => b.cm - a.cm), over = rows.filter((r) => r.cm > 3), worst = rows.slice(0, 15).map((r) => `${r.at} ${r.cm.toFixed(1)} cm`).join(', ');
  assert.ok(rows.length > 320 && rows.every((r) => r.n > 150), `${rows.length} photos, ${rows.filter((r) => r.n <= 150).map((r) => r.at)}`);
  assert.ok(over.length <= rows.length * 0.1, `${over.length} of ${rows.length} photos are further off: ${worst}`);
  assert.ok(share(rows.map((r) => r.mid).sort((a, b) => a - b), 0.9) < 1.6, 'the middle of the line');
  assert.ok(rows.filter((r) => r.cm > 8).length <= 3, `far off: ${worst}`);
});

test('A3: same photos, same order, same names as before', () => {
  for (const [id, v] of Object.entries(VANS)) for (const slide of ['yes', 'no', 'unknown']) for (const rear of ['unknown', 'barn', 'tailgate']) {
    const x = { slideL: slide, slideR: slide, rear };
    assert.deepEqual(names(spec(v, x)), names(spec(v, x, 5)), `${id} ${slide} ${rear}`);
    assert.deepEqual(buildFrames(spec(v, x)).map((f) => f.key), buildFrames(spec(v, x, 5)).map((f) => f.key), id);
  }
  // Only a van longer or shorter than its class assumes, with its length on record, gets as many as its real length needs (5.35).
  assert.equal(names(spec(['large_van', 'Fiat', 'Ducato'], { lengthM: 6.36 })).length, 18);
  assert.deepEqual(names(spec(['large_van', 'Fiat', 'Ducato'], { lengthM: 6.36 })), names(spec(['large_van_long', 'Fiat', 'Ducato'])));
});

test('A4: the distance shown is right for each van: a Sprinter\'s front from 1.6 m instead of 2.4 m', async () => {
  const front = (v, ver) => buildFrames(spec(v, {}, ver))[0].dist;
  assert.deepEqual([front(VANS['sprinter-rwd'], 5), front(VANS['sprinter-rwd'], 6)], [2.4, 1.6]);
  for (const [id, v] of Object.entries(VANS)) assert.ok(front(v, 6) < front(v, 5), `${id}: ${front(v, 5)} m before, ${front(v, 6)} m now`);
  // What is said is how far the camera of the photo is from the nearest part of the van in it, along the ground.
  for (const r of await photos()) {
    assert.ok(Math.abs(r.least - r.dist) < 0.2, `${r.at}: "${r.dist} m", ${r.least.toFixed(2)} m on the model`);
    if (r.body === 'large') assert.ok(r.dist <= 2.7, `${r.at}: ${r.dist} m`);
  }
  // A mirror: to its middle.
  for (const [id, v] of Object.entries(VANS)) {
    const sp = spec(v), m = sp.look.mirror, mid = [(m.x0 + m.x1) / 2, (m.y0 + m.y1) / 2, (m.z0 + m.z1) / 2];
    for (const f of buildFrames(sp).filter((x) => x.kind === 'mirror')) { const { eye } = frameCam(sp, f), d = Math.hypot(eye[0] - mid[0], eye[1] - mid[1], Math.abs(eye[2]) - mid[2]); assert.ok(Math.abs(d - f.dist) < 0.1, `${id} ${f.key}: "${f.dist} m", ${d.toFixed(2)} m`); }
  }
});

test('A5: the same van from another brand gets the same outlines, without the lines for lights and grille', () => {
  const FACE = ['headlights', 'taillights', 'grille', 'bumper_front'];
  for (const [cls, make, model, like, more] of [['large_van', 'Peugeot', 'Boxer', 'ducato'], ['large_van', 'MAN', 'TGE', 'crafter'], ['large_van_long', 'Citroën', 'Jumper', 'ducato-long'], ['large_van', 'Opel', 'Movano', 'master-long', { modelYear: 2019 }], ['large_van', 'Nissan', 'Interstar', 'master-long'],
    ['midsize_van', 'Opel', 'Vivaro', 'expert', { modelYear: 2022 }], ['midsize_van', 'Nissan', 'Primastar', 'trafic'], ['midsize_van', 'Ford', 'Tourneo Custom', 'custom'], ['compact_van', 'Peugeot', 'Partner', 'berlingo'], ['compact_van', 'Mercedes-Benz', 'Citan', 'kangoo']]) {
    const own = spec(VANS[like]), sp = spec([cls, make, model, more]), at = `${make} ${model}`;
    assert.equal(sp.look, own.look, at);
    assert.deepEqual(buildFrames(sp).map((f) => [f.label, f.orient, f.dist, f.hint]), buildFrames(own).map((f) => [f.label, f.orient, f.dist, f.hint]), at);
    let gone = 0;
    for (const f of buildFrames(sp)) {
      const a = own.exact.frames[f.key], b = sp.exact.frames[f.key], rest = a.lines.filter(([k]) => !FACE.includes(k)), [w, h] = b.land ? [400, 300] : [300, 400];
      gone += a.lines.length - rest.length;
      assert.deepEqual([b.eye, b.fwd, b.du, b.dv], [a.eye, a.fwd, a.du, a.dv], `${at} ${f.key}: another camera`);
      assert.deepEqual(b.lines.map(([k]) => k), rest.map(([k]) => k), `${at} ${f.key}`);
      // The same lines; where one ended on a light it goes on to the next line, so none stops in the middle of nowhere.
      const L = b.lines.map(([k, d]) => [k, trace(d)]);
      b.lines.forEach(([k, d], i) => {
        assert.ok(d.includes(rest[i][1].slice(1)), `${at} ${f.key}: another ${k} line`);
        if (L[i][1].closed) return;
        for (const [x, y] of [L[i][1].P[0], L[i][1].P.at(-1)]) {
          if (x < 4 || y < 4 || x > w - 4 || y > h - 4) continue;
          const gap = Math.min(...L.flatMap(([, q], j) => (j === i ? [] : (q.closed ? [...q.P, q.P[0]] : q.P).map((p) => Math.hypot(p[0] - x, p[1] - y)))));
          assert.ok(gap < 2, `${at} ${f.key}: the ${k} line ends ${gap.toFixed(1)} units short, at ${Math.round(x)},${Math.round(y)}`);
        }
      });
    }
    assert.ok(gone > 12, `${at}: ${gone} lines left out`);
  }
});

test('A6: vans without their own model, older versions, low roofs and other lengths keep the outlines they had', () => {
  for (const [why, cls, make, model, more] of [
    ['no model', 'large_van', '', ''], ['no model', 'large_van_long', '', ''], ['no model', 'midsize_van', '', ''], ['no model', 'compact_van', '', ''], ['no model', 'car', '', ''], ['no model', 'suv', '', ''], ['no model', 'pickup', '', ''], ['no model', 'step_van', '', ''], ['no model', 'box_truck', '', ''],
    ['no model', 'large_van', 'Maxus', 'eDeliver 9'], ['no model', 'pickup', 'Ford', 'Ranger'], ['no model', 'car', 'Tesla', 'Model 3'], ['no model', 'suv', 'Audi', 'Q3'], ['no model', 'box_truck', 'MAN', 'TGE'], ['no model', 'step_van', 'Ford', 'E-450'],
    ['older', 'large_van', 'Mercedes-Benz', 'Sprinter', { modelYear: 2016 }], ['older', 'large_van', 'Mercedes-Benz', 'Sprinter', { firstReg: '2014-05-02' }], ['older', 'midsize_van', 'Ford', 'Transit Custom', { modelYear: 2019 }], ['older', 'compact_van', 'VW', 'Caddy', { firstReg: '2017-05-09' }], ['newer', 'large_van', 'Renault', 'Master', { modelYear: 2025 }], ['older', 'car', 'VW', 'Golf 7'], ['older', 'car', 'VW', 'Golf', { modelYear: 2015 }],
    ['low roof', 'large_van', 'Fiat', 'Ducato', { roof: 'low' }], ['low roof', 'large_van', 'Fiat', 'Ducato L2H1'], ['low roof', 'large_van', 'VW', 'Crafter L3H2'], ['higher roof', 'large_van', 'Peugeot', 'Boxer L3H3'], ['high roof', 'midsize_van', 'Ford', 'Transit Custom', { roof: 'high' }], ['high roof', 'midsize_van', 'Renault', 'Trafic L2H2'], ['high roof', 'midsize_van', 'Mercedes-Benz', 'Vito', { roof: 'high' }],
    ['other length', 'large_van', 'Mercedes-Benz', 'Sprinter', { lengthM: 5.27 }], ['other length', 'large_van_long', 'Mercedes-Benz', 'Sprinter', { lengthM: 7.37 }], ['other length', 'large_van', 'Ford', 'Transit L2H2'], ['other length', 'large_van', 'Fiat', 'Ducato L1H1'], ['other length', 'midsize_van', 'VW', 'ID. Buzz', { lengthM: 4.96 }], ['other length', 'box_truck', 'Ford', 'Transit', { lengthM: 5.9 }],
  ]) {
    const v = [cls, make, model, more], at = `${why}: ${cls} ${make} ${model} ${JSON.stringify(more || {})}`;
    assert.equal(spec(v).exact, null, at);
    assert.deepEqual(shown(spec(v)), shown(spec(v, {}, 5)), at);
  }
  // Its length and roof as the model has them, however they're written: its own.
  for (const [model, more] of [['Ducato L3H2', {}], ['Ducato', { lengthM: 6.0, roof: 'high' }], ['Ducato Maxi L4 H2', {}], ['Ducato', { modelYear: 2021 }]]) assert.ok(spec(['large_van', 'Fiat', model, more]).exact, `${model} ${JSON.stringify(more)}`);
});

test('A7: damage marked on a photo lands on the same spot of the 3D model', async () => {
  const off = (await photos()).flatMap((r) => r.spots).sort((a, b) => a.d - b.d), [half, nine, most] = [0.5, 0.9, 0.99].map((q) => share(off, q).d);
  assert.ok(off.length > 25_000, `only ${off.length} places`);
  assert.ok(half < 0.015 && nine < 0.06 && most < 0.15, `half within ${(100 * half).toFixed(1)} cm, 9 of 10 within ${(100 * nine).toFixed(1)} cm, 99 of 100 within ${(100 * most).toFixed(1)} cm; ${off.slice(-6).map((x) => x.at).join('\n')}`);
});

/**
 * Where the live app of 28 Dec 2026, before this change, showed a spot marked in older photos (a little left of and below
 * their middle: the front, the cab's side, the next part of the side, the rear corner, the mirror's cover), on the 3D model.
 */
const BEFORE = [
  ['large_van', 'Mercedes-Benz', 'Sprinter', 5, [[0.062, 0.979, -0.117], [0.947, 1.184, 0.906], [2.983, 1.193, 0.95], [5.886, 1.161, 0.849], [1.35, 1.468, 1.084]]],
  ['large_van_long', 'Ford', 'Transit', 5, [[0.076, 1.02, -0.126], [0.946, 1.245, 0.933], [2.796, 1.267, 1.01], [6.432, 1.219, 0.902], [1.186, 1.353, 1.121]]],
  ['large_van', 'Peugeot', 'Boxer', 5, [[0.095, 0.968, -0.122], [0.846, 1.165, 0.915], [2.814, 1.134, 1.008], [5.998, 1.125, 0.882], [1.24, 1.394, 1.116]]],
  ['midsize_van', 'Ford', 'Transit Custom', 5, [[0.014, 0.766, -0.125], [0.936, 0.855, 0.991], [2.53, 0.861, 0.98], [4.8, 0.843, 0.902], [1.32, 1.308, 1.027]]],
  ['midsize_van', 'Mercedes-Benz', 'Vito', 5, [[0.055, 0.837, -0.091], [1.198, 0.864, 0.933], [3.049, 1.001, 0.953], [4.577, 0.952, 0.927], [1.471, 1.191, 0.965]]],
  ['compact_van', 'VW', 'Caddy', 5, [[0.055, 0.77, -0.12], [1.103, 0.876, 0.919], [3.098, 0.853, 0.92], [4.204, 0.792, 0.821], [1.591, 1.17, 0.993]]],
  ['car', 'VW', 'Golf', 5, [[0.157, 0.762, -0.118], [1.109, 0.672, 0.906], [3, 0.691, 0.901], [4.048, 0.676, 0.783], [1.522, 0.976, 0.923]]],
  ['step_van', 'Rivian', 'EDV 700', 5, [[0.201, 1.126, -0.157], [0.993, 1.249, 1.065], [3.266, 1.228, 1.106], [6.699, 1.236, 1.063], [1.328, 1.641, 1.215]]],
  ['pickup', 'VW', 'Amarok', 5, [[0, 0.737, -0.118], [1.383, 0.799, 0.917], [3.838, 0.85, 0.951], [4.834, 0.697, 0.937], [1.721, 1.337, 0.953]]],
  ['large_van', 'Mercedes-Benz', 'Sprinter', 4, [[0.051, 0.934, -0.127], [0.999, 1.222, 0.906], [2.738, 1.071, 0.951], [4.87, 1.077, 0.985], null]],
  ['midsize_van', 'Ford', 'Transit Custom', 3, [[0.014, 0.748, -0.126], [0.955, 0.875, 0.989], [2.532, 0.814, 0.976], [4.811, 0.822, 0.901], null]],
  ['midsize_van', 'Mercedes-Benz', 'Vito', 2, [[0.031, 0.752, -0.121], [0.942, 0.852, 0.922], [2.549, 0.784, 0.964], [4.919, 0.853, 0.915], null]],
  ['compact_van', 'VW', 'Caddy', 1, [[0.046, 0.743, -0.144], [1.078, 0.747, 0.942], [3.126, 0.717, 0.927], [4.11, 0.785, 0.839], null]],
];
test('A7: older walk-arounds stay as they are: their damage is where it was', () => {
  for (const [cls, make, model, ver, was] of BEFORE) {
    const v = { id: 'v1', name: '', plate: 'M-FR 1', cls, make, model, roof: 'unknown', slideL: 'no', slideR: 'yes', rear: 'unknown', stationId: 's1', createdAt: 1, createdBy: 'o' }, at = `${make} ${model}, version ${ver}`;
    /** A walk-around with these frames, and a finished check with a spot marked in five of its photos. */
    const made = (n, overlay) => {
      const frames = buildFrames(makeSpec(cls, v, n)), five = ['front', 'left-0', 'left-1', 'rl', 'left-cover'].map((k) => frames.findIndex((f) => f.key === k));
      const spots = five.map((photo) => (photo < 0 ? null : { photo, photoLabel: frames[photo].label, box: [0.4, 0.5, 0.5, 0.6], panel: 'x', type: 'scratch', sizeCm: 5, conf: 0.9, mightBe: null, closeup: '', refPath: null, closeups: [], verdict: null, feedback: null, markPath: null }));
      const walk = { id: `w${n}`, vehicleId: 'v1', vehicleName: '', cls, stationId: 's1', source: 'camera', createdAt: 5, createdBy: 'd', totalMs: null, frames: frames.length, taken: frames.length, skipped: 0, retakes: 0, photos: frames.map((f) => ({ n: f.n, label: f.label, path: `p/${f.n}.jpg`, takenAt: 5 })), ...(overlay ? { overlay } : {}) };
      const yes = { damage: true, note: '', by: 'm', byName: 'M', at: 11, known: null }, real = spots.filter(Boolean);
      const check = { id: `k${n}`, vehicleId: 'v1', vehicleName: '', cls, walkId: walk.id, stationId: 's1', createdAt: 10, status: 'reviewed', tier: 'quick', model: 'm', photos: 9, spots: real, notVisible: [], missedNote: '', review: { decisions: Object.fromEntries(real.map((_, i) => [i, yes])), manual: [], by: 'm', byName: 'M', at: 11 } };
      const sp = makeSpec(cls, v), all = Object.fromEntries(buildDamages(v, [check], [walk]).map((d) => [d.key, onLook(sp, d.pos).p]));
      let i = -1;
      return spots.map((s) => (s ? all[`k${n}:${++i}`] : null));
    };
    // (The oldest walk-arounds don't say which frames they had.)
    made(ver, ver === 1 ? undefined : ver).forEach((p, i) => { if (!was[i]) assert.equal(p, null, at); else assert.ok(Math.hypot(...p.map((n, k) => n - was[i][k])) < 0.002, `${at}, photo ${i + 1}: ${p.map((n) => n.toFixed(3))}, before ${was[i]}`); });
    // One of a newer app than this one is read with the newest frames this one knows, not as one of the first.
    assert.deepEqual(made(VER, VER + 1), made(VER, VER), at);
  }
});

test('A8: the outlines come with the app, so they work without a connection, and make it about 0.2 MB bigger', () => {
  const dir = ROOT + 'src/lib/exact/', files = readdirSync(dir).filter((f) => /^export const FRAMES: Drawn = /m.test(readFileSync(dir + f, 'utf8')));
  assert.equal(files.length, Object.keys(VANS).length);
  const size = files.reduce((n, f) => n + readFileSync(dir + f).length, 0);
  assert.ok(size > 100_000 && size < 250_000, `${Math.round(size / 1000)} kB`);
  for (const f of ['drawn.ts', 'registry.ts', ...files]) assert.ok(!/fetch\(|https?:|import\(/.test(readFileSync(dir + f, 'utf8')), `${f} asks for something`);
});
