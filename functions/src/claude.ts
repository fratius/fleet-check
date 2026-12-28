import Anthropic from '@anthropic-ai/sdk';
import { HttpsError } from 'firebase-functions/https';
import { logger } from 'firebase-functions';

import { fail } from './i18n';
import type { Sent } from './images';
import { MODELS, costOf, round, type Tier, type Usage } from './models';

let client: Anthropic | null = null;
let clientKey = '';
/**
 * Which Anthropic workspace the requests are for. Only a key that works in several workspaces needs it: Anthropic
 * refuses every request from such a key that doesn't name one ("This API key is not scoped to a workspace", as on
 * 11 Nov 2026). A key made for one workspace needs nothing. Deploy passes the GitHub variable
 * ANTHROPIC_WORKSPACE_ID (wrkspc_…) to the functions and checks the key before anything goes out.
 */
export function workspaceHeader(env: Record<string, string | undefined> = process.env): Record<string, string> {
  const id = (env.ANTHROPIC_WORKSPACE_ID || '').trim();
  return /^wrkspc_[A-Za-z0-9]+$/.test(id) ? { 'anthropic-workspace-id': id } : {};
}
export function getClient(key: string) {
  if (!key) throw fail('failed-precondition', 'The AI key isn\'t set. Add the ANTHROPIC_API_KEY secret in GitHub and run the Deploy workflow.');
  if (!client || clientKey !== key) { client = new Anthropic({ apiKey: key, maxRetries: 2, timeout: 240_000, defaultHeaders: workspaceHeader() }); clientKey = key; }
  return client;
}

/** What goes with the prompt: a photo, a PDF (a fleet list), or text (the start of a spreadsheet). */
export type Part = { label?: string; image: Sent } | { label?: string; pdf: Buffer } | { label?: string; text: string };
export interface Answer<T> { obj: T; usage: Usage; model: string }

/**
 * One call to Claude with images and a prompt. Asks for JSON that matches `schema`
 * (structured output), and falls back to plain JSON in the text if the model rejects the schema.
 */
export async function ask<T>(key: string, tier: Tier, parts: Part[], prompt: string, schema: object, maxTokens: number): Promise<Answer<T>> {
  if (process.env.FUNCTIONS_EMULATOR === 'true' && key === 'not-used-in-tests') return testAnswer<T>(tier, parts, schema, prompt);
  const c = getClient(key);
  const model = MODELS[tier].id;
  const content: Anthropic.ContentBlockParam[] = [];
  for (const p of parts) {
    if (p.label) content.push({ type: 'text', text: p.label });
    if ('image' in p) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.image.data } });
    else if ('pdf' in p) content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.pdf.toString('base64') } });
    else content.push({ type: 'text', text: p.text });
  }
  const t0 = Date.now();
  const send = (structured: boolean) => c.messages.create({
    model,
    max_tokens: maxTokens,
    messages: [{ role: 'user', content: [...content, { type: 'text', text: structured ? prompt : `${prompt}\n\nReply with only JSON that matches this schema:\n${JSON.stringify(schema)}` }] }],
    ...(structured ? { output_config: { format: { type: 'json_schema' as const, schema: schema as Record<string, unknown> } } } : {}),
  });
  let res: Anthropic.Message;
  try {
    try {
      res = await send(true);
    } catch (e) {
      if (e instanceof Anthropic.BadRequestError && /output_config|format|schema/i.test(e.message)) {
        logger.warn('Structured output rejected, retrying with plain JSON', { model, message: e.message });
        res = await send(false);
      } else throw e;
    }
  } catch (e) {
    throw toHttps(e);
  }
  const ms = Date.now() - t0;
  const u = res.usage;
  const inTok = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
  const outTok = u.output_tokens || 0;
  const usage: Usage = { ms, calls: 1, images: parts.filter((p) => !('text' in p)).length, inTok, outTok, cost: round(costOf(tier, inTok, outTok)) };
  const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  if (res.stop_reason === 'refusal') throw fail('aborted', 'The AI declined to answer for these photos. Try other photos.');
  let obj: T;
  try { obj = parseJSON(text) as T; } catch {
    logger.error('Unreadable answer', { model, stop: res.stop_reason, text: text.slice(0, 500) });
    throw fail('aborted', res.stop_reason === 'max_tokens' ? 'The AI answer was cut off. Try again.' : 'The AI answer couldn\'t be read. Try again.');
  }
  logger.info('claude call', { model, ms, images: parts.length, inTok, outTok, cost: usage.cost });
  return { obj, usage, model };
}

export function parseJSON(t: string): unknown {
  t = String(t || '');
  const m = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (m) t = m[1];
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('no json');
  return JSON.parse(t.slice(a, b + 1));
}

/** Anthropic's answers about the workspace: none named for a key that needs one, not a workspace ID, or not this key's. */
export const wrongWorkspace = (msg: string) => /anthropic-workspace-id|not scoped to a workspace|Workspace \S+ not found/i.test(msg);

