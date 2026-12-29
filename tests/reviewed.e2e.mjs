// A finished review shows as finished wherever the walk-around is (product owner, 29 Dec 2026; qa/FEATURES.md 5.59 to
// 5.65), in a real browser against the emulators (Test workflow, job "Pages opened by link", which runs this file after
// tests/links.e2e.mjs and tests/other.e2e.mjs). Until then the comparison card, the walk-around page and the van's list
// went on saying "1 spot to review" after "Finish review".
import assert from 'node:assert/strict';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { after, before, test } from 'node:test';

import { chromium } from 'playwright';

const fnRequire = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp } = fnRequire('firebase-admin/app');
const { getAuth } = fnRequire('firebase-admin/auth');
const { getFirestore } = fnRequire('firebase-admin/firestore');

const APP_DIR = process.env.APP_DIR || new URL('../dist-e2e', import.meta.url).pathname;
const PORT = 8094;
const URL0 = `http://127.0.0.1:${PORT}`;
const app = initializeApp({ projectId: 'demo-fleet-check' }, 'reviewed-e2e');
const db = getFirestore(app);
const auth = getAuth(app);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary' };
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, URL0).pathname);
  let f = join(APP_DIR, p);
  if (!existsSync(f) || statSync(f).isDirectory()) f = join(APP_DIR, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'cache-control': p === '/sw.js' ? 'no-cache' : 'no-store' });
  createReadStream(f).pipe(res);
});

// One company with a van per case, and one with more checks than the app keeps loaded (its newest 500).
const ORG = 'rdOrg1', ST = 'rdSt1', BIG = 'rdBig1', BST = 'rdBigSt1';
const MGR = { email: 'mia.reviewed@example.com', password: 'reviewed-pass-1', name: 'Mia Manager' };
const DRV = { email: 'dora.reviewed@example.com', password: 'reviewed-pass-2', name: 'Dora Driver' };
const BMGR = { email: 'bea.reviewed@example.com', password: 'reviewed-pass-3', name: 'Bea Manager' };
const DAY = 86400_000;
let browser, now;

const van = (org, st, id, plate) => [`orgs/${org}/vehicles/${id}`, { name: '', plate, cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', fuel: 'diesel',
  stationId: st, createdAt: now - 60 * DAY, createdBy: MGR.uid, scanId: null }];
/** A drop-off's photos; `check`: the comparison found one spot and made that check of it. */
const walk = (org, st, id, vehicleId, plate, at, by, check) => [`orgs/${org}/walkarounds/${id}`, { vehicleId, vehicleName: plate, cls: 'large_van', stationId: st, source: 'camera', createdAt: at, createdBy: by.uid,
  totalMs: null, frames: 1, taken: 1, skipped: 0, retakes: 0, photos: [{ n: 1, label: 'Front', w: 900, h: 1200, takenAt: at }], handover: { kind: 'dropoff', assignmentId: `${id}A` }, forHandover: 'dropoff',
  ...(check ? { cmp: { status: 'done', at: at + 60_000, frames: 12, compared: 12, notCompared: [], found: 1, unsure: 0, checkId: check, refAt: at - DAY } } : {}) }];
const spot = { photo: 0, photoLabel: 'Front', box: [0.3, 0.35, 0.5, 0.5], panel: 'front bumper', type: 'scratch', sizeCm: 6, conf: 0.8, mightBe: null, closeup: '', refPath: null, beforePath: null,
  beforeWalkId: 'rdBefore', beforeAt: 1, closeups: [], feedback: null, markPath: null, verdict: { verdict: 'damage', reason: 'x', type: 'scratch', sizeCm: 6 },
  cmp: { verdict: 'damage', confidence: 0.8, reason: 'A new scratch on the bumper.', severity: 'cosmetic' } };
