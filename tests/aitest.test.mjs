// The AI test (functions/src/aitest.ts, agents.ts; src/lib/aitest.ts): what each AI company is asked, how its answer is
// read, and how the agents are scored against the marked damage. No AI is asked here; the whole way through (upload,
// mark, run, results) is in tests/history.test.mjs and, in a browser, tests/other.e2e.mjs.
//
// Run: node --import ./tests/alias.mjs --test tests/aitest.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AgentError, askAgent, googleBody, googleRaw, openaiBody, openaiRaw, troubleOf } from '../functions/src/agents.ts';
import { FIRST_AGENTS, MAX_FOUND, boxFrom, byPair, costOfAgent, hits, judge, percentile, readAgent, readAnswer, readMarks, scores, testPrompt, testSchema } from '../functions/src/aitest.ts';
import { byName, estimate, hits as appHits, price, stuck } from '../src/lib/aitest.ts';

const spot = (box, extra = {}) => ({ box, panel: 'front bumper', type: 'scratch', confidence: 0.8, why: 'New.', ...extra });
const photo = { data: 'QUJD', w: 100, h: 80, tokens: 12 };

test('A2: the test starts with the nine agents he named, three companies, each with its prices', () => {
  assert.deepEqual(FIRST_AGENTS.map((a) => a.name), ['Claude Haiku 5.5', 'Claude Sonnet 5.6', 'Claude Opus 5.6', 'GPT-6 Luna', 'GPT-6.1 Terra', 'GPT-6.2 Sol', 'GPT-6.3 Astra', 'Gemini 3.1 Flash-Lite', 'Gemini 3.8 Flash']);
  for (const a of FIRST_AGENTS) assert.deepEqual(readAgent(a), a, a.name);
});

test('A3: a new agent needs a company, a model ID and both prices; the name may be left out', () => {
  assert.deepEqual(readAgent({ provider: 'openai', model: ' gpt-7-nova ', inPerM: 3, outPerM: 15 }), { name: 'gpt-7-nova', provider: 'openai', model: 'gpt-7-nova', inPerM: 3, outPerM: 15 });
  for (const wrong of [{ provider: 'deepai' }, { model: '' }, { model: 'a b' }, { model: '"}' }, { inPerM: null }, { outPerM: -1 }, { inPerM: '2' }]) {
    assert.equal(readAgent({ provider: 'openai', model: 'gpt-7', inPerM: 3, outPerM: 15, ...wrong }), null, JSON.stringify(wrong));
  }
  assert.equal(price('0,10'), 0.1); assert.equal(price('2'), 2);
  for (const x of ['', ' ', 'abc', '-1']) assert.equal(price(x), null, x);
});

test('every agent gets the same question; only the way a place is written differs for Google', () => {
  assert.equal(testPrompt('anthropic'), testPrompt('openai'));
  assert.match(testPrompt('google'), /\[ymin, xmin, ymax, xmax\]/);
  assert.equal(testPrompt('google').replace(/ {2}- box: .*/, ''), testPrompt('openai').replace(/ {2}- box: .*/, ''));
  // The live comparison's list of what isn't damage.
  assert.match(testPrompt('openai'), /rain drops, wet paint/);
});

test('an agent\'s spots land in the same place whatever its way of writing them', () => {
  const same = [0.3, 0.35, 0.5, 0.5];
  assert.deepEqual(boxFrom('anthropic', [0.3, 0.35, 0.5, 0.5]), same);
  assert.deepEqual(boxFrom('google', [350, 300, 500, 500]), same);
  assert.deepEqual(boxFrom('openai', [300, 350, 500, 500]), same, 'now and then from 0 to 1000');
  for (const b of [null, [1, 2, 3], ['a', 0, 1, 1], {}]) assert.equal(boxFrom('openai', b), null);
  const r = readAnswer('openai', { comparable: true, issue: 'null', changes: [spot(same), { box: 'x' }, ...Array(9).fill(spot(same, { type: 'made up', confidence: 7 }))] });
  assert.equal(r.changes.length, MAX_FOUND);
  assert.equal(r.changes[1].confidence, 1);
  assert.ok(testSchema.properties.changes.items.properties.type.enum.includes(r.changes[1].type));
  assert.equal(readAnswer('openai', { comparable: true }), null, 'no list isn\'t "nothing found"');
  assert.equal(readAnswer('openai', null), null);
});

