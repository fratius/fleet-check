/**
 * A low-poly 3D model of a vehicle, built from the same body spec as the frame outlines, and the maths to place
 * a damage on it.
 *
 * World coordinates are metres: x along the length (0 = front bumper, L = rear), y up from the ground, z across
 * (+ = the vehicle's left side, the driver's side in Europe). The model is drawn as SVG (see van3d.tsx), so it
 * runs the same in Expo Go and on the web.
 */
import { CA, CK, OVERLAY_FILL, buildFrames, fitBox, frameBox, type Frame, type Spec } from './frames';
import { skinOf } from './exact/skin';
import { frameCam, inside, mirrorBox, ray, solid } from './outline';
import { N_ } from './i18n';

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
  const span = spanAt(pts, yy) || [0, sp.L];
  const hw = halfWidth(sp, yy) - 0.03;
  return { p: [front ? span[0] : span[1], yy, clamp(z, -hw, hw)], n: [front ? -1 : 1, 0, 0], approx: false };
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
    const q = at(hi);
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
  const m = mirrorBox(sp), s = f.side === 'left' ? 1 : -1, edge = 0.02;
  if (!m) return null;
  const x = f.part === 'cover' ? m.x0 + (m.x1 - m.x0) * 0.3 : m.x1, t = (x - eye[0]) / (d[0] || 1e-9);
  if (t <= 0) return null;
  const y = eye[1] + d[1] * t, z = s * (eye[2] + d[2] * t);
  if (y < m.y0 - edge || y > m.y1 + edge || z < m.z0 - edge || z > m.z1 + edge) return null;
  return { p: [x, clamp(y, m.y0, m.y1), s * clamp(z, m.z0, m.z1)], n: [f.part === 'cover' ? -1 : 1, 0, 0], approx: false, mirror: f.side! };
}
/** A measured vehicle (Spec.exact): where the ray first meets the measured surface. */
function locateExact(sp: Spec, f: Frame, eye: V3, d: V3): Pos {
  const K = skinOf(sp.exact!), at = (t: number): V3 => add(eye, mul(d, t));
  for (let t = 0.2; t < 14; t += 0.02) {
    if (!K.inside(at(t))) continue;
    let lo = t - 0.02, hi = t;
    for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (K.inside(at(m))) hi = m; else lo = m; }
    const p = at(hi);
    return { p, n: K.normal(p), approx: false };
  }
  // Beside the vehicle: the place on it nearest to the ray.
  let best: V3 = [sp.exact!.L / 2, sp.exact!.H / 2, 0], bestD = Infinity;
  const e = sp.exact!, sides = f.kind === 'front' || f.kind === 'rear' ? [1, -1] : [f.side === 'right' || f.corner?.endsWith('r') ? -1 : 1];
  const near = (p: V3) => { const v = sub(p, eye), t = dot(v, d), q = sub(v, mul(d, t)), l = Math.hypot(...q); if (t > 0 && l < bestD) { bestD = l; best = p; } };
  for (let y = 0.1; y < e.H; y += 0.05) {
    if (f.kind !== 'front' && f.kind !== 'rear') for (let x = 0; x < e.L; x += 0.05) { const z = K.side(x, y); if (z != null) near([x, y, sides[0] * (z - 0.005)]); }
    if (f.kind !== 'side' && f.kind !== 'mirror') for (let z = 0; z < e.W / 2; z += 0.05) for (const s of [1, -1]) {
      const x = f.kind === 'front' || f.corner?.startsWith('f') ? K.front(y, z) : K.rear(y, z);
      if (x != null) near([x, y, s * z]);
    }
  }
  return { p: best, n: K.normal(best), approx: false };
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
  if (!sp.exact || pos.mirror) return pos;
  // On a measured vehicle: the same place, on its real surface.
  const K = skinOf(sp.exact), [x, y, z] = pos.p, a = pos.n, out = z < 0 ? -1 : 1;
  const side = Math.abs(a[2]) > 0.7 ? K.side(x, y) : null, top = a[1] > 0.7 ? K.top(x, z) : null;
  const end = Math.abs(a[0]) > 0.7 ? (a[0] < 0 ? K.front(y, z) : K.rear(y, z)) : null;
  const p: V3 = side != null ? [x, y, out * side] : top != null ? [x, top, z] : end != null ? [end, y, z] : pos.p;
  return { ...pos, p };
}
function byPanel(sp: Spec, panel: string): Pos {
  const t = ` ${panel.toLowerCase()} `;
  const pts = profile(sp), b = sp.b, f = b.face;
  const has = (...w: string[]) => w.some((x) => t.includes(x));
  const side = has(' left') ? 1 : has(' right') ? -1 : 0;
  // A mirror (ver 5): its glass faces back, its cover forward.
  const box = sp.ver >= 5 && has('mirror') ? mirrorBox(sp) : null;
  if (box) {
    const glass = has('glass'), s = side || 1;
    return { p: [glass ? box.x1 : box.x0, (box.y0 + box.y1) / 2, (s * (box.z0 + box.z1)) / 2], n: [glass ? 1 : -1, 0, 0], approx: true, mirror: s > 0 ? 'left' : 'right' };
  }
  const frontWord = has('front', 'bonnet', 'hood', 'windscreen', 'windshield', 'grille', 'headlight', 'head light');
  const rearWord = has('rear', 'back', 'tailgate', 'shutter', 'roller', 'barn', 'tail light', 'taillight', 'boot');
  const low = has('bumper', 'sill', 'step', 'wheel', 'tyre', 'tire', 'arch', 'skirt', 'lower');
  const y = has('roof') ? sp.H : low ? b.sill + 0.18 : has('mirror') ? f.belt + 0.18 : has('window', 'glass', 'windscreen', 'windshield') ? (f.belt + f.glassTop) / 2
    : has('upper', 'top') ? sp.H - 0.25 : (b.sill + f.belt) / 2 + 0.1;
  if (has('roof')) {
    const x = sp.L * (frontWord ? 0.25 : rearWord ? 0.85 : 0.55);
    return { p: [x, topAt(pts, x), side * sp.W * 0.25], n: [0, 1, 0], approx: true };
  }
  if (has('bonnet', 'hood')) {
    const x = Math.max(0.15, b.hood * 0.5), yy = topAt(pts, x);
    return { p: [x, yy, side * sp.W * 0.25], n: norm([-0.35, 1, 0]), approx: true };
  }
  // An end face: bumper ends, rear doors, windscreen, grille, lights, or anything front/rear without a side.
  const endFace = has('windscreen', 'windshield', 'grille', 'headlight', 'tailgate', 'shutter', 'roller', 'rear door', 'back door', 'barn', 'number plate')
    || (has('bumper') && (frontWord || rearWord)) || ((frontWord || rearWord) && !side);
  if (endFace && (frontWord || rearWord)) {
    const corner = has('corner', 'edge');
    const z = side * (corner ? sp.W / 2 - 0.15 : sp.W * 0.25);
    return { ...onEnd(sp, pts, frontWord && !rearWord, y, z), approx: true };
  }
  // A side.
  const wheels = b.wheels;
  const x = has('mirror') ? Math.max(0.3, (b.glass[0]?.[0] ?? 1) - 0.1)
    : has('front wheel', 'front tyre', 'front tire', 'front arch') ? wheels[0]
      : has('rear wheel', 'rear tyre', 'rear tire', 'rear arch') ? wheels[wheels.length - 1]
        : has('sliding door') && b.slide ? b.slide.x + b.slide.w / 2
          : has('wing', 'cab door', 'front door', 'driver door', 'a-pillar') ? Math.min(sp.L * 0.25, (b.doors[0]?.[0] ?? 1) - 0.05)
            : has('rear quarter', 'rear corner', 'quarter') ? sp.L - 0.45
              : frontWord ? sp.L * 0.15 : rearWord ? sp.L * 0.85 : sp.L * 0.55;
  const pos = onSide(sp, pts, x, y, side >= 0);
  if (has('mirror')) pos.p[2] += (side >= 0 ? 1 : -1) * 0.12;
  return { ...pos, approx: true };
}

