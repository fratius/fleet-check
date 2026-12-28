/**
 * The walk-around outlines in perspective (Spec.ver 2 and 3): the van seen through a phone camera standing where
 * the driver stands for each frame.
 *
 * What is drawn (since ver 3, after the first photos from a real yard): one line round the van as the camera sees
 * it (its silhouette, wheels included), and only the landmarks a driver lines up by: the windows, the lights and
 * the wheels. No door seams, bumpers, plates, trims or ground lines: they never matched a real van closely enough
 * and hid the van behind lines. The body has rounded corners seen from above (a real van is no box), which is
 * what makes the corner views match.
 *
 * World coordinates are metres: x along the length (0 = front bumper), y up, z across (+ = the van's left side).
 * The picture is the portrait 3:4 camera box: u across (0..1), v down (0..1).
 *
 * The shapes and cameras of each earlier version stay as they were (2: sharp corners; 3: every frame upright; 4: no
 * mirrors, large vans' sides cut by share of the length): photos taken with them are placed on the van by them.
 *
 * A vehicle with its own 3D model (Spec.exact, lib/exact) has every frame's camera and lines drawn from that.
 *
 * Only types come from frames.ts (it imports this file).
 */
import type { MirrorBox } from './exact/types';
import type { Frame, Spec } from './frames';

export type V3 = [number, number, number];
type P2 = [number, number];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Phone main camera (about 26 mm equivalent, 4:3): field of view along its short and its long side. */
const SHORT = 0.5 / Math.tan(((53.1 * Math.PI) / 180) / 2), LONG = 0.5 / Math.tan(((67.3 * Math.PI) / 180) / 2);
/** Where the phone is held. */
const EYE_Y = 1.45;
/** Share of the camera box the framed part of the van fills. */
export const FILL = 0.82;
type Place = Pick<Frame, 'kind' | 'side' | 'seg' | 'corner' | 'part' | 'key'>;
/**
 * Since ver 5 a large van fills more of the picture, so the driver stands closer and damage shows bigger (up to 2.5 m
 * instead of 3.1 m), and a mirror's close-up shows the mirror with some of the door around it.
 */
function fillOf(sp: Spec, f: Place): number {
  if (sp.ver < 5) return FILL;
  if (f.kind === 'mirror') return tallMirror(sp) ? 0.52 : f.part === 'cover' ? 0.46 : 0.5;
  if (sp.body !== 'large') return FILL;
  return f.kind === 'side' ? 0.92 : f.kind === 'corner' && !f.corner!.startsWith('f') ? 0.9 : 0.88;
}

/* ---------- the body as a solid ---------- */

interface Solid {
  H: number; rows: number[][]; step: number;
  /** Half the width at height y; with x, also narrowed by the rounded corners near the front and rear. */
  hw: (y: number, x?: number) => number;
  front: (y: number) => number; rear: (y: number) => number;
  /** Corner radius seen from above, front and rear (0 for ver 2), and where the body starts and ends. */
  rf: number; rr: number; x0: number; x1: number;
}
/** How round the corners are seen from above, per body: front, rear (metres). */
const ROUND: Record<string, [number, number]> = {
  car: [0.45, 0.3], suv: [0.42, 0.25], pickup: [0.36, 0.1], compact: [0.34, 0.14], mid: [0.4, 0.16], large: [0.42, 0.12], step: [0.15, 0.06], box: [0.3, 0.04],
};
const solids = new WeakMap<Spec, Solid>();
/** The van's body: the side profile pushed across its width (narrower above the windows, rounded at the corners). */
export function solid(sp: Spec): Solid {
  let s = solids.get(sp);
  if (s) return s;
  const pts = sp.b.pts, n = pts.length, f = sp.b.face;
  const H = Math.max(...pts.map((p) => p[1])), step = 0.01;
  const rows: number[][] = [];
  for (let k = 0; k * step <= H + step; k++) {
    const y = k * step + step / 2, xs: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue;
      xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    rows.push(xs.sort((p, q) => p - q));
  }
  const W2 = sp.W / 2, x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0]));
  const [rf, rr] = sp.ver >= 3 ? ROUND[sp.body] || [0.3, 0.1] : [0, 0];
  const row = (y: number) => rows[clamp(Math.floor(y / step), 0, rows.length - 1)];
  const base = (y: number) => (y <= f.belt ? W2 : W2 * (1 - (1 - f.top) * clamp((y - f.belt) / Math.max(0.1, sp.H - f.belt), 0, 1)));
  // How much a quarter circle of radius R takes off the width, t metres into the corner.
  const cut = (R: number, t: number) => (t <= 0 || R <= 0 ? 0 : R - Math.sqrt(Math.max(0, R * R - Math.min(t, R) ** 2)));
  const hw = (y: number, x?: number) => {
    const w = base(y);
    if (x == null || (!rf && !rr)) return w;
    return Math.max(w * 0.4, w - cut(rf, rf - (x - x0)) - cut(rr, rr - (x1 - x)));
  };
  const front = (y: number) => row(y)[0] ?? 0, rear = (y: number) => { const r = row(y); return r[r.length - 1] ?? sp.L; };
  s = { H, rows, step, hw, front, rear, rf, rr, x0, x1 };
  solids.set(sp, s);
  return s;
}
/** Inside the body, a little in from its surface (so lines on the surface don't hide themselves). */
export function inside(s: Solid, p: V3, e = 0.012): boolean {
  const [x, y, z] = p;
  if (y <= e || y >= s.H - e) return false;
  if (Math.abs(z) >= s.hw(y, x) - e) return false;
  const xs = s.rows[Math.floor(y / s.step)];
  if (!xs) return false;
  for (let i = 0; i + 1 < xs.length; i += 2) if (x > xs[i] + e && x < xs[i + 1] - e) return true;
  return false;
}
/** Where the front or rear surface is at height y, z across (it curves back round the corners). */
function endX(S: Solid, front: boolean, y: number, z: number): number {
  const R = front ? S.rf : S.rr, a = Math.abs(z) - (S.hw(y) - R);
  const d = R <= 0 || a <= 0 ? 0 : R - Math.sqrt(Math.max(0, R * R - Math.min(a, R) ** 2));
  return front ? Math.max(S.front(y), S.x0 + d) : Math.min(S.rear(y), S.x1 - d);
}

