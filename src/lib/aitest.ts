import { N_ } from './i18n';

/**
 * The AI test in the app (functions/src/aitest.ts; product owner, 2026-12-28): the app creator's own pairs of photos,
 * the agents that look at them, and each test's answers. Only the app creator sees any of it (firestore.rules).
 */
export type Provider = 'anthropic' | 'openai' | 'google';
export const PROVIDER_NAME: Record<Provider, string> = { anthropic: 'Anthropic', openai: 'OpenAI', google: 'Google' };
/** Where the key of each company goes on GitHub (deploy.yml). */
export const KEY_NAME: Record<Provider, string> = { anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', google: 'GEMINI_API_KEY' };

export interface LabCheck { at: number; trouble: string | null; said: string; ms: number | null }
export interface LabAgent { id: string; name: string; provider: Provider; model: string; inPerM: number; outPerM: number; on: boolean; createdAt: number; check?: LabCheck | null }
/** Where new damage is on the drop-off photo: fractions of its width and height. */
export interface Mark { x: number; y: number }
export interface LabPair { id: string; n: number; before: string; now: string; bw: number | null; bh: number | null; w: number | null; h: number | null; marks: Mark[] | null; gone: boolean }
export interface LabRun { id: string; n: number; createdAt: number; status: 'running' | 'done' | 'stopped'; agents: Pick<LabAgent, 'id' | 'name' | 'provider' | 'model' | 'inPerM' | 'outPerM'>[]; tests: string[]; times: number; endedAt: number | null }
export interface LabLane { id: string; agentId: string; status: 'running' | 'done' | 'stopped' | 'failed'; done: number; failed: number; cost: number; beat: number; trouble: string | null; said: string }
export interface LabChange { box: [number, number, number, number]; panel: string; type: string; confidence: number; why: string }
export interface LabAnswer { id: string; agentId: string; testId: string; time: number; ok: boolean; trouble?: string; said?: string; ms: number; cost: number; comparable: boolean | null; issue: string | null; changes: LabChange[] }
export interface LabScore { agentId: string; answers: number; failed: number; damages: number; found: number; alarms: number; clean: number; cleanAlarmed: number; ms: number | null; slow: number | null; cost: number }
export interface LabResults { agents: LabScore[]; pairs: { testId: string; agents: number; right: number }[] }
export type Keys = Record<Provider, boolean>;

/** What went wrong with an agent (functions/src/agents.ts), as a sentence. */
export const TROUBLE: Record<string, string> = {
  nokey: N_('No key yet'), key: N_('The key was refused.'), model: N_('There is no such model, or the key can\'t use it.'),
  credit: N_('The account is out of credit, or over its limit.'), slow: N_('No answer within 2 minutes.'), busy: N_('The service is busy or down.'),
  refused: N_('The agent declined to answer.'), unreadable: N_('The answer couldn\'t be read.'), rejected: N_('The request was refused.'),
};

/** A lane whose worker went silent (functions/src/index.ts, LAB_STUCK). */
export const stuck = (l: LabLane, now: number) => l.status === 'running' && now - l.beat > 10 * 60_000;

/**
 * What a test will cost, roughly: the two photos at each company's own count, the question, and a short answer. The
 * models that think first use more, so it's said as "about"; the real cost is counted while the test runs.
 */
const IN_TOKENS: Record<Provider, number> = { anthropic: 10_400, openai: 9_700, google: 5_400 };
const OUT_TOKENS = 600;
export const estimate = (agents: Pick<LabAgent, 'provider' | 'inPerM' | 'outPerM'>[], questions: number) =>
  agents.reduce((sum, a) => sum + (IN_TOKENS[a.provider] * a.inPerM + OUT_TOKENS * a.outPerM) / 1e6, 0) * questions;

/** An agent's spot on (or right next to) one of the marks: the twin of `hits` in functions/src/aitest.ts. */
export function hits(box: LabChange['box'], m: Mark): boolean {
  if ((box[2] - box[0]) * (box[3] - box[1]) > 0.4) return false;
  return m.x >= box[0] - 0.04 && m.x <= box[2] + 0.04 && m.y >= box[1] - 0.04 && m.y <= box[3] + 0.04;
}

/** Photos of a walk-around in the order they were taken: by file name where there is one (IMG_9 before IMG_10). */
export function byName<T extends { fileName?: string | null }>(assets: T[]): T[] {
  return assets.every((a) => a.fileName) ? assets.slice().sort((a, b) => a.fileName!.localeCompare(b.fileName!, undefined, { numeric: true })) : assets;
}
/** A price as typed ("0,10"); null when it isn't one. */
export function price(s: string): number | null {
  const v = Number(s.trim().replace(',', '.'));
  return s.trim() && Number.isFinite(v) && v >= 0 && v <= 1000 ? v : null;
}