/** The frame a walk-around photo was taken for: by its label, or by number when the frame set matches. */
export function frameOfPhoto(sp: Spec, photo: { n: number; label: string } | undefined, framesInWalk: number): Frame | null {
  if (!photo) return null;
  const frames = buildFrames(sp);
  return frames.find((f) => f.label === photo.label) || (framesInWalk === frames.length ? frames[photo.n - 1] || null : null);
}

/* ---------- the model ---------- */

export type FaceKind = 'body' | 'glass' | 'wheel' | 'light' | 'dark';
export interface Line3 { pts: V3[]; closed?: boolean; dashed?: boolean; faint?: boolean }
export interface Face3 { key: string; pts: V3[]; n: V3; kind: FaceKind; details: (Line3 | Face3)[] }

/** Points around a circle in a plane parallel to the side (z fixed). */
const ring = (cx: number, cy: number, z: number, r: number, k = 18): V3[] =>
  Array.from({ length: k }, (_, i) => [cx + r * Math.cos((i / k) * Math.PI * 2), cy + r * Math.sin((i / k) * Math.PI * 2), z] as V3);

/** Builds the faces of the model: two side panels, a strip for each edge of the profile, glass, wheels, lights. */
export function vanMesh(sp: Spec): Face3[] {
  const b = sp.b, f = b.face, pts = profile(sp), n = pts.length;
  const hw = (y: number) => halfWidth(sp, y);
  // Outward normal of each profile edge, from the polygon's winding (works for the notched box and pickup shapes).
  const area = pts.reduce((s, p, i) => { const q = pts[(i + 1) % n]; return s + (p[0] * q[1] - q[0] * p[1]); }, 0);
  const sign = area > 0 ? 1 : -1;
  const faces: Face3[] = [];
  const sideDetails = (left: boolean): (Line3 | Face3)[] => {
    const z = (y: number, out = 0.004) => (left ? 1 : -1) * (hw(y) + out);
    const d: (Line3 | Face3)[] = [];
    d.push({ key: `glass-${left}`, kind: 'glass', n: [0, 0, left ? 1 : -1], details: [], pts: b.glass.map(([x, y]) => [x, y, z(y)] as V3) });
    b.doors.forEach(([x, y]) => d.push({ pts: [[x, b.sill + 0.04, z(b.sill)], [x, y, z(y)]] }));
    if (b.slide && sp.slide[left ? 'left' : 'right'] !== 'no' && (sp.body === 'compact' || sp.body === 'mid' || sp.body === 'large')) {
      const s = b.slide, y0 = b.sill + 0.06;
      d.push({ closed: true, dashed: sp.slide[left ? 'left' : 'right'] === 'unknown',
        pts: [[s.x, y0, z(y0)], [s.x + s.w, y0, z(y0)], [s.x + s.w, s.top, z(s.top)], [s.x, s.top, z(s.top)]] });
    }
    b.wheels.forEach((x, i) => {
      const zz = (left ? 1 : -1) * (sp.W / 2 + 0.02);
      d.push({ key: `wheel-${left}-${i}`, kind: 'wheel', n: [0, 0, left ? 1 : -1], pts: ring(x, b.r, zz, b.r), details: [{ pts: ring(x, b.r, zz, b.r * 0.45, 12), closed: true, faint: true }] });
    });
    return d;
  };
  for (const left of [true, false]) {
    const z = (y: number) => (left ? 1 : -1) * hw(y);
    faces.push({ key: left ? 'left' : 'right', kind: 'body', n: [0, 0, left ? 1 : -1], pts: pts.map(([x, y]) => [x, y, z(y)] as V3), details: sideDetails(left) });
  }
  // The windscreen: the front edge that covers most of the band between the belt line and the top of the glass.
  const overlap = (i: number, a: number, c: number) => {
    const p = pts[i], q = pts[(i + 1) % n];
    return Math.max(0, Math.min(c, Math.max(p[1], q[1])) - Math.max(a, Math.min(p[1], q[1])));
  };
  const pick = (front: boolean) => {
    let best = -1, bestV = 0.15;
    for (let i = 0; i < n; i++) {
      const mx = (pts[i][0] + pts[(i + 1) % n][0]) / 2;
      if (front ? mx > sp.L * 0.4 : mx < sp.L * 0.6) continue;
      const v = overlap(i, f.belt, f.glassTop);
      if (v > bestV) { bestV = v; best = i; }
    }
    return best;
  };
  const screen = pick(true), rearGlass = f.rearKind === 'greenhouse' ? pick(false) : -1;
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const e: P2 = [q[0] - p[0], q[1] - p[1]];
    const nn = norm([sign * e[1], -sign * e[0], 0]);
    const quad: V3[] = [[p[0], p[1], hw(p[1])], [q[0], q[1], hw(q[1])], [q[0], q[1], -hw(q[1])], [p[0], p[1], -hw(p[1])]];
    const details: (Line3 | Face3)[] = [];
    if (i === screen || i === rearGlass) {
      const at = (t: number, s: number): V3 => { const y = p[1] + e[1] * t; const lift = mul(nn, 0.004); return add([p[0] + e[0] * t, y, s * (hw(y) - 0.1)], lift); };
      details.push({ key: `glass-${i}`, kind: 'glass', n: nn, details: [], pts: [at(0.08, 1), at(0.92, 1), at(0.92, -1), at(0.08, -1)] });
    }
    faces.push({ key: `edge-${i}`, kind: nn[1] < -0.7 ? 'dark' : 'body', n: nn, pts: quad, details });
  }
  // Lights, bumper line and rear doors, drawn on the end strips they sit on.
  const endAt = (front: boolean, y: number) => {
    let idx = -1;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      if ((p[1] - y) * (q[1] - y) > 0 || p[1] === q[1]) continue;
      const x = p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]);
      const span = spanAt(pts, y);
      if (span && Math.abs(x - (front ? span[0] : span[1])) < 1e-6) idx = i;
    }
    return idx;
  };
  const attach = (front: boolean, y: number, item: Line3 | Face3) => {
    const i = endAt(front, y);
    const face = faces.find((x) => x.key === `edge-${i}`);
    if (face) face.details.push(item);
  };
  const endPoint = (front: boolean, y: number, z: number): V3 => {
    const span = spanAt(pts, y) || [0, sp.L];
    return [front ? span[0] - 0.006 : span[1] + 0.006, y, z];
  };
  const lightY = f.belt - 0.2, lw = Math.min(0.32, sp.W * 0.17);
  for (const s of [1, -1]) {
    const z0 = s * (hw(lightY) - 0.06), z1 = s * (hw(lightY) - 0.06 - lw);
    attach(true, lightY, { key: `hl${s}`, kind: 'light', n: [-1, 0, 0], details: [],
      pts: [endPoint(true, lightY - 0.07, z0), endPoint(true, lightY - 0.07, z1), endPoint(true, lightY + 0.07, z1), endPoint(true, lightY + 0.07, z0)] });
    const ty = f.rearKind === 'greenhouse' ? f.belt - 0.18 : b.sill + 0.55;
    const tz0 = s * (hw(ty) - 0.04), tz1 = s * (hw(ty) - 0.04 - 0.12);
    attach(false, ty, { key: `tl${s}`, kind: 'light', n: [1, 0, 0], details: [],
      pts: [endPoint(false, ty - 0.14, tz0), endPoint(false, ty - 0.14, tz1), endPoint(false, ty + 0.14, tz1), endPoint(false, ty + 0.14, tz0)] });
  }
  // The mirrors (their damage has a place to sit since ver 5): the cover ahead, the glass behind, the outer edge.
  const box = sp.ver >= 5 ? mirrorBox(sp) : null;
  if (box) for (const s of [1, -1]) {
    const { x0, x1, y0, y1, z0, z1 } = box, id = s > 0 ? 'left' : 'right', q = (x: number, y: number, z: number): V3 => [x, y, s * z], i = 0.025;
    faces.push({ key: `mirror-${id}-cover`, kind: 'dark', n: [-1, 0, 0], pts: [q(x0, y0, z0), q(x0, y0, z1), q(x0, y1, z1), q(x0, y1, z0)], details: [] });
    faces.push({ key: `mirror-${id}-edge`, kind: 'dark', n: [0, 0, s], pts: [q(x0, y0, z1), q(x1, y0, z1), q(x1, y1, z1), q(x0, y1, z1)], details: [] });
    faces.push({ key: `mirror-${id}-top`, kind: 'dark', n: [0, 1, 0], pts: [q(x0, y1, z0), q(x1, y1, z0), q(x1, y1, z1), q(x0, y1, z1)], details: [] });
    faces.push({ key: `mirror-${id}-glass`, kind: 'dark', n: [1, 0, 0], pts: [q(x1, y0, z0), q(x1, y0, z1), q(x1, y1, z1), q(x1, y1, z0)],
      details: [{ key: `mirror-${id}-pane`, kind: 'light', n: [1, 0, 0], details: [], pts: [q(x1 + 0.004, y0 + i, z0 + i), q(x1 + 0.004, y0 + i, z1 - i), q(x1 + 0.004, y1 - i, z1 - i), q(x1 + 0.004, y1 - i, z0 + i)] }] });
  }
  const bumperY = b.sill + 0.24;
  for (const front of [true, false]) {
    attach(front, bumperY, { pts: [endPoint(front, bumperY, hw(bumperY) - 0.02), endPoint(front, bumperY, -hw(bumperY) + 0.02)], faint: true });
  }
  if (sp.rear === 'barn') {
    const y0 = b.sill + 0.3, y1 = Math.min(sp.H - 0.12, f.rearKind === 'greenhouse' ? f.belt : sp.H - 0.12), ym = (y0 + y1) / 2;
    attach(false, ym, { pts: [endPoint(false, y0, 0), endPoint(false, Math.min(y1, ym + 0.6), 0)] });
  } else if (sp.rear === 'roller') {
    for (let y = b.sill + 0.5; y < sp.H - 0.2; y += 0.3) attach(false, y, { pts: [endPoint(false, y, hw(y) - 0.1), endPoint(false, y, -hw(y) + 0.1)], faint: true });
  }
  return faces;
}

