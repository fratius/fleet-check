/**
 * How each vehicle looks on its page and in the Fleet list: which 3D model it gets (AGENTS.md, "3D models"). Every
 * vehicle has one: its own where there is one (lib/looks/which.ts), in the length that fits, else the one closest in
 * size and shape (`own` false: the picture says so).
 */
import { Q3_SPORTBACK } from '../exact/q3-sportback';
import type { Look } from '../exact/types';
import { VITO } from '../exact/vito';
import { AMAROK } from './amarok';
import { BERLINGO } from './berlingo';
import { BERLINGO_LONG } from './berlingo-long';
import { BUZZ } from './buzz';
import { CADDY } from './caddy';
import { CADDY_LONG } from './caddy-long';
import { CONNECT } from './connect';
import { CONNECT_LONG } from './connect-long';
import { CRAFTER } from './crafter';
import { CRAFTER_LONG } from './crafter-long';
import { CUSTOM } from './custom';
import { CUSTOM_LONG } from './custom-long';
import { DAILY } from './daily';
import { DAILY_LONG } from './daily-long';
import { DAILYBOX } from './dailybox';
import { DUCATO } from './ducato';
import { DUCATO_L2 } from './ducato-l2';
import { DUCATO_LONG } from './ducato-long';
import { EDV } from './edv';
import { EDV_LONG } from './edv-long';
import { EXPERT } from './expert';
import { EXPERT_LONG } from './expert-long';
import { GOLF } from './golf';
import { IGNIS } from './ignis';
import { KANGOO } from './kangoo';
import { KANGOO_LONG } from './kangoo-long';
import { MASTER } from './master';
import { MASTER_L4 } from './master-l4';
import { MASTER_LONG } from './master-long';
import { SPRINTER } from './sprinter';
import { SPRINTER_LONG } from './sprinter-long';
import { SPRINTER_RWD } from './sprinter-rwd';
import { T6 } from './t6';
import { T6_LONG } from './t6-long';
import { TRAFIC } from './trafic';
import { TRAFIC_LONG } from './trafic-long';
import { TRANSIT } from './transit';
import { TRANSIT_LONG } from './transit-long';
import { TRANSITBOX } from './transitbox';
import { TRANSPORTER } from './transporter';
import { TRANSPORTER_LONG } from './transporter-long';
import { whichModel, yearOf } from './which';

/**
 * The models of each vehicle, shortest first; which one when nobody said how long it is (`usual`, counted from 0; an
 * extra-long large van gets the longest); and the length of its versions in metres, as the maker counts them (L1, L2 …).
 */
interface Kind { of: Look[]; usual?: number; l?: number[] }
const KINDS: Record<string, Kind> = {
  sprinter: { of: [SPRINTER_RWD, SPRINTER_LONG], l: [5.27, 5.93, 6.97, 7.37] },
  transit: { of: [TRANSIT, TRANSIT_LONG], l: [5.0, 5.53, 5.98, 6.7] },
  crafter: { of: [CRAFTER, CRAFTER_LONG], l: [5.99, 5.99, 5.99, 6.84, 7.39] },
  ducato: { of: [DUCATO_L2, DUCATO, DUCATO_LONG], usual: 1, l: [4.96, 5.41, 6.0, 6.36] },
  master: { of: [MASTER, MASTER_LONG, MASTER_L4], usual: 1, l: [5.08, 5.58, 6.23, 6.88] },
  daily: { of: [DAILY, DAILY_LONG], l: [5.04, 5.65, 6.05, 7.23, 7.63] },
  vito: { of: [VITO] },
  custom: { of: [CUSTOM, CUSTOM_LONG], l: [5.05, 5.45] },
  t6: { of: [T6, T6_LONG], l: [4.9, 5.3] },
  transporter: { of: [TRANSPORTER, TRANSPORTER_LONG], l: [5.05, 5.45] },
  buzz: { of: [BUZZ], l: [4.71, 4.96] },
  trafic: { of: [TRAFIC, TRAFIC_LONG], l: [5.0, 5.4] },
  expert: { of: [EXPERT, EXPERT_LONG], l: [4.61, 4.98, 5.33] },
  caddy: { of: [CADDY, CADDY_LONG], l: [4.5, 4.85] },
  connect: { of: [CONNECT, CONNECT_LONG], l: [4.5, 4.85] },
  berlingo: { of: [BERLINGO, BERLINGO_LONG], l: [4.4, 4.75] },
  kangoo: { of: [KANGOO, KANGOO_LONG], l: [4.49, 4.91] },
  edv: { of: [EDV, EDV_LONG], usual: 1, l: [6.31, 7.06] },
  transitbox: { of: [TRANSITBOX] },
  dailybox: { of: [DAILYBOX] },
  amarok: { of: [AMAROK] },
  golf: { of: [GOLF] },
  ignis: { of: [IGNIS] },
  q3: { of: [Q3_SPORTBACK] },
};
/** For a vehicle without its own: what stands in for its class, shortest first. */
const NEAREST: Record<string, Kind> = {
  car: { of: [IGNIS, GOLF], usual: 1 },
  suv: { of: [IGNIS, Q3_SPORTBACK], usual: 1 },
  pickup: { of: [AMAROK] },
  compact_van: { of: [BERLINGO, BERLINGO_LONG], l: [4.4, 4.75] },
  midsize_van: { of: [T6, VITO, CUSTOM_LONG], usual: 1, l: [4.9, 5.3] },
  large_van: { of: [DUCATO_L2, SPRINTER_RWD, SPRINTER_LONG], usual: 1, l: [5.0, 5.5, 6.0, 6.8] },
  step_van: { of: [EDV, EDV_LONG], usual: 1 },
  box_truck: { of: [DAILYBOX] },
};
NEAREST.large_van_long = NEAREST.large_van;
/** Every model of the app (tests/model3d.test.mjs). */
export const LOOKS: Look[] = [...new Set([...Object.values(KINDS).flatMap((k) => k.of), SPRINTER])];