function toHttps(e: unknown): HttpsError {
  if (e instanceof HttpsError) return e;
  if (e instanceof Anthropic.APIConnectionTimeoutError) return fail('deadline-exceeded', 'The AI took too long to answer. Try again.');
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return fail('failed-precondition', 'The Anthropic API key was refused. Check the ANTHROPIC_API_KEY secret in GitHub and run the Deploy workflow again.');
  }
  if (e instanceof Anthropic.RateLimitError) return fail('resource-exhausted', 'Too many AI checks at once. Wait a minute and try again.');
  if (e instanceof Anthropic.APIError) {
    const msg = String(e.message || '');
    logger.error('Anthropic API error', { status: e.status, message: msg });
    if (/credit balance|billing/i.test(msg)) return fail('resource-exhausted', 'The Anthropic account is out of credit. Add credit in the Claude Console.');
    // The key works in several workspaces and the request named none, or one the key can't use: the key's setup,
    // like a refused key, and nothing the person at the van can do about it (see workspaceHeader).
    if (wrongWorkspace(msg)) return fail('failed-precondition', 'The Anthropic API key was refused. Check the ANTHROPIC_API_KEY secret in GitHub and run the Deploy workflow again.');
    // What Anthropic said, without the wrapping around it.
    const said = (e.error as { error?: { message?: unknown } } | undefined)?.error?.message;
    if (e.status === 400) return fail('invalid-argument', 'The AI rejected the request: {why}', { why: (typeof said === 'string' && said ? said : msg).slice(0, 200) });
    if (e.status === 404) return fail('failed-precondition', 'This AI model isn\'t available on the Anthropic account. Pick another model in Account.');
    return fail('unavailable', 'The AI service is busy or down. Try again in a minute.');
  }
  if (e instanceof Anthropic.APIConnectionError) return fail('unavailable', 'Couldn\'t reach the AI service. Try again.');
  logger.error('Unexpected error', e as Error);
  return fail('internal', 'Something went wrong on the server. Try again.');
}

/**
 * The emulator tests run without the Claude API (their key is "not-used-in-tests"): a fixed answer that fits the
 * schema, with made-up usage, so the checks can be tested end to end. Never used outside the emulator.
 */
/** The column keys a fleet-list mapping may use (fleetfile.ts: mapSchema), so a manager's answer has no money in it. */
const mapKeys = (props: Record<string, unknown>) =>
  (props.tables as { items?: { properties?: { columns?: { items?: { properties?: { key?: { enum?: string[] } } } } } } })?.items?.properties?.columns?.items?.properties?.key?.enum || [];