/* ---------- camera ---------- */

/** The same camera for the 3D model (components/model3d): where it is and looks, its field of view up and down (degrees), and the window of its whole picture that shows: the picture's size and the window's corner in it. */
export interface Shot { eye: V3; at: V3; fov: number; full: [number, number]; off: [number, number] }
export interface Cam { project(p: V3): [number, number, number]; eye: V3; facing(p: V3, n: V3): number; shot: Shot }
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
 * A perspective camera looking at the middle of the vehicle from `yaw` around it and `pitch` above it, sized so
 * the whole vehicle fits a w x h box at any angle. A measured vehicle (with its 3D model) is seen from nearer, and
 * fills the box from every side.
 */
export function camera(sp: Spec, yaw: number, pitch: number, w: number, h: number, zoom = WHOLE): Cam {
  const e = sp.exact;
  const center: V3 = [sp.L / 2, e ? e.model.mid : sp.H * 0.45, 0];
  const R = Math.max(sp.L, 3.5) * (e ? 2 : 2.8);
  const dir: V3 = [Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)];
  const eye = add(center, mul(dir, R));
  const fwd = norm(sub(center, eye));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  // Fit the widest the vehicle can look at this tilt, so its size doesn't change while it turns.
  const D = Math.hypot(sp.L, sp.W);
  const tall = sp.H * Math.cos(pitch) + D * Math.sin(pitch);
  let focal = Math.min((0.86 * w * R) / D, (0.78 * h * R) / tall), mx = w / 2, my = h * 0.52;
  if (e) {
    // As big as the box round it (with its mirrors) looks from here, in the middle of the room below the view buttons.
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const px of [0, sp.L]) for (const py of [0, sp.H]) for (const pz of [e.mirror.z1, -e.mirror.z1]) {
      const d = sub([px, py, pz], eye), z = dot(d, fwd), u = dot(d, right) / z, v = dot(d, up) / z;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const top = 40, room = h - top - 28;
    focal = Math.min((0.97 * w) / (u1 - u0), room / (v1 - v0));
    mx = w / 2 - (focal * (u0 + u1)) / 2;
    my = top + room / 2 + (focal * (v0 + v1)) / 2;
  }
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
  };
}

