/**
 * Where a damage is on a vehicle, from the photo it was found in or the name of its panel, and the camera of the 3D
 * model on the van's page (components/van3d.tsx).
 *
 * World coordinates are metres: x along the length (0 = front bumper, L = rear), y up from the ground, z across
 * (+ = the vehicle's left side, the driver's side in Europe).
 */
import { CA, CK, OVERLAY_FILL, buildFrames, fitBox, frameBox, type Frame, type Spec } from './frames';
import { skinOf, type Skin } from './exact/skin';
import type { Exact, Look, MirrorBox, StillView } from './exact/types';
import { frameCam, inside, mirrorBox, ray, solid } from './outline';
import { N_ } from './i18n';
import { PLATE, plateDrawing } from './plate';

export type V3 = [number, number, number];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/* ---------- body shape ---------- */

/** Half the body width at height y: full below the belt line, narrowing towards the roof. */
export function halfWidth(sp: Spec, y: number) {
  const f = sp.b.face, hw = sp.W / 2;
  if (y <= f.belt) return hw;
  const t = clamp((y - f.belt) / Math.max(0.1, sp.H - f.belt), 0, 1);
  return hw * (1 - (1 - f.top) * t);
}
type P2 = [number, number];
/** Where a horizontal line at height y crosses the side profile: [front-most x, rear-most x]. */
function spanAt(pts: P2[], y: number): [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue;
    const x = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
    lo = Math.min(lo, x); hi = Math.max(hi, x);
  }
  return lo <= hi ? [lo, hi] : null;
}
/** The top of the side profile at x. */
function topAt(pts: P2[], x: number) {
  let top = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if ((a[0] - x) * (b[0] - x) > 0 || a[0] === b[0]) continue;
    top = Math.max(top, a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]));
  }
  return top || pts.reduce((m, p) => Math.max(m, p[1]), 0);
}
const profile = (sp: Spec): P2[] => sp.b.pts.map(([x, y]) => [x, y]);

/* ---------- placing a damage ---------- */

/** A point on the body and the outward direction there. `approx`: placed from the panel name, not the photo; `mirror`: it's on a mirror. */
export interface Pos { p: V3; n: V3; approx: boolean; mirror?: 'left' | 'right' }

/** A point on the left or right side at (x, y). */
function onSide(sp: Spec, pts: P2[], x: number, y: number, left: boolean): Pos {
  const xx = clamp(x, 0.05, sp.L - 0.05);
  const yy = clamp(y, sp.b.sill * 0.6, topAt(pts, xx) - 0.04);
  return { p: [xx, yy, (left ? 1 : -1) * halfWidth(sp, yy)], n: [0, 0, left ? 1 : -1], approx: false };
}
/** A point on the front or rear end at height y and z across. */
function onEnd(sp: Spec, pts: P2[], front: boolean, y: number, z: number): Pos {
  const top = Math.max(...pts.map((p) => p[1]));
  const yy = clamp(y, sp.b.sill * 0.6, top - 0.04);
  // (Where the shape has nothing at this height at this end, it's at the end all the same: a truck's rear bumper, under its box.)
  const span = spanAt(pts, yy) || [0, sp.L], x = front ? (span[0] < sp.L / 2 ? span[0] : 0) : span[1] > sp.L / 2 ? span[1] : sp.L;
  const hw = halfWidth(sp, yy) - 0.03;
  return { p: [x, yy, clamp(z, -hw, hw)], n: [front ? -1 : 1, 0, 0], approx: false };
}

/**
 * Where on the vehicle a point of a walk-around photo is. The driver lines the vehicle up with the frame's
 * outline, which fills the camera view the same way as the overlay (frameBox fitted at OVERLAY_FILL), so the
 * photo position maps back to the drawing and from there to the body. (u, v) is 0..1 across and down the photo.
 */
export function locateInFrame(sp: Spec, f: Frame, u: number, v: number): Pos {
  if (sp.ver >= 2) return locateSeen(sp, f, u, v);
  const pts = profile(sp);
  const vb = fitBox(frameBox(sp, f), 3 / 4, OVERLAY_FILL);
  let X = vb[0] + u * vb[2];
  const Y = vb[1] + v * vb[3];
  if (f.kind === 'side') {
    const left = f.side === 'left';
    return onSide(sp, pts, left ? X / 100 : sp.L - X / 100, -Y / 100, left);
  }
  if (f.kind === 'front') return onEnd(sp, pts, true, -Y / 100, X / 100); // image right = the vehicle's left
  if (f.kind === 'rear') return onEnd(sp, pts, false, -Y / 100, -X / 100); // image right = the vehicle's right
  // Corner: the end face on one side of the corner edge, the first metres of the flank on the other.
  const c = f.corner!, front = c === 'fl' || c === 'fr', left = c === 'fl' || c === 'rl';
  if (c === 'fr' || c === 'rl') X = -X;
  const Wh = sp.W * 50;
  if (X >= 0) {
    const xs = X / CA, y = Y + CK * CA * xs;
    return onSide(sp, pts, front ? xs / 100 : sp.L - xs / 100, -y / 100, left);
  }
  const xf = (X + CA * Wh) / CA, y = Y - CK * CA * xf + CK * CA * Wh;
  // xf runs across the end face; +Wh is the edge next to the flank shown.
  return onEnd(sp, pts, front, -y / 100, (left ? 1 : -1) * (xf / 100));
}

