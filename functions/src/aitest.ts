import { IGNORE, cleanBox, type Box } from './compare';
import { DAMAGE_TYPES } from './prompts';

/**
 * The AI test (product owner, 2026-12-28): the app creator uploads pairs of photos of the same van (pick-up and
 * drop-off), marks the new damage himself, and has several AI agents look at every pair. Then he sees what each one
 * found, its false alarms, how long it took and what it cost. Only from the app creator's account; nothing here touches
 * a company's vans, and the damage comparison in the companies (compare.ts) stays as it is.
 *
 * Plain functions here (tests/aitest.test.mjs); the requests to the AI companies are in agents.ts, the server action
 * and the worker in index.ts (section 20). Records: labAgents, labTests, labRuns (with lanes, turns and answers).
 */

export type Provider = 'anthropic' | 'openai' | 'google';
export const PROVIDERS: Provider[] = ['anthropic', 'openai', 'google'];

export interface Agent { name: string; provider: Provider; model: string; /** US dollars per million tokens. */ inPerM: number; outPerM: number }

/**
 * The agents the test starts with, at list prices of December 2026 (platform.claude.com, developers.openai.com and
 * ai.google.dev; Gemini 3.8 Flash at its price from 1 January 2027). He changes them and adds new ones in the app.
 */
export const FIRST_AGENTS: Agent[] = [
  { name: 'Claude Haiku 5.5', provider: 'anthropic', model: 'claude-haiku-5-5', inPerM: 0.1, outPerM: 0.5 },
  { name: 'Claude Sonnet 5.6', provider: 'anthropic', model: 'claude-sonnet-5-6', inPerM: 2, outPerM: 10 },
  { name: 'Claude Opus 5.6', provider: 'anthropic', model: 'claude-opus-5-6', inPerM: 4, outPerM: 20 },
  { name: 'GPT-6 Luna', provider: 'openai', model: 'gpt-6-luna', inPerM: 0.1, outPerM: 0.5 },
  { name: 'GPT-6.1 Terra', provider: 'openai', model: 'gpt-6.1-terra', inPerM: 1, outPerM: 5 },
  { name: 'GPT-6.2 Sol', provider: 'openai', model: 'gpt-6.2-sol', inPerM: 2, outPerM: 10 },
  { name: 'GPT-6.3 Astra', provider: 'openai', model: 'gpt-6.3-astra', inPerM: 8, outPerM: 40 },
  { name: 'Gemini 3.1 Flash-Lite', provider: 'google', model: 'gemini-3.1-flash-lite', inPerM: 0.25, outPerM: 1.5 },
  { name: 'Gemini 3.8 Flash', provider: 'google', model: 'gemini-3.8-flash', inPerM: 1.5, outPerM: 7.5 },
];

/** An agent as typed in the app, tidied; null when something is missing or can't be right. */
export function readAgent(d: Record<string, unknown>): Agent | null {
  const text = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
  const price = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1000 ? v : null);
  const provider = PROVIDERS.find((p) => p === d.provider);
  const model = text(d.model, 100);
  const name = text(d.name, 60) || model;
  const inPerM = price(d.inPerM), outPerM = price(d.outPerM);
  // A model's ID goes into the request as it is: letters, digits and . _ - : / only.
  if (!provider || !/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(model) || inPerM == null || outPerM == null) return null;
  return { name, provider, model, inPerM, outPerM };
}

export const costOfAgent = (a: Pick<Agent, 'inPerM' | 'outPerM'>, inTok: number, outTok: number) => Math.round((inTok * a.inPerM + outTok * a.outPerM)) / 1e6;

/** At most this many spots per pair of photos. */
export const MAX_FOUND = 5;

/**
 * What every agent is asked. The same words for all of them, but for how a place in the photo is written: Google's
 * models are trained on [top, left, bottom, right] from 0 to 1000, the others get fractions of the width and height.
 * Unlike the first look in the companies (comparePrompt), nobody checks after it: the agent stands for its answer.
 */
