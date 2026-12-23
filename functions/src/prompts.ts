import { N_ } from './i18n';
/** Prompts and answer schemas, ported from the browser test tool that ran the first Audi Q3 checks. */

export const CLASSES: { id: string; name: string; desc: string }[] = [
  { id: 'car', name: 'Car', desc: 'passenger car: hatchback, saloon or estate (Golf, Octavia, Corsa, Model 3)' },
  { id: 'suv', name: 'SUV or crossover', desc: 'SUV or crossover (Tiguan, Qashqai, RAV4, Kodiaq)' },
  { id: 'pickup', name: 'Pickup', desc: 'pickup truck with an open load bed (Hilux, Ranger, Amarok, Navara)' },
  { id: 'compact_van', name: 'Compact van', desc: 'small panel van on a car platform, up to about 4.8 m long (Caddy, Berlingo, Kangoo, Transit Connect, Partner)' },
  { id: 'midsize_van', name: 'Mid-size van', desc: 'medium panel van about 4.9 to 5.4 m long with a roof under about 2.1 m (Vito, Transit Custom, Transporter, Trafic, Vivaro, Expert)' },
  { id: 'large_van', name: 'Large van', desc: 'large panel van in short or standard length, about 5.3 to 6.4 m (Sprinter L1/L2, eSprinter, Crafter, Transit L2/L3, Ducato, Master, Daily, Movano)' },
  { id: 'large_van_long', name: 'Large van, extra long', desc: 'large panel van in its longest version, about 6.9 m or more, with a long cargo side between the sliding door and the rear wheel (Sprinter L3, Transit L4, Ducato XLWB, Master L4)' },
  { id: 'step_van', name: 'Step van', desc: 'walk-in delivery van with an upright front and a tall boxy body (Rivian EDV, Ford step van, Morgan Olson)' },
  { id: 'box_truck', name: 'Box truck', desc: 'van or light-truck chassis with a separate box body behind the cab, including Luton (Transit or Sprinter box van)' },
];
export const CLASS_IDS = CLASSES.map((c) => c.id);
export const className = (id: string) => CLASSES.find((c) => c.id === id)?.name || 'Vehicle';

export const DAMAGE_TYPES = ['scratch', 'scuff', 'dent', 'chip', 'crack', 'broken part', 'kerbed rim', 'other'];
export const VERDICTS = ['damage', 'dirt', 'reflection', 'no_damage', 'unclear'];

const nullable = (type: string, extra: object = {}) => ({ anyOf: [{ type, ...extra }, { type: 'null' }] });
const tri = { type: 'string', enum: ['yes', 'no', 'unknown'] };

/**
 * How a plate is written, the same in both reads and the same way people type it into the app (the placeholder there
 * is "B-DX 1234"), so the plate field gets one spelling.
 */
const PLATE_RULES = `Write the plate in capitals, the way it is usually written:
  - German plates: the district letters, a hyphen, the letters, a space, the digits, and an E (electric) or H (historic) at the end if the plate has one: "B-DX 1234", "M-AB 123E". Keep Ä, Ö and Ü (TÜ, MÜ). The round stickers between the district and the letters aren't characters.
  - Other countries: the characters as printed, with one space between the groups: "B 123 ABC" (Romania).
  - Leave out the blue band with the country letters (D, RO, PL).
  - Tell O from 0, I from 1, B from 8 and S from 5 by the country's format: on a German plate only letters come before the digits, and only digits after them (then E or H).`;