/**
 * The second outlines (Spec.ver 2) are the van seen through the camera standing where the frame puts the driver
 * (lib/outline.ts). The point of the photo is where that camera's ray through it first meets the body, or a wheel.
 */
function locateSeen(sp: Spec, f: Frame, u: number, v: number): Pos {
  const c = frameCam(sp, f), d = ray(c, u, v), S = solid(sp), pts = profile(sp), b = sp.b;
  const at = (t: number): V3 => add(c.eye, mul(d, t));
  if (f.kind === 'mirror') { const m = onMirror(sp, f, c.eye, d); if (m) return m; }
  if (sp.exact) return locateExact(sp, f, c.eye, d);
  const wheel = (p: V3) => Math.abs(p[2]) <= sp.W / 2 && Math.abs(p[2]) >= sp.W / 2 - 0.25
    && b.wheels.some((x) => Math.hypot(p[0] - x, p[1] - b.r) <= b.r);
  for (let t = 0.3; t < 30; t += 0.02) {
    const p = at(t);
    if (!inside(S, p, 0) && !wheel(p)) continue;
    let lo = t - 0.02, hi = t;
    for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2, q = at(m); if (inside(S, q, 0) || wheel(q)) hi = m; else lo = m; }
    const q = at(hi), under = atEdge(sp, pts, c.eye, d, hi);
    if (under) return under;
    if (wheel(q) || S.hw(q[1]) - Math.abs(q[2]) < 0.03) return onSide(sp, pts, q[0], q[1], q[2] > 0);
    return { p: q, n: surfaceNormal(pts, q[0], q[1]), approx: false };
  }
  // The box is on the background, off the van: the nearest place on the side or end the frame is of.
  const plane = (axis: 0 | 2, val: number) => { const t = (val - c.eye[axis]) / (d[axis] || 1e-9); return t > 0 ? at(t) : null; };
  const front = f.kind === 'front' || f.corner === 'fl' || f.corner === 'fr';
  const left = f.side === 'left' || f.corner === 'fl' || f.corner === 'rl';
  const sideHit = f.kind === 'side' || f.kind === 'corner' ? plane(2, (left ? 1 : -1) * sp.W / 2) : null;
  const endHit = f.kind !== 'side' ? plane(0, front ? 0 : sp.L) : null;
  if (endHit && (!sideHit || Math.abs(endHit[2]) <= sp.W / 2)) return onEnd(sp, pts, front, endHit[1], endHit[2]);
  if (sideHit) return onSide(sp, pts, sideHit[0], sideHit[1], left);
  return onEnd(sp, pts, front, sp.H / 2, 0);
}
/**
 * A mirror's close-up: the point is on the mirror when the ray meets it (its cover seen from ahead, its glass from
 * behind); beside it, it's on the door or the window behind.
 */
function onMirror(sp: Spec, f: Frame, eye: V3, d: V3): Pos | null {
  const own = mirrorBox(sp), m = sp.exact ? sp.exact.mirror : own, s = f.side === 'left' ? 1 : -1, edge = 0.02;
  if (!m || !own) return null;
  const x = mirrorX(m, f.part === 'cover'), t = (x - eye[0]) / (d[0] || 1e-9);
  if (t <= 0) return null;
  const y = eye[1] + d[1] * t, z = s * (eye[2] + d[2] * t);
  if (y < m.y0 - edge || y > m.y1 + edge || z < m.z0 - edge || z > m.z1 + edge) return null;
  return { p: mirrorTo([x, y, s * z], m, own, f.part === 'cover'), n: [f.part === 'cover' ? -1 : 1, 0, 0], approx: false, mirror: f.side! };
}
/** How far back a mirror's cover (where it bulges most) and its glass are. */
const mirrorX = (m: MirrorBox, cover: boolean) => (cover ? m.x0 + (m.x1 - m.x0) * 0.3 : m.x1);
/** A place on one mirror at the same place on another one, in proportion. */
function mirrorTo([, y, z]: V3, from: MirrorBox, to: MirrorBox, cover: boolean): V3 {
  const part = (v: number, a: number, b: number, c: number, d: number) => c + clamp((v - a) / Math.max(0.01, b - a), 0, 1) * (d - c);
  return [mirrorX(to, cover), part(y, from.y0, from.y1, to.y0, to.y1), (z < 0 ? -1 : 1) * part(Math.abs(z), from.z0, from.z1, to.z0, to.z1)];
}
/**
 * A ray that comes in under the van, or through the gap over a wheel, and only meets something far behind (the
 * underside, the wheel on the other side): what the photo shows there is at the edge where it came in, a sill or a
 * bumper's lower lip. `t`: where it met the van.
 */
