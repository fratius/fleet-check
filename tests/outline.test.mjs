// The walk-around outlines in perspective (src/lib/outline.ts, src/lib/shape.ts), where a photo's point lands on the
// van (src/lib/van3d.ts), and the photo check's maths (src/lib/quality.ts).
// Run: node --import ./tests/alias.mjs --test tests/outline.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CLASSES, FRAME_LABELS, REAR_LABEL, VER, buildFrames, frameThumbSVG, makeSpec, mapSVG, overlaySVG } from '../src/lib/frames.ts';
import { skinOf } from '../src/lib/exact/skin.ts';
import { frameCam, inside, mirrorBox, project, solid } from '../src/lib/outline.ts';
import { familyOf } from '../src/lib/shape.ts';
import { locateByPanel, locateInFrame } from '../src/lib/van3d.ts';
import { measure } from '../src/lib/quality.ts';
import { VEHICLES } from './vehicles.mjs';

const VANS = [
  ['large_van', 'Mercedes-Benz', 'Sprinter 316 CDI', 'sprinter'],
  ['large_van', 'Mercedes-Benz', 'eSprinter', 'sprinter'],
  ['large_van', 'Ford', 'Transit', 'transit'],
  ['large_van', 'Ford', 'E-Transit', 'transit'],
  ['midsize_van', 'Ford', 'Transit Custom', 'transit_custom'],
  ['compact_van', 'Ford', 'Transit Connect', 'connect'],
  ['large_van', 'Volkswagen', 'Crafter', 'crafter'],
  ['large_van', 'MAN', 'TGE', 'crafter'],
  ['large_van', 'Fiat', 'Ducato', 'ducato'],
  ['large_van', 'Citroën', 'Jumper', 'ducato'],
  ['large_van', 'Renault', 'Master', 'master'],
  ['large_van', 'Iveco', 'eDaily', 'daily'],
  ['midsize_van', 'Mercedes-Benz', 'eVito', 'vito'],
  ['midsize_van', 'Opel', 'Vivaro', 'expert'],
  ['compact_van', 'Volkswagen', 'Caddy Cargo', 'caddy'],
];

test('make and model pick the family, but only one with the class\'s body', () => {
  for (const [cls, make, model, id] of VANS) {
    const sp = makeSpec(cls, { make, model });
    assert.equal(sp.ver, VER);
    assert.equal(sp.fam?.id, id, `${make} ${model}`);
  }
  // The class wins: a Transit Custom read as a large van gets the large van's own shape.
  assert.equal(familyOf('Ford', 'Transit Custom', 'large'), null);
  assert.equal(makeSpec('large_van', { make: 'Ford', model: 'Transit Custom' }).fam, null);
  // The extra-long class takes the long version.
  assert.ok(makeSpec('large_van_long', { make: 'Mercedes-Benz', model: 'Sprinter' }).L > 6.9);
});

const MIRRORS = ['Left mirror, front', 'Left mirror, glass', 'Right mirror, glass', 'Right mirror, front'];
const isMirror = (f) => f.kind === 'mirror';

test('frame names stay as they were (they are stored with every photo and matched later); only the mirrors are new', () => {
  for (const c of CLASSES) {
    for (const slide of ['yes', 'no', 'unknown']) {
      for (const [make, model] of [['Ford', 'Transit'], ['Mercedes-Benz', 'Vito'], ['Audi', 'Q3 Sportback'], ['', '']]) {
        const attrs = { slideL: slide, slideR: slide };
        const old = makeSpec(c.id, { ...attrs, make, model }, 4), sp = makeSpec(c.id, { ...attrs, make, model });
        const before = buildFrames(old), now = buildFrames(sp), rest = now.filter((f) => !isMirror(f)), at = `${c.id} ${make} ${model}`;
        assert.deepEqual(now.filter(isMirror).map((f) => f.label), MIRRORS, at);
        // Large vans of 6.1 to 6.5 m have one more photo per side, with a name longer vans already had.
        const extra = rest.length - before.length;
        assert.ok(extra === 0 || (extra === 2 && sp.body === 'large'), `${at}: ${before.length} and ${rest.length} photos`);
        const more = extra ? rest.filter((f) => / cargo side, rear half$/.test(f.label)).map((f) => f.label) : [];
        assert.deepEqual(rest.map((f) => f.label).filter((l) => !more.includes(l)), before.map((f) => f.label), at);
        assert.ok(now.every((f) => FRAME_LABELS.includes(f.label) || f.label === REAR_LABEL[sp.rear]), `${at}: a name that isn't translated`);
        assert.equal(new Set(now.map((f) => f.key)).size, now.length, `${at}: two frames in one place`);
        // The same name shows the same part of the side, so photos taken before can be compared.
        for (const f of rest.filter((x) => x.kind === 'side' && !more.includes(x.label))) {
          const o = before.find((x) => x.label === f.label), len = f.seg[2] - f.seg[1];
          const shared = Math.min(f.seg[2], o.seg[2]) - Math.max(f.seg[1], o.seg[1]);
          assert.ok(shared > 0.6 * len, `${at} ${f.label}: ${f.seg} now, ${o.seg} before`);
        }
      }
    }
  }
});