test('A8: a mark counts as found when a spot is on it or right beside it; a box over half the van finds nothing', () => {
  const m = { x: 0.4, y: 0.42 };
  assert.ok(hits([0.3, 0.35, 0.5, 0.5], m));
  assert.ok(hits([0.43, 0.35, 0.5, 0.5], m), 'a tap isn\'t exact');
  assert.ok(!hits([0.6, 0.35, 0.7, 0.5], m));
  assert.ok(!hits([0, 0, 1, 1], m));
  // Two boxes on one mark: found once, and neither is a false alarm.
  assert.deepEqual(judge([{ box: [0.3, 0.35, 0.5, 0.5] }, { box: [0.38, 0.4, 0.45, 0.45] }, { box: [0.8, 0.8, 0.9, 0.9] }], [m, { x: 0.1, y: 0.1 }]), { found: 1, alarms: 1 });
  // The app draws them by the same rule.
  for (const box of [[0.3, 0.35, 0.5, 0.5], [0.43, 0.35, 0.5, 0.5], [0.45, 0.35, 0.5, 0.5], [0, 0, 1, 1], [0.1, 0.1, 0.74, 0.74], [0.6, 0.35, 0.7, 0.5]]) assert.equal(appHits(box, m), hits(box, m), box.join());
});

test('A8: the scores: most damage found first, then fewest false alarms, then cheapest; no answer counts for neither side', () => {
  const on = [{ box: [0.3, 0.35, 0.5, 0.5] }], off = [{ box: [0.8, 0.8, 0.9, 0.9] }];
  const a = (agentId, testId, changes, ms = 1000, cost = 0.01, ok = true) => ({ agentId, testId, ok, ms, cost, changes });
  const marks = new Map([['p1', [{ x: 0.4, y: 0.42 }]], ['p2', []]]);
  const rows = scores(['dear', 'cheap', 'loud', 'blind', 'dead'], [
    a('dear', 'p1', on, 9000, 0.05), a('dear', 'p2', []), a('cheap', 'p1', on, 2000, 0.001), a('cheap', 'p2', [], 4000, 0.001),
    a('loud', 'p1', [...on, ...off]), a('loud', 'p2', off), a('blind', 'p1', []), a('blind', 'p2', [], 0, 0, false),
    a('dead', 'p1', [], 0, 0, false), a('cheap', 'p3', off),
  ], marks);
  assert.deepEqual(rows.map((r) => r.agentId), ['cheap', 'dear', 'loud', 'blind', 'dead']);
  const by = Object.fromEntries(rows.map((r) => [r.agentId, r]));
  assert.deepEqual(by.cheap, { agentId: 'cheap', answers: 2, failed: 0, damages: 1, found: 1, alarms: 0, clean: 1, cleanAlarmed: 0, ms: 3000, slow: 3900, cost: 0.002 }, 'the pair that isn\'t marked (p3) is left out');
  assert.deepEqual([by.loud.alarms, by.loud.clean, by.loud.cleanAlarmed], [2, 1, 1]);
  assert.deepEqual([by.blind.answers, by.blind.failed, by.blind.damages, by.blind.found], [1, 1, 1, 0]);
  assert.deepEqual([by.dead.answers, by.dead.failed, by.dead.ms], [0, 1, null]);
  assert.equal(percentile([], 0.5), null);
  // Pair by pair, the hardest first: p1 right for cheap and dear, p2 for them too, loud on neither, blind not on p1.
  assert.deepEqual(byPair([a('x', 'p1', on), a('x', 'p2', off), a('y', 'p1', on), a('y', 'p2', [])], marks), [{ testId: 'p2', agents: 2, right: 1 }, { testId: 'p1', agents: 2, right: 2 }]);
  // Asked three times: right only when right every time.
  assert.deepEqual(byPair([a('x', 'p1', on), a('x', 'p1', []), a('x', 'p1', on)], new Map([['p1', marks.get('p1')]])), [{ testId: 'p1', agents: 1, right: 0 }]);
});

