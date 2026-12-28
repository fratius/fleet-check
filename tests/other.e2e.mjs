// Blind test, 26 Nov 2026, "Other" (fix plan 6.1 to 6.7), in a real browser against the emulators (Test workflow, job
// "Pages opened by link", which runs this file after tests/links.e2e.mjs):
//   6.1 the version line in Account: "1.0.0 (abc1234), built …, web app", never "[object Object]";
//   6.2 Review: drivers waiting for approval in their own "Sign-ups" part; the tab's badge is the sum of At the pump, To
//       review, Sign-ups, Missing proof, Warning lights and Due soon; Due soon counts what is overdue or due within 7
//       days (later ones under "Later"); a fleet manager making a van free adds no "Missing proof", nor do tours
//       without their dashboard photo (their own part, not counted);
//   6.4 a driver who joined by the link doesn't see the "Demo account" card (a demo login does);
//   6.7 a rejected driver who opens the app reads that they weren't approved and when they can ask again;
//   and the wording: "The password is wrong." on Delete account; a driver's Account says they scan their own van.
// And the AI test (28 Dec 2026), A1 to A10 as the app creator does it, on the made-up agents of functions/src/agents.ts.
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
const PORT = 8096;
const URL0 = `http://127.0.0.1:${PORT}`;
const app = initializeApp({ projectId: 'demo-fleet-check' }, 'other-e2e');
const db = getFirestore(app);
const auth = getAuth(app);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, URL0).pathname);
  let f = join(APP_DIR, p);
  if (!existsSync(f) || statSync(f).isDirectory()) f = join(APP_DIR, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'cache-control': p === '/sw.js' ? 'no-cache' : 'no-store' });
  createReadStream(f).pipe(res);
});

// A company whose one station lets drivers pick up and drop off vans themselves.
const ORG = 'otOrg1', ST = 'otSt1', DEMO = 'otDemo1', DST = 'otDemoSt1';
const MGR = { email: 'mia.other@example.com', password: 'other-pass-1', name: 'Mia Manager' };
const D1 = { email: 'dora.other@example.com', password: 'other-pass-2', name: 'Dora Driver' };
const D2 = { email: 'dan.other@example.com', password: 'other-pass-3', name: 'Dan Driver' };
const WAITS = { email: 'jonas.other@example.com', password: 'other-pass-4', name: 'Jonas Join' };
const REJECT = { email: 'rita.other@example.com', password: 'other-pass-5', name: 'Rita Reject' };
// A sign-up nobody decided in 14 days: the nightly run kept that on the profile (history.test.mjs checks the server).
const EXPIRED = { email: 'eli.other@example.com', password: 'other-pass-8', name: 'Eli Expired' };
// The demo company: someone who joined by its link, and one of its demo logins.
const REAL = { email: 'rob.other@example.com', password: 'other-pass-6', name: 'Rob Real' };
const DLOGIN = { email: 'demo.driver.other@example.com', password: 'other-pass-7', name: 'Demo Driver' };
// The app creator (the sign-in claim, as Deploy sets it), who owns a company too.
const BOSS = { email: 'casey.other@example.com', password: 'other-pass-9', name: 'Casey Creator' };
const V = { v1: ['otVan1', 'H-OT 1'], v2: ['otVan2', 'H-OT 2'], v3: ['otVan3', 'H-OT 3'] };
let browser;