/* ---------- the landmarks: windows, lights, wheels ---------- */

/** One landmark line. `see`: from where it shows (a side's lines from that side, the front's from ahead of the van). */
interface Ln { pts: V3[]; see: 'left' | 'right' | 'front' | 'rear' }

/** Splits a polyline so no piece is longer than `d` (perspective bends what is straight in the drawing's plane). */
function dense<T extends number[]>(pts: T[], closed: boolean, d = 0.05): T[] {
  const src = closed ? [...pts, pts[0]] : pts, out: T[] = [src[0]];
  for (let i = 1; i < src.length; i++) {
    const a = src[i - 1], b = src[i], k = Math.max(1, Math.ceil(Math.hypot(...b.map((v, j) => v - a[j])) / d));
    for (let j = 1; j <= k; j++) out.push(a.map((v, q) => v + ((b[q] - v) * j) / k) as T);
  }
  return out;
}
const lines3 = new WeakMap<Spec, Ln[]>();
function landmarks(sp: Spec): Ln[] {
  const cached = lines3.get(sp);
  if (cached) return cached;
  const b = sp.b, x = b.x, S = solid(sp), out: Ln[] = [];
  const onSide = (s: number, p: P2[]) =>
    out.push({ pts: dense(p, true).map(([px, py]) => [px, py, s * (S.hw(py, px) + 0.006)] as V3), see: s > 0 ? 'left' : 'right' });
  // Points are (z across, y up) on the front or rear surface.
  const onEnd = (front: boolean, p: P2[]) =>
    out.push({ pts: dense(p, true, 0.03).map(([pz, py]) => [endX(S, front, py, pz) + (front ? -0.006 : 0.006), py, pz] as V3), see: front ? 'front' : 'rear' });
  const flip = (p: P2[]): P2[] => p.map(([z, y]) => [-z, y]);
  for (const s of [1, -1]) {
    onSide(s, b.glass);
    if (x?.lampSide && !S.rf) onSide(s, x.lampSide);
    b.wheels.forEach((wx) => out.push({
      pts: Array.from({ length: 33 }, (_, i) => [wx + b.r * Math.cos((i / 32) * Math.PI * 2), b.r + b.r * Math.sin((i / 32) * Math.PI * 2), s * (sp.W / 2 - 0.03)] as V3),
      see: s > 0 ? 'left' : 'right',
    }));
  }
  if (x) {
    const F = x.front, hw = S.hw;
    onEnd(true, F.lamp); onEnd(true, flip(F.lamp));
    const ya = F.screen[0] + 0.05, yb = F.screen[1] - 0.05;
    onEnd(true, [[hw(ya) - 0.1, ya], [hw(yb) - 0.14, yb], [-(hw(yb) - 0.14), yb], [-(hw(ya) - 0.1), ya]]);
    const [t0, t1, tw] = x.rear.tail;
    for (const s of [1, -1]) onEnd(false, [[s * (hw(t0) - 0.03), t0], [s * (hw(t0) - 0.03 - tw), t0], [s * (hw(t1) - 0.03 - tw), t1], [s * (hw(t1) - 0.03), t1]]);
    if (b.face.rearKind === 'greenhouse') {
      const g0 = b.face.belt + 0.06, g1 = Math.min(sp.H - 0.08, b.face.glassTop);
      onEnd(false, [[hw(g0) - 0.16, g0], [hw(g1) - 0.18, g1], [-(hw(g1) - 0.18), g1], [-(hw(g0) - 0.16), g0]]);
    }
  }
  lines3.set(sp, out);
  return out;
}

/* ---------- the camera of each frame ---------- */

export interface FrameCam {
  eye: V3; fwd: V3; right: V3; up: V3;
  /** The phone is held sideways for this frame (a 4:3 picture), and the lens scale across and up for that. */
  land: boolean; fx: number; fy: number;
  /** Shift that centres the framed part in the box (a slight turn of the phone). */
  du: number; dv: number;
  /** About how far the driver stands from the nearest part of the van, in metres. */
  dist: number;
}
/** Where on the box a point is: u across, v down, and its depth. */
export function project(c: FrameCam, p: V3): [number, number, number] {
  const d = sub(p, c.eye), z = dot(d, c.fwd);
  return [0.5 + (c.fx * dot(d, c.right)) / z + c.du, 0.5 - (c.fy * dot(d, c.up)) / z + c.dv, z];
}
/** The ray from the camera through a point of the box. */
export function ray(c: FrameCam, u: number, v: number): V3 {
  const X = (u - c.du - 0.5) / c.fx, Y = (0.5 - (v - c.dv)) / c.fy;
  return norm(add(c.fwd, add(mul(c.right, X), mul(c.up, Y))));
}