test('A6: marks are places on the photo; an empty list says there is no new damage', () => {
  assert.deepEqual(readMarks([]), []);
  assert.deepEqual(readMarks([{ x: 0.123456, y: 1 }]), [{ x: 0.1235, y: 1 }]);
  for (const x of [null, 'x', [{ x: 2, y: 0 }], [{ x: 0.5 }], Array(21).fill({ x: 0, y: 0 })]) assert.equal(readMarks(x), null);
});

test('A7: what a test costs, before it starts: about what the list prices say', () => {
  // Nine agents, one pair: about 22 US cents (the plan's estimate of 28 Dec 2026).
  const one = estimate(FIRST_AGENTS, 1);
  assert.ok(one > 0.15 && one < 0.35, String(one));
  assert.ok(Math.abs(estimate(FIRST_AGENTS, 30) - 30 * one) < 1e-9);
  assert.equal(costOfAgent({ inPerM: 4, outPerM: 20 }, 10_000, 1_000), 0.06);
});

test('A5: photos of a walk-around come in the order of their file names, or as picked when they have none', () => {
  assert.deepEqual(byName([{ fileName: 'IMG_10.jpg' }, { fileName: 'IMG_9.jpg' }]).map((x) => x.fileName), ['IMG_9.jpg', 'IMG_10.jpg']);
  const picked = [{ fileName: null, k: 2 }, { fileName: 'A.jpg', k: 1 }];
  assert.deepEqual(byName(picked), picked);
});

test('A7: an agent whose worker went silent can be taken up again', () => {
  const l = { status: 'running', beat: 1_000_000 };
  assert.equal(stuck(l, l.beat + 60_000), false);
  assert.equal(stuck(l, l.beat + 11 * 60_000), true);
  assert.equal(stuck({ ...l, status: 'done' }, l.beat + 11 * 60_000), false);
});

test('OpenAI and Google are asked not to keep the photos, for JSON of the same form, and with the finest photo setting', () => {
  const a = { name: 'x', provider: 'openai', model: 'gpt-6-luna', inPerM: 1, outPerM: 1 };
  const o = openaiBody(a, [photo, photo], 'Q');
  assert.equal(o.store, false);
  assert.equal(o.model, 'gpt-6-luna');
  assert.equal(o.text.format.strict, true);
  assert.deepEqual(o.text.format.schema, testSchema);
  const pics = o.input[0].content.filter((c) => c.type === 'input_image');
  assert.deepEqual(pics.map((p) => [p.image_url, p.detail]), Array(2).fill(['data:image/jpeg;base64,QUJD', 'original']));
  const g = googleBody({ ...a, provider: 'google' }, [photo, photo], 'Q');
  assert.equal(g.store, false);
  assert.deepEqual(g.response_format.schema, testSchema);
  assert.deepEqual(g.input.filter((c) => c.type === 'image').map((p) => [p.data, p.resolution]), Array(2).fill(['QUJD', 'ultra_high']));
  // A model that doesn't take one of them is asked without it.
  assert.equal(openaiBody(a, [photo], 'Q', { schema: true }).text, undefined);
  assert.match(openaiBody(a, [photo], 'Q', { schema: true }).input[0].content.at(-1).text, /Reply with only JSON/);
  assert.equal(googleBody(a, [photo], 'Q', { detail: true }).input[1].resolution, undefined);
});

test('their answers are read, and the thinking is paid for too', () => {
  assert.deepEqual(openaiRaw({ output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: '{"a":' }, { type: 'output_text', text: '1}' }] }], usage: { input_tokens: 9000, output_tokens: 700 } }),
    { text: '{"a":1}', inTok: 9000, outTok: 700, refused: undefined });
  assert.equal(openaiRaw({ output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'No.' }] }] }).refused, 'No.');
  assert.deepEqual(googleRaw({ steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: '{}' }] }], usage: { total_input_tokens: 5000, total_output_tokens: 200, total_thought_tokens: 300 } }), { text: '{}', inTok: 5000, outTok: 500 });
});