before(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const now = Date.now();
  for (const p of [MGR, D1, D2, WAITS, REJECT, EXPIRED, REAL, DLOGIN, BOSS]) p.uid = (await auth.createUser({ email: p.email, password: p.password, displayName: p.name })).uid;
  const day = (d) => new Date(now + d * 86400_000).toISOString().slice(0, 10);
  const b = db.batch();
  // Dashboard photos on: the two handovers without a tour (H-OT 2, H-OT 3) are tours missing their start photo, which
  // are information under "Dashboard photos", not Missing proof (blind QA of 6.2, round 1, F01).
  b.set(db.doc(`orgs/${ORG}`), { name: 'Other DSP', createdBy: MGR.uid, createdAt: now, stationsReady: true, aiTier: 'quick', dashScans: true, dashScansAt: now - 30 * 86400_000 });
  b.set(db.doc(`orgs/${ORG}/stations/${ST}`), { name: 'Hamburg', code: 'DOT1', createdAt: now, selfAssign: true, selfAssignBy: MGR.uid, selfAssignAt: now - 86400_000 });
  for (const [p, role] of [[MGR, 'manager'], [D1, 'driver'], [D2, 'driver']]) {
    b.set(db.doc(`orgs/${ORG}/members/${p.uid}`), { role, stationIds: [ST], email: p.email, name: p.name, joinedAt: now });
    b.set(db.doc(`orgs/${ORG}/names/${p.uid}`), { name: p.name, at: now });
    b.set(db.doc(`users/${p.uid}`), { orgIds: [ORG], orgId: ORG, email: p.email, name: p.name, lang: 'en' });
  }
  // Two sign-ups: one waiting, one to be rejected (in the test, by the fleet manager on People).
  const ask = (p) => ({ uid: p.uid, name: p.name, firstName: p.name.split(' ')[0], lastName: p.name.split(' ')[1], email: p.email, phone: '', transporterId: '',
    stationId: ST, stationName: 'Hamburg', link: 'otLink', createdAt: now - 3600_000, expiresAt: now + 13 * 86400_000, status: 'pending', sameTransporterId: null, decidedByName: null, decidedAt: null });
  for (const p of [WAITS, REJECT]) {
    b.set(db.doc(`orgs/${ORG}/joinRequests/${p.uid}`), ask(p));
    b.set(db.doc(`users/${p.uid}`), { orgIds: [], email: p.email, name: p.name, lang: 'en', signedUpAs: 'driver', pendingJoin: { orgId: ORG, orgName: 'Other DSP', stationName: 'Hamburg', at: now - 3600_000 } });
  }
  b.set(db.doc(`users/${EXPIRED.uid}`), { orgIds: [], email: EXPIRED.email, name: EXPIRED.name, lang: 'en', signedUpAs: 'driver',
    joinDecided: { orgId: ORG, orgName: 'Other DSP', status: 'expired', at: now - 3600_000, againAt: now - 3600_000 } });
  const van = (id, plate, extra = {}) => b.set(db.doc(`orgs/${ORG}/vehicles/${id}`), { name: '', plate, cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', fuel: 'diesel', stationId: ST, createdAt: now, createdBy: MGR.uid, scanId: null, ...extra });
  van(...V.v1, { assignedTo: { assignmentId: 'otA1', driverId: D1.uid, since: now - 3600_000, kmStart: null, kmEnd: null } });
  van(...V.v2);
  // Typed lower than the van's km an hour ago: counts under Warning lights.
  van(...V.v3, { kmLower: { typed: 41000, kept: 42500, at: now - 3600_000, by: D2.uid } });
  const asg = (id, [vehicleId, plate], driver, start, end, endReason, extra = {}) => b.set(db.doc(`orgs/${ORG}/assignments/${id}`), {
    vehicleId, vehicleName: plate, plate, driverId: driver.uid, driverName: driver.name, stationId: ST, start, end, startedBy: MGR.uid, startedByName: MGR.name,
    endedBy: end ? MGR.uid : null, endedByName: end ? MGR.name : null, endReason, createdAt: start, startWalkId: 'otW0', endWalkId: null, startVideoId: null, endVideoId: null,
    pickupRequested: false, kmStart: null, kmEnd: null, ...extra,
  });
  asg('otA1', V.v1, D1, now - 3600_000, null, null);
  // Made free by the fleet manager: no "Missing proof" (6.2). Taken over by another driver: one.
  asg('otA2', V.v2, D2, now - 5 * 3600_000, now - 4 * 3600_000, 'ended');
  asg('otA3', V.v3, D2, now - 10 * 3600_000, now - 3 * 3600_000, 'taken over', { endedBy: D1.uid, endedByName: D1.name });
  // A check to review.
  b.set(db.doc(`orgs/${ORG}/checks/otK1`), { vehicleId: V.v1[0], vehicleName: V.v1[1], cls: 'large_van', walkId: 'otW1', createdBy: D1.uid, walkBy: D1.uid, stationId: ST,
    tier: 'quick', model: 'test', photos: 1, notVisible: [], missedNote: '', createdAt: now - 1800_000, status: 'submitted', submittedAt: now - 1700_000, review: null, spots: [] });
  // Insurance renewals: one in 3 days (counted), one in 20 days (listed under "Later").
  // (createdAt as the app writes it: the lists are asked in that order, and a record without it isn't listed.)
  b.set(db.doc(`orgs/${ORG}/vehicleDetails/${V.v1[0]}`), { stationId: ST, insuranceRenewal: day(3), createdAt: now });
  b.set(db.doc(`orgs/${ORG}/vehicleDetails/${V.v2[0]}`), { stationId: ST, insuranceRenewal: day(20), createdAt: now });

  // The demo company (6.4).
  b.set(db.doc(`orgs/${DEMO}`), { name: 'Demo DSP (test data)', createdBy: MGR.uid, createdAt: now, stationsReady: true, demo: true, aiTier: 'quick',
    demoLogins: [{ role: 'driver', name: DLOGIN.name, email: DLOGIN.email, password: DLOGIN.password, uid: DLOGIN.uid }] });
  b.set(db.doc(`orgs/${DEMO}/stations/${DST}`), { name: 'Demo station', code: 'DDM1', createdAt: now });
  for (const p of [REAL, DLOGIN]) {
    b.set(db.doc(`orgs/${DEMO}/members/${p.uid}`), { role: 'driver', stationIds: [DST], email: p.email, name: p.name, joinedAt: now });
    b.set(db.doc(`users/${p.uid}`), { orgIds: [DEMO], orgId: DEMO, email: p.email, name: p.name, lang: 'en', ...(p === REAL ? { signedUpAs: 'driver' } : {}) });
  }
  await auth.setCustomUserClaims(BOSS.uid, { creator: true });
  b.set(db.doc(`orgs/${ORG}/members/${BOSS.uid}`), { role: 'owner', stationIds: [], email: BOSS.email, name: BOSS.name, joinedAt: now });
  b.set(db.doc(`users/${BOSS.uid}`), { orgIds: [ORG], orgId: ORG, email: BOSS.email, name: BOSS.name, lang: 'en' });
  await b.commit();
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: process.env.CHROME_PATH ? ['--no-sandbox'] : [] });
});

