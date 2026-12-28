/**
 * Which vehicles have walk-around frames drawn from a 3D model of them (AGENTS.md, "Exact frames"): the Vito and the
 * Q3 Sportback since 23 Dec 2026, every other vehicle with its own model since 28 Dec 2026 (Spec.ver 6).
 */
import type { Shown } from '../looks/registry';
import { FRAMES as AMAROK } from './amarok';
import { FRAMES as BERLINGO_LONG } from './berlingo-long';
import { FRAMES as BERLINGO } from './berlingo';
import { FRAMES as BUZZ_2 } from './buzz-2';
import { FRAMES as BUZZ } from './buzz';
import { FRAMES as CADDY_LONG } from './caddy-long';
import { FRAMES as CADDY } from './caddy';
import { FRAMES as CONNECT_LONG } from './connect-long';
import { FRAMES as CONNECT } from './connect';
import { FRAMES as CRAFTER_LONG } from './crafter-long';
import { FRAMES as CRAFTER } from './crafter';
import { FRAMES as CUSTOM_LONG } from './custom-long';
import { FRAMES as CUSTOM } from './custom';
import { FRAMES as DAILY_LONG } from './daily-long';
import { FRAMES as DAILY } from './daily';
import { FRAMES as DAILYBOX } from './dailybox';
import { exactOf } from './drawn';
import { FRAMES as DUCATO_L2 } from './ducato-l2';
import { FRAMES as DUCATO_LONG } from './ducato-long';
import { FRAMES as DUCATO } from './ducato';
import { FRAMES as EDV_LONG } from './edv-long';
import { FRAMES as EDV } from './edv';
import { FRAMES as EXPERT_LONG } from './expert-long';
import { FRAMES as EXPERT } from './expert';
import { FRAMES as GOLF } from './golf';
import { FRAMES as IGNIS } from './ignis';
import { FRAMES as KANGOO_LONG } from './kangoo-long';
import { FRAMES as KANGOO } from './kangoo';
import { FRAMES as MASTER_L4 } from './master-l4';
import { FRAMES as MASTER_LONG } from './master-long';
import { FRAMES as MASTER } from './master';
import { Q3_SPORTBACK } from './q3-sportback';
import { FRAMES as SPRINTER_LONG } from './sprinter-long';
import { FRAMES as SPRINTER_RWD } from './sprinter-rwd';
import { FRAMES as SPRINTER } from './sprinter';
import { FRAMES as T6_LONG } from './t6-long';
import { FRAMES as T6 } from './t6';
import { FRAMES as TRAFIC_LONG } from './trafic-long';
import { FRAMES as TRAFIC } from './trafic';
import { FRAMES as TRANSIT_H2 } from './transit-h2';
import { FRAMES as TRANSIT_LONG } from './transit-long';
import { FRAMES as TRANSIT } from './transit';
import { FRAMES as TRANSITBOX } from './transitbox';
import { FRAMES as TRANSPORTER_LONG } from './transporter-long';
import { FRAMES as TRANSPORTER } from './transporter';
import type { Drawn, Exact } from './types';
import { VITO } from './vito';

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** The measured vehicle for a class, make and model, or null. `fam`: its van family (lib/shape.ts). */
export function exactFor(cls: string, make: string | null | undefined, model: string | null | undefined, fam: string | null, roof: string): Exact | null {
  const s = plain(`${make || ''} ${model || ''}`);
  // The long Vito with the normal roof (the family has no other length; the V-Class has the same body).
  if (cls === 'midsize_van' && fam === 'vito' && roof !== 'high') return VITO;
  // Only the Sportback: the ordinary Q3 has another roof and rear.
  if ((cls === 'suv' || cls === 'car') && /\bq3\b/.test(s) && /sportback/.test(s)) return Q3_SPORTBACK;
  return null;
}