/** The check: made by the comparison, or `hand`: started with "Check for damage". `said`: the manager's finished review. */
const check = (org, st, id, vehicleId, plate, walkId, at, by, { said = null, hand = false } = {}) => [`orgs/${org}/checks/${id}`, { vehicleId, vehicleName: plate, cls: 'large_van', walkId, stationId: st, createdAt: at,
  walkBy: by.uid, tier: 'quick', model: 'test', photos: 1, notVisible: [], missedNote: '', submittedAt: at + 1000,
  ...(hand ? { createdBy: by.uid, spots: [{ ...spot, cmp: undefined, beforeWalkId: undefined, beforeAt: undefined }] } : { createdBy: null, auto: 'compare', walkKind: 'dropoff', refWalkIds: [], refAt: at - DAY, notCompared: [], spots: [spot] }),
  ...(said ? { status: 'reviewed', reviewedAt: at + 2000, review: { decisions: { 0: { note: '', by: MGR.uid, byName: MGR.name, at: at + 2000, known: null, ...said } }, manual: [], by: MGR.uid, byName: MGR.name, at: at + 2000 } }
    : { status: 'submitted', review: null }) }];
const NEW = { damage: true }, NONE = { damage: false };

before(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  now = Date.now();
  for (const p of [MGR, DRV, BMGR]) p.uid = (await auth.createUser({ email: p.email, password: p.password, displayName: p.name })).uid;
  const rows = [];
  for (const [org, name, st, people] of [[ORG, 'Reviewed DSP', ST, [[MGR, 'manager'], [DRV, 'driver']]], [BIG, 'Big DSP', BST, [[BMGR, 'manager']]]]) {
    // The comparison is off here, so the server leaves these walk-arounds as they are written.
    rows.push([`orgs/${org}`, { name, createdBy: MGR.uid, createdAt: now, stationsReady: true, aiTier: 'quick', aiCompare: false }], [`orgs/${org}/stations/${st}`, { name: 'Bremen', code: 'DRD1', createdAt: now }]);
    for (const [p, role] of people) {
      rows.push([`orgs/${org}/members/${p.uid}`, { role, stationIds: [st], email: p.email, name: p.name, joinedAt: now }], [`orgs/${org}/names/${p.uid}`, { name: p.name, at: now }],
        [`users/${p.uid}`, { orgIds: [org], orgId: org, email: p.email, name: p.name, lang: 'en' }]);
    }
  }
  const at = now - 3600_000;
  const one = (n, opt) => rows.push(van(ORG, ST, `rdV${n}`, `RD ${n}`), walk(ORG, ST, `rdW${n}`, `rdV${n}`, `RD ${n}`, at, DRV, opt?.hand ? null : `rdK${n}`), check(ORG, ST, `rdK${n}`, `rdV${n}`, `RD ${n}`, `rdW${n}`, at + 60_000, DRV, opt));
  one(1);                                             // still to review: reviewed in the test
  one(2, { said: NONE });                             // reviewed: no damage
  one(3, { said: { damage: true, known: 'rdK30:0' } }); // reviewed: the scratch it had already (the next line)
  rows.push(check(ORG, ST, 'rdK30', 'rdV3', 'RD 3', 'rdW30', at - 5 * DAY, DRV, { said: NEW }));
  one(4, { said: NEW, hand: true });                  // started with "Check for damage", reviewed
  one(5, { said: NEW });                              // reviewed: opened again in the test
  one(6);                                             // still to review: reviewed without signal
  one(7, { said: NEW });                              // the comparison is reviewed, a check started by hand isn't yet
  rows.push(check(ORG, ST, 'rdK70', 'rdV7', 'RD 7', 'rdW7', at + 120_000, DRV, { hand: true }));
  // Two old walk-arounds of one van, one reviewed, and 505 newer checks of another van.
  rows.push(van(BIG, BST, 'rdOldV', 'RD 70'), van(BIG, BST, 'rdNewV', 'RD 71'));
  rows.push(walk(BIG, BST, 'rdOldW1', 'rdOldV', 'RD 70', now - 40 * DAY, BMGR, 'rdOldK1'), check(BIG, BST, 'rdOldK1', 'rdOldV', 'RD 70', 'rdOldW1', now - 40 * DAY, BMGR, { said: NEW }));
  rows.push(walk(BIG, BST, 'rdOldW2', 'rdOldV', 'RD 70', now - 39 * DAY, BMGR, 'rdOldK2'), check(BIG, BST, 'rdOldK2', 'rdOldV', 'RD 70', 'rdOldW2', now - 39 * DAY, BMGR));
  for (let i = 0; i < 505; i++) rows.push(check(BIG, BST, `rdNewK${i}`, 'rdNewV', 'RD 71', `rdNewW${i}`, now - DAY - i * 1000, BMGR, { said: NONE }));
  for (let i = 0; i < rows.length; i += 400) {
    const b = db.batch();
    for (const [path, data] of rows.slice(i, i + 400)) b.set(db.doc(path), JSON.parse(JSON.stringify(data)));
    await b.commit();
  }
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: process.env.CHROME_PATH ? ['--no-sandbox'] : [] });
});