/* ---------- 1. Which body class is this? ---------- */
export function identifyPrompt(n: number) {
  return `You are the check-in step of a fleet damage-inspection app. From ${n === 1 ? 'this photo' : `these ${n} photos`} of one vehicle, choose the body class that decides which walk-around photo frames the driver gets. The exact model matters less than the body shape, its length and its doors.

Body classes (answer with the id):
${CLASSES.map((c) => `- ${c.id}: ${c.desc}`).join('\n')}

Also report:
- roof: "high" for a raised roof clearly taller than the cab, "low" for a standard roof, "unknown" if you can't tell. Use "low" for cars, SUVs and pickups.
- slidingDoorLeft and slidingDoorRight: "yes", "no" or "unknown" for each side. Left and right are the vehicle's own sides as the driver sees them when seated. Use "unknown" for a side that isn't visible in any photo.
- rearDoors: "barn" (two side-hinged doors), "tailgate" (one top-hinged hatch or boot lid), "roller" (roll-up shutter), "open_bed" (pickup bed) or "unknown".
- make and model if you can recognise them, otherwise null. For a car add the body version to the model when its shape shows it (for example "Q3 Sportback", "Golf Variant", "i3 Touring"); for a van the model name alone ("Vito", "Sprinter").
- confidence: 0 to 1, how sure you are of the class.
- alternatives: up to 2 other classes that could also fit, each with a confidence.
- photoIssues: short phrases for problems that made identification harder, such as "too dark", "vehicle cut off", "only the rear visible". Empty if none.
- reason: one short sentence on what decided the class.
- plate: the number plate of this vehicle, or null if no photo shows it. Only this vehicle's plate, never one of another vehicle in the background. ${PLATE_RULES}
- plateImage: the number of the photo where that plate is clearest (1 for the first), or null.
- plateBox: [x0, y0, x1, y1] around the whole plate in that photo, as fractions of the image width and height (0 to 1, origin top left), or null.
If there is no vehicle in the photos, set class to null and say why in photoIssues.`;
}
export const identifySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['class', 'confidence', 'make', 'model', 'roof', 'slidingDoorLeft', 'slidingDoorRight', 'rearDoors', 'alternatives', 'photoIssues', 'reason', 'plate', 'plateImage', 'plateBox'],
  properties: {
    class: nullable('string', { enum: CLASS_IDS }),
    confidence: { type: 'number' },
    make: nullable('string'),
    model: nullable('string'),
    roof: { type: 'string', enum: ['high', 'low', 'unknown'] },
    slidingDoorLeft: tri,
    slidingDoorRight: tri,
    rearDoors: { type: 'string', enum: ['barn', 'tailgate', 'roller', 'open_bed', 'unknown'] },
    alternatives: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['class', 'confidence'], properties: { class: { type: 'string', enum: CLASS_IDS }, confidence: { type: 'number' } } } },
    photoIssues: { type: 'array', items: { type: 'string' } },
    reason: { type: 'string' },
    plate: nullable('string'),
    plateImage: nullable('integer'),
    plateBox: nullable('array', { items: { type: 'number' } }),
  },
};

/* ---------- 1b. Read the plate again from a close crop of the full-size photo ---------- */
export function platePrompt() {
  return `This is a close crop around the number plate of a vehicle, cut from a photo taken when the vehicle is added to a fleet app. The plate becomes the vehicle's name in the app, so read every character exactly.
If more than one plate shows, read the one nearest the middle of the crop.
${PLATE_RULES}
Set readable to false, and plate to null, if there is no plate or any character can't be read for sure; say why in issue (for example "plate cut off", "too blurred", "glare on the plate").
confidence: 0 to 1, how sure you are of every character.`;
}
/** A walk-around's front and rear photos, or a driver's photo of the plate: the van's number plate (blind test, cause 3a). */
export function walkPlatePrompt() {
  return `These are photos of one van, taken by a driver at the van (the front and the rear of a walk-around, or a close photo of its number plate). Read the van's number plate exactly, from whichever photo shows it best. Don't guess characters you can't see.
${PLATE_RULES}
Set readable to false, and plate to null, if no photo shows the whole plate clearly; say why in issue (for example "plate dirty", "too dark", "plate not in the photos").
confidence: 0 to 1, how sure you are of every character.`;
}
export const plateSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['readable', 'plate', 'confidence', 'issue'],
  properties: {
    readable: { type: 'boolean' },
    plate: nullable('string'),
    confidence: { type: 'number' },
    issue: nullable('string'),
  },
};

