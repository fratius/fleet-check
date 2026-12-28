/**
 * Which vehicles have a 3D model of their own, told by class, make and model, and by the year where the maker changed
 * the vehicle (product owner, 2026-12-27). The app picks the model with it (src/lib/looks/registry.ts), the server tells
 * the app creator about a type that has none (newType in functions/src/index.ts). The same rule is in
 * src/lib/looks/which.ts and functions/src/looks.ts (twins: change both); tests/looks.test.mjs keeps them the same.
 */
const BIG = ['large_van', 'large_van_long'], MID = ['midsize_van'], SMALL = ['compact_van'], CAR = ['car', 'suv'];

/**
 * The model, the classes it's for, what make and model say (lower case, no accents), and the first and last year of
 * that generation (0 = still built). `similar`: the same van under another name or with seats, so with another front or
 * windows all round. Where two generations have the same name, the likelier one comes first: it's taken when the year
 * isn't known.
 */
const TYPES: [model: string, classes: string[], name: RegExp, from: number, to: number, similar?: true][] = [
  ['sprinter', BIG, /sprinter/, 2018, 0],
  ['transit', BIG, /transit(?!\s*(custom|connect|courier))/, 2014, 0],
  ['crafter', BIG, /crafter/, 2017, 0],
  ['crafter', BIG, /\be?tge\b/, 2017, 0, true],
  ['ducato', BIG, /ducato/, 2014, 0],
  ['ducato', BIG, /\bboxer\b|\bjumper\b|proace max/, 2014, 0, true],
  ['ducato', BIG, /movano/, 2022, 0, true],
  ['master', BIG, /movano/, 2010, 2021, true],
  ['master', BIG, /\bmaster\b/, 2010, 2024],
  ['master', BIG, /interstar|nv400/, 2010, 2024, true],
  ['daily', BIG, /\be?daily\b|iveco(?!.*(cargo|way))/, 2014, 0],
  ['vito', MID, /\be?vito\b/, 2014, 0],
  ['vito', MID, /v-?class|v-?klasse/, 2014, 0, true],
  ['custom', MID, /transit custom/, 2024, 0],
  ['custom', MID, /tourneo custom/, 2024, 0, true],
  ['t6', MID, /transporter(?!.*\bt[457]\b)|\bt6(\.1)?\b/, 2015, 2024],
  ['t6', MID, /\bt5(\.1)?\b|multivan|caravelle/, 2015, 2024, true],
  ['transporter', MID, /transporter(?!.*\bt[456]\b)|^(?!.*multivan).*\bt7\b/, 2025, 0],
  ['transporter', MID, /caravelle/, 2025, 0, true],
  ['buzz', [...MID, ...SMALL], /buzz(?!.*cargo).*\b(pro|pure|life|style|gtx|freestyle)\b/, 2022, 0, true],
  ['buzz', [...MID, ...SMALL], /buzz/, 2022, 0],
  ['trafic', MID, /trafic/, 2014, 0],
  ['trafic', MID, /primastar|nv300|talento/, 2014, 0, true],
  ['expert', MID, /\bexpert\b/, 2016, 0],
  ['expert', MID, /jumpy|dispatch|scudo|proace(?!\s*(max|city))|traveller|spacetourer/, 2016, 0, true],
  ['expert', MID, /vivaro/, 2019, 0, true],
  ['trafic', MID, /vivaro/, 2014, 2018, true],
  ['caddy', SMALL, /\bcaddy\b/, 2021, 0],
  ['connect', SMALL, /transit connect/, 2024, 0],
  ['connect', SMALL, /tourneo connect/, 2022, 0, true],
  ['berlingo', SMALL, /berlingo/, 2019, 0],
  ['berlingo', SMALL, /\bpartner\b|\bcombo\b|proace city|rifter/, 2019, 0, true],
  ['berlingo', SMALL, /doblo/, 2022, 0, true],
  ['kangoo', SMALL, /kangoo/, 2021, 0],
  ['kangoo', SMALL, /\be?citan\b|townstar/, 2021, 0, true],
  ['edv', ['step_van'], /rivian|\bedv\b/, 0, 0],
  ['transitbox', ['box_truck'], /transit|ford(?!.*(cargo|max|\bf-?\d))/, 2014, 0],
  ['dailybox', ['box_truck'], /\be?daily\b|iveco(?!.*(cargo|way))/, 2014, 0],
  ['amarok', ['pickup'], /\bamarok\b/, 2023, 0],
  ['golf', CAR, /\bgolf (mk ?)?([1-7]|iv|vi{0,2})\b(?!\.)|\be-golf\b/, 2020, 0, true],
  ['golf', CAR, /\bgolf\b(?!.*(variant|sportsvan|plus|cabrio|estate))/, 2020, 0],
  ['ignis', CAR, /\bignis\b/, 2017, 0],
  ['q3', CAR, /\bq3\b.*sportback/, 2019, 2025],
];
/** With seats and windows all round, whatever the name. */
const SEATS = /\btourer\b|verso|shuttle|\b[ck]ombi\b/;

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export interface Which {
  /** The model that shows it (lib/looks/registry.ts), null: the one closest in size and shape. */
  type: string | null;
  /** That model is its own. If not: the same van under another name, with seats, or of another generation. */
  own: boolean;
  /** The years of the model, when the vehicle is of another generation ("2010–2024", "2023+"). */
  years?: string;
}
export function whichModel(cls: string, make: string | null | undefined, model: string | null | undefined, year?: number | null): Which {
  const s = plain(`${make || ''} ${model || ''}`).trim();
  const rows = s ? TYPES.filter(([, classes, name]) => classes.includes(cls) && name.test(s)) : [];
  if (!rows.length) return { type: null, own: false };
  const off = ([, , , from, to]: (typeof TYPES)[number]) => (!year ? 0 : year < from ? from - year : to && year > to ? year - to : 0);
  const row = rows.reduce((a, b) => (off(b) < off(a) ? b : a)), [type, , , from, to, similar] = row;
  if (off(row) > 0) return { type, own: false, years: to ? `${from}–${to}` : `${from}+` };
  return { type, own: !similar && !SEATS.test(s) };
}
/** The year that tells the generation: the model year, else the first registration's. */
export function yearOf(v: { modelYear?: number | null; firstReg?: string | null }): number | null {
  const y = v.modelYear || Number(String(v.firstReg || '').slice(0, 4));
  return y >= 1980 && y <= 2100 ? y : null;
}