/** City cars, up to about 3.9 m: closer to the small car than to the usual one. */
const SMALL_CAR = /\b(up!?|panda|500e?|aygo|twingo|spring|i10|picanto|10[78]|c1|citigo|mii|smart|fortwo|forfour|swift|adam|karl|ka\+?|e\.?go|jimny)(?!\w)/;

/** What of a vehicle's record says how it looks (Vehicle in lib/types.ts). */
export interface LookOf { make?: string | null; model?: string | null; lengthM?: number | null; modelYear?: number | null; firstReg?: string | null }
export interface Shown {
  look: Look; own: boolean;
  /** The model's years, when only the generation is another one ("2010–2024"). */
  years?: string;
  /** The model has the vehicle's own body: the same van (also under another name), generation and length (lib/exact/registry.ts). */
  same: boolean;
}

/** The look for a vehicle of this class. */
export function lookFor(cls: string, v: LookOf): Shown {
  const s = `${v.make || ''} ${v.model || ''}`.toLowerCase(), has = (re: RegExp) => re.test(s);
  const { type, own, years } = whichModel(cls, v.make, v.model, yearOf(v));
  const kind = (type && KINDS[type]) || NEAREST[cls] || NEAREST.large_van;
  // Its length: the one on record, else what the model's name says ("L3"). A number that isn't the length of any version
  // this vehicle is built in is wrong, so it isn't used (blind test, 28 Dec 2026: an EDV 700 of 5.93 m).
  const n = kind.l ? [1, 2, 3, 4, 5].find((k) => has(new RegExp(`\\bl${k}(h\\d)?\\b`))) : undefined;
  let metres = v.lengthM && v.lengthM > 2.5 && v.lengthM < 9 ? v.lengthM : null;
  if (metres && type && kind.l) { const made = kind.l.reduce((a, b) => (Math.abs(b - metres!) < Math.abs(a - metres!) ? b : a)); metres = Math.abs(made - metres) <= 0.2 ? made : null; }
  if (!metres && n) metres = kind.l![Math.min(n, kind.l!.length) - 1];
  // The first eSprinter (until 2023) is a front-wheel drive van: another wheelbase at the same length.
  const first = type === 'sprinter' && has(/e-?sprinter/) && cls !== 'large_van_long' && !((v.lengthM || 0) > 6.4) && (yearOf(v) || 0) < 2024;
  const look = first ? SPRINTER : inLength(kind, cls, metres, has);
  return { look, own, years, same: !!type && !years && !(metres && Math.abs(look.L - metres) > 0.15) };
}
/** The one of a kind that is as long as the vehicle; where nobody said how long it is, by the class. */
function inLength({ of, usual = 0 }: Kind, cls: string, metres: number | null, has: (re: RegExp) => boolean): Look {
  if (of.length === 1) return of[0];
  if (metres) return of.reduce((a, b) => (Math.abs(b.L - metres) < Math.abs(a.L - metres) ? b : a));
  if (cls === 'large_van_long' || has(/\b(xl|lwb|maxi|long|lang|lungo|largo|700)\b/)) return of[of.length - 1];
  if (has(/\b(swb|kurz|short|corto|court|compact|500)\b/) || (cls === 'car' && has(SMALL_CAR))) return of[0];
  return of[usual];
}