/** Whether the body stands between the eye and a point beside it: a mirror on the far side, or behind the cab. */
export function behindBody(sp: Spec, p: V3, eye: V3): boolean {
  const d = norm(sub(eye, p)), K = sp.exact ? skinOf(sp.exact) : null, S = solid(sp);
  for (let t = 0.06; t < sp.L + 1; t += 0.06) {
    const q = add(p, mul(d, t));
    if (K ? K.inside(q) : inside(S, q, 0)) return true;
  }
  return false;
}
/**
 * Whether a place shows from where the camera is. A mirror stands out beside the vehicle, so what's on its cover also
 * shows straight from its own side, and what's on its glass too: only from the other end, or behind the body, it doesn't
 * (blind test, 23 Dec 2026: a scratched cover had no dot in the side view, with the mirror in plain sight).
 */
export function shows(sp: Spec, pos: Pos, cam: { eye: V3; facing(p: V3, n: V3): number }): boolean {
  const f = cam.facing(pos.p, pos.n);
  return pos.mirror ? f > -0.35 && !behindBody(sp, pos.p, cam.eye) : f >= 0.08;
}
/** The yaw that shows a place best: a mirror from its own side (straight from the front or rear the van hides it), anything else straight on. */
export function yawTo(pos: Pos) {
  return pos.mirror ? Math.atan2(pos.mirror === 'left' ? 0.66 : -0.66, 0.75 * pos.n[0]) : yawFacing(pos.n);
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
