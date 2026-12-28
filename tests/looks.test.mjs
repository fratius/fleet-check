// Which 3D model a vehicle gets (A7 of "All vehicles in 3D", 27 Dec 2026): its own, told by class, make, model and year,
// in the length that fits; else the one closest in size and shape, with its name on the picture. The app's rule and the
// server's (which tells the app creator about a type that has none) are twins.
// Run: node --import ./tests/alias.mjs --test tests/looks.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { makeSpec } from '../src/lib/frames.ts';
import { lookFor } from '../src/lib/looks/registry.ts';
import { whichModel, yearOf } from '../src/lib/looks/which.ts';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
/** What a vehicle shows: its model's id, "=" when it's its own, else "~" and the name on the picture. */
const shown = (cls, make, model, extra = {}) => { const { look, like } = makeSpec(cls, { make, model, ...extra }); return `${look.id} ${like == null ? '=' : `~ ${like}`}`; };

test('the app and the server have the same rule', () => {
  assert.equal(read('../src/lib/looks/which.ts'), read('../functions/src/looks.ts'));
});

test('A2: the vehicles in the app today get their own model, long versions too', () => {
  for (const [cls, make, model, id, extra] of [
    ['large_van_long', 'Mercedes-Benz', 'Sprinter', 'sprinter-long'], ['large_van', 'Mercedes-Benz', 'eSprinter', 'sprinter'], ['large_van', 'Mercedes-Benz', 'Sprinter', 'sprinter-rwd'],
    ['large_van_long', 'Renault', 'Master', 'master-l4'], ['large_van', 'Renault', 'Master', 'master-long'], ['large_van', 'Fiat', 'Ducato', 'ducato'], ['large_van', 'Ford', 'Transit', 'transit'],
    ['large_van', 'Volkswagen', 'Crafter', 'crafter'], ['midsize_van', 'Mercedes-Benz', 'Vito', 'vito'], ['step_van', 'Rivian', 'EDV 700', 'edv-long'], ['box_truck', 'Iveco', 'Daily', 'dailybox'],
    ['suv', 'Audi', 'Q3 Sportback', 'q3-sportback'], ['car', 'Volkswagen', 'Golf 1.5 TSI', 'golf'], ['car', 'VW', 'Golf 8', 'golf'], ['box_truck', 'Ford', 'Transit Luton', 'transitbox'], ['large_van', 'Iveco', '35S14 V', 'daily'],
    // The four that were still missing (A7): the Daily as a van, the Transit Connect, the ID. Buzz and the new Transporter.
    ['large_van', 'Iveco', 'Daily', 'daily'], ['large_van_long', 'IVECO', 'eDaily 35S14', 'daily-long'], ['compact_van', 'Ford', 'Transit Connect', 'connect'], ['compact_van', 'Ford', 'Transit Connect', 'connect-long', { lengthM: 4.87 }],
    ['midsize_van', 'Volkswagen', 'ID. Buzz Cargo', 'buzz'], ['compact_van', 'VW', 'ID.Buzz', 'buzz'], ['midsize_van', 'VW', 'ID Buzz Cargo Pro', 'buzz'], ['midsize_van', 'VW', 'Transporter', 'transporter', { modelYear: 2025 }], ['midsize_van', 'VW', 'eTransporter', 'transporter-long', { firstReg: '2026-02-01', lengthM: 5.45 }],
    // However the maker's name is typed, and with an engine or a number behind it.
    ['large_van', 'MERCEDES', 'SPRINTER 317 CDI', 'sprinter-rwd'], ['compact_van', 'Citroen', 'berlingo', 'berlingo'], ['compact_van', 'CITROËN', 'ë-Berlingo', 'berlingo'], ['large_van', 'Ford', 'E-Transit 350', 'transit'],
    // Its length on record goes first, then what the name says.
    ['large_van', 'Mercedes-Benz', 'Sprinter', 'sprinter-long', { lengthM: 6.97 }], ['large_van', 'Fiat', 'Ducato', 'ducato-l2', { lengthM: 5.41 }], ['large_van', 'Fiat', 'Ducato L4H2', 'ducato-long'],
    // … unless no such van was ever built that long: then the number is wrong, and the name (or the type) says it.
    ['step_van', 'Rivian', 'EDV 700', 'edv-long', { lengthM: 5.93 }], ['large_van', 'Fiat', 'Ducato L2H2', 'ducato-l2', { lengthM: 7.1 }], ['large_van', 'Mercedes-Benz', 'Sprinter', 'sprinter-rwd', { lengthM: 3.2 }], ['large_van', 'Iveco', 'Daily', 'daily', { lengthM: 5.96 }],
    ['midsize_van', 'Renault', 'Trafic L2H1', 'trafic-long'], ['midsize_van', 'Peugeot', 'Expert XL', 'expert-long'], ['compact_van', 'VW', 'Caddy Maxi', 'caddy-long'], ['step_van', 'Rivian', 'EDV 500', 'edv'],
  ]) assert.equal(shown(cls, make, model, extra), `${id} =`, `${cls} ${make} ${model} ${JSON.stringify(extra || {})}`);
});

