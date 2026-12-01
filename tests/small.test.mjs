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
  const { visitWhen } = await import('../src/lib/service.ts');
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
