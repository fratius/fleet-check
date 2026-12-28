import Anthropic from '@anthropic-ai/sdk';

import { costOfAgent, readAnswer, testPrompt, testSchema, type Agent, type Provider, type Reading } from './aitest';
import { getClient, parseJSON } from './claude';
import type { Sent } from './images';

/**
 * One question to one AI agent of the AI test (aitest.ts): the two photos, the prompt, an answer as JSON. Each AI
 * company has its own way of asking; a new model of one of these three needs nothing here, only its ID in the app.
 *   anthropic  the Messages API, with the key the app uses anyway (ANTHROPIC_API_KEY)
 *   openai     the Responses API (developers.openai.com/api/docs/guides/images-vision)
 *   google     the Gemini API's interactions (ai.google.dev/api/interactions-api)
 * The keys of the last two are in the secret AI_TEST_KEYS, made by Deploy from the GitHub secrets OPENAI_API_KEY and
 * GEMINI_API_KEY. Both are asked not to store the request (store: false). Time is the successful request's alone:
 * waiting because the service was busy isn't the agent's.
 */

export type Keys = Record<Provider, string>;
/** Drivers can wait about two minutes for a result (product owner, 2026-12-24): an agent slower than this is too slow. */
export const ANSWER_MS = 120_000;
/** Room for the models that think before they answer (it counts as output). */
const MAX_OUT = 16_000;

/**
 * What went wrong, in one word the app has a sentence for, with what the AI company said. `key`, `model` and `credit`
 * won't get better by asking again: the agent's part of the test stops there.
 */
export type Trouble = 'nokey' | 'key' | 'model' | 'credit' | 'slow' | 'busy' | 'refused' | 'unreadable' | 'rejected';
export const FOR_GOOD: Trouble[] = ['nokey', 'key', 'model', 'credit'];
export class AgentError extends Error {
  // (Written out, not in the constructor's brackets: the tests load this file as it is.)
  trouble: Trouble;
  constructor(trouble: Trouble, said = '') { super(said.replace(/\s+/g, ' ').trim().slice(0, 300)); this.trouble = trouble; }
}
export interface AgentAnswer { reading: Reading; ms: number; inTok: number; outTok: number; cost: number }

interface Raw { text: string; inTok: number; outTok: number; refused?: string }
/** What a request leaves out after the model didn't take it: the strict form of the answer, the finest photo setting. */
interface Without { schema?: boolean; detail?: boolean }

const plain = (prompt: string) => `${prompt}\n\nReply with only JSON that matches this schema:\n${JSON.stringify(testSchema)}`;
const LABELS = ['Image 1 (BEFORE)', 'Image 2 (NOW)'];

async function anthropic(a: Agent, key: string, photos: Sent[], prompt: string, w: Without): Promise<Raw> {
  const res = await getClient(key).messages.create({
    model: a.model, max_tokens: MAX_OUT,
    messages: [{ role: 'user', content: [
      ...photos.flatMap((p, i): Anthropic.ContentBlockParam[] => [{ type: 'text', text: LABELS[i] }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.data } }]),
      { type: 'text', text: w.schema ? plain(prompt) : prompt },
    ] }],
    ...(w.schema ? {} : { output_config: { format: { type: 'json_schema' as const, schema: testSchema as Record<string, unknown> } } }),
  }, { maxRetries: 0, timeout: ANSWER_MS });
  const u = res.usage;
  return {
    text: res.content.map((b) => (b.type === 'text' ? b.text : '')).join(''),
    inTok: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), outTok: u.output_tokens || 0,
    refused: res.stop_reason === 'refusal' ? 'refusal' : undefined,
  };
}

/** A JSON request; a refusal comes back as { status, said } for `troubleOf`. */
async function post(url: string, headers: Record<string, string>, body: unknown): Promise<Record<string, unknown>> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(ANSWER_MS) });
  const text = await r.text();
  let j: unknown = null;
  try { j = JSON.parse(text); } catch { /* not JSON: said as it is */ }
  if (!r.ok) {
    const e = (Array.isArray(j) ? j[0] : j) as { error?: { message?: unknown } } | null;
    throw Object.assign(new Error(typeof e?.error?.message === 'string' ? e.error.message : text.slice(0, 300)), { status: r.status });
  }
  return (j || {}) as Record<string, unknown>;
}