test('A7: any other vehicle shows the model closest in size and shape, and its name is on the picture', () => {
  for (const [cls, make, model, what, extra] of [
    ['pickup', 'Ford', 'Ranger', 'amarok ~ VW Amarok'], ['large_van', 'Maxus', 'eDeliver 9', 'sprinter-rwd ~ Mercedes-Benz Sprinter'], ['large_van', 'Maxus', 'eDeliver 9', 'ducato-l2 ~ Fiat Ducato', { lengthM: 5.55 }],
    ['car', 'Fiat', 'Panda', 'ignis ~ Suzuki Ignis'], ['car', 'VW', 'up!', 'ignis ~ Suzuki Ignis'], ['car', 'Tesla', 'Model 3', 'golf ~ VW Golf'], ['suv', 'Audi', 'Q3', 'q3-sportback ~ Audi Q3 Sportback'],
    ['midsize_van', 'Hyundai', 'Staria', 'vito ~ Mercedes-Benz Vito'], ['box_truck', 'MAN', 'TGE', 'dailybox ~ Iveco Daily'], ['step_van', 'Ford', 'E-450', 'edv-long ~ Rivian EDV 700'],
    // The same maker's other vehicles, and an older one told by its name.
    ['box_truck', 'Iveco', 'Eurocargo', 'dailybox ~ Iveco Daily'], ['box_truck', 'Ford', 'Cargo', 'dailybox ~ Iveco Daily'], ['car', 'VW', 'Golf 7', 'golf ~ VW Golf'], ['car', 'VW', 'e-Golf', 'golf ~ VW Golf'],
    // The same van under another name has another front; one with seats has windows all round.
    ['large_van', 'Peugeot', 'Boxer', 'ducato ~ Fiat Ducato'], ['large_van_long', 'Citroën', 'Jumper', 'ducato-long ~ Fiat Ducato'], ['midsize_van', 'Opel', 'Vivaro', 'expert ~ Peugeot Expert'],
    ['compact_van', 'Mercedes-Benz', 'eCitan', 'kangoo ~ Renault Kangoo'], ['midsize_van', 'Ford', 'Tourneo Custom', 'custom ~ Ford Transit Custom'], ['compact_van', 'Ford', 'Tourneo Connect', 'connect ~ Ford Transit Connect'], ['midsize_van', 'VW', 'ID. Buzz Pro', 'buzz ~ VW ID. Buzz Cargo'], ['midsize_van', 'VW', 'Caravelle', 'transporter ~ VW Transporter', { modelYear: 2026 }], ['midsize_van', 'VW', 'Multivan T7', 't6 ~ VW Transporter'], ['midsize_van', 'Mercedes-Benz', 'V-Klasse', 'vito ~ Mercedes-Benz Vito'],
    // Nobody said what it is.
    ['large_van', '', '', 'sprinter-rwd ~ Mercedes-Benz Sprinter'], ['large_van_long', null, null, 'sprinter-long ~ Mercedes-Benz Sprinter'],
  ]) assert.equal(shown(cls, make, model, extra), what, `${cls} ${make} ${model} ${JSON.stringify(extra || {})}`);
});