function atEdge(sp: Spec, pts: P2[], eye: V3, d: V3, t: number): Pos | null {
  const into = (axis: 0 | 2, lo: number, hi: number) => (Math.abs(d[axis]) < 1e-6 ? -Infinity : Math.min((lo - eye[axis]) / d[axis], (hi - eye[axis]) / d[axis]));
  const { L, W } = sp.exact || sp, end = into(0, 0, L), side = into(2, -W / 2, W / 2), first = Math.max(end, side), [x, y, z] = offLook(sp, add(eye, mul(d, first)));
  if (first <= 0 || t - first < 0.5 || y > 2 * sp.b.r + 0.15) return null;
  const low = Math.max(y, sp.b.sill + 0.05);
  return side > end ? onSide(sp, pts, x, low, z > 0) : onEnd(sp, pts, x < sp.L / 2, low, z);
}
/** Frames drawn from the vehicle's 3D model (Spec.exact): where the ray first meets the model's surface. */
function locateExact(sp: Spec, f: Frame, eye: V3, d: V3): Pos {
  const e = sp.exact!, K = skinOf(e.from || e), at = (t: number): V3 => onRoof(e, add(eye, mul(d, t)), 1);
  for (let t = 0.2; t < 14; t += 0.02) {
    if (!K.inside(at(t))) continue;
    let lo = t - 0.02, hi = t;
    for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (K.inside(at(m))) hi = m; else lo = m; }
    const p = at(hi);
    return atEdge(sp, profile(sp), eye, d, hi) || { p: offLook(sp, p), n: K.normal(p), approx: false };
  }
  // Beside the vehicle: the place on it nearest to the ray.
  let best: V3 = [e.L / 2, e.H / 2, 0], bestD = Infinity;
  const sides = f.kind === 'front' || f.kind === 'rear' ? [1, -1] : [f.side === 'right' || f.corner?.endsWith('r') ? -1 : 1];
  const near = (p: V3) => { const v = sub(onRoof(e, p, 0), eye), t = dot(v, d), q = sub(v, mul(d, t)), l = Math.hypot(...q); if (t > 0 && l < bestD) { bestD = l; best = p; } };
  for (let y = 0.1; y < e.H; y += 0.05) {
    if (f.kind !== 'front' && f.kind !== 'rear') for (let x = 0; x < e.L; x += 0.05) { const z = K.side(x, y); if (z != null) near([x, y, sides[0] * (z - 0.005)]); }
    if (f.kind !== 'side' && f.kind !== 'mirror') for (let z = 0; z < e.W / 2; z += 0.05) for (const s of [1, -1]) {
      const x = f.kind === 'front' || f.corner?.startsWith('f') ? K.front(y, z) : K.rear(y, z);
      if (x != null) near([x, y, s * z]);
    }
  }
  return { p: offLook(sp, best), n: K.normal(best), approx: false };
}
/** A place on a van whose roof is lower than its model's (Exact.roof), where the model has it (`up` 1), or back (0). */
function onRoof(e: Exact, p: V3, up: 0 | 1): V3 {
  if (!e.roof) return p;
  const [y0, y1] = e.roof, [a, b] = up ? [y1, e.H] : [e.H, y1];
  return p[1] > y0 ? [p[0], y0 + ((p[1] - y0) * (b - y0)) / (a - y0), p[2]] : p;
}
/** Outward normal of the body's profile nearest to (x, y), for a point on the front, roof or rear. */
function surfaceNormal(pts: P2[], x: number, y: number): V3 {
  const n = pts.length;
  const area = pts.reduce((s, p, i) => { const q = pts[(i + 1) % n]; return s + (p[0] * q[1] - q[0] * p[1]); }, 0);
  const sign = area > 0 ? 1 : -1;
  let best = 0, bestD = Infinity;
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n], ex = q[0] - p[0], ey = q[1] - p[1], l2 = ex * ex + ey * ey || 1;
    const t = clamp(((x - p[0]) * ex + (y - p[1]) * ey) / l2, 0, 1);
    const dd = Math.hypot(p[0] + t * ex - x, p[1] + t * ey - y);
    if (dd < bestD) { bestD = dd; best = i; }
  }
  const p = pts[best], q = pts[(best + 1) % n];
  return norm([sign * (q[1] - p[1]), -sign * (q[0] - p[0]), 0]);
}