after(async () => {
  await browser?.close();
  server.close();
});

const words = (page, text) => page.locator(`text=${text} >> visible=true`);
const button = (page, text) => page.locator(`[role=button] >> text="${text}" >> visible=true`).first();
async function until(fn, ms, what) {
  for (const t0 = Date.now(); ;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 500));
  }
}
async function as(who) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${URL0}/sign-in`);
  await page.evaluate(() => localStorage.setItem('fc.lang', 'en'));
  await page.goto(`${URL0}/sign-in`);
  await page.locator('input[type=email] >> visible=true').fill(who.email);
  await page.locator('input[type=password] >> visible=true').fill(who.password);
  await page.locator('input[type=password] >> visible=true').press('Enter');
  await page.locator('[role=tablist] >> visible=true').last().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(2000);
  return { ctx, page, errors };
}
const doc = async (path) => (await db.doc(path).get()).data();

/** The walk-around page after the review: the card and the row further down both say the result and "Reviewed". */
async function walkReviewed(page, result) {
  await button(page, 'See the review').waitFor({ timeout: 60_000 });
  await until(async () => (await words(page, `"${result}"`).count()) === 2 && (await words(page, '"Reviewed"').count()) === 2, 15_000, `"${result}" and "Reviewed" on the card and in the row`);
  for (const old of ['/possible new damage/', '/Review it/', '/to review/', '"Review the spots"']) assert.equal(await words(page, old).count(), 0, `nothing says ${old} any more`);
}
/** The walk-around page while the review is still to do: as it always was. */
async function walkOpen(page) {
  await button(page, 'Review the spots').waitFor({ timeout: 60_000 });
  await words(page, '"1 possible new damage"').first().waitFor({ timeout: 10_000 });
  await words(page, '/The AI marked 1 spot that may be new\\. Review it/').first().waitFor({ timeout: 10_000 });
  await words(page, '"AI comparison: 1 spot to review"').first().waitFor({ timeout: 10_000 });
  assert.equal(await words(page, '"Reviewed"').count(), 0);
  assert.equal(await button(page, 'See the review').count(), 0);
}
/** The rows of the van page's list of walk-arounds (only they say how many of the photos were taken). */
const vanRows = (page) => page.locator('[tabindex="0"] >> visible=true').filter({ hasText: '1 of 1 photo' });
const vanRow = async (page, want, i = 0) => {
  const says = async () => (await vanRows(page).nth(i).innerText()).replace(/\s+/g, ' ');
  await until(async () => { const x = await says(); return want.every((q) => x.includes(q)); }, 60_000, `the van's walk-around to say ${want.join(', ')}`);
  return says();
};