test('how many photos: 16 for the Vito and mid-size vans, 14 for cars and compact vans, 16 or 18 for large vans', () => {
  const n = (cls, make = '', model = '') => buildFrames(makeSpec(cls, { make, model })).length;
  assert.equal(n('midsize_van', 'Mercedes-Benz', 'Vito'), 16);
  assert.equal(n('midsize_van', 'Ford', 'Transit Custom'), 16);
  assert.equal(n('suv', 'Audi', 'Q3 Sportback'), 14);
  assert.equal(n('car'), 14);
  assert.equal(n('compact_van', 'Renault', 'Kangoo'), 14);
  assert.equal(n('large_van', 'Mercedes-Benz', 'Sprinter'), 16);
  assert.equal(n('large_van', 'Ford', 'Transit'), 16);
  assert.equal(n('large_van_long', 'Mercedes-Benz', 'Sprinter'), 18);
  // Walking order: both mirror photos of a side right after its cab (before it on the way back).
  assert.deepEqual(buildFrames(makeSpec('large_van', { make: 'Mercedes-Benz', model: 'Sprinter' })).map((f) => f.key),
    ['front', 'fl', 'left-0', 'left-cover', 'left-glass', 'left-1', 'left-2', 'rl', 'rear', 'rr', 'right-2', 'right-1', 'right-glass', 'right-cover', 'right-0', 'fr']);
});

test('a large van is photographed from closer than before, and its side photos leave nothing out', () => {
  for (const [cls, make, model] of [['large_van', 'Mercedes-Benz', 'Sprinter'], ['large_van', 'Ford', 'Transit'], ['large_van', 'Fiat', 'Ducato'], ['large_van_long', 'Volkswagen', 'Crafter'], ['large_van_long', '', '']]) {
    const far = (ver) => Math.max(...buildFrames(makeSpec(cls, { make, model }, ver)).map((f) => frameCam(makeSpec(cls, { make, model }, ver), f).dist));
    for (const ver of [5, VER]) {
      assert.ok(far(ver) < far(4) - 0.3 && far(ver) <= 2.7, `${model} ${cls}: ${far(ver)} m in version ${ver}, ${far(4)} m before`);
      const sp = makeSpec(cls, { make, model }, ver), side = buildFrames(sp).filter((f) => f.kind === 'side' && f.side === 'left').map((f) => f.seg.slice(1));
      assert.equal(side[0][0], 0);
      assert.ok(Math.abs(side.at(-1)[1] - 1) < 1e-6);
      side.slice(1).forEach(([from], i) => assert.ok(from <= side[i][1] + 1e-6, `${model}: a gap between two side photos`));
      // The rear wheel is whole in one of them.
      const w = (sp.exact?.axles || sp.b.wheels)[1], { L } = sp.exact || sp;
      assert.ok(side.some(([p, q]) => p * L <= w - 0.36 && q * L >= w + 0.36), `${model}: the rear wheel is cut in every photo`);
    }
  }
});