/* ---------- 2. Find spots that could be damage ---------- */
export function findPrompt(vehicle: string, cls: string, labels: string[]) {
  return `You are the damage-detection step of a fleet inspection app. These ${labels.length} photos show one vehicle, ${vehicle} (${className(cls).toLowerCase()}), from a walk-around:
${labels.map((l, i) => `Image ${i + 1}: ${l}`).join('\n')}

Find every spot that could be damage to the body, bumpers, lights, glass, mirrors, trim or wheels: scratches, scuffs, dents, chips, cracks, broken or missing parts, kerbed rims.
A driver will take close-ups of every spot you list, so listing a doubtful spot is better than missing real damage. Leave out things you are sure are reflections, dirt, panel gaps, badges, sensors, design lines or tyre text.
Reflections move between photos of the same panel; damage stays in the same place on the panel. Use overlapping photos to tell them apart.
Dents show as a break or wobble in the reflected lines of a panel. Look along every edge and corner, where kerbs, posts and loading cause most damage.
If the same spot shows in several photos, list it once, using the photo where it is clearest.
Photos named "mirror, front" are close-ups of a mirror's cover, photos named "mirror, glass" of its glass from behind. List a cracked, loose or missing glass and a scratched, cracked, loose or missing cover. What the glass reflects is not damage.

For each spot give:
- image: the image number
- box: [x0, y0, x1, y1] around the spot as fractions of the image width and height (0 to 1, origin top left)
- panel: for example "front left wing", "rear bumper, right corner", "front right rim"
- type: one of ${DAMAGE_TYPES.join(', ')}
- sizeCm: rough size in centimetres
- confidence: 0 to 1 that it is real damage
- mightBe: "dirt", "reflection" or "none"
- closeup: one short instruction telling the driver where to stand for a close-up
Also give notVisible: short phrases for areas these photos can't show well (glare, cut off, too far away).
List at most 8 spots, most likely first. If you see nothing, return an empty list.`;
}
export const findSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['spots', 'notVisible'],
  properties: {
    spots: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['image', 'box', 'panel', 'type', 'sizeCm', 'confidence', 'mightBe', 'closeup'],
        properties: {
          image: { type: 'integer' },
          box: { type: 'array', items: { type: 'number' } },
          panel: { type: 'string' },
          type: { type: 'string', enum: DAMAGE_TYPES },
          sizeCm: nullable('number'),
          confidence: { type: 'number' },
          mightBe: { type: 'string', enum: ['dirt', 'reflection', 'none'] },
          closeup: { type: 'string' },
        },
      },
    },
    notVisible: { type: 'array', items: { type: 'string' } },
  },
};

/* ---------- 3. Decide from the close-ups ---------- */
export function spotPrompt(vehicle: string, cls: string, spot: { panel: string; type: string; mightBe: string | null }, k: number) {
  return `This is a damage check of ${vehicle} (${className(cls).toLowerCase()}). Image 1 is part of a walk-around photo: the yellow box marks a spot on the ${spot.panel} that looked like a possible ${spot.type}${spot.mightBe ? ` (it might be ${spot.mightBe})` : ''}.
${k === 1 ? 'Image 2 is a close-up' : 'Images 2 and 3 are close-ups'} the driver took of that spot after wiping it${k === 2 ? ': image 2 straight on, image 3 from a low angle along the panel' : ''}.

Decide what is at the spot. Reflections change between the walk-around photo and the close-ups. Dirt usually wipes off. Real damage stays, and has edges, depth or broken paint.
verdict: damage, dirt, reflection, no_damage, or unclear (if the close-ups miss the spot or are blurry).
type and sizeCm only for damage, otherwise null. severity only for damage: cosmetic (polish or touch-up) or repair (bodyshop).
closeupBox: where the damage is in image 2, as [x0, y0, x1, y1] fractions of its width and height, or null.
reason: one or two sentences a fleet manager can check against the photos.`;
}
export const spotSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['verdict', 'type', 'sizeCm', 'severity', 'confidence', 'reason', 'closeupBox'],
  properties: {
    verdict: { type: 'string', enum: VERDICTS },
    type: nullable('string', { enum: DAMAGE_TYPES }),
    sizeCm: nullable('number'),
    severity: nullable('string', { enum: ['cosmetic', 'repair'] }),
    confidence: { type: 'number' },
    reason: { type: 'string' },
    closeupBox: { anyOf: [{ type: 'array', items: { type: 'number' } }, { type: 'null' }] },
  },
};