/** The left mirror as a box (the right one is its mirror image), on the vehicle's shape (Spec.b): the measured one, or where its drawing has it. */
export function mirrorBox(sp: Spec): MirrorBox | null {
  if (sp.exact && !sp.exact.from) return sp.exact.mirror;
  const m = sp.b.x?.mirror;
  if (!m) return null;
  const z = solid(sp).hw(m.y0);
  return { x0: m.x0, x1: m.x1, y0: m.y0, y1: m.y1, z0: z - 0.02, z1: z + m.out };
}
/** A large van's mirrors are taller than wide: photographed upright; a car's or small van's sideways. */
const tallMirror = (sp: Spec) => { const m = mirrorBox(sp); return !!m && m.y1 - m.y0 > (m.z1 - m.z0) * 1.2; };

/** The parts of the van a frame must show (what the outline is fitted to). */
function framed(sp: Spec, f: Place): V3[] {
  const S = solid(sp), pts = sp.b.pts, L = sp.L, hw = S.hw, close = sp.ver >= 5 && sp.body === 'large';
  const out: V3[] = [];
  if (f.kind === 'mirror') {
    const m = mirrorBox(sp)!, s = f.side === 'left' ? 1 : -1;
    for (const x of [m.x0, m.x1]) for (const y of [m.y0, m.y1]) for (const z of [m.z0, m.z1]) out.push([x, y, s * z]);
    return out;
  }
  const at = (x: number, y: number, s: number): V3 => [x, y, s * hw(y)];
  // The front or rear surface at a height. (Below the rear overhang the profile ends at the wheel: not part of the rear.)
  const face = (front: boolean, y: number) => (front ? S.front(y) : close ? Math.max(S.rear(y), L - 0.6) : S.rear(y));
  const topAt = (x: number) => { let t = 0; for (let y = S.H; y > 0; y -= 0.02) if (inside(S, [x, y, 0], 0)) { t = y; break; } return t; };
  const strip = (x0: number, x1: number, s: number) => {
    pts.filter((p) => p[0] >= x0 && p[0] <= x1).forEach((p) => out.push(at(p[0], p[1], s)));
    for (const xx of [x0, x1]) { out.push(at(xx, 0.02, s), at(xx, topAt(xx), s)); }
  };
  const end = (front: boolean) => {
    for (let y = 0.05; y < S.H; y += 0.05) for (const s of [1, -1]) out.push([face(front, y), y, s * hw(y)]);
    const m = sp.b.x?.mirror;
    // (Large vans' mirrors have their own photos since ver 5, so the front is taken without waiting for them to fit.)
    if (front && m && !close) for (const s of [1, -1]) out.push([m.x0, m.y1, s * (hw(m.y0) + m.out)]);
    for (const s of [1, -1]) out.push([front ? 0.4 : L - 0.4, 0, s * sp.W / 2]);
  };
  if (f.kind === 'front' || f.kind === 'rear') end(f.kind === 'front');
  else if (f.kind === 'side') {
    const s = f.side === 'left' ? 1 : -1, a = f.seg![1] * L, b = f.seg![2] * L;
    strip(a, b, s);
  } else {
    const front = f.corner === 'fl' || f.corner === 'fr', s = f.corner === 'fl' || f.corner === 'rl' ? 1 : -1;
    for (let y = 0.05; y < S.H; y += 0.05) out.push([face(front, y), y, s * hw(y)], [face(front, y), y, -s * hw(y) * 0.6]);
    // Large vans since ver 5: the front corner with the cab, the rear corner with the last metre of the side (upright).
    const side = close ? (front ? sp.b.x?.seams[0]?.[4]?.[0] ?? 2.05 : 0.95) : sp.ver >= 3 ? 2.8 : 2.4;
    strip(front ? 0 : L - side, front ? side : L, s);
  }
  return out;
}
/** The direction the camera looks from (outward from the van) for a frame. */
function viewDir(f: Place): V3 {
  // A mirror: its cover from ahead and outside, its glass from behind, where it doesn't show the driver himself.
  if (f.kind === 'mirror') { const s = f.side === 'left' ? 1 : -1; return f.part === 'cover' ? norm([-0.8, 0, 0.6 * s]) : norm([0.93, 0, 0.37 * s]); }
  if (f.kind === 'front') return [-1, 0, 0];
  if (f.kind === 'rear') return [1, 0, 0];
  if (f.kind === 'side') return [0, 0, f.side === 'left' ? 1 : -1];
  const c = f.corner;
  return norm([c === 'fl' || c === 'fr' ? -1 : 1, 0, c === 'fl' || c === 'rl' ? 1 : -1]);
}
/**
 * Frames taken with the phone held sideways (since ver 4): the corners, and any other part of the van that is
 * wider than it is tall (a car's side or front). Tall parts (a van's front, rear and side sections) stay upright:
 * sideways they would fill less of the picture.
 */