test('A1, A2, A3, A4, A7: a review finished as "damage" shows on the card, in the row and in the van\'s list, and "See the review" opens it', async () => {
  const { ctx, page, errors } = await as(MGR);
  try {
    const before = await doc(`orgs/${ORG}/walkarounds/rdW1`);
    // Before the review: as it always was (A7).
    await page.goto(`${URL0}/vehicle/rdV1`);
    assert.doesNotMatch(await vanRow(page, ['AI comparison: 1 spot to review']), /Reviewed/);
    await page.goto(`${URL0}/walk/rdW1`);
    await walkOpen(page);
    await button(page, 'Review the spots').click();
    await button(page, 'Damage').click();
    await button(page, 'Finish review').click();
    await button(page, 'Change the review').waitFor({ timeout: 30_000 });
    // Back to the walk-around, without a reload.
    await page.goBack();
    await walkReviewed(page, '1 new damage');
    // A2: the button opens the finished check.
    await button(page, 'See the review').click();
    await button(page, 'Change the review').waitFor({ timeout: 30_000 });
    assert.match(page.url(), /\/check\/rdK1$/);
    // A4: the van's list.
    await page.goto(`${URL0}/vehicle/rdV1`);
    assert.doesNotMatch(await vanRow(page, ['1 new damage', 'Reviewed']), /to review/);
    // A7: the damage is on the van's record as ever, and the walk-around itself wasn't touched.
    await words(page, '"Damage (1)"').first().waitFor({ timeout: 30_000 });
    const k = await until(async () => { const d = await doc(`orgs/${ORG}/checks/rdK1`); return d.status === 'reviewed' ? d : null; }, 30_000, 'the review on the server');
    assert.equal(k.review.decisions['0'].damage, true);
    assert.deepEqual((await doc(`orgs/${ORG}/walkarounds/rdW1`)).cmp, before.cmp);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('A1, A3, A4: "No damage" and "1 already on the van" are said the same way in all three places', async () => {
  const { ctx, page, errors } = await as(MGR);
  try {
    for (const [n, result] of [[2, 'No damage'], [3, '1 already on the van']]) {
      await page.goto(`${URL0}/walk/rdW${n}`);
      await walkReviewed(page, result);
      await page.goto(`${URL0}/vehicle/rdV${n}`);
      assert.doesNotMatch(await vanRow(page, [result, 'Reviewed']), /to review|0 new/);
      // "Damage checks" on the same page used to say "0 new damages, 1 already on the van".
      assert.equal(await words(page, '/0 new damages/').count(), 0);
    }
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('A3: a check started by hand shows the result too, and the driver who took the photos sees both', async () => {
  for (const who of [MGR, DRV]) {
    const { ctx, page, errors } = await as(who);
    try {
      await page.goto(`${URL0}/walk/rdW4`);
      await words(page, '"1 new damage"').first().waitFor({ timeout: 60_000 });
      assert.equal(await words(page, '"Reviewed"').count(), 1, who.name);
      assert.equal(await words(page, '/Check: 1 spot/').count(), 0, who.name);
      if (who === DRV) {
        await page.goto(`${URL0}/walk/rdW2`);
        await words(page, '"No damage"').first().waitFor({ timeout: 60_000 });
        assert.equal(await words(page, '"Reviewed"').count(), 1);
        assert.equal(await words(page, '/to review/').count(), 0);
        // Their own card is as it was.
        await words(page, '"Your fleet manager reviewed the spots."').first().waitFor({ timeout: 10_000 });
      }
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  }
});

test('A5: after "Change the review" all three ask for a review again, until it is finished', async () => {
  const { ctx, page, errors } = await as(MGR);
  try {
    await page.goto(`${URL0}/walk/rdW5`);
    await walkReviewed(page, '1 new damage');
    await button(page, 'See the review').click();
    await button(page, 'Change the review').click();
    await button(page, 'Finish review').waitFor({ timeout: 30_000 });
    await page.goBack();
    await walkOpen(page);
    await until(async () => (await doc(`orgs/${ORG}/checks/rdK5`)).status === 'submitted', 30_000, 'the reopening on the server');
    await page.goto(`${URL0}/vehicle/rdV5`);
    assert.doesNotMatch(await vanRow(page, ['AI comparison: 1 spot to review']), /Reviewed/);
    // Decided the other way and finished again.
    await page.goto(`${URL0}/walk/rdW5`);
    await button(page, 'Review the spots').click();
    await button(page, 'Not damage').click();
    await button(page, 'Finish review').click();
    await button(page, 'Change the review').waitFor({ timeout: 30_000 });
    await page.goBack();
    await walkReviewed(page, 'No damage');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('A6: an old walk-around, whose check isn\'t among the newest 500 the app keeps, says the same', async () => {
  const { ctx, page, errors } = await as(BMGR);
  try {
    await page.goto(`${URL0}/walk/rdOldW1`);
    await walkReviewed(page, '1 new damage');
    // An old one nobody reviewed still asks for it (A7).
    await page.goto(`${URL0}/walk/rdOldW2`);
    await walkOpen(page);
    // The van's list, newest first.
    await page.goto(`${URL0}/vehicle/rdOldV`);
    assert.doesNotMatch(await vanRow(page, ['AI comparison: 1 spot to review'], 0), /Reviewed/);
    assert.doesNotMatch(await vanRow(page, ['1 new damage', 'Reviewed'], 1), /to review/);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('A6: a review finished without signal shows at once, also after a reload, and stays when the signal is back', async () => {
  const { ctx, page, errors } = await as(MGR);
  try {
    await page.goto(`${URL0}/walk/rdW6`);
    await walkOpen(page);
    await page.waitForTimeout(5000); // the phone's copy of the lists and the app's own files
    await ctx.setOffline(true);
    await button(page, 'Review the spots').click();
    await button(page, 'Not damage').click();
    await button(page, 'Finish review').click();
    await button(page, 'Change the review').waitFor({ timeout: 30_000 });
    await page.goBack();
    await walkReviewed(page, 'No damage');
    await page.reload();
    await walkReviewed(page, 'No damage');
    await page.goto(`${URL0}/vehicle/rdV6`);
    assert.doesNotMatch(await vanRow(page, ['No damage', 'Reviewed']), /to review/);
    assert.equal((await doc(`orgs/${ORG}/checks/rdK6`)).status, 'submitted', 'nothing reached the server yet');
    await ctx.setOffline(false);
    const k = await until(async () => { const d = await doc(`orgs/${ORG}/checks/rdK6`); return d.status === 'reviewed' ? d : null; }, 90_000, 'the review on the server');
    assert.equal(k.review.decisions['0'].damage, false);
    await page.goto(`${URL0}/walk/rdW6`);
    await walkReviewed(page, 'No damage');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// Blind test, 29 Dec 2026, F01: the van's list knew only the comparison's check.
test('A4 (F01): a reviewed check started by hand shows in the van\'s list too; with another check still waiting it doesn\'t say "Reviewed"', async () => {
  const { ctx, page, errors } = await as(MGR);
  try {
    await page.goto(`${URL0}/vehicle/rdV4`);
    await vanRow(page, ['1 new damage', 'Reviewed']);
    // The comparison's check is reviewed, the one started by hand waits: what is known, and that something waits.
    await page.goto(`${URL0}/vehicle/rdV7`);
    assert.doesNotMatch(await vanRow(page, ['1 new damage', 'Waiting for review']), /Reviewed|to review/);
    await page.goto(`${URL0}/check/rdK70`);
    await button(page, 'Not damage').click();
    await button(page, 'Finish review').click();
    await button(page, 'Change the review').waitFor({ timeout: 30_000 });
    await page.goto(`${URL0}/vehicle/rdV7`);
    assert.doesNotMatch(await vanRow(page, ['1 new damage', 'Reviewed']), /Waiting|to review/);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
