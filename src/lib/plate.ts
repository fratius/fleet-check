/**
 * The number plate on a vehicle's 3D model (components/model3d/stage.tsx): the one-line European plate, 520 x 110 mm,
 * with the van's own number as it's saved in the app. This file says what is where on it, in millimetres from the top
 * left corner; the stage paints it (components/model3d/plates.ts), and `plateDrawing` is the same for the pictures that
 * show until the model is there.
 *
 * The characters are lines of one width drawn here, like the ones pressed into a real plate: no font to load, the same
 * on every phone. Each has its width and its lines (an SVG path, 75 mm high); what runs over its edges is cut off there,
 * so slanted lines end level.
 */
export const PLATE = {
  w: 520, h: 110, round: 10,
  /** Characters: from the top, height, width of their lines, the gap between two, and in the place of a space. */
  top: 17.5, tall: 75, line: 10, gap: 9.5, space: 26,
  /** The blue field at the left ends here; the characters have the rest, with this much free at both ends. */
  band: 47, free: 11,
  /** The seal between the two parts of a German number: its size, and its middle from the top. */
  seal: 42, sealY: 70,
} as const;

/** Its colours. */
export const PLATE_PAINT = { white: '#FFFFFF', black: '#15171A', blue: '#1F4FB4', stars: '#FFD200', seal: '#C9CED4', edge: '#8F969E', holder: '#0E0F11' } as const;

const GLYPHS: Record<string, [number, string]> = {
  A: [43, 'M3.5 80L16.5 5H26.5L39.5 80M10 54H33'],
  B: [41, 'M5 0V75M5 5H20A16.25 16.25 0 0 1 20 37.5H5M20 37.5A16.25 16.25 0 0 1 20 70H5'],
  C: [41, 'M36 27V20.5A15.5 15.5 0 0 0 5 20.5V54.5A15.5 15.5 0 0 0 36 54.5V48'],
  D: [41, 'M5 5H20.5A15.5 15.5 0 0 1 36 20.5V54.5A15.5 15.5 0 0 1 20.5 70H5Z'],
  E: [39, 'M38 5H5V70H38M5 37H34'],
  F: [38, 'M37 5H5V75M5 38H33'],
  G: [41, 'M36 27V20.5A15.5 15.5 0 0 0 5 20.5V54.5A15.5 15.5 0 0 0 36 54.5V42H21'],
  H: [41, 'M5 0V75M36 0V75M5 37.5H36'],
  I: [26, 'M13 0V75M2 5H24M2 70H24'],
  J: [36, 'M31 0V57A13 13 0 0 1 5 57V50'],
  K: [42, 'M5 0V75M39 -5L7 44M17 29L40 80'],
  L: [37, 'M5 0V70H36'],
  M: [46, 'M5 75V0M41 75V0M6 -6L23 42L40 -6'],
  N: [42, 'M5 75V0M37 75V0M5 -4L37 79'],
  O: [41, 'M20.5 5A15.5 15.5 0 0 1 36 20.5V54.5A15.5 15.5 0 0 1 5 54.5V20.5A15.5 15.5 0 0 1 20.5 5Z'],
  P: [40, 'M5 75V5H18.5A16.5 18 0 0 1 18.5 41H5'],
  Q: [41, 'M20.5 5A15.5 15.5 0 0 1 36 20.5V54.5A15.5 15.5 0 0 1 5 54.5V20.5A15.5 15.5 0 0 1 20.5 5ZM21 51L38 79'],
  R: [41, 'M5 75V5H19A16.5 17.5 0 0 1 19 40H5M21 38L37 80'],
  S: [40, 'M34.5 24V20A14.5 15 0 0 0 20 5H19.5A14 16 0 0 0 19.5 37H21A14.5 16.5 0 0 1 21 70H20A15 15.5 0 0 1 5 54.5V51'],
  T: [40, 'M0 5H40M20 5V75'],
  U: [41, 'M5 0V54.5A15.5 15.5 0 0 0 36 54.5V0'],
  V: [43, 'M3.5 -5L16.5 70H26.5L39.5 -5'],
  W: [58, 'M3.5 -5L14 70H19L27 18H31L39 70H44L54.5 -5'],
  X: [43, 'M3 -4L40 79M40 -4L3 79'],
  Y: [43, 'M3 -5L21.5 40L40 -5M21.5 36V75'],
  Z: [41, 'M3 5H33M37 -3L4 78M6 70H38'],
  Ä: [43, 'M3.5 80L16.5 23H26.5L39.5 80M10 60H33M8 5H17M26 5H35'],
  Ö: [41, 'M20.5 23A15.5 15.5 0 0 1 36 38.5V54.5A15.5 15.5 0 0 1 5 54.5V38.5A15.5 15.5 0 0 1 20.5 23ZM7 5H16M25 5H34'],
  Ü: [41, 'M5 18V54.5A15.5 15.5 0 0 0 36 54.5V18M7 5H16M25 5H34'],
  0: [38.5, 'M19.25 5A14.25 14.25 0 0 1 33.5 19.25V55.75A14.25 14.25 0 0 1 5 55.75V19.25A14.25 14.25 0 0 1 19.25 5Z'],
  1: [36, 'M20 0V75M6 70H34M4.5 20L21 3'],
  2: [38.5, 'M5 23V19.25A14.25 14.25 0 0 1 33.5 19.25C33.5 27 30.5 31 26.5 36L2 72M0 70H36.5'],
  3: [38.5, 'M5 21V19A14 14 0 0 1 19 5H19.5A13.75 15.75 0 0 1 19.5 36.5H14M19.5 36.5A14 16.75 0 0 1 19.5 70H19A14 14 0 0 1 5 56V53'],
  4: [40, 'M21 -4L5.5 54M0 56H40M29 36V75'],
  5: [38.5, 'M35 5H8.5V38M8.5 37C11 32 15 29.5 19.25 29.5A14.25 20.25 0 0 1 19.25 70A14.25 14.25 0 0 1 5 55.75V53'],
  6: [38.5, 'M32.5 22V19.25A13.75 14.25 0 0 0 5 19.25V55.75A14.25 14.25 0 0 0 33.5 55.75V46A14.25 14.25 0 0 0 5 46'],
  7: [38, 'M2 5H32M35 -4L13.5 79'],
  8: [38.5, 'M19.25 5A13.25 15.75 0 0 1 19.25 36.5A13.25 15.75 0 0 1 19.25 5ZM19.25 36.5A14.25 16.75 0 0 1 19.25 70A14.25 16.75 0 0 1 19.25 36.5Z'],
  9: [38.5, 'M6 53V55.75A13.75 14.25 0 0 0 33.5 55.75V19.25A14.25 14.25 0 0 0 5 19.25V29A14.25 14.25 0 0 0 33.5 29'],
  '-': [20, 'M1 37.5H19'],
};
/** Bulgarian and Greek plates only have letters that look like these. */
const ALIKE: Record<string, string> = Object.fromEntries([...'АВЕКМНОРСТУХΑΒΕΖΗΙΚΜΝΟΡΤΥΧ'].map((c, i) => [c, 'ABEKMHOPCTYXABEZHIKMNOPTYX'[i]]));