test('A12: why an agent didn\'t answer is told apart: key, model, credit, busy, too slow', () => {
  const e = (status, message) => troubleOf(Object.assign(new Error(message), { status })).trouble;
  assert.equal(e(401, 'Incorrect API key provided'), 'key');
  assert.equal(e(400, 'API key not valid. Please pass a valid API key.'), 'key');
  assert.equal(e(404, 'The model `gpt-9` does not exist or you do not have access to it.'), 'model');
  assert.equal(e(403, 'Project `x` does not have access to model `gpt-6.3-astra`'), 'model');
  assert.equal(e(429, 'You exceeded your current quota, please check your plan and billing details.'), 'credit');
  assert.equal(e(429, 'You exceeded your current quota, please check your plan and billing details. Please retry in 12.5s.'), 'busy', 'Google\'s wording for too many this minute');
  assert.equal(e(429, 'Rate limit reached for gpt-6-luna'), 'busy');
  assert.equal(e(400, 'Your credit balance is too low to access the Anthropic API.'), 'credit');
  assert.equal(e(503, 'Overloaded'), 'busy');
  assert.equal(e(400, 'Something else'), 'rejected');
  assert.equal(troubleOf(Object.assign(new Error('x'), { name: 'TimeoutError' })).trouble, 'slow');
  assert.equal(troubleOf(new TypeError('fetch failed')).trouble, 'busy');
});

/** Answers in place of the AI companies, one after another; what was asked is kept. */
async function withFetch(replies, fn) {
  const real = globalThis.fetch, asked = [];
  globalThis.fetch = async (url, o) => {
    asked.push({ url, headers: o.headers, body: JSON.parse(o.body) });
    const [status, json] = replies.shift();
    return new Response(typeof json === 'string' ? json : JSON.stringify(json), { status });
  };
  try { return { out: await fn().catch((e) => e), asked }; } finally { globalThis.fetch = real; }
}
test('asking a GPT and a Gemini agent, end to end: the request, the answer in the app\'s form, the cost', async () => {
  const keys = { anthropic: 'a', openai: 'sk-o', google: 'g-1' };
  const said = (box) => JSON.stringify({ comparable: true, issue: null, changes: [spot(box)] });
  const gpt = { name: 'x', provider: 'openai', model: 'gpt-6-luna', inPerM: 1, outPerM: 10 };
  const o = await withFetch([[200, { output: [{ type: 'message', content: [{ type: 'output_text', text: said([0.3, 0.35, 0.5, 0.5]) }] }], usage: { input_tokens: 10_000, output_tokens: 100 } }]], () => askAgent(gpt, keys, [photo, photo]));
  assert.equal(o.asked[0].url, 'https://api.openai.com/v1/responses');
  assert.equal(o.asked[0].headers.Authorization, 'Bearer sk-o');
  assert.deepEqual(o.out.reading.changes[0].box, [0.3, 0.35, 0.5, 0.5]);
  assert.equal(o.out.cost, 0.011);
  // Gemini: the photo setting is refused once, then it's asked without it.
  const gem = { ...gpt, provider: 'google', model: 'gemini-3.8-flash' };
  const g = await withFetch([[400, { error: { message: 'resolution ultra_high is not supported by this model' } }],
    [200, { steps: [{ type: 'model_output', content: [{ type: 'text', text: said([350, 300, 500, 500]) }] }], usage: { total_input_tokens: 5000, total_output_tokens: 100 } }]], () => askAgent(gem, keys, [photo, photo]));
  assert.equal(g.asked.length, 2);
  assert.equal(g.asked[1].headers['x-goog-api-key'], 'g-1');
  assert.deepEqual(g.out.reading.changes[0].box, [0.3, 0.35, 0.5, 0.5]);
  // A wrong model ID, no key, an answer that isn't one (its cost still counts).
  const no = await withFetch([[404, { error: { message: 'The model `gpt-x` does not exist' } }]], () => askAgent(gpt, keys, [photo, photo]));
  assert.ok(no.out instanceof AgentError); assert.equal(no.out.trouble, 'model');
  assert.equal((await withFetch([], () => askAgent(gpt, { ...keys, openai: '' }, [photo, photo]))).out.trouble, 'nokey');
  const odd = await withFetch([[200, { output: [{ type: 'message', content: [{ type: 'output_text', text: 'Looks fine to me.' }] }], usage: { input_tokens: 10_000, output_tokens: 100 } }]], () => askAgent(gpt, keys, [photo, photo]));
  assert.deepEqual([odd.out.trouble, odd.out.cost], ['unreadable', 0.011]);
});