export function frameLand(sp: Spec, f: Place): boolean {
  if (sp.ver < 4) return false;
  const e = sp.exact && f.key ? sp.exact.frames[f.key] : null;
  if (e) return e.land;
  if (f.kind === 'mirror') return !tallMirror(sp);
  if (f.kind === 'corner') return !(sp.ver >= 5 && sp.body === 'large' && !f.corner!.startsWith('f'));
  const H = solid(sp).H;
  return f.kind === 'side' ? (f.seg![2] - f.seg![1]) * sp.L > H * 1.1 : sp.W > H * 1.1;
}
/** A camera `d` metres from `target` in direction `dir`, held at height `y` and turned towards `aim`. */
function camAt(target: V3, dir: V3, d: number, land: boolean, y = EYE_Y, aim = target): FrameCam {
  const eye: V3 = [target[0] + dir[0] * d, y, target[2] + dir[2] * d];
  const fwd = norm(sub(aim, eye)), right = norm(cross(fwd, [0, 1, 0])), up = cross(right, fwd);
  return { eye, fwd, right, up, land, fx: land ? LONG : SHORT, fy: land ? SHORT : LONG, du: 0, dv: 0, dist: d };
}
const cams = new WeakMap<Spec, Map<string, FrameCam>>();
/** The camera that sees the frame's part of the van filling its share of the box, centred; or the one its exact frame was drawn with. */
export function frameCam(sp: Spec, f: Place): FrameCam {
  const key = `${f.kind}:${f.side}:${f.seg?.[1]}:${f.seg?.[2]}:${f.corner}:${f.part}`;
  let m = cams.get(sp);
  if (!m) { m = new Map(); cams.set(sp, m); }
  const hit = m.get(key);
  if (hit) return hit;
  const e = sp.exact && f.key ? sp.exact.frames[f.key] : null;
  if (e) {
    const fwd = norm(e.fwd as V3), right = norm(cross(fwd, [0, 1, 0]));
    const x: FrameCam = { eye: e.eye as V3, fwd, right, up: cross(right, fwd), land: e.land, fx: e.land ? LONG : SHORT, fy: e.land ? SHORT : LONG, du: e.du, dv: e.dv, dist: e.dist };
    m.set(key, x);
    return x;
  }
  const P = framed(sp, f), dir = viewDir(f), land = frameLand(sp, f), fill = fillOf(sp, f);
  // Where to stand: across from the middle of the part framed (before ver 5, and for a corner still, from the average
  // of its points, which has more of them at the front or rear than along the side).
  const mid = (k: 0 | 1 | 2) => (Math.min(...P.map((p) => p[k])) + Math.max(...P.map((p) => p[k]))) / 2;
  const middle = sp.ver >= 5 && (f.kind !== 'corner' || sp.body === 'large');
  const target: V3 = middle ? [mid(0), mid(1), mid(2)] : mul(P.reduce((a, p) => add(a, p), [0, 0, 0] as V3), 1 / P.length);
  // A mirror is photographed from a little above its middle; everything else from where the phone is held.
  const y = f.kind === 'mirror' ? target[1] + (f.part === 'cover' ? 0.16 : 0.1) : EYE_Y, least = f.kind === 'mirror' ? 0.3 : 0.6;
  const box = (c: FrameCam) => {
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of P) { const [u, v] = project(c, p); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    return { u0, u1, v0, v1, size: Math.max(u1 - u0, v1 - v0) };
  };
  // The nearest point must stay well in front of the camera; then the distance at which the part fills FILL.
  const near = Math.max(...P.map((p) => dot(sub(p, target), dir)));
  let aim = target, c = camAt(target, dir, 30, land, y);
  // Since ver 5 the phone is turned until the part is in the middle, as a driver does it (before: the picture shifted).
  for (let turn = sp.ver >= 5 ? 6 : 1, last = 0; turn > 0; turn--) {
    // (After the first turn only near the distance found: this runs for every frame of every van shown.)
    let lo = Math.max(near + least, last * 0.75), hi = last ? last * 1.35 : 30;
    for (let k = sp.ver < 5 ? 40 : last ? 15 : 22; k > 0; k--) { const m = (lo + hi) / 2; if (box(camAt(target, dir, m, land, y, aim)).size > fill) lo = m; else hi = m; }
    last = hi;
    c = camAt(target, dir, hi, land, y, aim);
    const bb = box(c), du = 0.5 - (bb.u0 + bb.u1) / 2, dv = 0.5 - (bb.v0 + bb.v1) / 2;
    if (turn === 1 || Math.hypot(du, dv) < 0.002) { c.du = du; c.dv = dv; break; }
    const z = dot(sub(aim, c.eye), c.fwd);
    aim = add(aim, add(mul(c.right, (-du / c.fx) * z), mul(c.up, (dv / c.fy) * z)));
  }
  // How far from the van, measured on the ground to the nearest framed point.
  c.dist = Math.min(...P.map((p) => Math.hypot(p[0] - c.eye[0], p[2] - c.eye[2])));
  if (f.kind === 'mirror') c.dist = Math.hypot(...sub(target, c.eye)); // a small thing: to its middle
  m.set(key, c);
  return c;
}

/* ---------- drawing ---------- */

