/**
 * Reads the frames that were drawn from a vehicle's 3D model (Drawn, one file per vehicle in this folder): both sides, a
 * sliding door only where the van has one, and for the same van under another name no lights, no grille and no edge of
 * the front bumper, which ends at the lights: they look different there (product owner, 2026-12-28).
 */
import { B64 } from './skin';
import type { Drawn, Exact, ExactFrame, Look } from './types';

/** `own`: it is the model's own make; which sides have a sliding door. */
export interface Has { own: boolean; doorL: boolean; doorR: boolean }

const FACE = new Set(['headlights', 'taillights', 'grille', 'bumper_front']);
const LINE = /^([a-z_]+)([<>]?)(?:\*([-\d,]*))?([!:])(.*)$/;

/** Whole numbers written in base64: five bits a letter, the lowest first, a number's last bit is its sign (as in a source map). */
function numbers(s: string): number[] {
  const out: number[] = [];
  let v = 0, at = 0;
  for (const c of s) {
    const k = B64.indexOf(c);
    v |= (k & 31) << at;
    if (k & 32) { at += 5; continue; }
    out.push(v & 1 ? -(v >> 1) : v >> 1);
    v = at = 0;
  }
  return out;
}

function linesOf(f: Drawn['frames'][string], right: boolean, door: boolean, own: boolean): [string, string][] {
  const wide = f.land ? 4000 : 3000, at = (x: number, y: number) => `${(right ? wide - x : x) / 10} ${y / 10}`, out: [string, string][] = [];
  for (const one of f.lines.split('|')) {
    const [, kind, only, ends, close, points] = LINE.exec(one)!;
    if (only === (right ? '<' : '>') || (kind === 'slide' && !door) || (!own && FACE.has(kind))) continue;
    const n = numbers(points);
    let x = 0, y = 0, d = '';
    for (let i = 0; i < n.length; i += 2) { x += n[i]; y += n[i + 1]; d += (!i ? 'M' : i % 6 === 2 ? 'C' : ' ') + at(x, y); }
    // Without the light it ended at, it goes on to the next line.
    const [x0, y0, x1, y1] = own || !ends ? [] : ends.split(',');
    if (x0) d = `M${at(+x0, +y0)}L${d.slice(1)}`;
    if (x1) d += `L${at(+x1, +y1)}`;
    out.push([kind, close === '!' ? d + 'Z' : d]);
  }
  return out;
}
function frameOf(f: Drawn['frames'][string], right: boolean, door: boolean, own: boolean): ExactFrame {
  const across = (v: number[]) => (right ? [v[0], v[1], -v[2]] : v);
  // (The lines only when the frame is drawn: a list of vans asks for every one of them.)
  let lines: [string, string][] | null = null;
  return { land: f.land, dist: f.dist, eye: across(f.eye), fwd: across(f.fwd), du: right ? -f.du : f.du, dv: f.dv, get lines() { return (lines ??= linesOf(f, right, door, own)); } };
}

const made = new Map<string, Exact>();
/** The frames `d` (kept under `name`) of a look, for a van that has these doors. */
export function exactOf(name: string, look: Look, d: Drawn, has: Has): Exact {
  const key = `${name} ${has.own} ${has.doorL} ${has.doorR}`;
  let e = made.get(key);
  if (e) return e;
  const frames: Record<string, ExactFrame> = {};
  for (const [place, f] of Object.entries(d.frames)) {
    if (place === 'door') continue;
    const one = (right: boolean) => { const door = right ? has.doorR : has.doorL; return frameOf((door && place === 'left-1' && d.frames.door) || f, right, door, has.own); };
    frames[place] = one(false);
    if (place !== 'front' && place !== 'rear') frames[place.startsWith('left') ? place.replace('left', 'right') : place.replace('l', 'r')] = one(true);
  }
  made.set(key, (e = { ...look, from: look, gap: d.gap, sections: d.sections, frames, ...(d.roof ? { roof: d.roof } : {}) }));
  return e;
}
