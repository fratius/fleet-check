// How a blind run scores, shared by the report (qa/report.mjs) and by the check that sends a tester back to work
// (qa/stop-hook.mjs). Both read only what the run itself wrote.

// The transcript (claude -p --output-format stream-json) as events; a line cut off mid-write is skipped.
export const events = (text) => text.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);

const said = (evs) => evs.filter((e) => e.type === 'assistant').flatMap((e) => e.message?.content || []);

export const actionsIn = (evs) => said(evs).filter((c) => c.type === 'tool_use').length;

export const textsIn = (evs) => said(evs).filter((c) => c.type === 'text' && c.text?.trim()).map((c) => c.text.trim());

export const isReport = (text) => /#\s*Blind QA report/i.test(text || '');

// Acceptance criteria as the report's table has them, one row each. A note beside the verdict ("PASS (one deviation,
// see F01)") still counts and is listed; until 27 Dec 2026 such a row was left out of the score, so a FAIL with a note
// went unseen. A criterion of the focus without a row is not tested.
export function criteria(report, focus = '') {
  const rows = new Map();
  for (const [, id, cell] of report.matchAll(/^\|[\s*]*(A\d+)\b[^|]*\|([^|]*)\|/gim)) {
    const text = cell.replace(/[*_`]/g, '').trim();
    const v = /\bFAIL\b/.test(text) || /^fail/i.test(text) ? 'FAIL' : /^not tested/i.test(text) ? 'NOT TESTED' : /^pass\b/i.test(text) ? 'PASS' : 'UNCLEAR';
    const key = id.toUpperCase();
    if (!rows.has(key) || rows.get(key).v === 'PASS') rows.set(key, { id: key, v, note: v === 'PASS' && !/^pass$/i.test(text) });
  }
  // The focus lists them one per line: "A1 …", "- A2: …", "**A3:** …".
  for (const [, id] of focus.matchAll(/^[\s>*_-]*(A\d+)\b/gm)) if (!rows.has(id)) rows.set(id, { id, v: 'NOT TESTED', note: false });
  return [...rows.values()].sort((a, b) => a.id.slice(1) - b.id.slice(1));
}