type Run = { d: string; w: 0 | 1 };
const runsCache = new WeakMap<FrameCam, Run[]>();
/** The picture's size in drawing units: 300 x 400 upright, 400 x 300 with the phone held sideways. */
const units = (c: FrameCam): [number, number] => (c.land ? [400, 300] : [300, 400]);
/** The outline of a frame in its picture (worked out once per frame: the camera screen redraws often). */
function runsOf(sp: Spec, f: Place, c: FrameCam): Run[] {
  const hit = runsCache.get(c);
  if (hit) return hit;
  const e = sp.exact && f.key ? sp.exact.frames[f.key] : null;
  // Its own lines as they are (a tailgate has no joint between two doors, no handle strip across them, and no shutter).
  const shut = sp.rear === 'barn' ? ['shutter'] : sp.rear === 'roller' ? ['doors_rear', 'strip'] : ['doors_rear', 'strip', 'shutter'];
  const runs: Run[] = e ? e.lines.filter(([k]) => !shut.includes(k)).map(([k, d]) => ({ d, w: k === 'body' ? 0 : 1 }))
    : f.kind === 'mirror' ? mirrorRuns(sp, f, c)
      : [...silhouette(sp, c).map((d) => ({ d, w: 0 as const })), ...landmarkRuns(sp, c), ...(f.kind === 'side' ? doorGap(sp, f, c) : [])];
  runsCache.set(c, runs);
  return runs;
}

/** The picture is worked out on a grid a little larger than the box, so a van that runs past an edge closes outside it. */
const GRID = 320, MARGIN = 0.1;
/**
 * The line round the van as the camera sees it: its profile on both sides and across the width, the body in level slices
 * (they have the rounded corners), and the wheels, each filled into a grid as it looks through the lens, and the edge of
 * what they cover followed and smoothed.
 */