export function testPrompt(provider: Provider): string {
  const box = provider === 'google'
    ? 'box: [ymin, xmin, ymax, xmax] around it in Image 2, normalized to 0-1000 (origin top left)'
    : 'box: [x0, y0, x1, y1] around it in Image 2, as fractions of the image width and height (0 to 1, origin top left)';
  return `Two photos show the same delivery van from about the same spot:
Image 1 (BEFORE): taken when a driver picked the van up.
Image 2 (NOW): taken when the driver gave it back.

Find damage that is in Image 2 but not in Image 1: new scratches, scuffs, dents, chips, cracks, broken or missing parts (mirror, light, bumper, trim, plate), kerbed rims.
${IGNORE}
A fleet manager acts on every spot you mark: a wrong one costs the driver and the manager time, a missed one costs the company the repair. Mark what you believe is new damage, and say how sure you are.

Answer:
- comparable: false if the two photos can't be compared (another vehicle, another side of the van, far too dark, too blurred). Then say why in issue.
- issue: one short phrase, or null.
- changes: each new damage in Image 2, at most ${MAX_FOUND}, most certain first:
  - ${box}
  - panel: for example "front left wing", "rear bumper, right corner", "left mirror"
  - type: one of ${DAMAGE_TYPES.join(', ')}
  - confidence: 0 to 1 that it is new damage
  - why: one short sentence on what changed
If nothing on the van is new, return an empty list of changes.`;
}
export const testSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['comparable', 'issue', 'changes'],
  properties: {
    comparable: { type: 'boolean' },
    issue: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    changes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['box', 'panel', 'type', 'confidence', 'why'],
        properties: {
          box: { type: 'array', items: { type: 'number' } },
          panel: { type: 'string' },
          type: { type: 'string', enum: DAMAGE_TYPES },
          confidence: { type: 'number' },
          why: { type: 'string' },
        },
      },
    },
  },
};

export interface Change { box: Box; panel: string; type: string; confidence: number; why: string }
export interface Reading { comparable: boolean; issue: string | null; changes: Change[] }

/** A box in the app's form [x0, y0, x1, y1] from 0 to 1, whatever the agent's own is; null if it isn't a box. */
export function boxFrom(provider: Provider, b: unknown): Box | null {
  if (!Array.isArray(b) || b.length !== 4 || b.some((v) => !Number.isFinite(Number(v)))) return null;
  const v = b.map(Number);
  // From 0 to 1000 (Google's always; now and then another model's too), or already fractions.
  const f = v.some((x) => x > 1.5) ? v.map((x) => x / 1000) : v;
  return cleanBox(provider === 'google' ? [f[1], f[0], f[3], f[2]] : f);
}
/** An agent's answer, tidied. Null when it isn't one (no list of changes). */
export function readAnswer(provider: Provider, o: unknown): Reading | null {
  const a = o as { comparable?: unknown; issue?: unknown; changes?: unknown } | null;
  if (!a || typeof a !== 'object' || !Array.isArray(a.changes)) return null;
  const text = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const changes = (a.changes as Record<string, unknown>[]).flatMap((c) => {
    const box = boxFrom(provider, c?.box);
    return box ? [{
      box, panel: text(c.panel, 60), type: DAMAGE_TYPES.includes(c.type as string) ? (c.type as string) : DAMAGE_TYPES[0],
      confidence: Math.round(Math.max(0, Math.min(1, Number(c.confidence) || 0)) * 100) / 100, why: text(c.why, 300),
    }] : [];
  }).slice(0, MAX_FOUND);
  return { comparable: a.comparable !== false, issue: text(a.issue, 160) || null, changes };
}

/* ---------- Scoring ---------- */