/** Rough placement from the panel name, for damage a manager added without a photo position. */
export function locateByPanel(sp: Spec, panel: string): Pos {
  const pos = byPanel(sp, panel);
  if (!sp.exact || sp.exact.from || pos.mirror) return pos;
  // On the Vito and the Q3 Sportback: the same place, on the measured surface.
  const K = skinOf(sp.exact), [x, y, z] = pos.p, a = pos.n, out = z < 0 ? -1 : 1;
  const side = Math.abs(a[2]) > 0.7 ? K.side(x, y) : null, top = a[1] > 0.7 ? K.top(x, z) : null;
  const end = Math.abs(a[0]) > 0.7 ? (a[0] < 0 ? K.front(y, z) : K.rear(y, z)) : null;
  const p: V3 = side != null ? [x, y, out * side] : top != null ? [x, top, z] : end != null ? [end, y, z] : pos.p;
  return { ...pos, p };
}
function byPanel(sp: Spec, panel: string): Pos {
  const t = ` ${panel.toLowerCase().replace(/[^a-z]+/g, ' ').trim()} `, bare = t.replace(/ (left|right)(?= )/g, '');
  const pts = profile(sp), b = sp.b, f = b.face;
  // "Rear left door" is a rear door too.
  const has = (...w: string[]) => w.some((x) => t.includes(x) || bare.includes(x));
  const side = has(' left') ? 1 : has(' right') ? -1 : 0;
  // A mirror (ver 5): its glass faces back, its cover forward.
  const box = sp.ver >= 5 && has('mirror') ? mirrorBox(sp) : null;
  if (box) {
    const glass = has('glass'), s = side || 1;
    return { p: [glass ? box.x1 : box.x0, (box.y0 + box.y1) / 2, (s * (box.z0 + box.z1)) / 2], n: [glass ? 1 : -1, 0, 0], approx: true, mirror: s > 0 ? 'left' : 'right' };
  }
  const lamp = /\b(head|tail|front|rear|back|fog) ?(light|lamp)/.test(bare);
  const rearWord = has('rear', 'back', 'tailgate', 'shutter', 'roller', 'barn', 'boot') || (lamp && has('tail'));
  const frontWord = has('front', 'bonnet', 'hood', 'windscreen', 'windshield', 'grille') || ((lamp || has('number plate')) && !rearWord);
  // A car, an SUV and a pickup have their rear doors at the sides, a van at its end (blind test, 28 Dec 2026).
  const seats = sp.body === 'car' || sp.body === 'suv' || sp.body === 'pickup', truck = sp.body === 'box', cab = has('cab', 'front', 'wing', 'fender', 'driver', 'passenger', 'pillar', 'headl', 'grille');
  const low = has('bumper', 'sill', 'step', 'wheel', 'tyre', 'tire', 'arch', 'skirt', 'lower'), pane = has('window', 'glass', 'windscreen', 'windshield');
  const y = has('roof') ? sp.H : low ? b.sill + (has('door') ? 0.32 : rearWord && !seats && has('bumper') ? 0.08 : 0.18) : has('mirror') ? f.belt + 0.18 : pane ? (f.belt + f.glassTop) / 2
    : has('upper', 'top') ? sp.H - 0.25
      : lamp ? (frontWord ? (seats ? f.belt - 0.12 : Math.min(f.belt - 0.17, 1.02)) : seats ? f.belt : truck ? 0.6 : b.sill + 0.6)
        : has('number plate') ? (rearWord ? b.sill + 0.3 : b.sill + 0.18)
          : truck && !cab ? 1.7 : (b.sill + f.belt) / 2 + 0.1;
  if (has('roof')) {
    const x = sp.L * (frontWord ? 0.25 : rearWord ? 0.85 : 0.55);
    return { p: [x, topAt(pts, x), side * sp.W * 0.25], n: [0, 1, 0], approx: true };
  }
  if (has('bonnet', 'hood')) {
    const x = Math.max(0.15, b.hood * 0.5), yy = topAt(pts, x);
    return { p: [x, yy, side * sp.W * 0.25], n: norm([-0.35, 1, 0]), approx: true };
  }
  const aside = seats && !!side && has('rear door', 'back door', 'rear window', 'back window', 'rear passenger');
  // An end face: bumper ends, rear doors, windscreen, grille, lights, or anything front/rear without a side.
  const endFace = !aside && (lamp || has('windscreen', 'windshield', 'grille', 'tailgate', 'shutter', 'roller', 'rear door', 'back door', 'rear window', 'back window', 'barn', 'number plate')
    || (has('bumper') && (frontWord || rearWord)) || ((frontWord || rearWord) && !side));
  if (endFace && (frontWord || rearWord)) {
    const z = side * (lamp ? sp.W / 2 - 0.22 : has('corner', 'edge') ? sp.W / 2 - 0.15 : sp.W * 0.25);
    return { ...onEnd(sp, pts, frontWord && !rearWord, y, z), approx: true };
  }
  // A side. The joints of its doors: before and behind the front door, and behind the rear one (a walk-in van's is behind the wheel).
  const [d0, d1, d2] = b.doors.map((d) => d[0]), wheels = b.wheels;
  const front = sp.body === 'step' ? wheels[0] + 0.2 * (wheels[1] - wheels[0]) : d1 ? (d0 + d1) / 2 : Math.max(0.3, (d0 ?? 1) - 0.4);
  const bed = sp.body === 'pickup' && has(' bed ', 'cargo', 'load');
  if (bed && !side) { const x = sp.L * 0.79; return { p: [x, topAt(pts, x), 0], n: [0, 1, 0], approx: true }; }
  const x = has('mirror') ? Math.max(0.3, (b.glass[0]?.[0] ?? 1) - 0.1)
    : has('front wheel', 'front tyre', 'front tire', 'front arch') ? wheels[0]
      : has('rear wheel', 'rear tyre', 'rear tire', 'rear arch') ? wheels[wheels.length - 1]
        : has('sliding door') && b.slide ? b.slide.x + b.slide.w / 2
          : bed ? sp.L * 0.79
            : aside ? (d2 ? d1 + 0.45 * (d2 - d1) : (d1 ?? sp.L * 0.45) + 0.5)
              : has('rear quarter', 'rear corner', 'quarter', 'rear wing', 'rear fender') ? sp.L - 0.45
                : has('wing', 'fender', 'a pillar') ? Math.min(sp.L * 0.25, (d0 ?? 1) - 0.05)
                  : has('cab door', 'front door', 'driver door', 'passenger door') || (pane && !rearWord) ? front
                    : frontWord ? sp.L * 0.15 : rearWord ? sp.L * 0.85 : sp.L * 0.55;
  const pos = onSide(sp, pts, x, bed ? f.belt - 0.1 : y, side >= 0);
  if (has('mirror')) pos.p[2] += (side >= 0 ? 1 : -1) * 0.12;
  return { ...pos, approx: true };
}

