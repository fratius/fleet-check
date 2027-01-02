// The story tester's own files (stories/): every story can be played and judged. Run: node --test tests/stories.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const stories = JSON.parse(read('stories/stories.json'));
const PEOPLE = ['driver', 'manager', 'owner', 'newdriver', 'stranger', 'newmanager'];

test('every story has someone to be, something to do and something to find', () => {
  assert.equal(new Set(stories.map((s) => s.n)).size, stories.length);
  for (const s of stories) {
    assert.ok(s.tell.length > 40 && s.must.length, `story ${s.n}`);
    assert.ok(s.be.length && s.be.every((p) => PEOPLE.includes(p)), `story ${s.n}: ${s.be}`);
    assert.ok(s.be.includes(s.start.replace('new:', '')), `story ${s.n} starts as ${s.start}`);
  }
});

test('the rules the stories are judged by exist', () => {
  const known = new Set([...read('qa/FEATURES.md').matchAll(/\b(\d{1,2}\.\d{1,2}[a-z]?)\b/g)].map((m) => m[1]));
  for (const s of stories) for (const r of s.rules) assert.ok(known.has(r), `story ${s.n}: rule ${r}`);
});

test('what the tester gets never holds what it should find out', () => {
  const brief = read('stories/TESTER.md');
  assert.doesNotMatch(brief, /FEATURES|ROLES\.md|expected:/);
  const run = read('stories/run.py');
  const prompt = run.slice(run.indexOf('def prompt('), run.indexOf('def read('));
  assert.doesNotMatch(prompt, /\['must'\]|\['rules'\]|FEATURES/);
});

test('the tester has no tools but the phone', () => {
  const run = read('stories/run.py');
  for (const f of ["'--tools', ''", "'--strict-mcp-config'", "'--permission-mode', 'dontAsk'"]) assert.ok(run.includes(f), f);
  const offered = [...read('stories/phone.py').matchAll(/@mcp\.tool\(\)\n\s+def (\w+)/g)].map((m) => m[1]).sort();
  const allowed = [.../^TOOLS = \[([\s\S]*?)\]/m.exec(run)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(offered, allowed);
});

test('the texts the phone control taps by name are still in the app', () => {
  const texts = JSON.parse(read('public/i18n/de.json'));
  const phone = read('stories/phone.py');
  const used = [...phone.matchAll(/(?:said|patterns)\('([^']+)'/g)].map((m) => m[1]);
  assert.ok(used.length >= 7);
  for (const x of used) assert.ok(x in texts, x);
});

test('no password is ever printed by the set-up', () => {
  for (const line of read('stories/setup.mjs').split('\n').filter((l) => l.includes('console.log'))) assert.doesNotMatch(line, /password|pw\b|email/i);
});

test('the Python parts compile', (t) => {
  if (spawnSync('python3', ['--version']).status !== 0) return t.skip('no Python here');
  for (const f of ['phone', 'ready', 'run', 'photos', 'papers', 'seal']) {
    execFileSync('python3', ['-c', `import ast,sys;ast.parse(open(sys.argv[1]).read())`, new URL(`../stories/${f}.py`, import.meta.url).pathname]);
  }
});