/** Where new damage is, as the app creator marked it on the drop-off photo: fractions of its width and height. */
export interface Mark { x: number; y: number }
export function readMarks(v: unknown): Mark[] | null {
  if (!Array.isArray(v) || v.length > 20) return null;
  const out: Mark[] = [];
  for (const m of v as Record<string, unknown>[]) {
    const x = Number(m?.x), y = Number(m?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return null;
    out.push({ x: Math.round(x * 1e4) / 1e4, y: Math.round(y * 1e4) / 1e4 });
  }
  return out;
}

/** A mark counts as found up to this far outside the agent's box (a tap isn't exact). */
export const NEAR = 0.04;
/** A box over more than this share of the photo points at nothing: it finds no damage. */
export const TOO_BIG = 0.4;
export function hits(box: Box, m: Mark): boolean {
  if ((box[2] - box[0]) * (box[3] - box[1]) > TOO_BIG) return false;
  return m.x >= box[0] - NEAR && m.x <= box[2] + NEAR && m.y >= box[1] - NEAR && m.y <= box[3] + NEAR;
}
/** One answer against the marks: how many of them it found, and how many of its spots are on none of them. */
export function judge(changes: { box: Box }[], marks: Mark[]): { found: number; alarms: number } {
  return {
    found: marks.filter((m) => changes.some((c) => hits(c.box, m))).length,
    alarms: changes.filter((c) => !marks.some((m) => hits(c.box, m))).length,
  };
}

export interface Answer { agentId: string; testId: string; ok: boolean; ms: number; cost: number; changes: { box: Box }[] }
export interface Score {
  agentId: string;
  /** Answers that came, and questions without one (an error, or no answer in time). */
  answers: number; failed: number;
  /** Marked damage it was shown, and found of it. */
  damages: number; found: number;
  /** Spots it marked that are no new damage; pairs without new damage it saw, and those it marked something on. */
  alarms: number; clean: number; cleanAlarmed: number;
  /** The usual time (median) and the time only 5 in 100 answers take longer than. */
  ms: number | null; slow: number | null;
  cost: number;
}
export function percentile(xs: number[], p: number): number | null {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b);
  const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return Math.round(s[lo] + (s[hi] - s[lo]) * (i - lo));
}
/**
 * Every agent's score over the pairs that are marked, best first: most of the damage found, then the fewest false
 * alarms per answer, then the cheapest. A question without an answer counts for neither side: it's shown as such.
 */
export function scores(agentIds: string[], answers: Answer[], marks: Map<string, Mark[]>): Score[] {
  const rows = agentIds.map((agentId) => {
    const all = answers.filter((a) => a.agentId === agentId && marks.has(a.testId));
    const ok = all.filter((a) => a.ok);
    const r: Score = {
      agentId, answers: ok.length, failed: all.length - ok.length, damages: 0, found: 0, alarms: 0, clean: 0, cleanAlarmed: 0,
      ms: percentile(ok.map((a) => a.ms), 0.5), slow: percentile(ok.map((a) => a.ms), 0.95), cost: Math.round(all.reduce((s, a) => s + a.cost, 0) * 1e6) / 1e6,
    };
    for (const a of ok) {
      const m = marks.get(a.testId)!;
      const j = judge(a.changes, m);
      r.damages += m.length; r.found += j.found; r.alarms += j.alarms;
      if (!m.length) { r.clean++; if (j.alarms) r.cleanAlarmed++; }
    }
    return r;
  });
  const share = (r: Score) => (r.damages ? r.found / r.damages : 0), alarms = (r: Score) => (r.answers ? r.alarms / r.answers : 0), cost = (r: Score) => (r.answers ? r.cost / r.answers : 0);
  return rows.sort((a, b) => Number(!!b.answers) - Number(!!a.answers) || share(b) - share(a) || alarms(a) - alarms(b) || cost(a) - cost(b));
}
/** For each pair, how many of the agents that answered got it right every time: all its damage, and nothing else. */
export function byPair(answers: Answer[], marks: Map<string, Mark[]>): { testId: string; agents: number; right: number }[] {
  return [...marks.entries()].flatMap(([testId, m]) => {
    const g = new Map<string, boolean>();
    for (const a of answers) {
      if (a.testId !== testId || !a.ok) continue;
      const j = judge(a.changes, m);
      g.set(a.agentId, (g.get(a.agentId) ?? true) && j.found === m.length && !j.alarms);
    }
    return g.size ? [{ testId, agents: g.size, right: [...g.values()].filter(Boolean).length }] : [];
  }).sort((a, b) => a.right / a.agents - b.right / b.agents);
}
