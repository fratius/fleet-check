// Turns the blind tester's transcript into report.md (qa/run.sh calls it): the tester's own report, or what is
// known when the run ended before it; then how the run went (cost, actions, time) and a check that the tester
// really had only the browser (its tool list at start). Also writes the GitHub step summary and outputs.
// Run: node qa/report.mjs <QA_DIR>
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { actionsIn, criteria, events as parse, isReport, textsIn } from './score.mjs';

const dir = process.argv[2];
if (!dir) throw new Error('Usage: node qa/report.mjs <QA_DIR>');
const events = parse(existsSync(join(dir, 'transcript.jsonl')) ? readFileSync(join(dir, 'transcript.jsonl'), 'utf8') : '');

const init = events.find((e) => e.type === 'system' && e.subtype === 'init');
const result = events.findLast((e) => e.type === 'result');
const texts = textsIn(events);
const actions = actionsIn(events);
// Pictures that came back to the tester (a screenshot with a file name doesn't).
let seen = 0;
for (const e of events) if (e.type === 'user' && Array.isArray(e.message?.content)) for (const c of e.message.content) if (Array.isArray(c.content)) seen += c.content.filter((x) => x.type === 'image').length;

// Blind: every tool it had is one of the browser's. Anything else (files, shell, web) means it could have read code.
const tools = init?.tools || [];
const notBrowser = tools.filter((t) => !t.startsWith('mcp__browser__browser_'));
const blind = init ? notBrowser.length === 0 : null;

// Sent back to work (qa/stop-hook.mjs), it may end on a short remark, or be cut off: then the last whole report counts.
const report = (isReport(result?.result) ? result.result : texts.findLast(isReport) || '').trim();
const hasReport = report !== '';
const verdict = hasReport ? (report.match(/Verdict:\s*([A-Z ]+?)\s*$/m)?.[1] || 'UNKNOWN') : 'NO REPORT';
const counts = Object.fromEntries(['blocker', 'major', 'minor', 'nit'].map((s) => [s, (report.match(new RegExp(`^###\\s*F\\d+\\s+${s}\\b`, 'gim')) || []).length]));
// Screenshots it named itself land in its folder, the others in shots/.
const pics = (d) => (existsSync(d) ? readdirSync(d).filter((f) => /\.png$/i.test(f)) : []);
// Acceptance criteria (qa/score.mjs). The loop is done only when all pass.
const crit = criteria(report, process.env.QA_FOCUS || '');
const critOpen = crit.filter((c) => c.v !== 'PASS').map((c) => `${c.id} ${c.v}`);
const noted = crit.filter((c) => c.note).map((c) => c.id);
const shots = [...pics(dir), ...pics(join(dir, 'shots'))];

let md = hasReport ? report : [
  '# Blind QA report',
  '',
  `Verdict: NO REPORT. The run ended before the tester wrote its report (${result ? `${result.subtype}${result.is_error ? ', error' : ''}` : 'no result: see claude.log'}).`,
  '',
  '## The last thing the tester wrote',
  '',
  ...(texts.slice(-3).map((t) => `> ${t.replace(/\n/g, '\n> ')}\n`)),
].join('\n');

// On the subscription token nothing is billed: this is what it would have cost on the API, as a size of the run.
const usd = result?.total_cost_usd != null ? `about $${result.total_cost_usd.toFixed(2)} at API prices (on the plan's usage, not billed)` : 'size unknown';
const mins = result?.duration_ms != null ? `${Math.round(result.duration_ms / 60000)} min` : 'unknown';
md += `\n\n---\n**How the run went:** ${actions} browser actions, ${mins}, ${usd}, model ${init?.model || 'unknown'}, ${seen} pictures looked at, ${shots.length} screenshots (workflow artifact "blind-qa").\n`;
const planned = Number(process.env.QA_ACTIONS) || 400;
const sent = Number(existsSync(join(dir, 'sent-back')) && readFileSync(join(dir, 'sent-back'), 'utf8')) || 0;
if (sent) md += `**Sent back to work:** ${sent === 1 ? 'once' : `${sent} times`}: it was about to stop early.\n`;
if (!result && hasReport) md += '**Cut off:** the run ended after this report, while it was still testing.\n';
if (hasReport && actions < (planned * 2) / 3) md += `**Too short:** ${actions} of about ${planned} browser actions, ${seen} pictures looked at. "No issues" means little here: run it again.\n`;
md += blind === true
  ? `**Blind:** yes. The tester had ${tools.length} tools, all of them the browser's: no files, no shell, no code.\n`
  : blind === false
    ? `**Blind: NO.** The tester also had ${notBrowser.join(', ')}. Treat this run as not blind and fix qa/run.sh.\n`
    : '**Blind:** unknown (the tester never started; see claude.log).\n';

// The score goes right under the heading: "ISSUES FOUND" alone reads like a failure when it is one minor finding.
const score = [
  crit.length ? `**Acceptance criteria:** ${crit.length - critOpen.length} of ${crit.length} pass${critOpen.length ? `; open: ${critOpen.join(', ')}` : ''}${noted.length ? `; with a note: ${noted.join(', ')}` : ''}.` : '',
  hasReport ? `**Findings:** ${Object.entries(counts).map(([s, n]) => `${n} ${s}`).join(', ')}.` : '',
].filter(Boolean).join('  \n');
if (score) md = md.replace(/^(#\s*Blind QA report.*)$/im, (heading) => `${heading}\n\n${score}`);

writeFileSync(join(dir, 'report.md'), md);
console.log(md);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `verdict=${verdict}\nblockers=${counts.blocker}\nmajors=${counts.major}\nblind=${blind}\ncriteria=${crit.length}\ncriteria_open=${critOpen.length}\n`);
}
if (blind === false) console.log('::error title=Blind QA::The tester had tools other than the browser: ' + notBrowser.join(', '));
if (counts.blocker) console.log(`::warning title=Blind QA::${counts.blocker} blocker finding(s): see the report.`);