/** The frame a walk-around photo was taken for: by its label, or by number when the frame set matches. */
export function frameOfPhoto(sp: Spec, photo: { n: number; label: string } | undefined, framesInWalk: number): Frame | null {
  if (!photo) return null;
  const frames = buildFrames(sp);
  return frames.find((f) => f.label === photo.label) || (framesInWalk === frames.length ? frames[photo.n - 1] || null : null);
}

/* ---------- on the 3D model ---------- */

/** Along the van the wheels lead: what is between them stays between them on the 3D model, whatever the overhangs. */
function stops(sp: Spec): [own: number[], look: number[]] {
  const e = sp.look, a = [0, ...sp.b.wheels, sp.L];
  return [a, e.axles ? [0, ...e.axles, e.L] : a.map((x) => (x * e.L) / sp.L)];
}
const along = (x: number, a: number[], b: number[]) => { const i = x < a[1] ? 0 : x < a[2] ? 1 : 2; return b[i] + ((x - a[i]) * (b[i + 1] - b[i])) / (a[i + 1] - a[i]); };
/** A place found on the 3D model its frames were drawn from, on the shape the app has for the van: the way back of onLook. */
function offLook(sp: Spec, p: V3): V3 {
  const e = sp.look;
  if (!sp.exact?.from) return p;
  const [own, look] = stops(sp);
  return [along(p[0], look, own), (p[1] * sp.H) / e.H, (p[2] * sp.W) / e.W];
}
/**
 * A place on the van as its photos were read (the shape its walk-around frames are drawn from), moved on to the 3D
 * model that shows it (Spec.look): the same place in proportion, then on to the model's own surface.
 */