test('older photos keep the first outlines', () => {
  const sp = makeSpec('large_van', { make: 'Ford', model: 'Transit' }, 1);
  assert.equal(sp.ver, 1);
  assert.equal(sp.fam, null);
  assert.ok(!overlaySVG(sp, buildFrames(sp)[0], 3 / 4, 300).includes('viewBox="0 0 300 400"'));
});

test('corners are taken with the phone sideways, and so is any part wider than tall; older outlines stay upright', () => {
  const orient = (sp) => Object.fromEntries(buildFrames(sp).map((f) => [f.label, f.orient]));
  const mid = orient(makeSpec('midsize_van', {}));
  for (const [label, o] of Object.entries(mid)) assert.equal(o, /( corner$)|(mirror)/.test(label) ? 'landscape' : 'portrait', label);
  // A mirror that is taller than wide on the real van (a Transit Custom's): upright, and its cab, longer than high, sideways.
  const custom = orient(makeSpec('midsize_van', { make: 'Ford', model: 'Transit Custom' }));
  for (const [label, o] of Object.entries(custom)) assert.equal(o, /( corner$)|(cab door)/.test(label) ? 'landscape' : 'portrait', label);
  // The Vito: its cab and its mirrors. A large van: its tall mirrors and its rear corners upright.
  const vito = orient(makeSpec('midsize_van', { make: 'Mercedes-Benz', model: 'Vito' }));
  for (const [label, o] of Object.entries(vito)) assert.equal(o, /( corner$)|(mirror)|(cab door)/.test(label) ? 'landscape' : 'portrait', label);
  const large = orient(makeSpec('large_van', { make: 'Mercedes-Benz', model: 'Sprinter' }));
  for (const [label, o] of Object.entries(large)) assert.equal(o, /^Front .* corner$/.test(label) ? 'landscape' : 'portrait', label);
  const car = orient(makeSpec('car', {}));
  assert.ok(Object.entries(car).every(([, o]) => o === 'landscape'), JSON.stringify(car));
  for (const ver of [1, 2, 3]) assert.ok(buildFrames(makeSpec('midsize_van', { make: 'Mercedes-Benz', model: 'Vito' }, ver)).every((f) => f.orient === 'portrait'));
  const four = orient(makeSpec('midsize_van', { make: 'Mercedes-Benz', model: 'Vito' }, 4));
  for (const [label, o] of Object.entries(four)) assert.equal(o, / corner$/.test(label) ? 'landscape' : 'portrait', label);
  // Sideways: turned into the upright preview by default, flat where the screen turned too.
  const sp = makeSpec('midsize_van', { make: 'Mercedes-Benz', model: 'Vito' }), corner = buildFrames(sp).find((f) => f.kind === 'corner');
  assert.ok(overlaySVG(sp, corner, 3 / 4, 300).includes('viewBox="0 0 300 400"') && overlaySVG(sp, corner, 3 / 4, 300).includes('rotate(90)'));
  assert.ok(overlaySVG(sp, corner, 3 / 4, 400, false).includes('viewBox="0 0 400 300"'));
});

test('a walk-around taken with the frames before keeps them: same photos, same places', () => {
  const sp = makeSpec('midsize_van', { make: 'Mercedes-Benz', model: 'Vito' }, 4), f = buildFrames(sp);
  assert.equal(f.length, 12);
  assert.ok(!sp.exact && !f.some(isMirror));
  assert.deepEqual(f.map((x) => x.dist), f.map((x) => Math.round(x.dist * 2) / 2)); // to half a metre, as it was said then
});