function silhouette(sp: Spec, c: FrameCam): string[] {
  const [UW, UH] = units(c), GW = Math.round((GRID * UW) / 300), GH = Math.round((GRID * UH) / 300);
  const S = solid(sp), b = sp.b, mask = new Uint8Array(GW * GH);
  const ku = GW / (1 + 2 * MARGIN), kv = GH / (1 + 2 * MARGIN);
  const put = (pts: V3[]): P2[] => {
    const o: P2[] = [];
    for (const p of pts) { const [u, v, z] = project(c, p); if (z > 0.15) o.push([(u + MARGIN) * ku, (v + MARGIN) * kv]); }
    return o;
  };
  const cover = (j: number, x0: number, x1: number) => {
    const i0 = Math.max(0, Math.round(x0)), i1 = Math.min(GW, Math.round(x1));
    if (i1 > i0) mask.fill(1, j * GW + i0, j * GW + i1);
  };
  /** Fills the convex shape some points make on the picture (points beside the lens are left out). */
  const lo = new Float32Array(GH), hi = new Float32Array(GH);
  const fill = (pts: V3[]) => {
    const h = hull(put(pts)), n = h.length;
    if (n < 3) return;
    let top = Infinity, low = -Infinity;
    for (const p of h) { top = Math.min(top, p[1]); low = Math.max(low, p[1]); }
    const j0 = Math.max(0, Math.ceil(top - 0.5)), j1 = Math.min(GH - 1, Math.floor(low - 0.5));
    if (j1 < j0) return;
    lo.fill(1e6, j0, j1 + 1); hi.fill(-1e6, j0, j1 + 1);
    for (let i = 0; i < n; i++) {
      let p = h[i], q = h[i + 1 < n ? i + 1 : 0];
      if (p[1] > q[1]) { const t = p; p = q; q = t; }
      const k0 = Math.max(j0, Math.ceil(p[1] - 0.5)), k1 = Math.min(j1, Math.floor(q[1] - 0.5));
      if (k1 < k0) continue;
      const m = (q[0] - p[0]) / (q[1] - p[1]);
      for (let j = k0, x = p[0] + (k0 + 0.5 - p[1]) * m; j <= k1; j++, x += m) { if (x < lo[j]) lo[j] = x; if (x > hi[j]) hi[j] = x; }
    }
    for (let j = j0; j <= j1; j++) cover(j, lo[j], hi[j]);
  };
  /** Fills a side's profile (inside and outside take turns along a row: it isn't convex). */
  const fillProfile = (pts: V3[]) => {
    const h = put(pts), n = h.length, rows: number[][] = Array.from({ length: GH }, () => []);
    for (let i = 0; i < n; i++) {
      let p = h[i], q = h[i + 1 < n ? i + 1 : 0];
      if (p[1] > q[1]) { const t = p; p = q; q = t; }
      const m = (q[0] - p[0]) / (q[1] - p[1] || 1), k1 = Math.min(GH, Math.ceil(q[1] - 0.5));
      for (let j = Math.max(0, Math.ceil(p[1] - 0.5)); j < k1; j++) rows[j].push(p[0] + (j + 0.5 - p[1]) * m);
    }
    rows.forEach((xs, j) => {
      if (xs.length > 2) xs.sort((x, y) => x - y);
      else if (xs[0] > xs[1]) xs.reverse();
      for (let i = 0; i + 1 < xs.length; i += 2) cover(j, xs[i], xs[i + 1]);
    });
  };
  // The profile on both sides (more points where its corners are rounded), what joins them (bonnet, windscreen, roof,
  // rear), and under each wheel arch: closed, the tyre stands in it.
  const ends = (x: number) => x < S.x0 + S.rf + 0.02 || x > S.x1 - S.rr - 0.02;
  const side = (b.pts as P2[]).flatMap((p, i) => { const q = b.pts[(i + 1) % b.pts.length] as P2; return ends(p[0]) || ends(q[0]) ? dense([p, q], false, 0.06).slice(0, -1) : [p]; });
  const left = side.map(([x, y]) => [x, y, S.hw(y, x)] as V3), right = left.map(([x, y, z]) => [x, y, -z] as V3);
  fillProfile(left);
  fillProfile(right);
  for (let i = 0; i < left.length; i++) { const k = (i + 1) % left.length; fill([left[i], left[k], right[i], right[k]]); }
  for (const wx of b.wheels) for (const q of [left, right]) fill(q.filter(([x, y]) => Math.abs(x - wx) < b.r * 1.45 && y < b.r * 2.4));
  // The body, slice by slice: each stretch of the profile at a height, as wide as the van is there (round at the ends).
  const D = 0.05, bend = [0, 1, 2, 3, 4].map((k) => 1 - Math.cos((k / 4) * (Math.PI / 2)));
  const bends = [...bend.map((k) => S.x0 + S.rf * k), ...bend.map((k) => S.x1 - S.rr * k)];
  const slice = (y: number, xa: number, xb: number, o: V3[]) => {
    for (const x of [xa, xb, ...bends]) if (x >= xa && x <= xb) { const w = S.hw(y, x); o.push([x, y, w], [x, y, -w]); }
    return o;
  };
  const rowAt = (y: number) => S.rows[Math.floor(y / S.step)] || [];
  for (let y = 0.01; y < S.H; y += D) {
    const under = rowAt(y), up = Math.min(y + D, S.H - 0.001), over = rowAt(up);
    // A stretch and the same one a slice higher; where the profile splits (a wheel arch), the stretch by itself.
    for (let k = 0; k + 1 < under.length; k += 2) {
      const o = slice(y, under[k], under[k + 1], []);
      fill(over.length === under.length ? slice(up, over[k], over[k + 1], o) : o);
    }
  }
  // The wheels: the outer face and the tread's inner edge.
  for (const wx of b.wheels) for (const s of [1, -1]) {
    fill(Array.from({ length: 64 }, (_, i) => {
      const t = ((i >> 1) / 32) * Math.PI * 2;
      return [wx + b.r * Math.cos(t), b.r + b.r * Math.sin(t), s * (sp.W / 2 - 0.03 - (i % 2 ? 0.21 : 0))] as V3;
    }));
  }
  // The edge of what is covered, followed round with the covered cells on the right hand, from its left edges.
  const at = (i: number, j: number) => i >= 0 && j >= 0 && i < GW && j < GH && mask[j * GW + i] === 1;
  const passed = new Uint8Array(GW * GH), out: string[] = [];
  for (let j = 2; j < GH; j += 5) for (let i = 0; i < GW; i++) {
    const cell = j * GW + i;
    if (!mask[cell] || (i > 0 && mask[cell - 1]) || passed[cell]) continue;
    let loop: P2[] = [], x = i, y = j + 1, d = 0, twice = 0; // d: 0 up, 1 right, 2 down, 3 left
    do {
      if (d === 0) passed[(y - 1) * GW + x] = 1;
      const nx = d === 1 ? x + 1 : d === 3 ? x - 1 : x, ny = d === 0 ? y - 1 : d === 2 ? y + 1 : y;
      // The middle of each step: the grid's stairs are half as high there. (Twice the area, to know which way round.)
      loop.push([(x + nx) / 2, (y + ny) / 2]);
      twice += x * ny - nx * y;
      x = nx; y = ny;
      const r = d === 0 ? at(x, y - 1) : d === 1 ? at(x, y) : d === 2 ? at(x - 1, y) : at(x - 1, y - 1);
      const l = d === 0 ? at(x - 1, y - 1) : d === 1 ? at(x, y - 1) : d === 2 ? at(x, y) : at(x - 1, y);
      if (!r) d = (d + 1) % 4; else if (l) d = (d + 3) % 4;
    } while ((x !== i || y !== j + 1 || d !== 0) && loop.length < 4 * GW * GH);
    // Outer edges only (they run clockwise on the screen), and nothing smaller than a wheel.
    if (twice < 500) continue;
    // Averaged along the line, so the stairs go; then straight stretches become straight lines, and corners round.
    loop = smooth(straighten(average(average(loop, 3), 3), 0.7), GRID / 40);
    out.push('M' + loop.map(([u, v]) => `${r1((u / ku - MARGIN) * UW)} ${r1((v / kv - MARGIN) * UH)}`).join(' L') + ' Z');
  }
  return out;
}
/** The points of a closed line that hold its shape: every other one lies within `eps` of the line between them (Douglas-Peucker). */
function corners(loop: P2[], eps: number): number[] {
  const n = loop.length, keep = new Uint8Array(n);
  // Cut the loop at its two points furthest apart on x, then each half.
  let lo = 0, hi = 0;
  loop.forEach((p, i) => { if (p[0] < loop[lo][0]) lo = i; if (p[0] > loop[hi][0]) hi = i; });
  const halves = [[lo, hi < lo ? hi + n : hi], [hi, lo < hi ? lo + n : lo]];
  keep[lo] = keep[hi] = 1;
  while (halves.length) {
    const [a, b] = halves.pop()!, [ax, ay] = loop[a % n], [bx, by] = loop[b % n], len = Math.hypot(bx - ax, by - ay) || 1;
    let worst = 0, k = 0;
    for (let i = a + 1; i < b; i++) { const p = loop[i % n], d = Math.abs((p[0] - ax) * (by - ay) - (p[1] - ay) * (bx - ax)) / len; if (d > worst) { worst = d; k = i; } }
    if (worst > eps) { keep[k % n] = 1; halves.push([a, k], [k, b]); }
  }
  return loop.flatMap((_, i) => (keep[i] ? [i] : []));
}
/**
 * A closed line traced on a grid, as straight stretches: each one is the line that fits its points best (so the grid's
 * steps average out), and they meet where those lines cross.
 */