export function openaiBody(a: Agent, photos: Sent[], prompt: string, w: Without = {}) {
  return {
    model: a.model, store: false, max_output_tokens: MAX_OUT,
    input: [{ role: 'user', content: [
      ...photos.flatMap((p, i) => [{ type: 'input_text', text: LABELS[i] }, { type: 'input_image', image_url: `data:image/jpeg;base64,${p.data}`, detail: w.detail ? 'high' : 'original' }]),
      { type: 'input_text', text: w.schema ? plain(prompt) : prompt },
    ] }],
    ...(w.schema ? {} : { text: { format: { type: 'json_schema', name: 'new_damage', strict: true, schema: testSchema } } }),
  };
}
export function openaiRaw(j: Record<string, unknown>): Raw {
  const parts = ((j.output as { type?: string; content?: { type?: string; text?: string; refusal?: string }[] }[]) || []).filter((o) => o.type === 'message').flatMap((o) => o.content || []);
  const u = (j.usage || {}) as { input_tokens?: number; output_tokens?: number };
  return {
    text: parts.filter((p) => p.type === 'output_text').map((p) => p.text || '').join(''), inTok: u.input_tokens || 0, outTok: u.output_tokens || 0,
    refused: parts.find((p) => p.type === 'refusal')?.refusal,
  };
}

export function googleBody(a: Agent, photos: Sent[], prompt: string, w: Without = {}) {
  return {
    model: a.model, store: false,
    input: [
      ...photos.flatMap((p, i) => [{ type: 'text', text: LABELS[i] }, { type: 'image', data: p.data, mime_type: 'image/jpeg', ...(w.detail ? {} : { resolution: 'ultra_high' }) }]),
      { type: 'text', text: w.schema ? plain(prompt) : prompt },
    ],
    generation_config: { max_output_tokens: MAX_OUT },
    ...(w.schema ? {} : { response_format: { type: 'text', mime_type: 'application/json', schema: testSchema } }),
  };
}
export function googleRaw(j: Record<string, unknown>): Raw {
  const parts = ((j.steps as { type?: string; content?: { type?: string; text?: string }[] }[]) || []).filter((o) => o.type === 'model_output').flatMap((o) => o.content || []);
  // Google counts the thinking apart from the answer and bills both as output.
  const u = (j.usage || {}) as { total_input_tokens?: number; total_output_tokens?: number; total_thought_tokens?: number };
  return { text: parts.filter((p) => p.type === 'text').map((p) => p.text || '').join(''), inTok: u.total_input_tokens || 0, outTok: (u.total_output_tokens || 0) + (u.total_thought_tokens || 0) };
}

function send(a: Agent, key: string, photos: Sent[], prompt: string, w: Without): Promise<Raw> {
  if (a.provider === 'openai') return post('https://api.openai.com/v1/responses', { Authorization: `Bearer ${key}` }, openaiBody(a, photos, prompt, w)).then(openaiRaw);
  if (a.provider === 'google') return post('https://generativelanguage.googleapis.com/v1beta/interactions', { 'x-goog-api-key': key }, googleBody(a, photos, prompt, w)).then(googleRaw);
  return anthropic(a, key, photos, prompt, w);
}

