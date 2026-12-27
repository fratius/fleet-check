// Claude Code runs this when the blind tester is about to stop (the Stop hook that qa/run.sh sets). A tester that has
// used little of its budget, or left criteria untested with budget to spare, is sent back to work, twice at most.
// The brief already says a run that stops before two thirds of its budget isn't finished; one quit after 36 of 150
// actions all the same (24 Dec 2026). Prints {"decision": "block", "reason": …} to send it back, or nothing.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { actionsIn, criteria, events, isReport, textsIn } from './score.mjs';

const dir = process.env.QA_DIR;
const read = (file) => (existsSync(join(dir, file)) ? readFileSync(join(dir, file), 'utf8') : '');
let input = {};
try { input = JSON.parse(readFileSync(0, 'utf8')); } catch { /* run by hand: nothing on stdin */ }

const evs = events(read('transcript.jsonl'));
const report = isReport(input.last_assistant_message) ? input.last_assistant_message : textsIn(evs).findLast(isReport) || '';
const actions = actionsIn(evs);
const planned = Number(process.env.QA_ACTIONS) || 400;
const untested = criteria(report, process.env.QA_FOCUS || '').filter((c) => c.v === 'NOT TESTED').map((c) => c.id);
const sent = Number(read('sent-back')) || 0;
// Past half its time, sending it back risks the time limit cutting the run off.
const started = Number(process.env.QA_STARTED);
const late = started > 0 && (Date.now() / 1000 - started) / 60 > (Number(process.env.QA_MINUTES) || 60) / 2;

if (sent < 2 && !late && actions < planned * 0.8 && (actions < (planned * 2) / 3 || untested.length)) {
  writeFileSync(join(dir, 'sent-back'), String(sent + 1));
  const left = untested.length ? ` and ${untested.join(', ')} ${untested.length > 1 ? 'are' : 'is'} NOT TESTED` : '';
  process.stdout.write(JSON.stringify({
    decision: 'block',
    reason: `Don't stop yet: you've used ${actions} of about ${planned} browser actions${left}. Keep testing: the criteria first, then the list under "Attack". What your tools really can't do stays NOT TESTED, with the reason. Then write the whole report again, covering everything you tested in this run.`,
  }));
}