export function onLook(sp: Spec, pos: Pos): Pos {
  const e = sp.look, K = skinOf(e), n = pos.n;
  if (pos.mirror) {
    const own = mirrorBox(sp);
    return !own || (sp.exact && !sp.exact.from) ? pos : { ...pos, p: mirrorTo(pos.p, own, e.mirror, n[0] < 0) };
  }
  const [a, b] = stops(sp), q: V3 = [along(pos.p[0], a, b), (pos.p[1] * e.H) / sp.H, (pos.p[2] * e.W) / sp.W], at = (t: number): V3 => add(q, mul(n, t));
  // Onto the surface: straight ahead, the way the place faces, or, where that passes the body by (at its corners), to
  // the nearest place on it.
  let hit: V3 | null = null, far = Infinity, out = !K.inside(at(0.8));
  for (let t = 0.78; t > -0.8; t -= 0.02) {
    const free = !K.inside(at(t));
    if (out && !free && Math.abs(t) < far) { far = Math.abs(t); hit = edge(K, at(t), at(t + 0.02)); }
    out = free;
  }
  if (far > 0.1) { const near = nearest(e, q); if (!hit || far > 1.4 * Math.hypot(...sub(near, q)) + 0.04) hit = near; }
  const p = hit!, f = outward(e, p, K.normal(p));
  // At the body's lower edges it faces down, where nobody looks from: as if it faced ahead there, so its dot shows.
  if (f[1] < -0.3) { const ahead = Math.hypot(f[0], f[2]) > 0.2 ? f : n; return { ...pos, p, n: norm([ahead[0], -0.3 * Math.hypot(ahead[0], ahead[2]), ahead[2]]) }; }
  return { ...pos, p, n: f };
}
/** A direction that points away from the vehicle: in a wheel's arch or at the end of a bumper the grid can say otherwise. */
function outward(e: Look, p: V3, n: V3): V3 {
  const end = p[0] < e.L * 0.1 ? -1 : p[0] > e.L * 0.9 ? 1 : 0, side = p[2] < 0 ? -1 : 1, a = n[0] * end < 0 ? 0 : n[0], c = n[2] * side < -0.05 ? 0 : n[2];
  if (a === n[0] && c === n[2]) return n;
  return Math.hypot(a, c) > 0.2 ? norm([a, n[1], c]) : end ? [end, 0, 0] : [0, 0, side];
}
/** Where the surface is between a point inside the body and one outside. */
function edge(K: Skin, within: V3, without: V3): V3 {
  let a = within, b = without;
  for (let k = 0; k < 10; k++) { const m = mul(add(a, b), 0.5); if (K.inside(m)) a = m; else b = m; }
  return a;
}
/** The place on a look's surface that is nearest to a point beside it: first from the grid, then closer round it. */
function nearest(e: Look, q: V3): V3 {
  const K = skinOf(e), s = q[2] < 0 ? -1 : 1;
  let best: V3 = [e.L / 2, e.H / 2, 0], far = Infinity;
  const near = (p: V3) => { const l = Math.hypot(...sub(p, q)); if (l < far && K.inside(add(p, mul(sub([e.L / 2, e.H * 0.45, 0], p), 0.02)))) { far = l; best = p; } };
  const look = (h: number, [x0, y0, z0]: V3, [x1, y1, z1]: V3) => {
    for (let y = y0; y <= y1; y += h) {
      for (let x = x0; x <= x1; x += h) { const z = K.side(x, y); if (z != null) near([x, y, s * z]); }
      for (let z = z0; z <= z1; z += h) {
        const f = K.front(y, z), r = K.rear(y, z);
        if (f != null) near([f, y, s * z]);
        if (r != null) near([r, y, s * z]);
      }
    }
    for (let x = x0; x <= x1; x += h) for (let z = z0; z <= z1; z += h) { const y = K.top(x, z); if (y != null) near([x, y, s * z]); }
  };
  const g = e.skin.step;
  look(g, [g / 2, g / 2, 0], [e.L, e.H, e.W / 2]);
  const [x, y, z] = best, w = Math.abs(z);
  look(g / 8, [Math.max(0, x - g), Math.max(0, y - g), Math.max(0, w - g)], [Math.min(e.L, x + g), Math.min(e.H, y + g), Math.min(e.W / 2, w + g)]);
  return best;
}

/* ---------- camera ---------- */

/** The camera as the 3D model needs it (components/model3d): where it is and looks, its field of view up and down (degrees), and the window of its whole picture that shows: the picture's size and the window's corner in it. */
export interface Shot { eye: V3; at: V3; fov: number; full: [number, number]; off: [number, number] }
export interface Cam {
  project(p: V3): [number, number, number]; eye: V3; facing(p: V3, n: V3): number; shot: Shot;
  /** Where a point of its view is in the picture: across and up from the middle of the view (Look.still). */
  place(across: number, up: number): [number, number];
}
/** How far the picture is zoomed in: `k` times as big, and moved by (x, y) pixels. */
export interface Zoom { k: number; x: number; y: number }
export const WHOLE: Zoom = { k: 1, x: 0, y: 0 };
export const ZOOM_MAX = 5;
/**
 * Two fingers on the picture: it grows with the distance between them, and what was between them stays there. `from`:
 * the zoom when they came down, `gap` and `mid` then and now; never smaller than the whole picture, never past its edge.
 */
export function pinch(from: Zoom, was: { gap: number; mid: [number, number] }, now: { gap: number; mid: [number, number] }, w: number, h: number): Zoom {
  const k = clamp((from.k * now.gap) / Math.max(1, was.gap), 1, ZOOM_MAX);
  const at = (i: 0 | 1) => (was.mid[i] - (i ? from.y : from.x)) / from.k;
  return { k, x: clamp(now.mid[0] - at(0) * k, w * (1 - k), 0), y: clamp(now.mid[1] - at(1) * k, h * (1 - k), 0) };
}

/**
 * A perspective camera looking at the middle of the vehicle's 3D model from `yaw` around it and `pitch` above it, so near
 * that the whole vehicle, with its mirrors, fills a w x h box from every side, below the view buttons.
 */