function straighten(loop: P2[], eps: number): P2[] {
  const ix = corners(loop, eps), n = loop.length, m = ix.length;
  const fits = ix.map((from, k) => {
    const to = k + 1 < m ? ix[k + 1] : ix[0] + n, a = loop[from], b = loop[to % n], trim = to - from > 14 ? 4 : 0, count = to - from - 2 * trim + 1;
    if (to - from < 6) return { c: a, d: [b[0] - a[0], b[1] - a[1]] as P2 };
    let x = 0, y = 0, xx = 0, xy = 0, yy = 0;
    for (let i = from + trim; i <= to - trim; i++) { const p = loop[i % n]; x += p[0]; y += p[1]; }
    x /= count; y /= count;
    for (let i = from + trim; i <= to - trim; i++) { const p = loop[i % n], u = p[0] - x, v = p[1] - y; xx += u * u; xy += u * v; yy += v * v; }
    const t = Math.atan2(2 * xy, xx - yy) / 2;
    return { c: [x, y] as P2, d: [Math.cos(t), Math.sin(t)] as P2 };
  });
  return ix.map((i, k) => {
    const p = loop[i], f = fits[(k + m - 1) % m], g = fits[k];
    const foot = ({ c, d }: { c: P2; d: P2 }): P2 => { const l = d[0] * d[0] + d[1] * d[1] || 1, t = ((p[0] - c[0]) * d[0] + (p[1] - c[1]) * d[1]) / l; return [c[0] + d[0] * t, c[1] + d[1] * t]; };
    const turn = (f.d[0] * g.d[1] - f.d[1] * g.d[0]) / ((Math.hypot(...f.d) || 1) * (Math.hypot(...g.d) || 1));
    const u = foot(f), v = foot(g), mid: P2 = [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2];
    if (Math.abs(turn) < 0.1) return mid; // nearly one line: halfway between the two
    const t = ((g.c[0] - f.c[0]) * g.d[1] - (g.c[1] - f.c[1]) * g.d[0]) / (f.d[0] * g.d[1] - f.d[1] * g.d[0]);
    const q: P2 = [f.c[0] + f.d[0] * t, f.c[1] + f.d[1] * t];
    return Math.hypot(q[0] - p[0], q[1] - p[1]) < 6 ? q : mid;
  });
}
/** Each point of a closed line as the average of itself and its `k` neighbours on either side. */
function average(loop: P2[], k: number): P2[] {
  const n = loop.length, w = 2 * k + 1;
  if (n < w) return loop;
  let a = 0, b = 0;
  for (let j = -k; j <= k; j++) { const p = loop[(j + n) % n]; a += p[0]; b += p[1]; }
  return loop.map((_, i) => {
    const m: P2 = [a / w, b / w], gone = loop[(i - k + n) % n], come = loop[(i + k + 1) % n];
    a += come[0] - gone[0]; b += come[1] - gone[1];
    return m;
  });
}
/** Rounds the corners of a closed line (corner cutting, three times, at most `most` away from a corner). */
function smooth(loop: P2[], most: number): P2[] {
  for (let pass = 0; pass < 3; pass++) {
    const o: P2[] = [], cut = most / 2 ** pass;
    loop.forEach((p, i) => {
      const q = loop[(i + 1) % loop.length], k = Math.min(0.25, cut / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1));
      o.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k], [q[0] + (p[0] - q[0]) * k, q[1] + (p[1] - q[1]) * k]);
    });
    loop = o;
  }
  return loop;
}

/**
 * The gap behind the front door on a large van's side photos (ver 5): they start or end there, and behind the cab
 * nothing else tells the driver where along the van to stand.
 */
function doorGap(sp: Spec, f: Place, c: FrameCam): Run[] {
  const seam = sp.b.x?.seams[0];
  if (sp.ver < 5 || sp.body !== 'large' || !seam || seam.length < 6) return [];
  const [UW, UH] = units(c), s = f.side === 'left' ? 1 : -1, hw = solid(sp).hw;
  const pts = dense([seam[4], seam[5]], false).map(([x, y]) => project(c, [x, y, s * (hw(y, x) + 0.006)]));
  if (pts.every(([u]) => u < -0.02 || u > 1.02)) return [];
  return [{ d: 'M' + pts.map(([u, v]) => `${r1(u * UW)} ${r1(v * UH)}`).join(' L'), w: 1 }];
}