test('every frame draws an outline, with a sensible distance to stand at', () => {
  for (const [cls, make, model] of [...CLASSES.map((c) => [c.id, '', '']), ...VANS, ['suv', 'Audi', 'Q3 Sportback'], ['large_van_long', 'Ford', 'Transit']]) {
    const sp = makeSpec(cls, { slideR: 'yes', make, model }), c = { id: `${cls} ${model}` };
    for (const f of buildFrames(sp)) {
      const svg = overlaySVG(sp, f, 3 / 4, 300);
      assert.ok(/<path d="M[^"]+Z"/.test(svg), `${c.id} ${f.label}: no line round the van`);
      assert.ok((svg.match(/<path /g) || []).length <= 30, `${c.id} ${f.label}: too many lines`);
      assert.ok(!svg.includes('NaN') && !frameThumbSVG(sp, f, 40, '#888').includes('NaN'), `${c.id} ${f.label}`);
      // A mirror from about half a metre, everything else from where the part is whole in the picture.
      assert.ok(isMirror(f) ? f.dist >= 0.4 && f.dist <= 1 : f.dist >= 1 && f.dist <= 4, `${c.id} ${f.label}: ${f.dist} m`);
    }
    const map = mapSVG(sp, buildFrames(sp), { ink: '#000', ink2: '#555', paper: '#fff', page: '#eee' });
    assert.equal((map.match(/<circle /g) || []).length >= buildFrames(sp).length, true, `${c.id}: a frame is missing on the map`);
  }
});

test('a point on the van seen in a photo is placed back where it is (within 3 cm)', () => {
  // The outlines of a class or a family (since 28 Dec 2026 for vehicles without a 3D model of their own; with one: A7 in
  // tests/frames.test.mjs), and the ones before them (photos of 16 to 23 November 2026 were lined up with those).
  for (const [cls, make, model, ver] of [VANS[0], VANS[4], VANS[8], ['car', '', ''], ['box_truck', '', ''], ['large_van_long', 'Ford', 'Transit'], ['large_van', 'Mercedes-Benz', 'Sprinter', 4], ['midsize_van', 'Mercedes-Benz', 'Vito', 2], ['midsize_van', 'Mercedes-Benz', 'Vito', 3], ['midsize_van', 'Mercedes-Benz', 'Vito', 4]]) {
    const sp = makeSpec(cls, { make, model, slideR: 'yes' }, typeof ver === 'number' ? ver : 5);
    const S = solid(sp);
    let n = 0;
    for (const f of buildFrames(sp).filter((x) => !isMirror(x))) {
      const c = frameCam(sp, f);
      const pts = [];
      for (let x = 0.2; x < sp.L - 0.2; x += 0.35) for (let y = sp.b.sill + 0.1; y < sp.H - 0.2; y += 0.3) {
        if (inside(S, [x, y, 0], 0.03)) for (const s of [1, -1]) pts.push({ p: [x, y, s * S.hw(y, x)], n: [0, 0, s] });
      }
      for (let y = sp.b.sill + 0.1; y < sp.H - 0.2; y += 0.25) for (let z = -0.3; z <= 0.3; z += 0.3) { // the flat middle of the ends (the corners are round)
        // Only the real ends (a box van's cab wall under the box is behind the rear wheel, not its rear).
        if (S.front(y) < 1.2) pts.push({ p: [S.front(y), y, z], n: [-1, 0, 0] });
        if (S.rear(y) > sp.L - 0.3) pts.push({ p: [S.rear(y), y, z], n: [1, 0, 0] });
      }
      for (const { p, n: nn } of pts) {
        const [u, v, z] = project(c, p);
        if (u < 0.05 || u > 0.95 || v < 0.05 || v > 0.95 || z < 0.5) continue;
        const d = [p[0] - c.eye[0], p[1] - c.eye[1], p[2] - c.eye[2]], len = Math.hypot(...d);
        if (-(nn[0] * d[0] + nn[1] * d[1] + nn[2] * d[2]) / len < 0.3) continue; // seen nearly edge-on
        let hidden = false;
        for (let t = 0.02; t < 0.98 && !hidden; t += 0.01) hidden = inside(S, [c.eye[0] + d[0] * t, c.eye[1] + d[1] * t, c.eye[2] + d[2] * t]);
        if (hidden) continue;
        const q = locateInFrame(sp, f, u, v).p;
        assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 0.03, `${cls} ${model} ${f.label}: ${p} came back as ${q}`);
        n++;
      }
    }
    assert.ok(n > 150, `${cls}: only ${n} points tested`);
  }
});

