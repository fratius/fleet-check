// The blind tester stays blind, and the checks can't be changed by the work they check (qa/).
// Run: node --test tests/qa.test.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const path = (p) => new URL(p, import.meta.url).pathname;
const read = (p) => readFileSync(path(p), 'utf8');

test('the tester has a browser and nothing else: no files, no shell, no code in the page or in Node', () => {
  const run = read('../qa/run.sh');
  // No built-in tools at all, no settings or CLAUDE.md from anywhere, only the browser server from its own file.
  assert.match(run, /--setting-sources "" --disable-slash-commands --tools "" --strict-mcp-config --mcp-config "\$QA_DIR\/mcp\.json"/);
  assert.match(run, /HOME="\$QA_DIR\/home"/);
  assert.match(run, /--permission-mode dontAsk/);
  // Playwright MCP offers these whatever its settings say: taken away by name.
  const not = run.match(/^NOT=\(([^)]*)\)/m)[1].split(/\s+/).filter(Boolean);
  for (const t of ['run_code_unsafe', 'evaluate', 'route', 'drop']) assert.ok(not.includes(t), `${t} is taken away`);
  const allowed = run.match(/^TOOLS=\(([^)]*)\)/m)[1].split(/\s+/).filter(Boolean);
  for (const t of not) assert.ok(!allowed.includes(t), `${t} isn't allowed`);
  assert.match(run, /--disallowedTools "\$\{DISALLOWED%,\}"/);
  // It works in a folder outside the repo, and file:// pages stay blocked (Playwright MCP's default).
  assert.match(run, /case "\$QA_DIR" in "\$REPO"\*\) .*exit 1;; esac/);
  assert.match(run, /cd "\$QA_DIR"/);
  assert.doesNotMatch(run, /allowUnrestrictedFileAccess|allow-unrestricted-file-access/);
  // The web build is served without source maps.
  assert.match(read('../qa/serve.mjs'), /p\.endsWith\('\.map'\)/);
});

test('the tester runs on the product owner\'s plan, and its token never reaches the functions emulator', () => {
  const wf = read('../.github/workflows/blind-qa.yml');
  const step = wf.slice(wf.indexOf('- name: The blind run, on the emulators'), wf.indexOf('- name: Keep the report'));
  assert.match(step, /QA_OAUTH_TOKEN: \$\{\{ secrets\.CLAUDE_CODE_OAUTH_TOKEN \}\}/);
  assert.doesNotMatch(wf, /QA_ANTHROPIC_API_KEY|secrets\.ANTHROPIC_API_KEY/, 'no API key: the plan\'s usage only');
  assert.doesNotMatch(step, /^\s+CLAUDE_CODE_OAUTH_TOKEN:/m);
  assert.doesNotMatch(step, /^\s+ANTHROPIC_API_KEY:/m, 'no ANTHROPIC_API_KEY in the emulators\' environment');
  assert.match(step, /echo "ANTHROPIC_API_KEY=not-used-in-tests" > functions\/\.secret\.local/);
  assert.match(read('../qa/run.sh'), /env -u ANTHROPIC_API_KEY HOME="\$QA_DIR\/home" CLAUDE_CODE_OAUTH_TOKEN="\$QA_OAUTH_TOKEN"/);
  assert.doesNotMatch(read('../qa/run.sh'), /^\s+--bare\b|claude -p.*--bare/m, '--bare takes only an API key');
  // The brief comes from main, so the version under test can't soften it.
  assert.match(wf, /git show origin\/main:qa\/TESTER\.md > qa\/TESTER\.md/);
});

test('the blind-qa label starts a run', () => {
  const wf = read('../.github/workflows/blind-qa.yml');
  // Not pull_request_target: GitHub blocks it in public repositories since 2 Dec 2026, and the label did nothing.
  assert.match(wf, /^  pull_request:\n    types: \[labeled\]/m);
  assert.doesNotMatch(wf, /^  pull_request_target:/m);
  // Only this repository's branches get the secrets, and the run tests the pull request's head, not main.
  assert.match(wf, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/);
  assert.match(wf, /ref: \$\{\{ github\.event\.pull_request\.head\.sha \|\| github\.ref \}\}/);
  assert.match(wf, /github\.event_name \}\}" = pull_request \]; then gh pr edit "\$PR" --remove-label blind-qa/);
});