/** A mirror's close-up on a van that wasn't measured: a plain rounded housing (and its glass), and the side window behind it. */
function mirrorRuns(sp: Spec, f: Place, c: FrameCam): Run[] {
  const m = mirrorBox(sp)!, s = f.side === 'left' ? 1 : -1, [UW, UH] = units(c), out: Run[] = [];
  /** A rounded rectangle across the van at x, `inset` smaller all round. */
  const loop = (x: number, inset: number): V3[] => {
    const y0 = m.y0 + inset, y1 = m.y1 - inset, z0 = m.z0 + inset, z1 = m.z1 - inset, r = Math.min(y1 - y0, z1 - z0) * 0.4, o: V3[] = [];
    for (const [zc, yc, a] of [[z1 - r, y1 - r, 0], [z0 + r, y1 - r, 90], [z0 + r, y0 + r, 180], [z1 - r, y0 + r, 270]]) {
      for (let k = 0; k <= 8; k++) { const t = ((a + (k * 90) / 8) * Math.PI) / 180; o.push([x, yc + r * Math.sin(t), s * (zc + r * Math.cos(t))]); }
    }
    return o;
  };
  const flat = (p: V3[]): P2[] => p.map((q) => { const [u, v] = project(c, q); return [u * UW, v * UH]; });
  const path = (p: P2[]) => 'M' + p.map(([a, b]) => `${r1(a)} ${r1(b)}`).join(' L') + ' Z';
  // The housing is a dome: smaller towards its front, its rim (at the glass) the full size.
  const deep = m.x1 - m.x0, small = Math.min(m.y1 - m.y0, m.z1 - m.z0);
  const body = hull(flat([0, 0.12, 0.3, 0.55, 1].flatMap((k) => loop(m.x0 + deep * k, small * 0.34 * (1 - Math.sqrt(1 - (1 - k) ** 2))))));
  out.push({ d: path(smooth(body, 14)), w: 0 });
  if (f.part === 'glass') out.push({ d: path(flat(loop(m.x1, 0.022))), w: 1 });
  // The side window, where it shows beside the mirror.
  const hidden = ([x, y]: P2) => body.every((p, i) => { const q = body[(i + 1) % body.length]; return (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]) >= 0; });
  const S = solid(sp);
  let run: string[] = [];
  const flush = () => { if (run.length > 1) out.push({ d: 'M' + run.join(' L'), w: 1 }); run = []; };
  for (const [px, py] of dense(sp.b.glass as P2[], true, 0.02)) {
    const [u, v, z] = project(c, [px, py, s * S.hw(py, px)]), q: P2 = [u * UW, v * UH];
    if (z < 0.12 || u < -0.3 || u > 1.3 || v < -0.3 || v > 1.3 || hidden(q)) { flush(); continue; }
    run.push(`${r1(q[0])} ${r1(q[1])}`);
  }
  flush();
  return out;
}
/** The convex outline round some points (Andrew's monotone chain), clockwise on the screen. */
function hull(pts: P2[]): P2[] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (q: P2[]) => { const h: P2[] = []; for (const x of q) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], x) <= 0) h.pop(); h.push(x); } h.pop(); return h; };
  return [...half(p), ...half(p.slice().reverse())];
}

/** The landmarks the camera sees: windows, lights and wheels not hidden behind the body. */
function landmarkRuns(sp: Spec, c: FrameCam): Run[] {
  const S = solid(sp), out: Run[] = [], [UW, UH] = units(c);
  const seen = (p: V3) => {
    const d = sub(p, c.eye), len = Math.hypot(d[0], d[1], d[2]), k = Math.max(4, Math.ceil(len / 0.06));
    for (let j = 1; j < k; j++) {
      const t = j / k;
      if ((1 - t) * len < 0.035) break;
      if (inside(S, add(c.eye, mul(d, t)))) return false;
    }
    return true;
  };
  for (const l of landmarks(sp)) {
    const from = l.see === 'left' ? c.eye[2] > 0.5 : l.see === 'right' ? c.eye[2] < -0.5 : l.see === 'front' ? c.eye[0] < -0.3 : c.eye[0] > sp.L + 0.3;
    if (!from) continue;
    let run: string[] = [];
    const flush = () => { if (run.length > 1) out.push({ d: 'M' + run.join(' L'), w: 1 }); run = []; };
    for (const p of l.pts) {
      const [u, v, z] = project(c, p);
      if (z < 0.2 || !seen(p)) { flush(); continue; }
      run.push(`${r1(u * UW)} ${r1(v * UH)}`);
    }
    flush();
  }
  return out;
}

export interface OPaint { line: string; halo: string | null; body: number; detail: number; detailOpacity: number }
export const OVERLAY_PAINT: OPaint = { line: '#E2FF1C', halo: '#000000', body: 3, detail: 1.6, detailOpacity: 0.85 };
export const THUMB_PAINT: OPaint = { line: '#E2FF1C', halo: null, body: 1.6, detail: 0.9, detailOpacity: 0.7 };

/**
 * The outline as SVG paths in the frame's own picture (300 x 400 units, or 400 x 300 for a frame taken sideways),
 * with line widths for `upx` units per screen pixel.
 */
export function outlinePaths(sp: Spec, f: Frame, upx: number, p: OPaint): string {
  const u = upx, runs = runsOf(sp, f, frameCam(sp, f));
  const pass = (color: string, extra: number, fade: number) => runs.map((r) =>
    `<path d="${r.d}" fill="none" stroke="${color}" stroke-width="${r3(((r.w ? p.detail : p.body) + extra) * u)}" stroke-linejoin="round" stroke-linecap="round"`
    + ` stroke-opacity="${r3((r.w ? p.detailOpacity : 1) * fade)}"/>`).join('');
  return (p.halo ? pass(p.halo, 2.5, 0.45) : '') + pass(p.line, 0, 1);
}