test('the Vito and the Q3 Sportback: a point on the real surface is placed back where it is', () => {
  for (const [cls, make, model] of [['midsize_van', 'Mercedes-Benz', 'Vito'], ['midsize_van', 'Mercedes-Benz', 'eVito'], ['suv', 'Audi', 'Q3 Sportback']]) {
    const sp = makeSpec(cls, { make, model }), e = sp.exact;
    assert.ok(e, `${model} is a measured vehicle`);
    const K = skinOf(e), off = [];
    for (const f of buildFrames(sp).filter((x) => !isMirror(x))) {
      const c = frameCam(sp, f), pts = [];
      for (let x = 0.3; x < e.L - 0.3; x += 0.3) for (let y = 0.4; y < e.H - 0.15; y += 0.2) { const z = K.side(x, y); if (z != null) for (const s of [1, -1]) pts.push([x, y, s * z]); }
      for (let y = 0.4; y < e.H - 0.3; y += 0.2) for (let z = -0.6; z <= 0.61; z += 0.3) for (const x of [K.front(y, z), K.rear(y, z)]) if (x != null) pts.push([x, y, z]);
      for (const p of pts) {
        const [u, v, z] = project(c, p), nn = K.normal(p);
        if (u < 0.05 || u > 0.95 || v < 0.05 || v > 0.95 || z < 0.5) continue;
        const d = [p[0] - c.eye[0], p[1] - c.eye[1], p[2] - c.eye[2]], len = Math.hypot(...d);
        if (-(nn[0] * d[0] + nn[1] * d[1] + nn[2] * d[2]) / len < 0.45) continue; // seen nearly edge-on
        let hidden = false;
        for (let t = 0.02; t < 0.985 && !hidden; t += 0.004) hidden = K.inside([c.eye[0] + d[0] * t, c.eye[1] + d[1] * t, c.eye[2] + d[2] * t]);
        if (hidden) continue;
        const q = locateInFrame(sp, f, u, v).p;
        off.push({ d: Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), at: `${model} ${f.label}: ${p.map((x) => x.toFixed(2))} came back as ${q.map((x) => x.toFixed(2))}` });
      }
    }
    // Nearly all within 3 cm; at the lip of a recess (the grille, a bumper's edge) a hair's breadth lands behind it.
    off.sort((a, b) => a.d - b.d);
    assert.ok(off.length > 250, `${model}: only ${off.length} points tested`);
    assert.ok(off[Math.floor(off.length * 0.95)].d < 0.03 && off.at(-1).d < 0.25, `${model}: ${off.slice(-8).map((x) => `${x.d.toFixed(3)} m ${x.at}`).join('\n')}`);
    // A wheel is where the wheel is, not in the arch behind it.
    const cab = buildFrames(sp).find((f) => f.key === 'left-0'), cam = frameCam(sp, cab), hub = [sp.b.wheels[0], sp.b.r, e.W / 2 - 0.1], [u, v] = project(cam, hub);
    const w = locateInFrame(sp, cab, u, v).p;
    assert.ok(Math.hypot(w[0] - hub[0], w[1] - hub[1]) < 0.12 && Math.abs(w[2]) > e.W / 2 - 0.2, `${model}: the front wheel came back as ${w}`);
  }
});

/** The points of an exact frame's outline (an SVG path of cubic curves), about one unit apart. */
function trace(d) {
  const n = d.match(/[MCZ]|-?\d+(?:\.\d+)?/g), P = [];
  let i = 0, c = null;
  const next = () => [+n[i++], +n[i++]];
  while (i < n.length) {
    const k = n[i++];
    if (k === 'M') P.push((c = next()));
    else if (k === 'C') do {
      const a = next(), b = next(), e = next();
      for (let t = 1; t <= 200; t++) { const u = t / 200, v = 1 - u; P.push([0, 1].map((j) => v ** 3 * c[j] + 3 * v * v * u * a[j] + 3 * v * u * u * b[j] + u ** 3 * e[j])); }
      c = e;
    } while (i < n.length && !/[A-Z]/.test(n[i]));
  }
  const end = P.at(-1);
  return [...P.filter((() => { let last = null; return (p) => { if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 1) return false; last = p; return true; }; })()), end];
}