function testAnswer<T>(tier: Tier, parts: Part[], schema: object, prompt = ''): Answer<T> {
  const props = (schema as { properties?: Record<string, unknown> }).properties || {};
  // The damage comparison (compare.ts): the first look marks a spot on the first photo of a walk-around (the front),
  // unless the van's plate or name says QUIET; the second look calls it new damage.
  const marks = /\(photo 1\):/.test(prompt) && !/quiet/i.test(prompt);
  const obj = 'comparable' in props
    ? { sameVan: true, comparable: true, issue: null, unsure: false,
      changes: marks ? [{ box: [0.3, 0.35, 0.5, 0.5], beforeBox: [0.3, 0.35, 0.5, 0.5], panel: 'front bumper', type: 'scratch', sizeCm: 6, confidence: 0.7, why: 'Test answer.' }] : [] }
    : 'decisions' in props
    ? { decisions: [{ spot: 1, verdict: 'new', type: 'scratch', sizeCm: 6, severity: 'cosmetic', confidence: 0.9, reason: 'Test answer.' }], more: [] }
    : 'more' in props
    // A PDF or photos of a printed fleet list, copied into a table (fleetfile.ts).
    ? { readable: true, more: false, notes: null, rows: [
      ['Kennzeichen', 'Fzg-Nr.', 'Standort', 'Fahrzeug', 'FIN', 'HU', 'Leasingrate', 'Kraftstoff', 'Fahrer'],
      ['B-PDF 1', 'P1', 'DXX1', 'Mercedes-Benz Sprinter', 'WDB9066331S000001', '03/2027', '705,50', 'Diesel', 'Max'],
      ['B-PDF 2', 'P2', 'DXX1', 'Mercedes-Benz Sprinter', '', '', '', 'Elektro', ''],
    ] }
    : 'dates' in props
    // Which column holds what. The emulator tests upload fleet lists laid out like the table above.
    ? { dates: 'day-first', notes: null, values: [{ key: 'fuel', from: 'Elektro', to: 'electric' }],
      tables: [{ table: 1, use: true, headerRow: 1, firstRow: 2, lastRow: null, station: null, columns: [
        { col: 'A', key: 'plate' }, { col: 'B', key: 'name' }, { col: 'C', key: 'station' }, { col: 'D', key: 'vehicle' }, { col: 'E', key: 'vin' },
        { col: 'F', key: 'due.hu' }, { col: 'G', key: 'monthly' }, { col: 'H', key: 'fuel' }, { col: 'I', key: 'driver' },
      ].filter((c) => mapKeys(props).includes(c.key)) }] }
    : 'types' in props
    // The van type of each model in a fleet list: the first two are large vans, any others aren't known.
    ? { types: [{ n: 1, make: 'Mercedes-Benz', model: 'Sprinter', cls: 'large_van', roof: 'high' }, { n: 2, make: 'Ford', model: 'Transit', cls: 'large_van', roof: 'unknown' }] }
    : 'documentType' in props
    ? { documentType: 'registration certificate', title: 'Zulassungsbescheinigung Teil I', readable: true, sameName: 'not shown', notes: null,
      fields: [
        { key: 'vin', value: 'WF0XXXTTGXKA12345', confidence: 0.95, evidence: 'E WF0XXXTTGXKA12345' },
        { key: 'firstReg', value: '15.05.2023', confidence: 0.9, evidence: 'B 15.05.2023' },
        { key: 'grossKg', value: '3.500', confidence: 0.9, evidence: 'F.2 3500' },
        { key: 'emptyKg', value: '2310', confidence: 0.9, evidence: 'G 2310' },
        { key: 'heightM', value: '2.72', confidence: 0.8, evidence: '20 2720' },
        { key: 'due.hu', value: '03/2027', confidence: 0.85, evidence: 'HU 03/27' },
        { key: 'monthly', value: '705.50', confidence: 0.9, evidence: 'Monatsrate 705,50 EUR' },
        { key: 'fuel', value: 'Diesel', confidence: 0.9, evidence: 'P.3 Diesel' },
      ].filter((f) => ((props.fields as { items?: { properties?: { key?: { enum?: string[] } } } })?.items?.properties?.key?.enum || []).includes(f.key)) }
    : 'last4' in props
    ? { isCard: true, kind: 'fuel', issuer: 'DKV', last4: '4471', plate: null, expiry: '12/29', confidence: 0.95, issue: null }
    : 'items' in props && 'merchant' in props
    ? { readable: true, merchant: 'Test Tankstelle', date: new Date().toISOString().slice(0, 10), time: '14:05', currency: 'EUR', cardLast4: '4471', payment: 'card',
      items: [{ product: 'diesel', description: 'Diesel', quantity: 45.2, unit: 'l', unitPrice: 1.75, total: 79.1 }], total: 79.1, confidence: 0.9, issue: null }
    : 'odometerKm' in props
    ? { readable: true, odometerKm: 48213, unit: 'km', fuelPct: 62.5, batteryPct: null, rangeKm: 410, warnings: ['Tyre pressure'], confidence: 0.92, issue: null }
    : 'plate' in props && 'readable' in props
    // A pick-up's photos (index.ts plateOnWalk): the van's own plate, a different one when it says SWAP, none when DIRTY.
    ? (() => {
      const want = /\[test-plate: ([^\]]+)\]/.exec(prompt)?.[1];
      if (want && /dirty/i.test(want)) return { readable: false, plate: null, confidence: 0.2, issue: 'Plate dirty.' };
      return { readable: true, plate: want ? (/swap/i.test(want) ? 'B-SW 9999' : want) : 'B-FR 1234', confidence: 0.95, issue: null };
    })()
    : 'spots' in props
    ? { spots: [{ image: 1, box: [0.3, 0.35, 0.5, 0.5], panel: 'front bumper', type: 'scratch', sizeCm: 6, confidence: 0.8, mightBe: null, closeup: 'Low, straight on.' }], notVisible: [] }
    // The close-up check of a spot: damage, unless the van's name says SPOTLESS (the tests' close-ups that show none).
    : 'verdict' in props
      ? /spotless/i.test(prompt)
        ? { verdict: 'no_damage', type: null, sizeCm: null, severity: null, confidence: 0.9, reason: 'Test answer.', closeupBox: null }
        : { verdict: 'damage', type: 'scratch', sizeCm: 6, severity: 'cosmetic', confidence: 0.9, reason: 'Test answer.', closeupBox: [0.3, 0.3, 0.6, 0.6] }
      : { class: 'large_van', confidence: 0.9, make: 'Test', model: 'Van', roof: 'high', slidingDoorLeft: 'no', slidingDoorRight: 'yes', rearDoors: 'barn', alternatives: [], photoIssues: [], reason: 'Test answer.',
        plate: 'B-FR 1234', plateImage: 1, plateBox: [0.4, 0.62, 0.6, 0.7] };
  const inTok = 1500 * parts.length, outTok = 200;
  return { obj: obj as T, usage: { ms: 1234, calls: 1, images: parts.length, inTok, outTok, cost: round(costOf(tier, inTok, outTok)) }, model: MODELS[tier].id };
}
