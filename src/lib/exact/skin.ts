/** The surface of a vehicle's body (Look.skin): is a point inside it, and which way does the surface face there. */
import type { Look } from './types';

type V3 = [number, number, number];
export const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function bytes(s: string): Uint8Array {
  const n = Math.floor((s.replace(/=+$/, '').length * 3) / 4), out = new Uint8Array(n);
  let acc = 0, bits = 0, k = 0;
  for (const c of s) {
    const v = B64.indexOf(c);
    if (v < 0) break;
    acc = (acc << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; if (k < n) out[k++] = (acc >> bits) & 255; }
  }
  return out;
}

export interface Skin {
  /** How far out the side is at (x, y), or null where there is no body. */
  side(x: number, y: number): number | null;
  /** Where the front and the rear are at (y, |z|), and how high the top is at (x, |z|). */
  front(y: number, z: number): number | null;
  rear(y: number, z: number): number | null;
  top(x: number, z: number): number | null;
  inside(p: V3): boolean;
  /** The outward direction of the surface nearest to a point on it. */
  normal(p: V3): V3;
}

const made = new WeakMap<Look, Skin>();
export function skinOf(e: Look): Skin {
  const hit = made.get(e);
  if (hit) return hit;
  const { step, halfW, depth, cols: [nx, nz] } = e.skin;
  const grid = (data: string, cols: number, from: number, to: number) => {
    const v = bytes(data), rows = Math.floor(v.length / cols);
    /** Between the four values round the place; where some are missing, the ones there are, if the nearest is one. */
    return (r: number, c: number): number | null => {
      const y = r / step, x = c / step, i = Math.floor(y), j = Math.floor(x);
      if (y < -0.5 || x < -0.5 || y > rows - 0.5 || x > cols - 0.5) return null;
      const near = v[Math.min(rows - 1, Math.max(0, Math.round(y))) * cols + Math.min(cols - 1, Math.max(0, Math.round(x)))];
      if (!near) return null;
      let sum = 0, w = 0;
      for (const [a, b] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) {
        const q = a < 0 || b < 0 || a >= rows || b >= cols ? 0 : v[a * cols + b];
        if (!q) continue;
        const k = (1 - Math.abs(y - a)) * (1 - Math.abs(x - b));
        sum += k * q; w += k;
      }
      const q = w > 1e-6 ? sum / w : near;
      return from + ((q - 1) / 254) * (to - from);
    };
  };
  const S = grid(e.skin.side, nx, 0, halfW), F = grid(e.skin.front, nz, 0, depth), R = grid(e.skin.rear, nz, 0, depth), T = grid(e.skin.top, nx, 0, e.H);
  const side = (x: number, y: number) => S(y, x), front = (y: number, z: number) => F(y, Math.abs(z));
  const rear = (y: number, z: number) => { const d = R(y, Math.abs(z)); return d == null ? null : e.L - d; };
  const top = (x: number, z: number) => T(Math.abs(z), x);
  /** How deep a point is behind each of the four surfaces (negative outside), null where one has nothing. */
  const depths = (p: V3) => {
    const [x, y] = p, z = Math.abs(p[2]);
    const s = side(x, y), f = front(y, z), r = rear(y, z), t = top(x, z);
    return [s == null ? null : s - z, f == null ? null : x - f, r == null ? null : r - x, t == null ? null : t - y];
  };
  const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const slope = (fn: (d: number) => number | null) => {
    const a = fn(-step), m = fn(0), b = fn(step);
    if (a != null && b != null) return (b - a) / (2 * step);
    if (m != null && b != null) return (b - m) / step;
    return m != null && a != null ? (m - a) / step : 0;
  };
  const skin: Skin = {
    side, front, rear, top,
    inside: (p) => depths(p).every((v) => v != null && v > 0),
    normal(p) {
      const [x, y] = p, z = Math.abs(p[2]), out = p[2] < 0 ? -1 : 1;
      const facing: (() => V3)[] = [
        () => norm([-slope((h) => side(x + h, y)), -slope((h) => side(x, y + h)), out]),
        () => norm([-1, slope((h) => front(y + h, z)), out * slope((h) => front(y, z + h))]),
        () => norm([1, -slope((h) => rear(y + h, z)), -out * slope((h) => rear(y, z + h))]),
        () => norm([-slope((h) => top(x + h, z)), 1, -out * slope((h) => top(x, z + h))]),
      ];
      // The surface it is on. Where two meet, or one is so steep that both have it, the one that sees it most squarely;
      // at an edge that stands out (a step, a bumper) only some of the four know the place.
      const d = depths(p).map((v) => v ?? 9), least = Math.min(...d);
      let best: V3 = [0, 0, out], most = 0;
      facing.forEach((n, k) => { if (d[k] > least + 0.03 || d[k] === 9) return; const q = n(), square = Math.abs(q[[2, 0, 0, 1][k]]); if (square > most) { most = square; best = q; } });
      return best;
    },
  };
  made.set(e, skin);
  return skin;
}
