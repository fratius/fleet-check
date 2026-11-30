// Blind test, 26 Nov 2026, "Other" (fix plan 6.1 to 6.7), the parts that need no browser:
//   6.1 the version line in Account ("1.0.0-r[object Object]"), with the build time;
//   6.3 Deploy's payment step (Stripe takes at most 10 price keys at once; it failed on every deploy);
//   6.5 the demo company's VINs (16 characters: its Vehicle section couldn't be saved);
//   6.6 the pick-up video hint (said 20 to 60 seconds; the server takes 8 seconds to 5 minutes).
// Run: node --import ./tests/alias.mjs --test tests/other.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { applyDict } from '../src/lib/i18n.ts';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('6.1: the version line has the release number, the commit and when it was built, never "[object Object]"', async () => {
  applyDict('en', {});
  const { versionText } = await import('../src/lib/version.ts');
  const at = '2026-11-30T13:10:00.000Z';
  assert.match(versionText({ version: '1.0.0', release: 14, sha: '60a2dc5', at, where: 'web app' }), /^1\.0\.0-r14 \(60a2dc5\), built 30 Nov, \d\d:10, web app$/);
  // Without a release number (a build that isn't a Deploy's: the test system), or with what a missing one turned into.
  for (const release of [null, undefined, {}, 0, 'x']) {
    const line = versionText({ version: '1.0.0', release, sha: '60a2dc5', at, where: 'web app' });
    assert.match(line, /^1\.0\.0 \(60a2dc5\), built 30 Nov, \d\d:10, web app$/, String(line));
  }
  assert.equal(versionText({ version: '1.0.0', release: 3, sha: null, at: null, where: 'phone app' }), '1.0.0-r3, phone app');
});

test('6.1: a build without a release number has none in its settings (an empty value became "[object Object]")', () => {
  const saved = process.env.FLEET_RELEASE;
  delete process.env.FLEET_RELEASE;
  try {
    const make = require('../app.config.js');
    const out = make({ config: { name: 'x', extra: {} } });
    const build = out.extra.build;
    assert.ok(!('release' in build) || typeof build.release === 'number', JSON.stringify(build));
    process.env.FLEET_RELEASE = '14';
    assert.equal(make({ config: { name: 'x', extra: {} } }).extra.build.release, 14);
  } finally {
    if (saved == null) delete process.env.FLEET_RELEASE; else process.env.FLEET_RELEASE = saved;
  }
});

test('6.3: Deploy asks Stripe for the prices at most 10 keys at a time, and finds them all', async () => {
  const { pricesByKeys } = require('../functions/scripts/stripekeys.cjs');
  const keys = Array.from({ length: 23 }, (_, i) => `plan_${i}`);
  const calls = [];
  const stripe = { prices: { list: async (q) => {
    calls.push(q.lookup_keys.length);
    // What Stripe answers to more: "Array lookup_keys exceeded maximum 10 allowed elements."
    if (q.lookup_keys.length > 10) throw new Error('Array lookup_keys exceeded maximum 10 allowed elements.');
    return { data: q.lookup_keys.map((k) => ({ id: `price_${k}`, lookup_key: k })) };
  } } };
  const found = await pricesByKeys(stripe, keys);
  assert.deepEqual(found.map((p) => p.lookup_key).sort(), [...keys].sort());
  assert.ok(calls.every((n) => n <= 10), String(calls));
  assert.doesNotMatch(read('functions/scripts/stripe-setup.cjs'), /prices\.list\(\{ lookup_keys: keys/);
});

test('6.5: the demo company\'s vans have 17-character VINs', async () => {
  const { demoVin } = await import('../functions/src/vans.ts');
  for (const make of ['Mercedes-Benz', 'Ford', 'Volkswagen', 'Fiat', 'Renault', 'Citroën', 'Unknown']) {
    for (let n = 0; n < 60; n++) {
      const vin = demoVin(make, n);
      assert.match(vin, /^[A-HJ-NPR-Z0-9]{17}$/, `${make} ${n}: ${vin}`);
    }
  }
  assert.match(read('functions/src/demo.ts'), /vin: demoVin\(/);
});

test('6.6: the video hint gives what the server takes, 8 seconds to 5 minutes', () => {
  const server = read('functions/src/index.ts');
  assert.match(server, /const VIDEO_MIN_MS = 8_000, VIDEO_MAX_MS = 5 \* 60_000;/);
  const hint = read('src/lib/videos.ts');
  assert.match(hint, /VIDEO_HOW = N_\('[^']*8 seconds to 5 minutes/);
  for (const f of ['src/components/video.tsx', 'src/components/recorder.tsx']) assert.doesNotMatch(read(f), /20 to 60 seconds/, f);
});