test('outlines drawn from a 3D model: no kink where the outline is cut at a door gap, no hook and no thorn anywhere (blind test, 23 Dec 2026)', () => {
  /** How far the upright edge on one side strays from one gentle curve (300 units are the picture's short side). */
  const kink = (d, right) => {
    const P = trace(d), X = P.map((p) => p[0]), Y = P.map((p) => p[1]), x0 = Math.min(...X), w = Math.max(...X) - x0, y0 = Math.min(...Y), h = Math.max(...Y) - y0;
    const E = P.filter(([x, y]) => y > y0 + 0.12 * h && y < y0 + 0.9 * h && (right ? x > x0 + 0.87 * w : x < x0 + 0.13 * w)).map(([x, y]) => [((y - y0) / h) * 2 - 1, x]);
    const m = 4, A = Array.from({ length: m }, (_, r) => [...Array.from({ length: m }, (_, c) => E.reduce((s, [u]) => s + u ** (r + c), 0)), E.reduce((s, [u, x]) => s + x * u ** r, 0)]);
    for (let i = 0; i < m; i++) for (let r = 0; r < m; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c <= m; c++) A[r][c] -= f * A[i][c]; }
    assert.ok(E.length > 60, 'the edge was found');
    return Math.max(...E.map(([u, x]) => Math.abs(x - A.reduce((s, row, i) => s + (row[m] / row[i]) * u ** i, 0))));
  };
  for (const [id, [cls, make, name, more]] of Object.entries(VEHICLES)) {
    const e = makeSpec(cls, { make, model: name, slideR: 'yes', ...more }).exact, body = (key) => e.frames[key].lines.find((l) => l[0] === 'body')[1], model = `${make} ${name}`;
    // The edges cut at the gap behind the front door. (A pickup's bed and a box van's body end in corners of their own, and a
    // mid-size van's right side shows its sliding door.)
    const edges = cls === 'pickup' || cls === 'box_truck' ? [] : ['left-0 right', 'left-1 left', 'right-0 left', ...(id === 'vito' ? ['right-1 left'] : []), ...(cls === 'midsize_van' && id !== 'vito' ? [] : ['right-1 right'])];
    for (const x of edges) { const [key, side] = x.split(' '), k = kink(body(key), side === 'right'); assert.ok(k < 0.25, `${model} ${x} edge: ${k.toFixed(2)} units off a clean line`); }
    for (const key of Object.keys(e.frames)) {
      const P = trace(body(key)).slice(0, -1), n = P.length;
      P.forEach((b, i) => {
        const a = P[(i - 6 + n) % n], c = P[(i + 6) % n], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
        const turn = (Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) * 180) / Math.PI;
        assert.ok(turn < 91, `${model} ${key}: a thorn at ${b.map(Math.round)} (${turn.toFixed(0)}°)`);
      });
    }
    // Round 2 of the same day: the side window's edge beside a mirror ended in a small hook where it goes behind it.
    for (const key of ['left-cover', 'right-cover', 'left-glass', 'right-glass']) {
      for (const [kind, d] of e.frames[key].lines.filter((l) => l[0] === 'window')) {
        const P = trace(d), at = (Q, far) => { let s = 0, i = 1; for (; i < Q.length && s < far; i++) s += Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]); return Q[i - 1]; };
        for (const Q of [P, [...P].reverse()]) {
          const [p0, p5, p14, p30] = [0, 5, 14, 30].map((x) => at(Q, x)), u = [p14[0] - p30[0], p14[1] - p30[1]], v = [p0[0] - p5[0], p0[1] - p5[1]];
          const turn = (Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) * 180) / Math.PI;
          assert.ok(turn < 45, `${model} ${key}: the ${kind} line ends in a hook at ${Q[0].map(Math.round)} (${turn.toFixed(0)}°)`);
        }
      }
    }
    // Round 3: thin lines stopped in the middle of nowhere, just short of the line they belong to (a wheel behind its
    // arch, the doors' joints below the roof). Every open line ends on another one, or leaves the picture.
    for (const [key, f] of Object.entries(e.frames)) {
      const L = f.lines.map(([kind, d]) => [kind, /Z\s*$/i.test(d), trace(d)]), [w, h] = f.land ? [400, 300] : [300, 400];
      L.forEach(([kind, closed, P], i) => {
        if (closed) return;
        for (const [x, y] of [P[0], P[P.length - 1]]) {
          if (x < 4 || y < 4 || x > w - 4 || y > h - 4) continue;
          const gap = Math.min(...L.flatMap(([, , Q], j) => (j === i ? [] : Q.slice(1).map((b, k) => {
            const a = Q[k], v = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((x - a[0]) * v[0] + (y - a[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1)));
            return Math.hypot(x - a[0] - t * v[0], y - a[1] - t * v[1]);
          }))));
          assert.ok(gap < 1.3, `${model} ${key}: the ${kind} line ends ${gap.toFixed(1)} units short of the next line, at ${Math.round(x)},${Math.round(y)}`);
        }
      });
    }
  }
});

