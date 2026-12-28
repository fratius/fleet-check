// Blind test, 26 Nov 2026, cause 3b (3): while a change waits on the phone (no connection), the button that made it
// isn't offered again ("Cancel the wash" was). Guard for every change: each screen that sends one also checks whether
// that change is waiting, and shows that instead of its button (useWaitingFor in src/components/uploads.tsx).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const root = new URL('../src/', import.meta.url).pathname;
const files = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : /\.tsx$/.test(f) ? [join(d, f)] : []));
// Sent by itself, with no button of its own: nothing to offer twice.
const ALONE = { logReview: 'sent after a review is finished or reopened; the review itself is a record write that shows at once' };

test('every change a screen sends shows "waiting" in place of its button while it waits', () => {
  const wrong = [];
  let n = 0;
  for (const f of files(root)) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/sendCall(?:<[^>]*>)?\('([A-Za-z]+)'/g)) {
      n++;
      const fn = m[1];
      if (ALONE[fn]) continue;
      if (!new RegExp(`useWaitingFor\\('${fn}'`).test(src)) wrong.push(`${f.replace(root, 'src/')}: ${fn}`);
    }
  }
  assert.ok(n >= 20, `found ${n} changes`);
  assert.deepEqual([...new Set(wrong)], []);
});

// Blind test, 28 Dec 2026, F01 and F02: the AI test's changes went straight to the server, so without a connection they
// spun and were lost with a reload.
test('every change to the AI test goes through the outbox and shows "waiting" in place of its button', () => {
  const data = readFileSync(join(root, 'lib/aitestdata.ts'), 'utf8');
  const lab = data.slice(data.indexOf('export const lab = {'), data.indexOf('\n};', data.indexOf('export const lab = {')));
  // Reads, and the one question that's asked now or not at all.
  const direct = [...lab.matchAll(/^ {2}(\w+): .*(?:ai\.aiTest|callServer)/gm)].map((m) => m[1]).sort();
  assert.deepEqual(direct, ['open', 'results', 'tryAgent']);
  const sent = new Set([...lab.matchAll(/change(?:<[^(]*>)?\([^\n]*?, '(\w+)'/g)].map((m) => m[1]));
  assert.ok(sent.size >= 8, [...sent].join());
  const shown = files(root).map((f) => readFileSync(f, 'utf8')).join('\n');
  const waits = new Set([...shown.matchAll(/useLabWaiting\(\[([^\]]+)\]/g)].flatMap((m) => [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1])));
  assert.deepEqual([...sent].filter((a) => !waits.has(a)), []);
});