export function camera(sp: Spec, yaw: number, pitch: number, w: number, h: number, zoom = WHOLE): Cam {
  const e = sp.look, center: V3 = [e.L / 2, e.model.mid, 0];
  const dir: V3 = [Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)];
  const eye = add(center, mul(dir, Math.max(e.L, 3.5) * 2));
  const fwd = norm(sub(center, eye)), right = norm(cross(fwd, [0, 1, 0])), up = cross(right, fwd);
  // As big as the box round it looks from here, in the middle of the room between the view buttons and the line below.
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const px of [0, e.L]) for (const py of [0, e.H]) for (const pz of [e.mirror.z1, -e.mirror.z1]) {
    const d = sub([px, py, pz], eye), z = dot(d, fwd), u = dot(d, right) / z, v = dot(d, up) / z;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const top = 40, room = h - top - (sp.like ? 40 : 28), focal = Math.min((0.97 * w) / (u1 - u0), room / (v1 - v0));
  const mx = w / 2 - (focal * (u0 + u1)) / 2, my = top + room / 2 + (focal * (v0 + v1)) / 2;
  const { k, x, y } = zoom;
  return {
    eye,
    shot: { eye, at: center, fov: (2 * Math.atan(h / 2 / focal) * 180) / Math.PI, full: [w * k, h * k], off: [-(x + k * (mx - w / 2)), -(y + k * (my - h / 2))] },
    project(p) {
      const d = sub(p, eye);
      const z = dot(d, fwd);
      return [k * (mx + (focal * dot(d, right)) / z) + x, k * (my - (focal * dot(d, up)) / z) + y, z];
    },
    /** > 0 when the surface at p with normal n faces the camera. */
    facing(p, n) { return dot(n, norm(sub(eye, p))); },
    place: (across, high) => [k * (mx + focal * across) + x, k * (my - focal * high) + y],
  };
}

/**
 * Whether the body stands between the eye and a point: more than `least` metres of it (0: any, for a mirror beside the
 * body, on the far side or behind the cab); with `mirrors`, also one of its mirrors.
 */
export function behindBody(sp: Spec, p: V3, eye: V3, least = 0, mirrors = false): boolean {
  const e = sp.look, d = norm(sub(eye, p)), K = skinOf(e), m = e.mirror, r = 0.04, step = 0.06;
  // Only as long as the line is in the box round the vehicle: a few steps for most places (this runs while it turns).
  let from = step, to = e.L + 1, through = 0;
  for (const [i, lo, hi] of [[0, 0, e.L], [1, 0, e.H], [2, -m.z1, m.z1]]) {
    if (Math.abs(d[i]) < 1e-9) { if (p[i] < lo || p[i] > hi) return false; continue; }
    const a = (lo - p[i]) / d[i], b = (hi - p[i]) / d[i];
    from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b));
  }
  for (let t = from; t < to; t += step) {
    const q = add(p, mul(d, t)), z = Math.abs(q[2]);
    if (mirrors && q[0] > m.x0 + r && q[0] < m.x1 - r && q[1] > m.y0 + r && q[1] < m.y1 - r && z > m.z0 + r && z < m.z1 - r) return true;
    if (K.inside(q) && (through += step) > least) return true;
  }
  return false;
}
/**
 * Whether a place shows from where the camera is. A mirror stands out beside the vehicle, so what's on its cover also
 * shows straight from its own side, and what's on its glass too: only from the other end, or behind the body, it doesn't
 * (blind test, 23 Dec 2026: a scratched cover had no dot in the side view, with the mirror in plain sight). A place on
 * the body can face the camera and still be hidden: a front wheel's arch, seen from the rear, is behind the doors (blind
 * test, 28 Dec 2026), a door seen from above can be under its mirror. Half a metre of body has to be in between: the
 * surface is known every 10 cm only, and what is just behind an edge (in a wheel's arch) shows with it.
 */
export function shows(sp: Spec, pos: Pos, cam: { eye: V3; facing(p: V3, n: V3): number }): boolean {
  const f = cam.facing(pos.p, pos.n);
  return pos.mirror ? f > -0.35 && !behindBody(sp, pos.p, cam.eye) : f >= 0.08 && !behindBody(sp, add(pos.p, mul(pos.n, 0.06)), cam.eye, 0.5, f < 0.5);
}
/** The yaw that shows a place best: a mirror from its own side (straight from the front or rear the van hides it), anything else straight on. */
export function yawTo(pos: Pos) {
  return pos.mirror ? Math.atan2(pos.mirror === 'left' ? 0.66 : -0.66, 0.75 * pos.n[0]) : yawFacing(pos.n);
}
/**
 * How to turn the vehicle so that a place shows ("Show on the van"): straight on, a roof or a bonnet from above without
 * turning; where something is in the way, the direction from which it shows best.
 */