after(async () => {
  await browser?.close();
  server.close();
});

async function signIn(who, { company = true } = {}) {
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
  if (company) {
    await page.locator('[role=tablist] >> visible=true').last().waitFor({ timeout: 60_000 });
    await page.waitForTimeout(2000);
  }
  return { ctx, page, errors };
}
const bodyText = (page) => page.evaluate(() => document.getElementById('root')?.innerText || '');
const visible = (page, text) => page.locator(`text=${text} >> visible=true`);

test('6.1: Account shows the version with its commit and build time, never "[object Object]"', async () => {
  const { ctx, page, errors } = await signIn(D1);
  try {
    await page.goto(`${URL0}/account`);
    await visible(page, 'web app').first().waitFor({ timeout: 30_000 });
    const text = await bodyText(page);
    assert.ok(!text.includes('[object Object]'), 'no "[object Object]"');
    assert.match(text, /1\.0\.0(-r\d+)? \(([0-9a-f]{7}|dev)\), built \d{1,2} [A-Z][a-z]{2}, \d\d:\d\d, web app/);
    // And the driver's line says they scan their own van (wording from cause 5's tester).
    assert.ok(text.includes('You scan your own van; your fleet manager reviews the damage checks.'), text.slice(0, 400));
    assert.ok(!text.includes('the vans of your station'));
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('6.2: Review lists sign-ups, and its badge is the sum of what needs the fleet manager', async () => {
  const { ctx, page, errors } = await signIn(MGR);
  try {
    await page.goto(`${URL0}/review`);
    await visible(page, 'To review').first().waitFor({ timeout: 30_000 });
    await page.waitForTimeout(4000);
    // The chips at the top: "To review, 1" and so on.
    const chips = Object.fromEntries(await page.evaluate(() => [...document.querySelectorAll('[role=button][aria-label]')]
      .map((e) => e.getAttribute('aria-label').match(/^(.+), (\d+)$/)).filter(Boolean).map((m) => [m[1], Number(m[2])])));
    const counted = ['At the pump', 'To review', 'Sign-ups', 'Missing proof', 'Warning lights', 'Due soon'];
    const sum = counted.reduce((n, k) => n + (chips[k] || 0), 0);
    // The badge on the Review tab.
    const badge = await page.evaluate(() => {
      const tab = [...document.querySelectorAll('[role=tab]')].find((e) => /Review/.test(e.textContent));
      const m = tab?.innerText.match(/\b(\d+)\b/);
      return m ? Number(m[1]) : 0;
    });
    // Both sign-ups still wait here (Rita is rejected later, in 6.7).
    assert.equal(chips['Sign-ups'], 2, `a "Sign-ups" chip with 2: ${JSON.stringify(chips)}`);
    assert.equal(chips['To review'], 1, JSON.stringify(chips));
    assert.equal(chips['Missing proof'], 1, `only the takeover, not the van made free nor the tours: ${JSON.stringify(chips)}`);
    // Tours missing their dashboard photo: their own chip, not counted on the tab.
    assert.equal(chips['Dashboard photos'], 2, `the two handovers without a tour: ${JSON.stringify(chips)}`);
    assert.equal(chips['Warning lights'], 1, `the odometer typed lower: ${JSON.stringify(chips)}`);
    assert.equal(chips['Due soon'], 1, `only what is due within 7 days: ${JSON.stringify(chips)}`);
    assert.equal(badge, sum, `badge ${badge}, chips ${JSON.stringify(chips)}`);
    const text = await bodyText(page);
    assert.ok(text.includes(WAITS.name) && text.includes(REJECT.name), 'the waiting drivers are listed in Review');
    // "Later" as a heading of its own, with the renewal in 20 days below it (and not above it, under Due soon).
    const later = text.split(/\n\s*Later\s*\n/);
    assert.equal(later.length, 2, 'a "Later" heading');
    assert.ok(later[1].includes('H-OT 2') && !later[1].includes('H-OT 1 –'), `the renewal in 20 days under "Later": ${later[1].slice(0, 300)}`);
    assert.ok(later[0].includes('H-OT 1 –'), 'the renewal in 3 days under Due soon');
    // The van made free isn't missing anything.
    // (The Missing proof part: from its note to the next part; the chip of the same name at the top is skipped.)
    const from = text.indexOf('Handovers without their video or photos');
    assert.ok(from > 0, 'the Missing proof part is shown');
    const missing = text.slice(from).split(/Warning lights|Odometer lower/)[0];
    assert.ok(!missing.includes('H-OT 2'), `nothing about the van made free: ${missing}`);
    assert.ok(missing.includes('H-OT 3'), `the van taken over: ${missing}`);
    assert.ok(!/tour photo/.test(missing), `no tours under Missing proof: ${missing}`);
    assert.ok(/No start-of-tour photo/.test(text), 'the tours are listed under Dashboard photos');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('6.7: a rejected driver who opens the app reads that they weren\'t approved, and when they can ask again', async () => {
  const m = await signIn(MGR);
  try {
    await m.page.goto(`${URL0}/people`);
    const row = m.page.locator(`text=${REJECT.name} >> visible=true`).first();
    await row.waitFor({ timeout: 30_000 });
    // Reject: a button that asks for a second tap.
    // Her row: the innermost box with her name and the Reject button, "Tap again" once armed (her name has "Reject"
    // in it too).
    const box = m.page.locator('div', { has: m.page.locator(`text=${REJECT.name}`) }).filter({ has: m.page.locator('[role=button]', { hasText: /^(Reject|Tap again)$/ }) }).last();
    await box.locator('[role=button] >> text="Reject"').click();
    await box.locator('[role=button] >> text="Tap again"').click();
    await m.page.waitForTimeout(3000);
  } finally { await m.ctx.close(); }
  const { ctx, page, errors } = await signIn(REJECT, { company: false });
  try {
    await visible(page, 'Your request to join Other DSP wasn\'t approved.').first().waitFor({ timeout: 30_000 });
    assert.match(await bodyText(page), /You can ask again from .+ with the driver link/);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('6.7: a driver whose sign-up nobody decided in 14 days reads that when they open the app', async () => {
  const { ctx, page, errors } = await signIn(EXPIRED, { company: false });
  try {
    await visible(page, 'Nobody approved your request to join Other DSP in 14 days.').first().waitFor({ timeout: 30_000 });
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('6.4: someone who joined a demo company by its link doesn\'t see the "Demo account" card; a demo login does', async () => {
  for (const [who, shows] of [[REAL, false], [DLOGIN, true]]) {
    const { ctx, page, errors } = await signIn(who);
    try {
      await page.goto(`${URL0}/account`);
      await visible(page, 'web app').first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(1500);
      assert.equal((await bodyText(page)).includes('Demo account'), shows, `${who.name}: "Demo account" ${shows ? 'shown' : 'not shown'}`);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  }
});

test('wording: a wrong password on Delete account says "The password is wrong."', async () => {
  const { ctx, page, errors } = await signIn(D2);
  try {
    await page.goto(`${URL0}/account`);
    await page.locator('[role=button] >> text="Delete account" >> visible=true').first().click();
    const pw = page.locator('input[type=password] >> visible=true').first();
    await pw.waitFor({ timeout: 30_000 });
    await pw.fill('not-the-password');
    await page.locator('[role=button] >> text="Delete my account" >> visible=true').first().click();
    await page.locator('[role=button] >> text="Tap again to delete your account for good" >> visible=true').first().click();
    await visible(page, 'The password is wrong.').first().waitFor({ timeout: 15_000 });
    assert.equal(await visible(page, 'Email or password is wrong.').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// Tester, 7 Dec 2026: every password box can show what was typed, and never capitalises or corrects it
// (tests/password.test.mjs holds the Android side in the code).
test('A2: the eye on the sign-in password shows and hides it, and signing in works after it', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await page.goto(`${URL0}/sign-in`);
    await page.evaluate(() => localStorage.setItem('fc.lang', 'en'));
    await page.goto(`${URL0}/sign-in`);
    await page.locator('input[type=email] >> visible=true').fill(D1.email);
    const box = page.locator('input[aria-label="Password"] >> visible=true').first();
    await box.fill(D1.password);
    assert.equal(await box.getAttribute('type'), 'password', 'hidden at first');
    // A1 as the browser sees it: no capitals, no corrections, the browser's password filling offered.
    assert.equal(await box.getAttribute('autocapitalize'), 'none');
    assert.equal(await box.getAttribute('autocorrect'), 'off');
    assert.equal(await box.getAttribute('spellcheck'), 'false');
    assert.equal(await box.getAttribute('autocomplete'), 'current-password');
    await page.locator('[aria-label="Show password"] >> visible=true').first().click();
    await page.locator('[aria-label="Hide password"] >> visible=true').first().waitFor({ timeout: 5000 });
    assert.equal(await box.getAttribute('type'), 'text', 'shown after the eye');
    assert.equal(await box.inputValue(), D1.password, 'the typed password, unchanged');
    await page.locator('[aria-label="Hide password"] >> visible=true').first().click();
    assert.equal(await box.getAttribute('type'), 'password', 'hidden again');
    // Create account has the eye too, and asks the browser for a new password.
    await page.locator('[role=radio] >> text="Create account" >> visible=true').first().click();
    const box2 = page.locator('input[aria-label="Password"] >> visible=true').first();
    assert.equal(await box2.getAttribute('autocomplete'), 'new-password');
    assert.equal(await page.locator('[aria-label="Show password"] >> visible=true').count(), 1);
    await page.locator('[role=radio] >> text="Sign in" >> visible=true').first().click();
    // Shown, then signed in with it.
    await page.locator('input[type=email] >> visible=true').fill(D1.email);
    await page.locator('input[aria-label="Password"] >> visible=true').first().fill(D1.password);
    await page.locator('[aria-label="Show password"] >> visible=true').first().click();
    await page.locator('input[aria-label="Password"] >> visible=true').first().press('Enter');
    await page.locator('[role=tablist] >> visible=true').last().waitFor({ timeout: 60_000 });
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// ---------- The AI test (28 Dec 2026) ----------
const btn = (page, name) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first();
/** A photo the browser makes itself: a grey van side, with a dark scratch on it when asked for. */
const shot = (page, scratch) => page.evaluate((scratch) => {
  const c = document.createElement('canvas'); c.width = 800; c.height = 600;
  const g = c.getContext('2d');
  g.fillStyle = '#c9ced6'; g.fillRect(0, 0, 800, 600); g.fillStyle = '#fff'; g.fillRect(80, 120, 640, 340);
  if (scratch) { g.strokeStyle = '#333'; g.lineWidth = 6; g.beginPath(); g.moveTo(280, 230); g.lineTo(360, 270); g.stroke(); }
  return c.toDataURL('image/jpeg', 0.9).split(',')[1];
}, scratch).then((x) => Buffer.from(x, 'base64'));

test('A1: the AI test isn\'t there for a fleet manager or a driver, also not by its address', async () => {
  for (const who of [MGR, D1]) {
    const { ctx, page, errors } = await signIn(who);
    try {
      for (const path of ['/aitest', '/aipair/x1']) {
        // Like the Test log's address: they land on their own first page.
        await page.goto(`${URL0}${path}`);
        await visible(page, who === MGR ? 'Search by plate or fleet number' : 'Account').first().waitFor({ timeout: 30_000 });
        await page.waitForTimeout(3000);
        const text = await bodyText(page);
        for (const x of ['AI test', 'Claude', 'Gemini', 'Add photos', 'Start the test']) assert.ok(!text.includes(x), `${who.name} reads "${x}" on ${path}`);
      }
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  }
});

test('A2 to A10: the app creator adds pairs of photos, marks the new damage, tests the agents that are on, and sees how each did', async () => {
  const { ctx, page, errors } = await signIn(BOSS);
  try {
    // A1: from the Test log.
    await page.goto(`${URL0}/log`);
    await btn(page, 'Open the AI test').click();
    // A5: two sets, side by side; an extra photo has to go before they can be saved.
    await btn(page, 'Add photos').click();
    const [plain, scratched] = [await shot(page, false), await shot(page, true)];
    const pick = async (name, files) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), btn(page, name).click()]);
      await chooser.setFiles(files.map(([n, buffer]) => ({ name: n, mimeType: 'image/jpeg', buffer })));
    };
    await pick('Pick-up photos', [['p1.jpg', plain], ['p2.jpg', plain]]);
    await visible(page, '2 photos').first().waitFor({ timeout: 30_000 });
    await pick('Drop-off photos', [['d1.jpg', scratched], ['d2.jpg', plain], ['d3.jpg', plain]]);
    await visible(page, 'Both sides need the same number of photos.').first().waitFor({ timeout: 30_000 });
    assert.ok(await btn(page, 'Save').isDisabled());
    await btn(page, 'Drop-off photos, Remove photo 3').click();
    await btn(page, 'Save 2 pairs').click();
    await visible(page, '2 pairs aren\'t marked yet.').first().waitFor({ timeout: 60_000 });

    // A6: a tap marks the damage where it is, a tap on the mark takes it away; the second pair has none.
    await btn(page, 'Pair 1').click();
    const now = page.getByTestId('pair-now').filter({ visible: true });
    await now.waitFor({ timeout: 30_000 });
    const tap = async (x, y) => { const r = await now.boundingBox(); await now.click({ position: { x: r.width * x, y: r.height * y } }); };
    await tap(0.8, 0.8);
    await btn(page, 'Remove mark 1').click();
    await tap(0.4, 0.42);
    await btn(page, 'Save 1 mark').click();
    await visible(page, '1 new damage').first().waitFor({ timeout: 30_000 });
    const pairs = (await db.collection('labTests').where('gone', '==', false).orderBy('n').get()).docs.slice(-2);
    const [m] = pairs[0].data().marks;
    assert.ok(Math.abs(m.x - 0.4) < 0.02 && Math.abs(m.y - 0.42) < 0.02, `marked where it was tapped: ${JSON.stringify(m)}`);
    await btn(page, 'Next pair').click();
    await btn(page, 'No new damage').click();
    for (let i = 0; !(await pairs[1].ref.get()).data().marks; i++) { assert.ok(i < 60, '"No new damage" is saved'); await page.waitForTimeout(500); }
    await page.goto(`${URL0}/aitest`);

    // A2, A3: nine agents (the emulators ask none of them); one switched off, a new one added.
    await page.getByRole('radio', { name: /^Agents/ }).filter({ visible: true }).click();
    await page.getByRole('switch', { name: 'GPT-6.3 Astra', checked: true }).click();
    await page.getByRole('switch', { name: 'GPT-6.3 Astra', checked: false }).waitFor({ timeout: 30_000 });
    await btn(page, 'Add an agent').click();
    await page.getByLabel('Model ID').fill('gpt-9-missing');
    await page.getByLabel('Price in, $').fill('1,5');
    await page.getByLabel('Price out, $').fill('6');
    await btn(page, 'Save').click();
    await visible(page, 'There is no such model, or the key can\'t use it.').first().waitFor({ timeout: 60_000 });

    // A7, A8, A12: the test, its cost before it starts, the ranking, and the agent that couldn't answer.
    await page.getByRole('radio', { name: 'Results' }).filter({ visible: true }).click();
    await visible(page, '9 agents, 2 marked pairs').first().waitFor({ timeout: 30_000 });
    await visible(page, /About \$0\.\d+/).first().waitFor();
    await btn(page, 'Start the test').click();
    await visible(page, 'Who did best').first().waitFor({ timeout: 120_000 });
    await page.getByText('Done', { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 120_000 });
    const board = await bodyText(page);
    assert.match(board, /1\. Claude Haiku 5\.5\s+1\/1\s+1\s+[\d.]+ s\s+\$0\.0012/);
    assert.ok(!board.includes('GPT-6.3 Astra'), 'the one switched off wasn\'t asked');
    assert.match(board, /gpt-9-missing\s+Stopped/);
    await btn(page, 'Claude Haiku 5.5').click();
    await visible(page, 'Undamaged pairs with a false alarm').first().waitFor({ timeout: 10_000 });

    // A9: what an agent marked, on the photo; A10: marked differently, the numbers follow.
    await page.getByRole('button', { name: /^Pair 1/ }).filter({ visible: true }).first().click();
    await visible(page, 'What the agents marked').first().waitFor({ timeout: 30_000 });
    await btn(page, 'GPT-6 Luna').click();
    assert.match(await bodyText(page), /GPT-6 Luna\s+1 of 1 found\s+1 false alarm/);
    // (Blind test, 28 Dec 2026, round 3, F02: the results were asked for before a slow mark had arrived, and stayed so.)
    await page.route(/\/aiTest$/, async (route) => { if (/"action":"mark"/.test(route.request().postData() || '')) await new Promise((r) => setTimeout(r, 4000)); await route.continue(); });
    await btn(page, 'Remove mark 1').click();
    await btn(page, 'No new damage').click();
    await page.goBack();
    await page.waitForFunction(() => /Claude Haiku 5\.5\s+–\s+2\s/.test(document.body.innerText), null, { timeout: 30_000 });
    await page.unroute(/\/aiTest$/);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('16.14 (blind test, 28 Dec 2026, F01, F02): without a connection an agent\'s switch, a mark and "Start the test" wait visibly, survive a reload, and go through once', async () => {
  const { ctx, page, errors } = await signIn(BOSS);
  const tick = async (fn, what, ms = 60_000) => { for (const t0 = Date.now(); ; ) { if (await fn()) return; assert.ok(Date.now() - t0 < ms, what); await page.waitForTimeout(500); } };
  const waits = () => visible(page, 'Waiting to be sent').first();
  const seen = page.locator('text=/No connection\\. \\d+ items? waits? on this phone/ >> visible=true').first();
  try {
    const agent = (await db.collection('labAgents').where('model', '==', 'gpt-6-luna').get()).docs[0];
    assert.equal(agent.data().on, true);
    const runs = (await db.collection('labRuns').get()).size;
    const pair = (await db.collection('labTests').where('gone', '==', false).orderBy('n').get()).docs.at(-1);
    await page.goto(`${URL0}/aitest`);
    await btn(page, `Pair ${pair.data().n}`).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    await ctx.setOffline(true);

    // F01, F02: the switch moves as tapped, says that it waits, isn't offered again, and the strip counts it.
    await page.getByRole('radio', { name: /^Agents/ }).filter({ visible: true }).click();
    await page.getByRole('switch', { name: 'GPT-6 Luna', checked: true }).click();
    await page.getByRole('switch', { name: 'GPT-6 Luna', checked: false }).waitFor({ timeout: 15_000 });
    await waits().waitFor({ timeout: 30_000 });
    assert.ok(await page.getByRole('switch', { name: 'GPT-6 Luna' }).isDisabled(), 'not offered again while it waits');
    await seen.waitFor({ timeout: 15_000 });

    // A question to an agent isn't kept for later: it says so at once.
    await btn(page, 'Try it').click();
    await visible(page, 'No connection. Try again when you have a signal.').first().waitFor({ timeout: 15_000 });

    // A mark, on the pair's own page: shown as marked.
    await page.getByRole('radio', { name: /^Photos/ }).filter({ visible: true }).click();
    await btn(page, `Pair ${pair.data().n}`).click();
    const now = page.getByTestId('pair-now').filter({ visible: true });
    await now.waitFor({ timeout: 30_000 });
    // (Enter on the photo marks nothing: it has no place.)
    await now.focus();
    await page.keyboard.press('Enter');
    assert.equal(await btn(page, 'Remove mark 1').count(), 0);
    const r = await now.boundingBox();
    await now.click({ position: { x: r.width * 0.6, y: r.height * 0.5 } });
    await btn(page, 'Save 1 mark').click();
    await waits().waitFor({ timeout: 30_000 });
    await visible(page, '1 new damage').first().waitFor({ timeout: 15_000 });
    assert.equal(await btn(page, 'Save 1 mark').count(), 0);
    await page.goBack();

    // F02: "Start the test" gives way to what waits.
    await page.getByRole('radio', { name: 'Results' }).filter({ visible: true }).click();
    await btn(page, 'Start the test').click();
    await tick(async () => (await btn(page, 'Start the test').count()) === 0, 'the button goes while it waits');
    await visible(page, 'No connection. 3 items wait on this phone').first().waitFor({ timeout: 15_000 });

    // F01: loaded again without a connection, all three still wait; nothing reached the server.
    await page.reload();
    await visible(page, 'No connection. 3 items wait on this phone').first().waitFor({ timeout: 60_000 });
    // (Round 2, F02: the page says what was tapped, not only how much waits.)
    for (const x of ['GPT-6 Luna: Off', `Pair ${pair.data().n}: 1 new damage`, 'Start the test: Once']) await visible(page, x).first().waitFor({ timeout: 15_000 });
    assert.equal((await agent.ref.get()).data().on, true);
    await ctx.setOffline(false);
    await tick(async () => (await agent.ref.get()).data().on === false, 'the switch goes through');
    await tick(async () => (await pair.ref.get()).data().marks?.length === 1, 'the mark goes through');
    await tick(async () => (await db.collection('labRuns').get()).size === runs + 1, 'the test starts');
    await page.waitForTimeout(6000);
    const all = (await db.collection('labRuns').orderBy('n').get()).docs;
    assert.equal(all.length, runs + 1, 'once');
    assert.ok(!all.at(-1).data().agents.some((a) => a.id === agent.id), 'in their order: the agent was off when the test started');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('16.14 (blind test, 28 Dec 2026, round 2, F02, F03): without a connection a removed agent and a deleted pair are gone from the page, say that they wait, and can\'t be changed any more', async () => {
  const { ctx, page, errors } = await signIn(BOSS);
  const tick = async (fn, what, ms = 60_000) => { for (const t0 = Date.now(); ; ) { if (await fn()) return; assert.ok(Date.now() - t0 < ms, what); await page.waitForTimeout(500); } };
  try {
    // (Photos can't be deleted while a test runs.)
    await tick(async () => !(await db.collection('labRuns').where('status', '==', 'running').get()).size, 'the test before to end', 120_000);
    const agent = (await db.collection('labAgents').where('model', '==', 'gpt-9-missing').get()).docs[0];
    const pair = (await db.collection('labTests').where('gone', '==', false).orderBy('n').get()).docs.at(-1), name = `Pair ${pair.data().n}`;
    await page.goto(`${URL0}/aitest`);
    await btn(page, name).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    await ctx.setOffline(true);
    // The agent: no card with a switch any more, a line that says it waits.
    await page.getByRole('radio', { name: /^Agents/ }).filter({ visible: true }).click();
    // (Round 3, F01: an agent changed without a connection shows as changed.)
    await btn(page, 'Edit').click();
    await page.getByLabel('Name', { exact: true }).filter({ visible: true }).fill('Haiku Offline');
    await btn(page, 'Save').click();
    await page.getByRole('switch', { name: 'Haiku Offline' }).waitFor({ timeout: 30_000 });
    assert.equal(await page.getByRole('switch', { name: 'Claude Haiku 5.5' }).count(), 0);
    const sw = page.getByRole('switch', { name: 'gpt-9-missing' });
    await sw.waitFor({ timeout: 15_000 });
    await btn(page, 'Remove').waitFor();
    await page.getByRole('button', { name: 'Remove', exact: true }).filter({ visible: true }).last().click();
    await btn(page, 'Tap again to remove').click();
    await visible(page, 'gpt-9-missing: Remove').first().waitFor({ timeout: 30_000 });
    assert.equal(await sw.count(), 0);
    // The pair: deleted, so there is nothing left to mark.
    await page.getByRole('radio', { name: /^Photos/ }).filter({ visible: true }).click();
    await btn(page, name).click();
    await btn(page, 'Delete these photos').click();
    await btn(page, 'Tap again to delete').click();
    await visible(page, 'These photos were deleted.').first().waitFor({ timeout: 30_000 });
    await visible(page, `${name}: Delete these photos`).first().waitFor({ timeout: 15_000 });
    assert.equal(await btn(page, 'No new damage').count() + await page.getByTestId('pair-now').filter({ visible: true }).count(), 0);
    // Loaded again: both still say what waits.
    await page.goto(`${URL0}/aitest`);
    for (const x of ['Haiku Offline', 'gpt-9-missing: Remove', `${name}: Delete these photos`]) await visible(page, x).first().waitFor({ timeout: 60_000 });
    await ctx.setOffline(false);
    await tick(async () => (await db.collection('labAgents').where('name', '==', 'Haiku Offline').get()).size === 1, 'the changed agent goes through');
    await tick(async () => !(await agent.ref.get()).exists, 'the agent goes');
    await tick(async () => (await pair.ref.get()).data().gone === true, 'the photos go');
    await tick(async () => (await page.locator('text=/items? (waits?|stopped)/ >> visible=true').count()) === 0, 'nothing waits or stopped');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