/** The names the AI is asked to use for warning lights: the app shows them in each person's language. */
export const WARNING_NAMES = [N_('Check engine'), N_('Tyre pressure'), N_('AdBlue'), N_('Oil pressure'), N_('Battery charge'), N_('Brake system'), N_('ABS'), N_('Airbag'),
  N_('Coolant temperature'), N_('Service due'), N_('Glow plug'), N_('Particle filter'), N_('Steering'), N_('Low fuel'), N_('Washer fluid'), N_('High-voltage system')];

/* ---------- 4. Read the dashboard: odometer, fuel or battery, range, warning lights ---------- */
export function dashPrompt(van: { name: string; make?: string | null; model?: string | null; fuel?: string | null }) {
  const what = [van.make, van.model].filter(Boolean).join(' ') || van.name;
  return `This is a photo of the instrument cluster (dashboard) of a delivery van, ${what}${van.fuel ? `, ${van.fuel === 'electric' ? 'electric' : van.fuel}` : ''}, taken by the driver at the start or end of a tour. A fleet app records the odometer and the fuel or battery level from it.

Read:
- odometerKm: the total distance the van has driven (the odometer), as a whole number. Not a trip meter: ignore numbers labelled TRIP, A, B, Trip 1 or with a decimal place. If you can't read every digit with confidence, give your best reading and lower the confidence.
- unit: "km" or "mi", as shown next to the odometer ("unknown" if not shown).
- fuelPct: the fuel gauge, as a percentage of a full tank (0 to 100). A needle or bars between E (or 0) and F (or 1/1): 1/2 is 50, 1/4 is 25, 3/4 is 75. Null when the van has no fuel gauge or it isn't visible.
- batteryPct: the charge of the high-voltage battery of an electric or hybrid van, in percent. Null for diesel and petrol vans or when not shown.
- rangeKm: the remaining range the display shows, in km, or null.
- warnings: warning lights that are lit, as short names: "Check engine", "Tyre pressure", "AdBlue", "Oil pressure", "Battery charge", "Brake system", "ABS", "Airbag", "Coolant temperature", "Service due", "Glow plug", "Particle filter", "Steering", "Low fuel", "Washer fluid", "High-voltage system" and similar. Leave out normal indicators: headlights, turn signals, seat belt reminder, the parking brake while it's on, the ready light, cruise control.
- confidence: 0 to 1, how sure you are of the odometer reading.
- readable: false if this is not a dashboard or the odometer can't be read at all (too dark, blurred, screen off, glare).
- issue: one short sentence on what made it hard to read, or null.`;
}
export const dashSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['readable', 'odometerKm', 'unit', 'fuelPct', 'batteryPct', 'rangeKm', 'warnings', 'confidence', 'issue'],
  properties: {
    readable: { type: 'boolean' },
    odometerKm: nullable('integer'),
    unit: { type: 'string', enum: ['km', 'mi', 'unknown'] },
    fuelPct: nullable('number'),
    batteryPct: nullable('number'),
    rangeKm: nullable('integer'),
    warnings: { type: 'array', items: { type: 'string' } },
    confidence: { type: 'number' },
    issue: nullable('string'),
  },
};