/** A character's place: how far from the left of the writing, how wide, and its lines (null: the phone's own letter). */
export interface PlateChar { ch: string; x: number; w: number; d: string | null }
export interface PlateArt {
  /** The country's letter in the blue field, only for a number that can't be another country's. */
  country: 'D' | null;
  chars: PlateChar[];
  /** The middle of the seal, or null. */
  seal: number | null;
  /** Where the writing starts, and how much narrower it is than usual (long numbers), 1 = as usual. */
  x: number; squeeze: number;
}

/** A German number: the district, a dash or a space where the seals go, one or two letters and the digits. */
const GERMAN = /^([A-ZÄÖÜ]{1,3})[ -]+([A-Z]{1,2}) ?([1-9]\d{0,3}[EH]?)$/;

/** What goes on the plate, or null when the van has no number. */
export function plateArt(number: string | null | undefined): PlateArt | null {
  const text = (number || '').normalize('NFC').toUpperCase().replace(/[‐-―−_]/g, '-').replace(/[\s·•.:/]+/g, ' ').replace(/ ?- ?/g, '-').replace(/^[ -]+|[ -]+$/g, '');
  if (!text) return null;
  const de = text.match(GERMAN), chars: PlateChar[] = [];
  let at = 0, seal: number | null = null;
  const put = (word: string) => {
    for (const c of word) {
      if (c === ' ') { at += PLATE.space - PLATE.gap; continue; }
      const ch = ALIKE[c] || c, g = GLYPHS[ch], w = g ? g[0] : 41;
      chars.push({ ch, x: at, w, d: g ? g[1] : null });
      at += w + PLATE.gap;
    }
  };
  if (de) {
    put(de[1]);
    seal = at - PLATE.gap + 6 + PLATE.seal / 2;
    at = seal + PLATE.seal / 2 + 6;
    put(`${de[2]} ${de[3]}`);
  } else put(text);
  const long = at - PLATE.gap, room = PLATE.w - PLATE.band - 2 * PLATE.free, squeeze = Math.min(1, room / long);
  return { country: de ? 'D' : null, chars, seal, squeeze, x: PLATE.band + PLATE.free + (room - long * squeeze) / 2 };
}