test('a point in a mirror\'s close-up is placed on that mirror: its cover faces forward, its glass back', () => {
  for (const [cls, make, model] of [['midsize_van', 'Mercedes-Benz', 'Vito'], ['suv', 'Audi', 'Q3 Sportback'], ['large_van', 'Mercedes-Benz', 'Sprinter'], ['midsize_van', 'Ford', 'Transit Custom'], ['car', '', ''], ['box_truck', '', '']]) {
    const sp = makeSpec(cls, { make, model }), m = mirrorBox(sp);
    for (const f of buildFrames(sp).filter(isMirror)) {
      const q = locateInFrame(sp, f, 0.5, 0.5), s = f.side === 'left' ? 1 : -1;
      assert.equal(q.mirror, f.side, `${cls} ${f.label}`);
      assert.equal(q.n[0], f.part === 'cover' ? -1 : 1);
      assert.ok(q.p[0] >= m.x0 - 0.01 && q.p[0] <= m.x1 + 0.01 && q.p[1] >= m.y0 && q.p[1] <= m.y1 && s * q.p[2] >= m.z0 && s * q.p[2] <= m.z1, `${cls} ${f.label}: ${q.p}`);
      // Beside the mirror it's on the van.
      const off = locateInFrame(sp, f, f.side === 'left' ? 0.97 : 0.03, 0.9);
      assert.ok(!off.mirror && Number.isFinite(off.p[0] + off.p[1] + off.p[2]), `${cls} ${f.label}: ${JSON.stringify(off)}`);
    }
    // Damage a manager wrote down by its name, without a photo.
    assert.equal(locateByPanel(sp, 'Left mirror').mirror, 'left');
    assert.equal(locateByPanel(sp, 'Right mirror glass').n[0], 1);
    assert.equal(locateByPanel(sp, 'Left front door').mirror, undefined);
  }
});

/** A made-up RGBA photo: f(x, y) gives the grey level. */
const img = (w, h, f) => {
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const g = f(x, y), i = (y * w + x) * 4; px[i] = px[i + 1] = px[i + 2] = g; px[i + 3] = 255; }
  return px;
};

test('the photo check: dark, bright, glare and blurred photos are named, a good one is not', () => {
  const W = 200, H = 260;
  // Sharp edges both ways (panel seams and a wheel), on a mid-grey van.
  const sharp = (x, y) => ((Math.floor(x / 20) + Math.floor(y / 20)) % 2 ? 170 : 110);
  assert.deepEqual(measure(img(W, H, sharp), W, H).issues, []);
  // The same scene with no edges left.
  assert.deepEqual(measure(img(W, H, () => 140), W, H).issues, ['blur']);
  // Smeared sideways (a shaken phone): the edges across are gone, the ones along the shake are left.
  const shaken = (x, y) => 140 + 30 * Math.sin(x / 9) * (Math.floor(y / 20) % 2 ? 1 : -1);
  assert.ok(measure(img(W, H, shaken), W, H).issues.includes('blur'));
  assert.deepEqual(measure(img(W, H, (x, y) => sharp(x, y) * 0.25), W, H).issues, ['dark']);
  assert.ok(measure(img(W, H, (x, y) => Math.min(255, sharp(x, y) + 110)), W, H).issues.includes('bright'));
  const glare = measure(img(W, H, (x, y) => (x > 40 && x < 160 && y > 60 && y < 200 ? 255 : sharp(x, y))), W, H);
  assert.ok(glare.issues.includes('glare'), JSON.stringify(glare));
});