export function viewOf(sp: Spec, pos: Pos, yaw: number): { yaw: number; pitch: number } {
  const up = pos.n[1] > 0.7, first = up ? { yaw, pitch: 1.1 } : { yaw: yawTo(pos), pitch: 0.22 };
  const seen = (v: { yaw: number; pitch: number }) => { const cam = camera(sp, v.yaw, v.pitch, 1000, 1000); return shows(sp, pos, cam) ? cam.facing(pos.p, pos.n) : -1; };
  if (seen(first) > -1) return first;
  let best = first, most = -1;
  for (const pitch of [0.22, 0.6, 1.1]) for (let k = 0; k < 8; k++) { const v = { yaw: (k * Math.PI) / 4, pitch }, f = seen(v); if (f > most) { most = f; best = v; } }
  return best;
}
/** The yaw that looks straight at a surface with normal n (from the front-left when it faces up). */
export function yawFacing(n: V3) {
  if (Math.abs(n[0]) < 0.05 && Math.abs(n[2]) < 0.05) return (3 * Math.PI) / 4;
  return Math.atan2(n[2], n[0]);
}

export const VIEWS = {
  front: { yaw: Math.PI, pitch: 0.18, label: N_('Front') },
  left: { yaw: Math.PI / 2, pitch: 0.18, label: N_('Left') },
  rear: { yaw: 0, pitch: 0.18, label: N_('Rear') },
  right: { yaw: -Math.PI / 2, pitch: 0.18, label: N_('Right') },
  top: { yaw: (3 * Math.PI) / 4, pitch: 1.2, label: N_('Top') },
} as const;
export const HOME_VIEW = { yaw: (3 * Math.PI) / 4, pitch: 0.36 };
/** The views there are pictures of (Look.still), and the one nearest to where the van is turned to. */
export const STILLS: Record<StillView, { yaw: number; pitch: number }> = { home: HOME_VIEW, ...VIEWS };
export function stillNear(yaw: number, pitch: number): StillView {
  const way = (a: number, b: number): V3 => [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)], d = way(yaw, pitch);
  let best: StillView = 'home', most = -2;
  for (const k of Object.keys(STILLS) as StillView[]) { const q = dot(d, way(STILLS[k].yaw, STILLS[k].pitch)); if (q > most) { most = q; best = k; } }
  return best;
}

/** A number plate for one of the pictures: its drawing (an SVG), and what it covers, as the camera sees it (Look.still). */
export interface PlateOn { xml: string; box: number[] }
/**
 * The van's own plate for the picture of a view, where the model has it (components/model3d/plates.ts), so nothing
 * appears when the model takes over: the front one at the start and from the front, the rear one from the rear. None
 * from the sides and above, or without a number. From as far away as the camera is, both ends of a plate look the same
 * size, so a flat drawing set at an angle is right to a fraction of a pixel.
 */
export function plateOn(sp: Spec, view: StillView, number: string | null | undefined): PlateOn | null {
  const cam = camera(sp, STILLS[view].yaw, STILLS[view].pitch, 1000, 1000), [mx, my] = cam.place(0, 0), focal = cam.place(1, 0)[0] - mx, { w, h } = PLATE;
  const p = sp.look.model.plates.find((q) => cam.facing(q.at as V3, norm(q.n as V3)) > 0.3);
  const art = p ? plateDrawing(number, p.n[0] < 0 ? 0.84 : 0.8, p.rim * 1000) : null;
  if (!p || !art) return null;
  const n = norm(p.n as V3), along = norm(cross([0, 1, 0], n)), up = cross(n, along);
  /** A point of the plate, in millimetres from its top left corner: how far across and up from the middle of the view. */
  const seen = (x: number, y: number): [number, number] => {
    const [u, v] = cam.project(add(p.at as V3, add(mul(along, (x - w / 2) / 1000), mul(up, (h / 2 - y) / 1000))));
    return [(u - mx) / focal, (my - v) / focal];
  };
  const mid = seen(w / 2, h / 2), [l, r, t, b] = [seen(0, h / 2), seen(w, h / 2), seen(w / 2, 0), seen(w / 2, h)];
  const [a, c, d, e] = [(r[0] - l[0]) / w, (r[1] - l[1]) / w, (b[0] - t[0]) / h, (b[1] - t[1]) / h];
  const at = (x: number, y: number) => [mid[0] + (x - w / 2) * a + (y - h / 2) * d, mid[1] + (x - w / 2) * c + (y - h / 2) * e];
  const m = Math.max(0, p.rim * 1000) + 3, ends = [at(-m, -m), at(w + m, -m), at(-m, h + m), at(w + m, h + m)], [us, vs] = [ends.map((q) => q[0]), ends.map((q) => q[1])];
  const box = [Math.min(...us), Math.min(...vs), Math.max(...us), Math.max(...vs)], o = at(0, 0), k = 1e4, f = (v: number) => Math.round(v * k * 1e4) / 1e4;
  return { box, xml: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(box[2] - box[0])} ${f(box[3] - box[1])}"><g transform="matrix(${f(a)},${f(-c)},${f(d)},${f(-e)},${f(o[0] - box[0])},${f(box[3] - o[1])})">${art}</g></svg>` };
}