/**
 * The plate drawn as the inside of an SVG, in millimetres from its top left corner; null without a number. For the
 * pictures of the model (plateOn in lib/van3d.ts), where a plate is a few millimetres small: `light` makes it as bright
 * as the model's (1 = its own colours), `rim` is how far its holder shows round it.
 */
export function plateDrawing(number: string | null | undefined, light = 1, rim = 0): string | null {
  const a = plateArt(number);
  if (!a) return null;
  const { w, h, round, band, top, tall, line, seal, sealY } = PLATE, edge = 3.5, r = round - edge;
  const paint = (c: keyof typeof PLATE_PAINT) => `rgb(${[1, 3, 5].map((i) => Math.round(parseInt(PLATE_PAINT[c].slice(i, i + 2), 16) * light)).join()})`;
  const n = (v: number) => Math.round(v * 1000) / 1000;
  const box = (x: number, y: number, wide: number, high: number, corner: number, more: string) => `<rect x="${n(x)}" y="${n(y)}" width="${n(wide)}" height="${n(high)}" rx="${n(corner)}" ${more}/>`;
  const ring = (x: number, y: number, size: number, more: string) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(size)}" ${more}/>`;
  const write = (chars: PlateChar[], x: number, y: number, sx: number, sy: number, color: string) => `<g transform="translate(${n(x)},${n(y)}) scale(${n(sx)},${n(sy)})" fill="none" stroke="${color}" stroke-width="${line}">${chars.map((q) => (q.d
    ? `<path transform="translate(${n(q.x)},0)" d="${q.d}"/>`
    : `<text x="${n(q.x + q.w / 2)}" y="${tall}" font-size="${tall * 1.36}" font-weight="700" text-anchor="middle" fill="${color}" stroke="none">${q.ch.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)}</text>`)).join('')}</g>`;
  const white = `fill="${paint('white')}"`, mid = (band + 4) / 2, high = a.country ? 36 : h / 2, out: string[] = [];
  if (rim > 0) out.push(box(-rim, -rim, w + 2 * rim, h + 2 * rim, round + rim, `fill="${PLATE_PAINT.holder}"`));
  out.push(box(0, 0, w, h, round, white),
    `<path d="M${band} ${edge}H${round}A${r} ${r} 0 0 0 ${edge} ${round}V${h - round}A${r} ${r} 0 0 0 ${round} ${h - edge}H${band}Z" fill="${paint('blue')}"/>`,
    box(edge, edge, w - 2 * edge, h - 2 * edge, r, `fill="none" stroke="${paint('black')}" stroke-width="2.6"`));
  for (let i = 0; i < 12; i++) out.push(ring(mid + 13.5 * Math.sin((i * Math.PI) / 6), high - 13.5 * Math.cos((i * Math.PI) / 6), 2, `fill="${paint('stars')}"`));
  if (a.country) { const d = plateArt(a.country)!.chars; out.push(write(d, mid - d[0].w * 0.15, 72, 0.3, 0.3, paint('white'))); }
  if (a.seal !== null) {
    const x = a.x + a.seal * a.squeeze, q = Math.min(1, a.squeeze * 1.1), thin = `stroke="${paint('edge')}" stroke-width="1.2"`;
    out.push(ring(x, sealY, (seal / 2) * q, `fill="${paint('seal')}" ${thin}`), ring(x, sealY, (seal / 2 - 6) * q, `fill="none" ${thin}`));
  }
  // The writing, and white again above and below it: slanted lines run over and are cut off there.
  out.push(write(a.chars, a.x, top, a.squeeze, 1, paint('black')));
  for (const y of [top - 8, top + tall]) out.push(box(band + 3, y, w - band - 11, 8, 0, white));
  return out.join('');
}
