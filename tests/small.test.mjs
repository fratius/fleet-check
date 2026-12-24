// Small fixes after the blind test (fix plan, 1 Dec 2026): the Test log's "Damage it missed" counts what it lists
// (criterion 1), and a garage visit whose time has come says when, not "Now" (criterion 7).
// Run: node --import ./tests/alias.mjs --test tests/small.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('1: "Damage it missed" counts what the managers added and what drivers noted, as listed', async () => {
  const { missedCounts, missedHeading } = await import('../src/lib/testlog.ts');
  const rows = [
    { id: 'a', missedNote: '', review: { manual: [{ panel: 'door', type: 'dent' }, { panel: 'roof', type: 'scratch' }] } },
    { id: 'b', missedNote: 'Scratch on the bumper', review: null },
    { id: 'c', missedNote: '  ', review: { manual: [] } },
  ];
  assert.deepEqual(missedCounts(rows), { managers: 2, drivers: 1, rows: ['a', 'b'] });
  assert.equal(missedHeading(rows), 'Damage it missed: 2 added by managers, 1 noted by a driver');
  assert.equal(missedHeading([rows[0]]), 'Damage it missed: 2 added by managers');
  assert.equal(missedHeading([rows[1], { id: 'd', missedNote: 'Dent', review: null }]), 'Damage it missed: 2 noted by drivers');
  assert.equal(missedHeading([{ id: 'e', missedNote: '', review: { manual: [{ panel: 'door', type: 'dent' }] } }, rows[1]]),
    'Damage it missed: 1 added by a manager, 1 noted by a driver');
  // The Test log shows it, and nothing counts only the managers' any more.
  const log = src('src/app/(tabs)/(log)/log.tsx');
  assert.match(log, /missedHeading\(/);
  assert.doesNotMatch(log, /added by managers\)'/);
});