/** What an error of any of the three means (their status codes are the same, the wording isn't). */
export function troubleOf(e: unknown): AgentError {
  if (e instanceof AgentError) return e;
  const x = e as { name?: string; status?: number; message?: string } | null;
  const said = String(x?.message || e || '');
  if (x?.name === 'TimeoutError' || x?.name === 'AbortError' || e instanceof Anthropic.APIConnectionTimeoutError) return new AgentError('slow');
  const s = x?.status;
  // Google words "too many this minute" like "out of credit", but says when to try again.
  const soon = s === 429 && /retry in|per.?minute|rate.?limit/i.test(said) && !/insufficient_quota/i.test(said);
  if (!soon && s !== undefined && s < 500 && /credit balance|insufficient_quota|exceeded your current quota|billing|prepay/i.test(said)) return new AgentError('credit', said);
  if (s === 404 || /model.{0,80}(not found|does not exist|not supported|is not available)|access to model/i.test(said)) return new AgentError('model', said);
  if (s === 401 || s === 403 || /api key not valid|invalid api key|incorrect api key/i.test(said)) return new AgentError('key', said);
  if (s === 429 || s === undefined || s >= 500) return new AgentError('busy', said);
  return new AgentError('rejected', said);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** How long to wait before asking a busy service again. */
const WAITS = [5_000, 15_000, 40_000];

/**
 * Asks one agent about one pair of photos. A service that's busy is asked again (three times), and a model that
 * doesn't take the strict answer form or the finest photo setting is asked without it.
 */
export async function askAgent(a: Agent, keys: Keys, photos: Sent[], o: { fake?: boolean; again?: boolean } = {}): Promise<AgentAnswer> {
  if (o.fake) return fakeAnswer(a, photos);
  const key = keys[a.provider];
  if (!key) throw new AgentError('nokey');
  const prompt = testPrompt(a.provider);
  const w: Without = {};
  for (let waited = 0; ;) {
    const t0 = Date.now();
    let raw: Raw;
    try { raw = await send(a, key, photos, prompt, w); } catch (e) {
      const said = String((e as Error)?.message || '');
      if ((e as { status?: number })?.status === 400) {
        if (!w.detail && a.provider !== 'anthropic' && /resolution|detail/i.test(said)) { w.detail = true; continue; }
        if (!w.schema && /schema|response_format|output_config|text\.format|format/i.test(said)) { w.schema = true; continue; }
      }
      const t = troubleOf(e);
      if (t.trouble === 'busy' && o.again !== false && waited < WAITS.length) { await sleep(WAITS[waited++]); continue; }
      throw t;
    }
    const ms = Date.now() - t0;
    if (raw.refused) throw new AgentError('refused', raw.refused);
    let reading: Reading | null = null;
    try { reading = readAnswer(a.provider, parseJSON(raw.text)); } catch { /* said below */ }
    // It was paid for all the same: the cost goes with the error.
    const cost = costOfAgent(a, raw.inTok, raw.outTok);
    if (!reading) throw Object.assign(new AgentError('unreadable', raw.text), { cost, ms });
    return { reading, ms, inTok: raw.inTok, outTok: raw.outTok, cost };
  }
}

/**
 * The emulators ask no AI (as in claude.ts): made-up answers that differ by model, so the test page and its numbers can
 * be tested. A spot at the front bumper; with "luna" in the model's ID one in the wrong place too; "nothing" finds
 * none; "missing" isn't a model there is; "slow" never answers in time.
 */
async function fakeAnswer(a: Agent, photos: Sent[]): Promise<AgentAnswer> {
  await sleep(50);
  if (/missing/.test(a.model)) throw new AgentError('model', `The model ${a.model} does not exist.`);
  if (/slow/.test(a.model)) throw new AgentError('slow');
  const spot = { box: a.provider === 'google' ? [350, 300, 500, 500] : [0.3, 0.35, 0.5, 0.5], panel: 'front bumper', type: 'scratch', confidence: 0.8, why: 'Test answer.' };
  const wrong = { ...spot, box: a.provider === 'google' ? [850, 850, 950, 950] : [0.85, 0.85, 0.95, 0.95], panel: 'rear bumper', confidence: 0.4 };
  const reading = readAnswer(a.provider, { comparable: true, issue: null, changes: /nothing/.test(a.model) ? [] : /luna/.test(a.model) ? [spot, wrong] : [spot] })!;
  const inTok = 4700 * photos.length + 900, outTok = 300;
  return { reading, ms: 3000 + a.model.length * 100, inTok, outTok, cost: costOfAgent(a, inTok, outTok) };
}
