/**
 * Which vehicles have exact frames and a 3D model. A new one: measure it, write its file with tools beside the page
 * "Fratius frames" (AGENTS.md), and add its line here.
 */
import { Q3_SPORTBACK } from './q3-sportback';
import type { Exact } from './types';
import { VITO } from './vito';

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** The measured vehicle for a class, make and model, or null. `fam`: its van family (lib/shape.ts). */
export function exactFor(cls: string, make: string | null | undefined, model: string | null | undefined, fam: string | null, roof: string): Exact | null {
  const s = plain(`${make || ''} ${model || ''}`);
  // The long Vito with the normal roof (the family has no other length; the V-Class has the same body).
  if (cls === 'midsize_van' && fam === 'vito' && roof !== 'high') return VITO;
  // Only the Sportback: the ordinary Q3 has another roof and rear.
  if ((cls === 'suv' || cls === 'car') && /\bq3\b/.test(s) && /sportback/.test(s)) return Q3_SPORTBACK;
  return null;
}

export type { Exact, ExactFrame, MirrorBox } from './types';