test('A7: another generation of the same vehicle is told by its year, and the picture says which years it shows', () => {
  for (const [cls, make, model, extra, what] of [
    ['large_van', 'Mercedes-Benz', 'Sprinter', { modelYear: 2016 }, 'sprinter-rwd ~ Mercedes-Benz Sprinter 2018+'], ['large_van', 'Mercedes-Benz', 'Sprinter', { modelYear: 2018 }, 'sprinter-rwd ='],
    ['large_van', 'Renault', 'Master', { firstReg: '2025-03-01' }, 'master-long ~ Renault Master 2010–2024'], ['large_van', 'Renault', 'Master', { firstReg: '2022-03-01' }, 'master-long ='],
    ['midsize_van', 'Ford', 'Transit Custom', { modelYear: 2019 }, 'custom ~ Ford Transit Custom 2024+'], ['compact_van', 'VW', 'Caddy', { firstReg: '2017-05-09' }, 'caddy ~ VW Caddy 2021+'],
    // The model year goes before the first registration (a van can be registered long after it was built).
    ['midsize_van', 'VW', 'Transporter', { modelYear: 2023, firstReg: '2025-01-10' }, 't6 ='],
    // Two generations with one name have a model each; nobody knows the year: the one there are more of.
    ['midsize_van', 'VW', 'Transporter', { modelYear: 2024 }, 't6 ='], ['midsize_van', 'VW', 'Transporter', { modelYear: 2025 }, 'transporter ='], ['midsize_van', 'VW', 'Transporter', {}, 't6 ='], ['compact_van', 'Ford', 'Transit Connect', { modelYear: 2018 }, 'connect ~ Ford Transit Connect 2024+'],
    // One name, two makers' vans: the year says which.
    ['large_van', 'Opel', 'Movano', { modelYear: 2019 }, 'master-long ~ Renault Master'], ['large_van', 'Opel', 'Movano', { modelYear: 2023 }, 'ducato ~ Fiat Ducato'],
    ['midsize_van', 'Opel', 'Vivaro', { modelYear: 2017 }, 'trafic ~ Renault Trafic'], ['midsize_van', 'Opel', 'Vivaro', { modelYear: 2021 }, 'expert ~ Peugeot Expert'],
  ]) assert.equal(shown(cls, make, model, extra), what, `${make} ${model} ${JSON.stringify(extra)}`);
  for (const [v, y] of [[{}, null], [{ modelYear: 2021 }, 2021], [{ firstReg: '2019-12-31' }, 2019], [{ firstReg: '' }, null], [{ firstReg: 'soon' }, null], [{ modelYear: null, firstReg: null }, null]]) assert.equal(yearOf(v), y);
});

test('A7: every type of the rule has its models, and a class never shows another kind of vehicle', () => {
  const types = [...read('../src/lib/looks/which.ts').matchAll(/^ {2}\['([a-z0-9]+)', /gm)].map((m) => m[1]);
  assert.ok(types.length > 30);
  const kinds = new Set([...read('../src/lib/looks/registry.ts').matchAll(/^ {2}([a-z0-9]+): \{ of: \[/gm)].map((m) => m[1]));
  for (const t of types) assert.ok(kinds.has(t), t);
  // A van read as the wrong size keeps that size: it's shown by its class, as its photos are.
  assert.equal(whichModel('large_van', 'Mercedes-Benz', 'Vito').type, null);
  assert.equal(lookFor('midsize_van', { make: 'Mercedes-Benz', model: 'Sprinter' }).look.id, 'vito');
  assert.equal(lookFor('box_truck', { make: 'Mercedes-Benz', model: 'Sprinter' }).look.id, 'dailybox');
});