test('7: a garage visit whose time has come says when ("Today, 09:30"), never "Now"', async () => {
  const { visitWhen } = await import('../src/lib/visit.ts');
  const at = (day, time) => ({ day, time, at: Date.parse(`${day}T${time}:00`) });
  const now = Date.parse('2026-12-01T14:00:00');
  assert.equal(visitWhen(at('2026-12-01', '09:30'), now), 'Today, 09:30');
  assert.equal(visitWhen(at('2026-11-30', '22:00'), now), 'Yesterday, 22:00');
  assert.match(visitWhen(at('2026-11-28', '08:00'), now), /28 Nov 2026, 08:00/);
  // The van card on Fleet and the driver's garage card use it; "Now" isn't a garage time any more.
  for (const f of ['src/app/(tabs)/(fleet)/index.tsx', 'src/components/service.tsx']) {
    const s = src(f);
    assert.match(s, /visitWhen\(/, `${f} uses visitWhen`);
    assert.doesNotMatch(s, /t\('Now'\)/, `${f} has no "Now" for the garage`);
  }
});

// Blind test, 23 Dec 2026: the smaller things the tester noted.
test('23 Dec: a van\'s history line counts the pick-up and drop-off walk-arounds, and the checks of their photos', async () => {
  const { duringHandover } = await import('../src/lib/damage.ts');
  // The pick-up photos are taken just before the handover starts, the drop-off photos just before it ends or after, and
  // the AI's check of them comes when the van is with nobody, or with the next driver.
  const a = { id: 'a1', vehicleId: 'v1', start: 1000, end: 5000, startWalkId: 'w1', endWalkId: 'w3' };
  const walk = (id, createdAt, vehicleId = 'v1') => ({ id, createdAt, vehicleId });
  const walks = [walk('w1', 900), walk('w2', 3000), walk('w3', 5001), walk('w4', 5600), walk('w5', 3000, 'v2')];
  const check = (id, walkId, createdAt, vehicleId = 'v1') => ({ id, walkId, createdAt, vehicleId });
  const checks = [check('k1', 'w1', 1100), check('k3', 'w3', 5200), check('k0', 'w0', 1050), check('k4', 'w4', 5700), check('k5', 'w5', 3000, 'v2')];
  const got = duringHandover(a, walks, checks, 9000);
  assert.deepEqual(got.walks.map((w) => w.id), ['w1', 'w2', 'w3']);
  // k0 is of a walk-around the app doesn't hold any more: by its time, as before.
  assert.deepEqual(got.checks.map((k) => k.id), ['k1', 'k3', 'k0']);
  // The next driver, who picked the van up at 5100 with w4: the check of the photos before (k3) isn't theirs.
  const next = duringHandover({ id: 'a2', vehicleId: 'v1', start: 5100, end: null, startWalkId: 'w4', endWalkId: null }, walks, checks, 9000);
  assert.deepEqual([next.walks.map((w) => w.id), next.checks.map((k) => k.id)], [['w4'], ['k4']]);
  assert.match(src('src/components/history.tsx'), /duringHandover\(a, s\.walks, s\.checks/);
});

test('23 Dec: how fast the AI is and which model looks are the app creator\'s only, also while a check runs (MUST 1.8, 1.9)', () => {
  const s = src('src/app/(tabs)/(fleet,review,people,table,log,me)/check/[id].tsx');
  // Every stopwatch and every model name on the check's pages asks first who is looking.
  for (const m of s.matchAll(/toFixed\(1\)\} s|TIER_NAME\[/g)) {
    const line = s.slice(s.lastIndexOf('\n', m.index) + 1, s.indexOf('\n', m.index));
    if (/^import/.test(line)) continue;
    assert.match(line, /seesAiStats/, `not for everyone: ${line.trim().slice(0, 120)}`);
  }
});

test('23 Dec: a number plate reads from the left in every language, its blue band first', () => {
  const s = src('src/components/ui.tsx');
  const plate = s.slice(s.indexOf('export function Plate('), s.indexOf('\n}\n', s.indexOf('export function Plate(')));
  assert.match(plate, /direction: 'ltr'/);
});

test('23 Dec: without a connection the back arrow is there (drawn, not a file), and the strip says all it has to say', () => {
  assert.match(src('src/app/(tabs)/(fleet,review,people,table,log,me)/_layout.tsx'), /<HeaderBackButton[^\n]*backImage=/);
  const strip = src('src/components/uploads.tsx');
  const body = strip.slice(strip.indexOf('export function UploadsStrip('), strip.indexOf('export function UploadList('));
  assert.doesNotMatch(body, /numberOfLines=\{[12]\}/);
});

test('23 Dec: an incident without a time names no driver and no van from a guessed hour, only what holds for the whole day', async () => {
  const { atIncident } = await import('../src/lib/damage.ts');
  const h = (x) => new Date(`2026-12-23T${x}`).getTime();
  const all = [
    { driverId: 'lukas', driverName: 'Lukas', vehicleId: '102', start: h('06:00'), end: h('14:41') },
    { driverId: 'lukas', driverName: 'Lukas', vehicleId: '103', start: h('14:41:30'), end: null },
    { driverId: 'mia', driverName: 'Mia', vehicleId: '103', start: h('06:00'), end: h('14:00') },
    { driverId: 'ben', driverName: 'Ben', vehicleId: '104', start: h('06:00'), end: h('18:00') },
  ];
  // With the time on the letter: as the history says.
  assert.equal(atIncident(all, 'lukas', null, '2026-12-23', '09:30').had.vehicleId, '102');
  assert.equal(atIncident(all, 'lukas', '103', '2026-12-23', '9:30').other.driverId, 'mia');
  assert.equal(atIncident(all, 'lukas', '103', '2026-12-23', '17:00').other, null);
  // Without one: two vans that day, so none is suggested, and Mia isn't named for a van Lukas had in the evening.
  assert.equal(atIncident(all, 'lukas', null, '2026-12-23', '').had, null);
  assert.equal(atIncident(all, 'lukas', '103', '2026-12-23', '').other, null);
  // What is true all day is still said.
  assert.equal(atIncident(all, 'ben', null, '2026-12-23', '').had.vehicleId, '104');
  assert.equal(atIncident(all, 'lukas', '104', '2026-12-23', '').other.driverId, 'ben');
  assert.equal(atIncident(all, 'ben', null, '2026-12-22', '').had, null);
  assert.deepEqual(atIncident(all, 'ben', '104', null, ''), { had: null, other: null });
  assert.match(src('src/components/driverrec.tsx'), /atIncident\(/);
});