test('the tester learns what changed only from the pull request\'s "For the tester" section', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-focus-'));
  const focus = (pr, input = '') => {
    writeFileSync(join(dir, 'ev.json'), JSON.stringify({ pull_request: pr }));
    return execFileSync('node', [path('../qa/focus.mjs')], { env: { ...process.env, GITHUB_EVENT_PATH: join(dir, 'ev.json'), INPUT: input }, encoding: 'utf8' });
  };
  const body = 'Changed functions/src/index.ts and src/lib/vans.ts.\n\n## For the tester\nDrivers can rename the van they have.\n\n## How\nassignVan in index.ts';
  assert.equal(focus({ title: 'Rename', body }), 'Drivers can rename the van they have.');
  assert.match(focus({ title: 'Rename', body: 'Changed src/lib/vans.ts' }), /^Rename\n\(The pull request has no "For the tester" section/);
  assert.equal(focus({ title: 'Rename', body }, 'Typed by hand'), 'Typed by hand');
});

test('the tester is told how to see a picture, and the report says when it hardly looked or stopped early', () => {
  // A screenshot with a file name is only saved: until 23 Dec 2026 the tester named them all and judged looks unseen.
  assert.match(read('../qa/TESTER.md'), /To \*\*see\*\* a picture, take the screenshot \*\*without a file name\*\*/);
  assert.match(read('../qa/TESTER.md'), /before two thirds of its budget isn't finished/);
  const dir = mkdtempSync(join(tmpdir(), 'qa-short-'));
  const report = (n, pictures) => {
    const lines = [{ type: 'system', subtype: 'init', model: 'claude-opus-5-5', tools: ['mcp__browser__browser_click'] },
      ...Array.from({ length: n }, () => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__browser__browser_click' }] } })),
      ...Array.from({ length: pictures }, () => ({ type: 'user', message: { content: [{ type: 'tool_result', content: [{ type: 'text', text: 'ok' }, { type: 'image', source: {} }] }] } })),
      { type: 'result', subtype: 'success', result: '# Blind QA report\n\nVerdict: NO ISSUES FOUND', total_cost_usd: 1, duration_ms: 60000 }];
    writeFileSync(join(dir, 'transcript.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n'));
    spawnSync('node', [path('../qa/report.mjs'), dir], { env: { ...process.env, QA_ACTIONS: '150', GITHUB_OUTPUT: '', GITHUB_STEP_SUMMARY: '' }, encoding: 'utf8' });
    return readFileSync(join(dir, 'report.md'), 'utf8');
  };
  assert.match(report(56, 0), /\*\*Too short:\*\* 56 of about 150 browser actions, 0 pictures looked at\. "No issues" means little here/);
  const full = report(140, 9);
  assert.doesNotMatch(full, /Too short/);
  assert.match(full, /9 pictures looked at/);
});

test('the tester is told which pictures it can upload, by their whole path (it can\'t list a folder)', () => {
  const seed = readFileSync(new URL('../qa/seed.mjs', import.meta.url), 'utf8'), brief = readFileSync(new URL('../qa/TESTER.md', import.meta.url), 'utf8');
  assert.match(seed, /## Pictures to upload[\s\S]*shots\.map\(\(\[f\]\) => `- \$\{join\(QA_DIR, 'photos', f\)\}`\)/);
  assert.match(brief, /pictures listed with your accounts/);
});

test('the report says when the tester could have read code (a tool other than the browser)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-report-'));
  const report = (tools, result) => {
    const lines = [{ type: 'system', subtype: 'init', model: 'claude-sonnet-5-5', tools },
      { type: 'assistant', message: { content: [{ type: 'tool_use', name: tools[0] }, { type: 'text', text: 'Looking around.' }] } },
      { type: 'result', subtype: 'success', result, total_cost_usd: 1.234, duration_ms: 600000 }];
    writeFileSync(join(dir, 'transcript.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n'));
    const out = join(dir, 'out');
    writeFileSync(out, '');
    spawnSync('node', [path('../qa/report.mjs'), dir], { env: { ...process.env, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: '' }, encoding: 'utf8' });
    return { md: readFileSync(join(dir, 'report.md'), 'utf8'), out: readFileSync(out, 'utf8') };
  };
  const full = '# Blind QA report\n\nVerdict: ISSUES FOUND\n\n## Findings\n### F01 blocker: manager A sees Potsdam vans\n### F02 nit: typo';
  let r = report(['mcp__browser__browser_click', 'mcp__browser__browser_snapshot'], full);
  assert.match(r.md, /\*\*Blind:\*\* yes/);
  assert.match(r.md, /\$1\.23/);
  assert.match(r.out, /verdict=ISSUES FOUND\nblockers=1\n/);
  r = report(['mcp__browser__browser_click', 'Read', 'Bash'], full);
  assert.match(r.md, /\*\*Blind: NO\.\*\* The tester also had Read, Bash/);
  assert.match(r.out, /blind=false/);
  // Acceptance criteria: the loop is done only when every one passes.
  r = report(['mcp__browser__browser_click'], '# Blind QA report\n\nVerdict: ISSUES FOUND\n\n## Acceptance criteria\n| Criterion | Verdict | Evidence |\n|---|---|---|\n| A1 managers retire vans | PASS | done |\n| A2 drivers can\'t | FAIL | F01 |\n| A3 history stays | NOT TESTED | no time |\n');
  assert.match(r.md, /\*\*Acceptance criteria:\*\* 1 of 3 pass; open: A2 FAIL, A3 NOT TESTED/);
  assert.match(r.out, /criteria=3\ncriteria_open=2\n/);
  // Cut off before the report: what it last wrote, and no verdict made up.
  r = report(['mcp__browser__browser_click'], '');
  assert.match(r.md, /Verdict: NO REPORT/);
  assert.match(r.md, /> Looking around\./);
});

