// Blind test, 26 Nov 2026, "Other" (fix plan 6.1 to 6.7), in a real browser against the emulators (Test workflow, job
// "Pages opened by link", which runs this file after tests/links.e2e.mjs):
//   6.1 the version line in Account: "1.0.0 (abc1234), built …, web app", never "[object Object]";
//   6.2 Review: drivers waiting for approval under "Decide"; the tab's badge is the number on "To do" (what to decide,
//       follow up and what is overdue or due within 7 days; later ones under "Later"); a fleet manager making a van
//       free adds no "Missing proof", nor do tours without their dashboard photo (their own part, not counted);
//   6.4 a driver who joined by the link doesn't see the "Demo account" card (a demo login does);
//   6.7 a rejected driver who opens the app reads that they weren't approved and when they can ask again;
//   and the wording: "The password is wrong." on Delete account; a driver's Account says they scan their own van.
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
const V = { v1: ['otVan1', 'H-OT 1'], v2: ['otVan2', 'H-OT 2'], v3: ['otVan3', 'H-OT 3'] };
let browser;

before(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const now = Date.now();
  for (const p of [MGR, D1, D2, WAITS, REJECT, EXPIRED, REAL, DLOGIN]) p.uid = (await auth.createUser({ email: p.email, password: p.password, displayName: p.name })).uid;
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

test('6.2: Review lists sign-ups under "Decide", and the number on the tab is what is to do', async () => {
  const { ctx, page, errors } = await signIn(MGR);
  try {
    await page.goto(`${URL0}/review`);
    const rows = (text) => page.locator('[data-testid="review-row"] >> visible=true').filter({ hasText: text });
    const todo = page.locator('[role=tab] >> visible=true').filter({ hasText: 'To do' }).first();
    await todo.waitFor({ timeout: 30_000 });
    // 1 damage check and 2 sign-ups to decide, the van taken over and the odometer typed lower to follow up, and the
    // renewal in 3 days: 6. Not the van made free, not the tours without their photo, not the renewal in 20 days.
    const number = async (l) => Number((await l.innerText()).match(/\d+/)?.[0] || 0);
    const menu = page.locator('[role=tab] >> visible=true').filter({ hasText: 'Review' }).first();
    for (let i = 0; i < 30 && ((await number(todo)) !== 6 || (await number(menu)) !== 6); i++) await page.waitForTimeout(1000);
    assert.equal(await number(todo), 6, await bodyText(page));
    assert.equal(await number(menu), 6, 'the same number on the Review tab of the menu');
    const text = await bodyText(page);
    assert.ok(text.includes(WAITS.name) && text.includes(REJECT.name), 'the waiting drivers are listed in Review');
    assert.equal(await rows('No drop-off video or photos').filter({ hasText: 'H-OT 3' }).count(), 1, 'the van taken over is followed up');
    assert.equal(await rows('H-OT 2').count(), 0, 'nothing about the van made free, the tours or the renewal in 20 days');
    assert.equal(await rows('Insurance renewal').filter({ hasText: 'H-OT 1' }).count(), 1, 'the renewal in 3 days is under "Due soon"');
    await page.locator('[role=button] >> text="Later" >> visible=true').click();
    assert.equal(await rows('Insurance renewal').filter({ hasText: 'H-OT 2' }).count(), 1, 'the renewal in 20 days under "Later"');
    await page.locator('[role=button] >> text="Dashboard photos" >> visible=true').click();
    assert.equal(await rows('No start-of-tour photo').count(), 2, 'the tours are listed under "Dashboard photos"');
    assert.equal(await number(todo), 6, 'and not counted');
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