/** The frames of each of the app's 3D models (by Look.id), one file each, written by a program. */
const DRAWN: Record<string, { of: Drawn; roof?: number }> = {
  // Large vans, by their roof as the makers count it (H1, H2 …): the models have the usual one, and only that one gets their frames.
  'sprinter-rwd': { of: SPRINTER_RWD, roof: 2 }, 'sprinter-long': { of: SPRINTER_LONG, roof: 2 }, sprinter: { of: SPRINTER, roof: 2 },
  'transit-long': { of: TRANSIT_LONG, roof: 3 }, crafter: { of: CRAFTER, roof: 3 }, 'crafter-long': { of: CRAFTER_LONG, roof: 3 },
  'ducato-l2': { of: DUCATO_L2, roof: 2 }, ducato: { of: DUCATO, roof: 2 }, 'ducato-long': { of: DUCATO_LONG, roof: 2 },
  master: { of: MASTER, roof: 2 }, 'master-long': { of: MASTER_LONG, roof: 2 }, 'master-l4': { of: MASTER_L4, roof: 2 },
  daily: { of: DAILY, roof: 2 }, 'daily-long': { of: DAILY_LONG, roof: 2 },
  // Mid-size vans with the normal roof.
  custom: { of: CUSTOM, roof: 1 }, 'custom-long': { of: CUSTOM_LONG, roof: 1 }, t6: { of: T6, roof: 1 }, 't6-long': { of: T6_LONG, roof: 1 },
  transporter: { of: TRANSPORTER, roof: 1 }, 'transporter-long': { of: TRANSPORTER_LONG, roof: 1 }, buzz: { of: BUZZ, roof: 1 },
  trafic: { of: TRAFIC, roof: 1 }, 'trafic-long': { of: TRAFIC_LONG, roof: 1 }, expert: { of: EXPERT, roof: 1 },
  'expert-long': { of: EXPERT_LONG, roof: 1 },
  caddy: { of: CADDY }, 'caddy-long': { of: CADDY_LONG }, connect: { of: CONNECT }, 'connect-long': { of: CONNECT_LONG }, berlingo: { of: BERLINGO },
  'berlingo-long': { of: BERLINGO_LONG }, kangoo: { of: KANGOO }, 'kangoo-long': { of: KANGOO_LONG }, edv: { of: EDV }, 'edv-long': { of: EDV_LONG },
  transitbox: { of: TRANSITBOX }, dailybox: { of: DAILYBOX }, amarok: { of: AMAROK }, golf: { of: GOLF }, ignis: { of: IGNIS },
};
/** Two models have a second set: the Transit's of 6.0 m, by its roof, and the ID. Buzz's, by the class it was saved as. */
const TRANSITS: Record<number, Drawn> = { 2: TRANSIT_H2, 3: TRANSIT };

/**
 * The frames drawn from a vehicle's own 3D model, or null: a vehicle without one, of another generation or length, or
 * with another roof keeps the outlines of its class (product owner, 2026-12-28). The same van under another name (Boxer,
 * TGE) gets them without the lines that are its own maker's; a car, an SUV or a pickup only under its own name.
 */
export function drawnFor(cls: string, v: { model?: string | null; roof: string }, shown: Shown, slide: { left: string; right: string }): Exact | null {
  const { look, own, same } = shown, large = cls === 'large_van' || cls === 'large_van_long', mid = cls === 'midsize_van';
  if (!same || (!own && !large && !mid && cls !== 'compact_van')) return null;
  if ((large && v.roof === 'low') || (mid && v.roof === 'high')) return null;
  const said = large || mid ? Number(/\b(?:l\d ?)?h([1-4])\b/.exec(plain(v.model || ''))?.[1]) || null : null;
  const has = { own, doorL: slide.left === 'yes', doorR: slide.right !== 'no' };
  // (The Transit of 6.0 m comes with both: the lower one, unless its name says H3.)
  if (look.id === 'transit') return TRANSITS[said ?? 2] ? exactOf(`transit-h${said ?? 2}`, look, TRANSITS[said ?? 2], has) : null;
  if (look.id === 'buzz' && !mid) return exactOf('buzz-2', look, BUZZ_2, has);
  const d = DRAWN[look.id];
  return d && (!said || said === d.roof) ? exactOf(look.id, look, d.of, has) : null;
}

export type { Exact, ExactFrame, MirrorBox } from './types';