test('a branch that changes the app can only add lines to the map, and can\'t touch the tester', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-guard-'));
  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  mkdirSync(join(dir, 'qa'));
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'qa/FEATURES.md'), '# Map\n- MUST 1.1 one\n- MUST 1.2 two\n');
  writeFileSync(join(dir, 'qa/TESTER.md'), 'brief\n');
  writeFileSync(join(dir, 'src/a.ts'), 'a\n');
  git('add', '-A');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  const branch = (files) => {
    git('checkout', '-q', '-B', 'work', base);
    for (const [f, s] of Object.entries(files)) writeFileSync(join(dir, f), s);
    git('add', '-A');
    git('commit', '-qm', 'work');
    return spawnSync('node', [path('../qa/guard.mjs'), base], { cwd: dir, encoding: 'utf8' });
  };
  const map = '# Map\n- MUST 1.1 one\n- MUST 1.2 two\n';
  assert.equal(branch({ 'src/a.ts': 'b\n' }).status, 0, 'the app alone');
  assert.equal(branch({ 'src/a.ts': 'b\n', 'qa/FEATURES.md': map + '- MUST 1.3 three\n' }).status, 0, 'the app and a new map line');
  const brief = branch({ 'src/a.ts': 'b\n', 'qa/TESTER.md': 'softer brief\n' });
  assert.equal(brief.status, 1, 'the app and the brief');
  assert.match(brief.stdout, /qa\/TESTER\.md changed together with the app/);
  for (const f of ['qa/stop-hook.mjs', 'qa/score.mjs']) assert.equal(branch({ 'src/a.ts': 'b\n', [f]: 'softer\n' }).status, 1, `the app and ${f}`);
  const changed = branch({ 'src/a.ts': 'b\n', 'qa/FEATURES.md': map.replace('MUST 1.2 two', 'SHOULD 1.2 two') });
  assert.equal(changed.status, 1, 'the app and a changed map line');
  assert.match(changed.stdout, /a line changed or went, together with the app: "- MUST 1\.2 two"/);
  assert.equal(branch({ 'qa/FEATURES.md': map.replace('MUST 1.2 two', 'SHOULD 1.2 two') }).status, 0, 'the map alone');
  assert.equal(branch({ 'qa/TESTER.md': 'better brief\n' }).status, 0, 'the brief alone');
});

// 27 Dec 2026: a row with a note beside its verdict was left out of the score ("1 of 1 pass" with ten criteria), so a
// FAIL with a note would have gone unseen.
test('the score counts a verdict with a note beside it, a missing row stays open, and it stands at the top', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-score-'));
  const report = (events, focus) => {
    const lines = [{ type: 'system', subtype: 'init', model: 'claude-sonnet-5-6', tools: ['mcp__browser__browser_click'] }, ...events];
    writeFileSync(join(dir, 'transcript.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n'));
    const out = join(dir, 'out');
    writeFileSync(out, '');
    spawnSync('node', [path('../qa/report.mjs'), dir], { env: { ...process.env, QA_FOCUS: focus, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: '' }, encoding: 'utf8' });
    return { md: readFileSync(join(dir, 'report.md'), 'utf8'), out: readFileSync(out, 'utf8') };
  };
  const text = '# Blind QA report\n\nVerdict: ISSUES FOUND\n\n## Acceptance criteria\n| Criterion | Verdict | Evidence |\n|---|---|---|\n'
    + '| A1 name | PASS | seen |\n| A2 date | PASS (one deviation, see F01) | seen |\n| A3 links | FAIL (see F02) | seen |\n\n## Findings\n### F01 minor: x\n### F02 major: y';
  const done = { type: 'result', subtype: 'success', result: text, total_cost_usd: 1, duration_ms: 60000 };
  const r = report([done], '**A1:** Name.\n**A2:** Date.\n- A3 Links.\nA4 Photos.');
  assert.match(r.md, /^# Blind QA report\n\n\*\*Acceptance criteria:\*\* 2 of 4 pass; open: A3 FAIL, A4 NOT TESTED; with a note: A2\.  \n\*\*Findings:\*\* 0 blocker, 1 major, 1 minor, 0 nit\./);
  assert.match(r.out, /criteria=4\ncriteria_open=2\n/);
  // Sent back, it may end on a remark, or be cut off before it writes again: the report it wrote still counts.
  const wrote = { type: 'assistant', message: { content: [{ type: 'text', text }] } };
  const remark = report([wrote, { ...done, result: 'Nothing to add.' }], '');
  assert.match(remark.md, /Verdict: ISSUES FOUND/);
  assert.match(remark.md, /2 of 3 pass; open: A3 FAIL/);
  const cut = report([wrote], '');
  assert.match(cut.md, /Verdict: ISSUES FOUND/);
  assert.match(cut.md, /\*\*Cut off:\*\*/);
});

// 24 Dec 2026: a run quit after 36 of 150 actions with nothing tested, though the brief says to use the budget.
test('a tester about to stop early is sent back, twice at most', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-hook-'));
  const table = (a2) => `# Blind QA report\n\n## Acceptance criteria\n| Criterion | Verdict | Evidence |\n|---|---|---|\n| A1 x | PASS | y |\n| A2 z | ${a2} | y |`;
  const stop = (actions, a2, env = {}) => {
    const click = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__browser__browser_click' }] } });
    writeFileSync(join(dir, 'transcript.jsonl'), Array.from({ length: actions }, () => click).join('\n'));
    const r = spawnSync('node', [path('../qa/stop-hook.mjs')], {
      input: JSON.stringify({ hook_event_name: 'Stop', last_assistant_message: table(a2) }),
      env: { ...process.env, QA_DIR: dir, QA_ACTIONS: '400', QA_MINUTES: '60', QA_STARTED: String(Math.floor(Date.now() / 1000)), QA_FOCUS: '', ...env },
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout ? JSON.parse(r.stdout) : null;
  };
  const again = () => rmSync(join(dir, 'sent-back'), { force: true });
  assert.equal(stop(300, 'PASS'), null, 'enough of the budget, everything tested');
  assert.equal(stop(330, 'NOT TESTED'), null, 'the budget is as good as used');
  assert.match(stop(300, 'NOT TESTED').reason, /300 of about 400 browser actions and A2 is NOT TESTED/);
  assert.equal(stop(36, 'PASS').decision, 'block', 'hardly started');
  assert.equal(stop(36, 'NOT TESTED'), null, 'sent back twice already');
  again();
  assert.equal(stop(36, 'NOT TESTED', { QA_STARTED: String(Math.floor(Date.now() / 1000) - 40 * 60) }), null, 'too late to start again');
  again();
  assert.match(stop(36, 'PASS', { QA_FOCUS: '**A1:** one\n**A3:** three' }).reason, /A3 is NOT TESTED/, 'a criterion without a row');
});

test('the tester runs on Sonnet 5.6 at high effort, with 400 actions and the check when it stops', () => {
  const run = read('../qa/run.sh'), wf = read('../.github/workflows/blind-qa.yml');
  assert.match(run, /--settings "\$QA_DIR\/settings\.json" --model "\$\{QA_MODEL:-claude-sonnet-5-6\}" --effort "\$\{QA_EFFORT:-high\}"/);
  assert.match(run, /export QA_HOOK="\$REPO\/qa\/stop-hook\.mjs"/);
  assert.match(run, /"Stop": \[ \{ "hooks": \[ \{ "type": "command", "command": "node \\"\\\$QA_HOOK\\"" \} \] \} \]/);
  assert.match(wf, /default: claude-sonnet-5-6\n/);
  assert.match(wf, /QA_MODEL: \$\{\{ inputs\.model \|\| 'claude-sonnet-5-6' \}\}/);
  assert.match(wf, /QA_ACTIONS: \$\{\{ inputs\.actions \|\| '400' \}\}/);
});
