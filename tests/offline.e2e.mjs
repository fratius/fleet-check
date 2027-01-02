// The web app without a connection, in a real browser against the Firebase emulators (Test workflow):
// a fleet owner gives a van to a driver and renames it with no signal, reloads the app offline, and when the
// connection is back everything goes through by itself, once.
// Also with a connection: a photo as big as a phone camera's is shrunk in the browser and identified (Add vehicle),
// and the app doesn't say "No connection" when the server has answered with nothing new.
// And an incident written without signal that reaches the server much later (the rules want its time near the
// server's) is sent once more as made now, instead of stopping as "refused".
// And a sign-up link without a card: the sign-up page asks for no card and the company opens with its free days.
// And the AI comparison of a walk-around shows for its owner, also in a demo company; and for the driver who took the
// pick-up or drop-off photos, with the close-ups to take.
// Run: emulators:exec --only auth,firestore,functions,storage "node --test tests/offline.e2e.mjs" (APP_DIR = the web build).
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
const { FieldValue, getFirestore } = fnRequire('firebase-admin/firestore');
const sharp = fnRequire('sharp');

const APP_DIR = process.env.APP_DIR || new URL('../dist-e2e', import.meta.url).pathname;
const PORT = 8099;
const URL0 = `http://127.0.0.1:${PORT}`;
const app = initializeApp({ projectId: 'demo-fleet-check' }, 'offline-e2e');
const db = getFirestore(app);
const auth = getAuth(app);

// The web build, served like Hosting does (every page is the app).
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary' };
/** On: the app's address doesn't answer at all (Chrome's "offline" doesn't reach what the offline store asks for itself). */
let cut = false;
const server = createServer((req, res) => {
  if (cut) { req.socket.destroy(); return; }
  let p = decodeURIComponent(new URL(req.url, URL0).pathname);
  let f = join(APP_DIR, p);
  if (!existsSync(f) || statSync(f).isDirectory()) f = join(APP_DIR, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'cache-control': p === '/sw.js' ? 'no-cache' : 'no-store' });
  createReadStream(f).pipe(res);
});

let browser;
const ORG = 'offlineOrg1', ST = 'offlineSt1', VAN = 'offlineVan1';
const OWNER = { email: 'olga.offline@example.com', password: 'offline-pass-1', name: 'Olga Owner' };
const DRIVER = { email: 'dana.offline@example.com', password: 'offline-pass-2', name: 'Dana Driver' };
const ORG_A = 'onlineOrgA', ST_A = 'onlineStA', ORG_B = 'onlineOrgB', ST_B = 'onlineStB';
const OWNER2 = { email: 'ona.online@example.com', password: 'online-pass-1', name: 'Ona Owner' };

before(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const o = await auth.createUser({ email: OWNER.email, password: OWNER.password, displayName: OWNER.name });
  const d = await auth.createUser({ email: DRIVER.email, password: DRIVER.password, displayName: DRIVER.name });
  const now = Date.now();
  const b = db.batch();
  b.set(db.doc(`orgs/${ORG}`), { name: 'Offline DSP', createdBy: o.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
  b.set(db.doc(`orgs/${ORG}/members/${o.uid}`), { role: 'owner', stationIds: [], email: OWNER.email, name: OWNER.name, joinedAt: now });
  b.set(db.doc(`orgs/${ORG}/members/${d.uid}`), { role: 'driver', stationIds: [ST], email: DRIVER.email, name: DRIVER.name, joinedAt: now });
  b.set(db.doc(`orgs/${ORG}/stations/${ST}`), { name: 'Main station', code: 'DBE1', createdAt: now });
  b.set(db.doc(`orgs/${ORG}/vehicles/${VAN}`), { name: 'Van 1', plate: 'B-OF 1', cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', stationId: ST, createdAt: now, createdBy: o.uid, scanId: null });
  b.set(db.doc(`users/${o.uid}`), { orgIds: [ORG], orgId: ORG, email: OWNER.email, name: OWNER.name });
  await b.commit();
  OWNER.uid = o.uid; DRIVER.uid = d.uid;
  // A second owner with two companies of her own: one with a van, one without any yet (for the last two tests).
  const o2 = await auth.createUser({ email: OWNER2.email, password: OWNER2.password, displayName: OWNER2.name });
  const b2 = db.batch();
  for (const [org, name, st] of [[ORG_A, 'Online DSP', ST_A], [ORG_B, 'Empty DSP', ST_B]]) {
    b2.set(db.doc(`orgs/${org}`), { name, createdBy: o2.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
    b2.set(db.doc(`orgs/${org}/members/${o2.uid}`), { role: 'owner', stationIds: [], email: OWNER2.email, name: OWNER2.name, joinedAt: now });
    b2.set(db.doc(`orgs/${org}/stations/${st}`), { name: 'Main station', code: 'DBE2', createdAt: now });
  }
  b2.set(db.doc(`orgs/${ORG_A}/vehicles/onlineVan1`), { name: '', plate: 'B-ON 1', cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', stationId: ST_A, createdAt: now, createdBy: o2.uid, scanId: null });
  b2.set(db.doc(`users/${o2.uid}`), { orgIds: [ORG_A, ORG_B], orgId: ORG_A, email: OWNER2.email, name: OWNER2.name });
  await b2.commit();
  OWNER2.uid = o2.uid;
  // A fake camera (the same as the blind tester's), for the walk-around tests at the end.
  browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
});

after(async () => {
  await browser?.close();
  server.close();
  setTimeout(() => process.exit(process.exitCode || 0), 500).unref();
});

const visible = (page, text) => page.locator(`text=${text} >> visible=true`).first();
// A button or tab by its exact label (texts elsewhere on the page can contain the same words).
const button = (page, text) => page.locator(`[role=button] >> text="${text}" >> visible=true`).first();
const tab = (page, text) => page.locator(`[role=tab] >> text="${text}" >> visible=true`).first();
async function until(fn, ms = 60_000, what = 'the condition') {
  const t0 = Date.now();
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}
async function signIn(page, who) {
  await page.goto(URL0 + '/sign-in');
  await page.locator('input[type=email] >> visible=true').fill(who.email);
  await page.locator('input[type=password] >> visible=true').fill(who.password);
  await page.locator('[role=button] >> text=Sign in >> visible=true').last().click();
  // Until it's through: a test that goes on to another address at once cuts the sign-in off (the sign-in page has the
  // word "Account" too, so waiting for that isn't enough).
  await page.locator('input[type=password] >> visible=true').first().waitFor({ state: 'hidden', timeout: 60_000 });
}
// The yellow strip of an app opened without a connection ("No connection. Showing what this phone last saw (…)").
const offlineStrip = (page) => page.locator('text=Showing what this phone last saw >> visible=true');
/** Opens another of the person's companies from Account, without leaving the page (the same session). */
async function openCompany(page, name) {
  const account = async () => {
    if (!(await page.locator('text="Your companies" >> visible=true').count())) await page.locator('text="Account" >> visible=true').last().click();
    await visible(page, 'Your companies').waitFor({ timeout: 30_000 });
  };
  // The open company is also the page's heading: its name is there twice (the heading and the list).
  const shown = page.locator(`text="${name}" >> visible=true`);
  await account();
  if ((await shown.count()) >= 2) return;
  await shown.last().click();
  // The app loads the company (a moment without pages) and shows its pages again.
  await until(async () => { await account(); return (await shown.count()) >= 2; }, 90_000, `${name} to open`);
}

test('no signal in the garage: give a van and rename it offline, reopen the app offline, everything goes through once', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  // Online: sign in, the fleet loads.
  await page.goto(URL0 + '/sign-in');
  await page.locator('input[type=email] >> visible=true').fill(OWNER.email);
  await page.locator('input[type=password] >> visible=true').fill(OWNER.password);
  await page.locator('[role=button] >> text=Sign in >> visible=true').last().click();
  await visible(page, 'B-OF 1').waitFor({ timeout: 60_000 });
  await visible(page, 'B-OF 1').click();
  // The van page; the people of the station load once (and are kept for later).
  await button(page, 'Give to a driver').click();
  await visible(page, DRIVER.name).waitFor({ timeout: 30_000 });
  await button(page, 'Cancel').click();
  // The app keeps its files and what it saw (a few seconds after the data arrived).
  await page.waitForTimeout(6000);

  // The signal is gone.
  await ctx.setOffline(true);
  await button(page, 'Give to a driver').click();
  await visible(page, DRIVER.name).click();
  await visible(page, 'Saved on this phone. It goes through by itself, you don\'t need to do it again.').waitFor({ timeout: 30_000 });
  // Vans are called by their number plate (src/lib/vans.ts).
  await visible(page, `Give B-OF 1 to ${DRIVER.name}`).waitFor({ timeout: 10_000 });
  // Not offered again while it's on its way.
  assert.equal(await page.locator('text=Give to a driver >> visible=true').count(), 0);

  // Renamed offline: shows at once.
  await tab(page, 'Details').click();
  await button(page, 'Plate, name and type').click();
  // The plate comes first; the van's own name or fleet number second.
  const name = page.locator('input >> visible=true').nth(1);
  await name.fill('Van One');
  await button(page, 'Save changes').click();
  await visible(page, 'Van One').waitFor({ timeout: 15_000 });
  await page.waitForTimeout(4000);

  // The app is closed and opened again, still without a connection: it opens, with what it saw and what waits.
  await page.reload();
  await visible(page, 'Van One').waitFor({ timeout: 30_000 });
  await visible(page, 'No connection').waitFor({ timeout: 30_000 });
  // Nothing reached the server yet.
  const before = (await db.doc(`orgs/${ORG}/vehicles/${VAN}`).get()).data();
  assert.equal(before.name, 'Van 1');
  assert.equal(before.assignedTo ?? null, null);

  // The connection is back: it all goes through by itself.
  await ctx.setOffline(false);
  const van = await until(async () => {
    const v = (await db.doc(`orgs/${ORG}/vehicles/${VAN}`).get()).data();
    return v.name === 'Van One' && v.assignedTo?.driverId === DRIVER.uid ? v : null;
  }, 90_000, 'the van to be renamed and given to the driver on the server');
  assert.equal(van.assignedTo.driverName, undefined, 'drivers read the van: no names on it');
  // Once: one handover, started by the owner.
  const hand = await db.collection(`orgs/${ORG}/assignments`).where('vehicleId', '==', VAN).get();
  assert.equal(hand.size, 1);
  assert.equal(hand.docs[0].data().startedBy, OWNER.uid);
  // Nothing left waiting on the phone.
  await until(async () => (await page.locator('text=/wait(s)? on this phone/ >> visible=true').count()) === 0, 60_000, 'the strip to go');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a phone camera photo, bigger than the app sends, is shrunk in the browser and the van type is identified', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await signIn(page, OWNER2);
  const add = button(page, 'Add vehicle');
  await add.waitFor({ timeout: 60_000 });
  const orgId = (await db.doc(`users/${OWNER2.uid}`).get()).data().orgId;
  await add.click();
  // A 4000 × 3000 JPEG, like a phone camera's (the app sends at most 2400 px on the long side), made in the page.
  const jpeg = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 4000; c.height = 3000;
    const x = c.getContext('2d');
    x.fillStyle = '#1e5bd8'; x.fillRect(0, 0, 4000, 3000);
    x.fillStyle = '#ffffff'; x.fillRect(800, 900, 2400, 1200);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Choose photos').click()]);
  await chooser.setFiles({ name: 'van.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') });
  await page.locator('[aria-label="Remove photo 1"] >> visible=true').waitFor({ timeout: 30_000 });
  await button(page, 'Identify the type').click();
  // The emulator's stand-in for the AI answers "Test Van" (functions/src/claude.ts): the photo got there.
  await visible(page, 'Looks like a Test Van').waitFor({ timeout: 120_000 });
  assert.equal(await page.locator('text=/Couldn.t (upload|open) the photos/ >> visible=true').count(), 0);
  // The plate read from the same photo is in the plate field, with a note to check it against the van.
  await visible(page, 'Read from the photo. Check it against the van.').waitFor({ timeout: 10_000 });
  assert.ok((await page.locator('input').evaluateAll((els) => els.map((e) => e.value))).includes('B-FR 1234'), 'the plate field filled from the photo');
  const scans = await db.collection(`orgs/${orgId}/scans`).get();
  assert.equal(scans.size, 1);
  assert.equal(scans.docs[0].data().photos, 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('with a working connection the app never says "No connection": the same lists asked again, and no vans after a start without signal', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();

  await signIn(page, OWNER2);
  await button(page, 'Add vehicle').waitFor({ timeout: 60_000 });
  // Starts in the company with a van, whichever was open last.
  await openCompany(page, 'Online DSP');
  // The app keeps what it saw (a few seconds after the data arrived): from here on there is a saved copy.
  await page.waitForTimeout(6000);
  // The other company (no vans yet) and back: the same lists are asked again in the same session, and the
  // server confirms what the phone already has. That isn't "No connection".
  await openCompany(page, 'Empty DSP');
  await page.waitForTimeout(6000);
  await openCompany(page, 'Online DSP');
  await page.waitForTimeout(8000);
  assert.equal(await offlineStrip(page).count(), 0, '"No connection" after coming back to a company with the same vans');
  await openCompany(page, 'Empty DSP');
  await page.waitForTimeout(8000);
  assert.equal(await offlineStrip(page).count(), 0, '"No connection" after coming back to a company without vans');

  // Opened without a signal: the saved copy, and the strip says so.
  await ctx.setOffline(true);
  await page.reload();
  await offlineStrip(page).first().waitFor({ timeout: 60_000 });
  // The signal is back: the strip goes by itself, also when there is nothing new to load (no vans, nothing changed).
  await ctx.setOffline(false);
  await until(async () => (await offlineStrip(page).count()) === 0, 120_000, 'the "No connection" strip to go once the connection is back');
  // (The page is there, not between two states.)
  await visible(page, 'Your companies').waitFor({ timeout: 30_000 });
  assert.equal(await offlineStrip(page).count(), 0);
  await ctx.close();
});

test('an incident written without signal and sent twenty minutes later still goes through, as made when it arrives', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  // The page's clock starts twenty minutes ago and runs on from there: what's written now is twenty minutes old
  // once the clock is put right below, as if the phone had been without signal (or closed) that long. The rules
  // only take an incident whose time is within ten minutes of the server's.
  await page.clock.install({ time: new Date(Date.now() - 20 * 60_000) });
  await signIn(page, OWNER);
  await visible(page, 'B-OF 1').waitFor({ timeout: 60_000 });
  await page.locator('text="People" >> visible=true').last().click();
  await page.locator(`[aria-label^="${DRIVER.name}"] >> visible=true`).first().click();
  await button(page, 'Add an incident').waitFor({ timeout: 30_000 });

  // The signal is gone: the incident is written and kept on the phone.
  await ctx.setOffline(true);
  await button(page, 'Add an incident').click();
  await page.locator('textarea >> visible=true').last().fill('Parked on the pavement');
  await button(page, 'Add the incident').click();
  await visible(page, 'Parked on the pavement').waitFor({ timeout: 30_000 });
  assert.equal((await db.collection(`orgs/${ORG}/incidents`).get()).size, 0);

  // Twenty minutes later the signal is back: it goes through by itself, nobody writes it again.
  await page.clock.setSystemTime(new Date());
  await ctx.setOffline(false);
  const inc = await until(async () => {
    const q = await db.collection(`orgs/${ORG}/incidents`).get();
    return q.size ? q.docs[0].data() : null;
  }, 90_000, 'the incident to reach the server');
  assert.equal(inc.note, 'Parked on the pavement');
  assert.equal(inc.driverId, DRIVER.uid);
  assert.equal(inc.by, OWNER.uid);
  // It counts from when it arrived (like every change made without a connection).
  assert.ok(Math.abs(inc.createdAt - Date.now()) < 5 * 60_000, `createdAt is ${Math.round((Date.now() - inc.createdAt) / 60_000)} minutes old`);
  await until(async () => (await page.locator('text=/stopped\\. Tap to see why/ >> visible=true').count()) === 0 && (await page.locator('text=/wait(s)? on this phone/ >> visible=true').count()) === 0, 60_000, 'nothing left waiting or stopped');
  await visible(page, 'Parked on the pavement').waitFor({ timeout: 30_000 });
  await ctx.close();
});

test('the AI comparison of a walk-around shows for the owner, also in a demo company', async () => {
  // The blind tester found the card hidden in a demo company, where walk-arounds are compared too (PR #32).
  // Written past the rules as the server writes it; the walk-around is marked as made-up so the trigger leaves it.
  const now = Date.now();
  const ORG_D = 'demoCmpOrg', ST_D = 'demoCmpSt', VAN_D = 'demoCmpVan', WALK = 'demoCmpWalk';
  const b = db.batch();
  b.set(db.doc(`orgs/${ORG_D}`), { name: 'Demo DSP (test data)', createdBy: OWNER2.uid, createdAt: now, stationsReady: true, aiTier: 'quick', demo: true });
  b.set(db.doc(`orgs/${ORG_D}/members/${OWNER2.uid}`), { role: 'owner', stationIds: [], email: OWNER2.email, name: OWNER2.name, joinedAt: now });
  b.set(db.doc(`orgs/${ORG_D}/stations/${ST_D}`), { name: 'Main station', code: 'DBE3', createdAt: now });
  b.set(db.doc(`orgs/${ORG_D}/vehicles/${VAN_D}`), { name: '', plate: 'B-DC 1', cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', stationId: ST_D, createdAt: now, createdBy: OWNER2.uid, scanId: null });
  b.set(db.doc(`orgs/${ORG_D}/walkarounds/${WALK}`), {
    vehicleId: VAN_D, vehicleName: 'B-DC 1', cls: 'large_van', stationId: ST_D, source: 'camera', createdAt: now, createdBy: OWNER2.uid, demo: false,
    totalMs: null, frames: 1, taken: 1, skipped: 0, retakes: 0, photos: [{ n: 1, label: 'Front', w: 900, h: 1200, takenAt: now }],
    cmp: { status: 'done', at: now, frames: 12, compared: 12, notCompared: [], found: 1, unsure: 0, checkId: null, refAt: now - 3600_000 },
  });
  b.set(db.doc(`users/${OWNER2.uid}`), { orgIds: [ORG_A, ORG_B, ORG_D] }, { merge: true });
  await b.commit();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await signIn(page, OWNER2);
  await openCompany(page, 'Demo DSP (test data)');
  await page.goto(`${URL0}/walk/${WALK}`);
  await visible(page, 'AI comparison').waitFor({ timeout: 60_000 });
  await visible(page, '1 possible new damage').waitFor({ timeout: 10_000 });
  await visible(page, '12 photos compared with the van\'s photos from').waitFor({ timeout: 10_000 });
  await page.context().close();
});

test('A1, A4–A7: the driver sees the AI result of their pick-up or drop-off on the Vans tab, and the close-ups on the check', async () => {
  // Product owner, 2026-11-22. Written past the rules as the server writes them; the walk-arounds' photos have no files,
  // so the comparison trigger leaves them alone.
  const now = Date.now();
  const ORG_C = 'closeupOrg', ST_C = 'closeupSt', VAN_C = 'closeupVan', W1 = 'closeupWalk1', K1 = 'cmp-closeupWalk1';
  const RIA = { email: 'ria.closeup@example.com', password: 'closeup-pass-1', name: 'Ria Driver' };
  const r = await auth.createUser({ email: RIA.email, password: RIA.password, displayName: RIA.name });
  const b = db.batch();
  b.set(db.doc(`orgs/${ORG_C}`), { name: 'Closeup DSP', createdBy: OWNER2.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
  b.set(db.doc(`orgs/${ORG_C}/members/${OWNER2.uid}`), { role: 'owner', stationIds: [], email: OWNER2.email, name: OWNER2.name, joinedAt: now });
  b.set(db.doc(`orgs/${ORG_C}/members/${r.uid}`), { role: 'driver', stationIds: [ST_C], email: RIA.email, name: RIA.name, joinedAt: now });
  b.set(db.doc(`orgs/${ORG_C}/stations/${ST_C}`), { name: 'Main station', code: 'DBE4', createdAt: now });
  b.set(db.doc(`orgs/${ORG_C}/vehicles/${VAN_C}`), { name: '', plate: 'B-CU 1', cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', stationId: ST_C, createdAt: now, createdBy: OWNER2.uid, scanId: null });
  b.set(db.doc(`users/${r.uid}`), { orgIds: [ORG_C], orgId: ORG_C, email: RIA.email, name: RIA.name });
  const walk = (id, at, kind, cmp) => b.set(db.doc(`orgs/${ORG_C}/walkarounds/${id}`), {
    vehicleId: VAN_C, vehicleName: 'B-CU 1', cls: 'large_van', stationId: ST_C, source: 'camera', createdAt: at, createdBy: r.uid,
    totalMs: null, frames: 1, taken: 1, skipped: 0, retakes: 0, photos: [{ n: 1, label: 'Front', w: 900, h: 1200, takenAt: at }],
    handover: { kind, assignmentId: 'closeupA1' }, forHandover: kind, cmp,
  });
  walk(W1, now - 60_000, 'dropoff', { status: 'done', at: now, frames: 12, compared: 12, notCompared: [], found: 1, unsure: 0, checkId: K1, refAt: now - 86400_000 });
  const spot = { photo: 0, photoLabel: 'Front', box: [0.3, 0.35, 0.5, 0.5], panel: 'front bumper', type: 'scratch', sizeCm: 6, conf: 0.8, mightBe: null, closeup: '',
    refPath: null, beforePath: null, beforeWalkId: 'closeupWalk0', beforeAt: now - 86400_000, closeups: [], feedback: null, markPath: null, verdict: null,
    cmp: { verdict: 'damage', confidence: 0.8, reason: 'A new scratch on the bumper.', severity: 'cosmetic' } };
  const kref = db.doc(`orgs/${ORG_C}/checks/${K1}`);
  b.set(kref, {
    vehicleId: VAN_C, vehicleName: 'B-CU 1', cls: 'large_van', walkId: W1, createdAt: now - 50_000, createdBy: null, auto: 'compare', walkBy: r.uid, walkKind: 'dropoff',
    refWalkIds: ['closeupWalk0'], refAt: now - 86400_000, stationId: ST_C, status: 'checking', submittedAt: null, review: null, closeupBy: now + 29 * 60_000,
    tier: 'complex', model: 'test', photos: 12, spots: [spot], notVisible: [], notCompared: [], missedNote: '',
  });
  await b.commit();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await signIn(page, RIA);
  // A4 on the Vans tab: close-ups to take, with the time they have.
  await visible(page, 'AI check of your drop-off photos').waitFor({ timeout: 60_000 });
  await visible(page, 'The AI found 1 spot that may be new damage. Take close-ups of it now').waitFor({ timeout: 10_000 });
  await visible(page, 'After that the spots go to your fleet manager without close-ups.').waitFor({ timeout: 10_000 });
  await button(page, 'Take close-ups').click();
  // The check: the before and after of the spot, and the close-ups to take.
  await visible(page, 'Take close-ups of 1 spot').waitFor({ timeout: 30_000 });
  await visible(page, 'Before,').waitFor({ timeout: 10_000 });
  await visible(page, 'AI: new damage').waitFor({ timeout: 10_000 });
  // A5: the close-ups showed damage.
  const shot = { ...spot, closeups: ['orgs/closeupOrg/checks/cmp-closeupWalk1/spot1_1_x.jpg'],
    verdict: { verdict: 'damage', type: 'scratch', sizeCm: 6, severity: 'cosmetic', confidence: 0.9, reason: 'A scratch in the close-up.', closeupBox: null } };
  await kref.update({ status: 'submitted', submittedAt: Date.now(), submittedBy: r.uid, spots: [shot] });
  await visible(page, 'Your fleet manager is reviewing the possible damage.').waitFor({ timeout: 30_000 });
  await visible(page, 'Close-ups: damage').waitFor({ timeout: 10_000 });
  // No decision for a driver.
  assert.equal(await button(page, 'Not damage').count(), 0);
  await page.goto(`${URL0}/`);
  await visible(page, 'Your fleet manager is reviewing the possible damage.').waitFor({ timeout: 60_000 });
  // A6: the close-ups showed none.
  await kref.update({ spots: [{ ...shot, verdict: { ...shot.verdict, verdict: 'no_damage', type: null, sizeCm: null, severity: null } }] });
  await visible(page, 'Your close-ups show no damage. Your fleet manager confirms it.').waitFor({ timeout: 30_000 });
  // A7: nobody took close-ups within 30 minutes.
  await kref.update({ spots: [{ ...spot, verdict: { verdict: 'skipped', type: null, sizeCm: null, severity: null, confidence: null, reason: '', closeupBox: null } }],
    submittedBy: null, sentLate: true, noCloseups: true });
  await visible(page, 'Nobody took close-ups within 30 minutes, so the spots went to your fleet manager without them.').waitFor({ timeout: 30_000 });
  // A1/A2: a newer pick-up with nothing new; A3: the van's first photos.
  await db.doc(`orgs/${ORG_C}/walkarounds/closeupWalk2`).set({
    vehicleId: VAN_C, vehicleName: 'B-CU 1', cls: 'large_van', stationId: ST_C, source: 'camera', createdAt: Date.now(), createdBy: r.uid,
    totalMs: null, frames: 1, taken: 1, skipped: 0, retakes: 0, photos: [{ n: 1, label: 'Front', w: 900, h: 1200, takenAt: Date.now() }],
    handover: { kind: 'pickup', assignmentId: 'closeupA2' }, forHandover: 'pickup',
    cmp: { status: 'done', at: Date.now(), frames: 12, compared: 12, notCompared: [], found: 0, unsure: 0, checkId: null, refAt: now - 60_000 },
  });
  await visible(page, 'AI check of your pick-up photos').waitFor({ timeout: 30_000 });
  await visible(page, 'No new damage on your pick-up photos.').waitFor({ timeout: 10_000 });
  await db.doc(`orgs/${ORG_C}/walkarounds/closeupWalk2`).update({ cmp: { status: 'first', at: Date.now(), frames: 12, compared: 0, notCompared: [], found: 0, unsure: 0, checkId: null, refAt: null } });
  await visible(page, 'These are the first photos of this van: the next pick-ups and drop-offs are compared with them.').waitFor({ timeout: 30_000 });
  // Close-ups still to take on the earlier drop-off stay on the Vans tab next to the newer pick-up (blind QA, round 1).
  await kref.update({ status: 'checking', submittedAt: null, sentLate: false, noCloseups: false, spots: [spot] });
  await visible(page, 'AI check of your drop-off photos').waitFor({ timeout: 30_000 });
  await button(page, 'Take close-ups').waitFor({ timeout: 10_000 });
  await visible(page, 'AI check of your pick-up photos').waitFor({ timeout: 10_000 });
  await page.context().close();
});

// ---------- Signing out (product owner, 2026-11-22): asks first, waits for the answer, always signs out ----------
const ORG_S = 'signoutOrg', ST_S = 'signoutSt', VAN_S = 'signoutVan';
const SO_MGR = { email: 'sami.signout@example.com', password: 'signout-pass-1', name: 'Sami Manager' };
const SO_DRV = { email: 'dora.signout@example.com', password: 'signout-pass-2', name: 'Dora Driver' };
async function signoutCompany() {
  if (SO_MGR.uid) return;
  const now = Date.now();
  const m = await auth.createUser({ email: SO_MGR.email, password: SO_MGR.password, displayName: SO_MGR.name });
  const d = await auth.createUser({ email: SO_DRV.email, password: SO_DRV.password, displayName: SO_DRV.name });
  const b = db.batch();
  b.set(db.doc(`orgs/${ORG_S}`), { name: 'Signout DSP', createdBy: OWNER.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
  b.set(db.doc(`orgs/${ORG_S}/members/${OWNER.uid}`), { role: 'owner', stationIds: [], email: OWNER.email, name: OWNER.name, joinedAt: now });
  b.set(db.doc(`orgs/${ORG_S}/members/${m.uid}`), { role: 'manager', stationIds: [ST_S], email: SO_MGR.email, name: SO_MGR.name, joinedAt: now });
  b.set(db.doc(`orgs/${ORG_S}/members/${d.uid}`), { role: 'driver', stationIds: [ST_S], email: SO_DRV.email, name: SO_DRV.name, joinedAt: now });
  b.set(db.doc(`orgs/${ORG_S}/stations/${ST_S}`), { name: 'Main station', code: 'DBE5', createdAt: now });
  // Dora has the van (drivers see only the van they have: blind test, cause 3a).
  b.set(db.doc(`orgs/${ORG_S}/vehicles/${VAN_S}`), { name: 'Van S', plate: 'B-SO 1', cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', stationId: ST_S, createdAt: now, createdBy: OWNER.uid, scanId: null,
    assignedTo: { assignmentId: 'soA1', driverId: d.uid, since: now, kmStart: null, kmEnd: null } });
  b.set(db.doc(`orgs/${ORG_S}/assignments/soA1`), { vehicleId: VAN_S, vehicleName: 'B-SO 1', plate: 'B-SO 1', driverId: d.uid, driverName: SO_DRV.name, stationId: ST_S, start: now, end: null,
    startedBy: m.uid, startedByName: SO_MGR.name, endedBy: null, endedByName: null, endReason: null, createdAt: now });
  for (const [u, who] of [[m, SO_MGR], [d, SO_DRV]]) b.set(db.doc(`users/${u.uid}`), { orgIds: [ORG_S], orgId: ORG_S, email: who.email, name: who.name });
  await b.commit();
  SO_MGR.uid = m.uid; SO_DRV.uid = d.uid;
}
const accountTab = async (page) => {
  await page.locator('text="Account" >> visible=true').last().click();
  await visible(page, 'Version').waitFor({ timeout: 30_000 });
};
const signInScreen = (page) => page.locator('input[type=email] >> visible=true').first();
/** Waits for the sign-in screen; if it doesn't come, says what the page shows instead. */
async function onSignIn(page, ms = 15_000) {
  try { await signInScreen(page).waitFor({ timeout: ms }); } catch (e) {
    const text = await page.locator('body').innerText().catch(() => '?');
    throw new Error(`No sign-in screen at ${page.url()}. The page shows: ${text.replace(/\s+/g, ' ').slice(0, 600)}`);
  }
}

test('A1, A4: signing out asks first, the question stays until answered, and Cancel changes nothing', async () => {
  await signoutCompany();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  await signIn(page, SO_DRV);
  await visible(page, 'B-SO 1').waitFor({ timeout: 60_000 });
  await accountTab(page);
  await button(page, 'Sign out').click();
  await visible(page, 'Sign out of Fratius?').waitFor({ timeout: 10_000 });
  // A1: it doesn't go away by itself (it used to, after 3 seconds).
  await page.waitForTimeout(5000);
  assert.equal(await page.locator('text="Sign out of Fratius?" >> visible=true').count(), 1);
  assert.equal(await button(page, 'Cancel').count(), 1);
  // A4: Cancel: still signed in, on the Account tab.
  await button(page, 'Cancel').click();
  await until(async () => (await page.locator('text="Sign out of Fratius?" >> visible=true').count()) === 0, 10_000, 'the question to go');
  await visible(page, 'Version').waitFor({ timeout: 5000 });
  await button(page, 'Sign out').waitFor({ timeout: 5000 });
  await page.reload();
  await visible(page, 'Version').waitFor({ timeout: 60_000 });
  assert.equal(await signInScreen(page).count(), 0);
  await ctx.close();
});

test('A2, A3: after confirming it shows "Signing out…", then sign-in; even when the phone can\'t clear what it saved', async () => {
  await signoutCompany();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  await signIn(page, SO_DRV);
  await visible(page, 'B-SO 1').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(4000);
  await accountTab(page);
  // A3: clearing what this phone kept never finishes (its storage is stuck); Firebase's own storage still works.
  await page.evaluate(() => {
    const orig = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...a) {
      if (this.name === 'fratius-outbox') return { objectStore: () => ({ getAllKeys: () => ({}), delete: () => ({}), get: () => ({}), put: () => ({}) }) };
      return orig.apply(this, a);
    };
  });
  await button(page, 'Sign out').click();
  await visible(page, 'Sign out of Fratius?').waitFor({ timeout: 10_000 });
  const t0 = Date.now();
  await button(page, 'Sign out').click();
  // A2: it shows it's working, then the sign-in screen within a few seconds.
  await visible(page, 'Signing out…').waitFor({ timeout: 3000 });
  await onSignIn(page);
  assert.ok(Date.now() - t0 < 15_000);
  // The app's address, or Back: sign-in, never the app or the company's data.
  for (const go of [() => page.goto(`${URL0}/account`), () => page.goBack(), () => page.goto(`${URL0}/`)]) {
    await go();
    await onSignIn(page, 30_000);
    await page.waitForTimeout(1500);
    assert.equal(await page.locator('text=B-SO 1 >> visible=true').count(), 0);
    assert.equal(await page.locator('text="Version" >> visible=true').count(), 0);
  }
  await ctx.close();
});

test('A3, A5: signing out without a connection, with a change not sent yet: it says so, and the change goes through at the next sign-in', async () => {
  await signoutCompany();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  await signIn(page, SO_MGR);
  await visible(page, 'B-SO 1').waitFor({ timeout: 60_000 });
  await visible(page, 'B-SO 1').click();
  await tab(page, 'Details').waitFor({ timeout: 30_000 });
  await page.waitForTimeout(6000);
  // No connection: the van is renamed on this phone only.
  await ctx.setOffline(true);
  await tab(page, 'Details').click();
  await button(page, 'Plate, name and type').click();
  await page.locator('input >> visible=true').nth(1).fill('Van Signout');
  await button(page, 'Save changes').click();
  await visible(page, 'Van Signout').waitFor({ timeout: 15_000 });
  await page.waitForTimeout(3000);
  await accountTab(page);
  await button(page, 'Sign out').click();
  // A5: the question says something waits on this phone.
  await visible(page, 'Sign out of Fratius?').waitFor({ timeout: 10_000 });
  await visible(page, '1 thing made on this phone isn\'t sent yet.').waitFor({ timeout: 10_000 });
  await button(page, 'Sign out').click();
  // A3: signed out without a connection.
  await onSignIn(page);
  assert.equal((await db.doc(`orgs/${ORG_S}/vehicles/${VAN_S}`).get()).data().name, 'Van S');
  // A5: the next sign-in on this phone sends it.
  await ctx.setOffline(false);
  await signIn(page, SO_MGR);
  await until(async () => (await db.doc(`orgs/${ORG_S}/vehicles/${VAN_S}`).get()).data().name === 'Van Signout', 90_000, 'the rename to reach the server');
  await ctx.close();
});

test('a sign-up link without a card: the page asks for no card, and the company opens with its free days', async () => {
  // Payments on with the tests' fake Stripe (functions/src/payments.ts), and a link the app creator made with
  // "Require a credit card" off (product owner, 2026-11-20). Nothing from js.stripe.com is needed on this path.
  await db.doc('platform/stripe').set({ mode: 'fake', publishableKey: 'pk_test_fake', tax: { mode: 'rate', rateId: 'txr_fake' } });
  const CODE = 'NOCARDE2E';
  await db.doc(`offers/${CODE}`).set({
    code: CODE, note: 'e2e', plan: 'pro', interval: 'month', trialDays: 21, percentOff: null, amountOff: null, months: null, validUntil: null,
    maxUses: 1, uses: 0, ended: false, requireCard: false, createdAt: Date.now(), createdBy: 'e2e',
  });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // A text field by the label above it (components/ui.tsx, Field).
  const field = (label) => page.locator(`xpath=//*[normalize-space(.)="${label}"]/following-sibling::input[1] >> visible=true`).first();
  try {
    await page.goto(`${URL0}/start?offer=${CODE}`);
    const start = page.locator('[role=button] >> text=/^Start free until / >> visible=true').first();
    await start.waitFor({ timeout: 60_000 });
    // No card form: no Stripe fields, no "Company and card".
    assert.equal(await page.locator('text="Company and card" >> visible=true').count(), 0);
    assert.equal(await page.locator('iframe[name^="__privateStripeFrame"]').count(), 0);
    await visible(page, 'Free until').waitFor({ timeout: 10_000 });
    await field('Your name').fill('Nina Nocard');
    await page.locator('input[type=email] >> visible=true').first().fill('nina.nocard@example.com');
    await page.locator('input[type=password] >> visible=true').first().fill('nocard-pass-1');
    await field('Company name').fill('Nocard Logistik');
    await page.locator('[role=checkbox] >> text=/I accept the terms/ >> visible=true').first().click();
    await start.click();
    // The company opens: the owner's fleet, with no card asked for.
    await button(page, 'Add vehicle').waitFor({ timeout: 90_000 });
    const u = await auth.getUserByEmail('nina.nocard@example.com');
    const orgs = await db.collection('orgs').where('createdBy', '==', u.uid).get();
    assert.equal(orgs.size, 1);
    const b = orgs.docs[0].data().billing;
    assert.equal(b.status, 'trialing');
    assert.equal(b.cardLater, true);
    assert.equal(b.card, false);
    assert.equal(b.plan, 'pro');
    assert.ok(Math.abs(b.trialEnd - (Date.now() + 21 * 86400_000)) < 3_700_000, 'the link\'s 21 free days');
    assert.equal((await db.doc(`offers/${CODE}`).get()).data().uses, 1);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
    await db.doc('platform/stripe').delete();
  }
});

test('dates and times: digits get their dots and colon, the calendar and the clock wheel fill in an appointment (A1, A2, A4–A6)', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  await signIn(page, OWNER2);
  // An earlier test leaves this owner in their other company.
  await openCompany(page, 'Online DSP');
  await page.goto(`${URL0}/vehicle/onlineVan1?tab=service`);
  await button(page, 'Book an appointment').click();
  const day = page.getByRole('textbox', { name: 'Day', exact: true });
  const time = page.getByRole('textbox', { name: 'Time', exact: true });
  // A1, A2: only digits typed.
  await day.pressSequentially('31032027');
  assert.equal(await day.inputValue(), '31.03.2027');
  await time.pressSequentially('0930');
  assert.equal(await time.inputValue(), '09:30');
  await day.fill('');
  await time.fill('');
  await time.pressSequentially('930');
  await day.click(); // leaving the time field writes it out in full
  assert.equal(await time.inputValue(), '09:30');

  // A4, A5: the calendar opens on this month, yesterday can't be picked; a day next month fills in the field.
  const n = new Date();
  // English dates are the European way round since cause 4.4 ("Thursday 26 November 2026", never the US order). Made
  // by the browser itself: Node's own copy of the date rules puts a comma where Chrome's doesn't.
  const label = (d) => page.evaluate((ms) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(ms), d);
  await page.getByRole('button', { name: 'Pick a day: Day' }).click();
  await button(page, 'Today').waitFor({ timeout: 10_000 });
  assert.ok(await page.locator('text=Mon >> visible=true').count(), 'weeks start on Monday');
  if (n.getDate() > 1) {
    const y = page.getByRole('button', { name: await label(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate() - 1)), exact: true });
    assert.equal(await y.getAttribute('aria-disabled'), 'true', 'yesterday can\'t be picked for an appointment');
  }
  await page.getByRole('button', { name: 'Next month' }).click();
  const pick = new Date(Date.UTC(n.getFullYear(), n.getMonth() + 1, 15));
  await page.getByRole('button', { name: await label(pick.getTime()), exact: true }).click();
  const iso = pick.toISOString().slice(0, 10);
  assert.equal(await day.inputValue(), iso.split('-').reverse().join('.'));

  // A6: the clock wheel, in steps of 5 minutes; Cancel leaves the time as it was, Done fills it in.
  await page.getByRole('button', { name: 'Pick a time: Time' }).click();
  await page.getByRole('button', { name: 'Hours 14' }).click();
  assert.equal(await page.getByRole('button', { name: 'Minutes 37' }).count(), 0, '5-minute steps');
  // The pop-up's Cancel (the form below has one too).
  await page.getByRole('button', { name: 'Cancel', exact: true }).last().click();
  assert.equal(await time.inputValue(), '09:30');
  await page.getByRole('button', { name: 'Pick a time: Time' }).click();
  await page.getByRole('button', { name: 'Hours 14' }).click();
  await page.getByRole('button', { name: 'Minutes 45' }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).last().click();
  assert.equal(await time.inputValue(), '14:45');

  await page.locator('[role=button] >> text="Tyres" >> visible=true').first().click();
  await button(page, 'Book').click();
  const a = await until(async () => {
    const q = await db.collection(`orgs/${ORG_A}/serviceAppointments`).where('vehicleId', '==', 'onlineVan1').get();
    return q.size ? q.docs[0].data() : null;
  }, 60_000, 'the appointment to reach the server');
  assert.equal(a.day, iso);
  assert.equal(a.time, '14:45');

  // A5: the day a service was done can't be in the future: the calendar doesn't go past this month.
  await button(page, 'Add service').click();
  await page.locator('[role=button] >> text="Tyres" >> visible=true').first().click();
  await page.getByRole('button', { name: 'Pick a day: Day it was done' }).click();
  assert.equal(await page.getByRole('button', { name: 'Next month' }).getAttribute('aria-disabled'), 'true');
  await button(page, 'Today').click();
  const doneDay = page.getByRole('textbox', { name: 'Day it was done', exact: true });
  assert.equal(await doneDay.inputValue(), new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }));
  // Typed instead of picked, a future day is refused too (blind QA, PR #47, F02).
  const tomorrow = new Date(Date.now() + 86400_000).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  await doneDay.fill('');
  await doneDay.pressSequentially(tomorrow.replace(/\./g, ''));
  assert.equal(await doneDay.inputValue(), tomorrow);
  await page.getByRole('textbox', { name: 'Odometer (km)', exact: true }).fill('12000');
  await button(page, 'Save').click();
  await visible(page, 'The day can\'t be in the future.').waitFor({ timeout: 10_000 });
  assert.equal((await db.collection(`orgs/${ORG_A}/services`).where('vehicleId', '==', 'onlineVan1').get()).size, 0);
  await ctx.close();
});

/* ---------- Driver sign-up made simple (product owner, 2026-11-24; criteria A1–A8 in the pull request) ---------- */

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36',
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
};
const DRIVER_LINK = 'e2eDriverLinkToken0000000000001';
async function driverLink() {
  await db.doc(`companyLinks/${DRIVER_LINK}`).set({ orgId: ORG, active: true, token: DRIVER_LINK, createdAt: Date.now(), createdBy: OWNER.uid, createdByName: OWNER.name });
}
/** Opens the driver link and sends a request as a new driver (one station, picked by itself). */
async function signUpDriver(page, who) {
  const field = (label) => page.locator(`xpath=//*[normalize-space(.)="${label}"]/following-sibling::input[1] >> visible=true`).first();
  await page.goto(`${URL0}/join/${DRIVER_LINK}`);
  await visible(page, 'Sign up as a driver at').waitFor({ timeout: 60_000 });
  await field('First name').fill(who.first);
  await field('Last name').fill(who.last);
  await page.locator('input[type=email] >> visible=true').first().fill(who.email);
  await page.locator('input[type=password] >> visible=true').first().fill(who.password);
  await button(page, 'Send request').click();
  await visible(page, 'Request sent').waitFor({ timeout: 60_000 });
}

test('A2, A3: the driver link asks only for station, name, email and password, with the email tip and the password advice', async () => {
  await driverLink();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', userAgent: UA.iphone });
  const page = await ctx.newPage();
  try {
    await page.goto(`${URL0}/join/${DRIVER_LINK}`);
    await visible(page, 'Sign up as a driver at').waitFor({ timeout: 60_000 });
    assert.equal(await page.locator('text=/Mobile number|Transporter ID/i >> visible=true').count(), 0, 'no phone number or Transporter ID');
    await visible(page, 'Tip: use the same email as in your Amazon app.').waitFor({ timeout: 10_000 });
    await visible(page, 'Choose a safe password of your own, at least 6 characters.').waitFor({ timeout: 10_000 });
    assert.equal(await page.locator('input >> visible=true').count(), 4, 'first name, last name, email, password');
  } finally { await ctx.close(); }
});

test('A1, A5, A6: after the request on an iPhone: the App Store, "Waiting for approval", and never "Create a company"', async () => {
  await driverLink();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', userAgent: UA.iphone, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    const who = { first: 'Ioana', last: 'Ștefănescu', email: 'ioana.e2e@example.com', password: 'driver-pass-1' };
    await signUpDriver(page, who);
    await visible(page, 'We sent a confirmation to ioana.e2e@example.com.').waitFor({ timeout: 10_000 });
    await visible(page, 'Get Fratius').waitFor({ timeout: 10_000 });
    const ios = button(page, 'iPhone: open the App Store');
    await ios.waitFor({ timeout: 10_000 });
    assert.equal(await page.locator('text=/^Android:/ >> visible=true').count(), 0, 'an iPhone gets only the App Store');
    assert.equal(await page.locator('text=/Add to Home Screen/ >> visible=true').count(), 0, 'no home-screen web app steps');
    // The App Store button goes to Fratius' App Store page (stopped here, the test has no App Store).
    await page.route('https://apps.apple.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>App Store</title>' }));
    await ios.click();
    await page.waitForURL(/apps\.apple\.com\/app\/id\d+/, { timeout: 10_000 });
    // Back in the web app (as after installing the app and signing in): waiting, and no "Create a company".
    await page.goto(URL0 + '/');
    await visible(page, 'Waiting for approval').waitFor({ timeout: 60_000 });
    await visible(page, 'Open the driver link from your fleet manager, or paste it here.').waitFor({ timeout: 10_000 });
    assert.equal(await page.locator('text=/Create a company|Create company/ >> visible=true').count(), 0, 'no Create a company while waiting');
    // Rejected: still no "Create a company", and /start doesn't offer it either.
    const u = await auth.getUserByEmail(who.email);
    assert.equal((await db.doc(`users/${u.uid}`).get()).data().signedUpAs, 'driver');
    await db.doc(`orgs/${ORG}/joinRequests/${u.uid}`).update({ status: 'rejected', decidedAt: Date.now() });
    await db.doc(`users/${u.uid}`).update({ pendingJoin: FieldValue.delete() });
    await page.reload();
    await visible(page, 'Your company').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(2000);
    assert.equal(await page.locator('text=/Create a company|Create company/ >> visible=true').count(), 0, 'no Create a company after a rejection');
    await page.goto(URL0 + '/start');
    await visible(page, 'This account signed up as a driver.').waitFor({ timeout: 60_000 });
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('A5: on an Android phone "Get Fratius" offers the Android app (Google Play since 18 Dec 2026); on a computer both', async () => {
  await driverLink();
  for (const [kind, ua, mobile] of [['android', UA.android, true], ['desktop', UA.desktop, false]]) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 412, height: 915 } : { width: 1280, height: 900 }, locale: 'en-GB', userAgent: ua, hasTouch: mobile, isMobile: mobile });
    const page = await ctx.newPage();
    try {
      await signUpDriver(page, { first: 'Radu', last: kind, email: `radu.${kind}.e2e@example.com`, password: 'driver-pass-2' });
      await button(page, 'Android: open Google Play').waitFor({ timeout: 10_000 });
      assert.equal(await page.locator('[role=button] >> text="iPhone: open the App Store" >> visible=true').count(), kind === 'desktop' ? 1 : 0, kind);
    } finally { await ctx.close(); }
  }
});

test('A4: a driver who already has an account signs in on the link, and "Forgot your password?" sends the reset email', async () => {
  await driverLink();
  const email = 'ana.again.e2e@example.com';
  await auth.createUser({ email, password: 'old-pass-123', displayName: 'Ana Again' });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', userAgent: UA.android });
  const page = await ctx.newPage();
  const field = (label) => page.locator(`xpath=//*[normalize-space(.)="${label}"]/following-sibling::input[1] >> visible=true`).first();
  try {
    await page.goto(`${URL0}/join/${DRIVER_LINK}`);
    await visible(page, 'Sign up as a driver at').waitFor({ timeout: 60_000 });
    await field('First name').fill('Ana');
    await field('Last name').fill('Again');
    // "New account" with an email that has one: told to sign in, switched to it, the email kept.
    await page.locator('input[type=email] >> visible=true').first().fill(email);
    await page.locator('input[type=password] >> visible=true').first().fill('whatever-123');
    await button(page, 'Send request').click();
    await visible(page, 'An account with this email already exists. Sign in instead.').waitFor({ timeout: 30_000 });
    const forgot = button(page, 'Forgot your password?');
    await forgot.waitFor({ timeout: 10_000 });
    assert.equal(await page.locator('input[type=email] >> visible=true').first().inputValue(), email);
    await forgot.click();
    await visible(page, 'Check your inbox for a link to set a new password.').waitFor({ timeout: 30_000 });
    // The auth emulator keeps the reset email it would send.
    const codes = await (await fetch(`http://127.0.0.1:9099/emulator/v1/projects/demo-fleet-check/oobCodes`)).json();
    assert.ok(codes.oobCodes.some((c) => c.email === email && c.requestType === 'PASSWORD_RESET'), 'a password reset email was sent');
    // With the right password the request goes through on this link.
    await page.locator('input[type=password] >> visible=true').first().fill('old-pass-123');
    await button(page, 'Send request').click();
    await visible(page, 'Request sent').waitFor({ timeout: 60_000 });
  } finally { await ctx.close(); }
});

// Round 1 of the blind tester (F01, F02, F04), each a test before the fix.
test('A4 (F01): "Forgot your password?" answers the same whether or not the email has an account', async () => {
  await driverLink();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  try {
    await page.goto(`${URL0}/join/${DRIVER_LINK}`);
    await visible(page, 'Sign up as a driver at').waitFor({ timeout: 60_000 });
    await visible(page, 'I have one').click();
    await page.locator('input[type=email] >> visible=true').first().fill('nobody.here.e2e@example.com');
    await button(page, 'Forgot your password?').click();
    await visible(page, 'Check your inbox for a link to set a new password.').waitFor({ timeout: 30_000 });
    assert.equal(await page.locator('text=/Email or password is wrong/ >> visible=true').count(), 0);
  } finally { await ctx.close(); }
});

test('F02: changing the language on the driver link stays on the driver link', async () => {
  await driverLink();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  try {
    await page.goto(`${URL0}/join/${DRIVER_LINK}`);
    await visible(page, 'Sign up as a driver at').waitFor({ timeout: 60_000 });
    await page.locator('[role=button] >> text=/^Language: / >> visible=true').first().click();
    await page.locator('[role=radio] >> text="Română" >> visible=true').first().click();
    await visible(page, 'Înscrie-te ca șofer la').waitFor({ timeout: 60_000 }).catch(async (e) => {
      throw new Error(`${e.message}\nat ${page.url()}\n${(await page.locator('body').innerText().catch(() => '')).slice(0, 600)}`);
    });
    assert.match(page.url(), new RegExp(`/join/${DRIVER_LINK}$`));
    await button(page, 'Trimite cererea').waitFor({ timeout: 10_000 });
  } finally {
    await page.evaluate(() => localStorage.clear()).catch(() => {});
    await ctx.close();
  }
});

test('F04: "Use another account" clears the message about the account before', async () => {
  await driverLink();
  const email = 'rita.rejected.e2e@example.com';
  const u = await auth.createUser({ email, password: 'rejected-pass-1', displayName: 'Rita Rejected' });
  await db.doc(`orgs/${ORG}/joinRequests/${u.uid}`).set({ uid: u.uid, email: '', name: 'Rita Rejected', firstName: 'Rita', lastName: 'Rejected', phone: '', transporterId: '', stationId: ST, stationName: 'Main station', link: DRIVER_LINK, createdAt: Date.now() - 3600_000, expiresAt: Date.now() + 86400_000, status: 'rejected', sameTransporterId: null, decidedBy: OWNER.uid, decidedByName: OWNER.name, decidedAt: Date.now() - 60_000 });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  try {
    await signIn(page, { email, password: 'rejected-pass-1' });
    await visible(page, 'Your company').waitFor({ timeout: 60_000 });
    await page.goto(`${URL0}/join/${DRIVER_LINK}`);
    await visible(page, 'Signed in as').waitFor({ timeout: 60_000 });
    const xpathField = (label) => page.locator(`xpath=//*[normalize-space(.)="${label}"]/following-sibling::input[1] >> visible=true`).first();
    await xpathField('First name').fill('Rita');
    await xpathField('Last name').fill('Rejected');
    await button(page, 'Send request').click();
    const msg = page.locator('text=/wasn.t approved/ >> visible=true');
    await msg.first().waitFor({ timeout: 30_000 });
    await button(page, 'Use another account').click();
    await page.locator('input[type=email] >> visible=true').first().waitFor({ timeout: 30_000 });
    assert.equal(await msg.count(), 0, 'the old account\'s message is gone');
  } finally { await ctx.close(); }
});


/* ---------- Design, 26 Dec 2026: the empty parts of a driver's record are one row each ---------- */
// Criteria A1–A3 (pull request "Driver page: empty parts as one row").

const ER_ORG = 'rowsOrg', ER_ST = 'rowsSt', ER_VAN = 'rowsVan';
const ER_MGR = { email: 'mira.rows@example.com', password: 'rows-pass-1', name: 'Mira Rows' };
const ER_NEW = { email: 'nils.rows@example.com', password: 'rows-pass-2', name: 'Nils Rows' };
const ER_OLD = { email: 'olli.rows@example.com', password: 'rows-pass-3', name: 'Olli Rows' };
let erReady = null;
function erWorld() {
  erReady ??= (async () => {
    const now = Date.now();
    const b = db.batch();
    b.set(db.doc(`orgs/${ER_ORG}`), { name: 'Rows DSP', createdBy: OWNER.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
    b.set(db.doc(`orgs/${ER_ORG}/stations/${ER_ST}`), { name: 'Rows station', code: 'DRO1', createdAt: now });
    for (const [p, role] of [[ER_MGR, 'manager'], [ER_NEW, 'driver'], [ER_OLD, 'driver']]) {
      const u = await auth.createUser({ email: p.email, password: p.password, displayName: p.name });
      p.uid = u.uid;
      b.set(db.doc(`orgs/${ER_ORG}/members/${p.uid}`), { role, stationIds: [ER_ST], email: p.email, name: p.name, joinedAt: now });
      b.set(db.doc(`users/${p.uid}`), { orgIds: [ER_ORG], orgId: ER_ORG, email: p.email, name: p.name });
    }
    b.set(db.doc(`orgs/${ER_ORG}/vehicles/${ER_VAN}`), { name: '', plate: 'ROWS 1', cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', stationId: ER_ST, createdAt: now, createdBy: OWNER.uid, scanId: null });
    b.set(db.doc(`orgs/${ER_ORG}/driverRecords/${ER_OLD.uid}`), { stationId: ER_ST, createdAt: now, updatedAt: now, updatedByName: ER_MGR.name, emergencyName: 'Uta Rows', emergencyPhone: '+49 151 000111' });
    await b.commit();
  })();
  return erReady;
}
async function erPage(who, path, colorScheme = 'light') {
  await erWorld();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', colorScheme });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await signIn(page, who);
  await visible(page, 'Account').waitFor({ timeout: 60_000 });
  await page.goto(URL0 + path());
  return { ctx, page, errors };
}
/** The framed box a heading sits in (a card, or a row): how high it is and what it says. */
const boxAt = (page, title) => page.locator(`text="${title}" >> visible=true`).first().evaluate((el) => {
  let b = el;
  while (!parseFloat(getComputedStyle(b).borderTopWidth)) b = b.parentElement;
  return { high: Math.round(b.getBoundingClientRect().height), says: b.innerText.trim().replace(/\s*\n\s*/g, ' | ') };
});
// Each part of the record with the start of its explanation, in the page's order.
const ER_PARTS = [['Driving licence', 'Licence classes and the date'], ['Employment', 'Contract, start date'], ['Briefings', 'When they were briefed'], ['Emergency contact', 'Who to call after an accident'], ['Notes', 'Anything else to remember']];

test('A1: a manager sees each empty part of a driver\'s record as one row: its name and "Add"', async () => {
  const { ctx, page, errors } = await erPage(ER_MGR, () => `/person/${ER_NEW.uid}`);
  try {
    await button(page, 'Record a licence check').waitFor({ timeout: 60_000 });
    for (const [title, explanation] of ER_PARTS) {
      const box = await boxAt(page, title);
      assert.equal(box.says, `${title} | Add`, title);
      assert.ok(box.high <= 64, `${title} is one row (${box.high} px high)`);
      assert.equal(await page.locator(`text=${explanation} >> visible=true`).count(), 0, `${title}: the explanation waits until it's opened`);
    }
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('A2: "Add" opens an empty part as before, with its explanation above the fields; Cancel and Save work as before', async () => {
  const { ctx, page, errors } = await erPage(ER_MGR, () => `/person/${ER_NEW.uid}`);
  try {
    await button(page, 'Record a licence check').waitFor({ timeout: 60_000 });
    const adds = page.locator('[role=button] >> text="Add" >> visible=true');
    assert.equal(await adds.count(), ER_PARTS.length);
    const explanation = page.locator('text=Who to call after an accident >> visible=true');
    await adds.nth(3).click(); // Emergency contact
    await explanation.waitFor({ timeout: 10_000 });
    const who = page.getByLabel('Who to call', { exact: true }).locator('visible=true');
    assert.ok((await explanation.boundingBox()).y < (await who.boundingBox()).y, 'the explanation is above the first field');
    await button(page, 'Cancel').click();
    assert.equal((await boxAt(page, 'Emergency contact')).says, 'Emergency contact | Add');
    await adds.nth(3).click();
    await who.fill('Nora Rows');
    await page.getByLabel('Phone', { exact: true }).locator('visible=true').fill('+49 151 000222');
    await button(page, 'Save').click();
    await until(async () => (await db.doc(`orgs/${ER_ORG}/driverRecords/${ER_NEW.uid}`).get()).data()?.emergencyName === 'Nora Rows' || null, 30_000, 'the contact to be saved');
    await until(async () => /Nora Rows.*000222/.test((await boxAt(page, 'Emergency contact')).says) || null, 30_000, 'the contact on the page');
    assert.match((await boxAt(page, 'Emergency contact')).says, /^Emergency contact \| Edit \|/);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('A3: filled parts, licence checks, "Coming up" and incidents look as before; the driver\'s own page and the van\'s Details too', async () => {
  const { ctx, page, errors } = await erPage(ER_MGR, () => `/person/${ER_OLD.uid}`);
  try {
    await button(page, 'Record a licence check').waitFor({ timeout: 60_000 });
    await visible(page, 'Uta Rows').waitFor({ timeout: 30_000 });
    assert.match((await boxAt(page, 'Emergency contact')).says, /^Emergency contact \| Edit \| Who to call \| Uta Rows \| Phone \|/);
    assert.match((await boxAt(page, 'Licence checks')).says, /someone looks at the original licence.*No check recorded yet.*Record a licence check/);
    assert.match((await boxAt(page, 'Coming up')).says, /Licence check/);
    assert.match((await boxAt(page, 'Incidents')).says, /Nothing recorded.*Add an incident/);
    // The van's Details tab keeps each empty part with its explanation.
    await page.goto(`${URL0}/vehicle/${ER_VAN}?tab=details`);
    await visible(page, 'Owned, leased, rented or financed').waitFor({ timeout: 60_000 });
    assert.match((await boxAt(page, 'Contract')).says, /^Contract \| Add \| Owned, leased/);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
  // The driver sees what's filled in, and no empty rows or "Add".
  const own = await erPage(ER_OLD, () => `/person/${ER_OLD.uid}`);
  try {
    await visible(own.page, 'Uta Rows').waitFor({ timeout: 60_000 });
    assert.equal(await own.page.locator('[role=button] >> text="Add" >> visible=true').count(), 0);
    assert.equal(await own.page.locator('text="Employment" >> visible=true').count(), 0);
    assert.deepEqual(own.errors, []);
  } finally { await own.ctx.close(); }
});

/* ---------- Cause 1 of the blind test (26 Nov 2026): the walk-around camera finishes safely ---------- */
// Criteria A1–A6 (pull request "Camera: nothing lost, saved once"). Each test failed on the app before the fix.
// The photos are taken through the real camera screen with Chrome's fake camera; the vans' plates say QUIET so
// the emulators' stand-in AI finds no damage in them.

const CAM_ORG = 'camOrg1', CAM_ST = 'camSt1';
const CAM_PICK = 'camVanPick', CAM_WALK = 'camVanWalk', CAM_DROP = 'camVanDrop';
const CAM1 = { email: 'cara.camera@example.com', password: 'camera-pass-1', name: 'Cara Camera' };
const CAM2 = { email: 'dirk.dropoff@example.com', password: 'camera-pass-2', name: 'Dirk Dropoff' };
let camReady = null;
function camWorld() {
  camReady ??= (async () => {
    const now = Date.now();
    const a = await auth.createUser({ email: CAM1.email, password: CAM1.password, displayName: CAM1.name });
    const c = await auth.createUser({ email: CAM2.email, password: CAM2.password, displayName: CAM2.name });
    CAM1.uid = a.uid; CAM2.uid = c.uid;
    const b = db.batch();
    b.set(db.doc(`orgs/${CAM_ORG}`), { name: 'Camera DSP', createdBy: OWNER.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
    b.set(db.doc(`orgs/${CAM_ORG}/members/${OWNER.uid}`), { role: 'owner', stationIds: [], email: OWNER.email, name: OWNER.name, joinedAt: now });
    b.set(db.doc(`orgs/${CAM_ORG}/stations/${CAM_ST}`), { name: 'Camera station', code: 'DCA1', createdAt: now, selfAssign: true, selfAssignBy: OWNER.name, selfAssignAt: now });
    for (const p of [CAM1, CAM2]) {
      b.set(db.doc(`orgs/${CAM_ORG}/members/${p.uid}`), { role: 'driver', stationIds: [CAM_ST], email: p.email, name: p.name, joinedAt: now });
      b.set(db.doc(`users/${p.uid}`), { orgIds: [CAM_ORG], orgId: CAM_ORG, email: p.email, name: p.name });
    }
    const van = (plate) => ({ name: '', plate, cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', stationId: CAM_ST, createdAt: now, createdBy: OWNER.uid, scanId: null });
    b.set(db.doc(`orgs/${CAM_ORG}/vehicles/${CAM_PICK}`), van('QUIET 1'));
    b.set(db.doc(`orgs/${CAM_ORG}/vehicles/${CAM_WALK}`), van('QUIET 2'));
    // Dirk has QUIET 3 (given by the owner an hour ago): he drops it off.
    b.set(db.doc(`orgs/${CAM_ORG}/vehicles/${CAM_DROP}`), { ...van('QUIET 3'), assignedTo: { assignmentId: 'camA1', driverId: c.uid, since: now - 3600_000, kmStart: null, kmEnd: null } });
    b.set(db.doc(`orgs/${CAM_ORG}/assignments/camA1`), {
      vehicleId: CAM_DROP, vehicleName: 'QUIET 3', plate: 'QUIET 3', driverId: c.uid, driverName: CAM2.name, stationId: CAM_ST, start: now - 3600_000, end: null,
      startedBy: OWNER.uid, startedByName: OWNER.name, endedBy: null, endedByName: null, endReason: null, createdAt: now - 3600_000,
    });
    await b.commit();
  })();
  return camReady;
}
async function camPage(who) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', permissions: ['camera'] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await signIn(page, who);
  await visible(page, 'Camera DSP').waitFor({ timeout: 60_000 }).catch(() => {});
  return { ctx, page, errors };
}
/** On the camera screen: the frame shown and how many there are ("QUIET 1, frame 3 of 12"). */
async function frameNow(page) {
  const t = await until(async () => {
    const allow = page.locator('[role=button] >> text="Allow camera" >> visible=true');
    if (await allow.count()) await allow.first().click();
    const x = await page.locator('text=/frame \\d+ of \\d+/ >> visible=true').first().textContent({ timeout: 1000 });
    return x || null;
  }, 60_000, 'the camera screen');
  const m = /frame (\d+) of (\d+)/.exec(t);
  return { n: Number(m[1]), total: Number(m[2]) };
}
/** Takes and uses photos until `count` are taken (or all, then the summary shows). */
async function takePhotos(page, count = Infinity) {
  for (let k = 0; k < count; k++) {
    if (await page.locator('text=/photos? aren.t sent yet|Tap a photo to retake it|All \\d+ photos are needed/ >> visible=true').count()) return;
    if (!(await page.locator('text=/frame \\d+ of \\d+/ >> visible=true').count())) {
      // The summary (all taken) or the next frame on its way.
      await page.waitForTimeout(300);
      if (!(await page.locator('text=/frame \\d+ of \\d+/ >> visible=true').count())) return;
    }
    const { n } = await frameNow(page);
    const shutter = page.getByRole('button', { name: `Take photo ${n}`, exact: true });
    await until(async () => (await shutter.isEnabled()) || null, 60_000, 'the camera to be ready');
    await shutter.click();
    const use = page.locator('[role=button] >> text=/^(Use photo|Use anyway)$/ >> visible=true').first();
    await use.waitFor({ timeout: 30_000 });
    await use.click();
    await until(async () => (await page.locator('text=/^(Use photo|Use anyway)$/ >> visible=true').count()) === 0 || null, 10_000, 'the photo to be used');
  }
}
/** On "Pick up a van": types the plate, finds the van and opens the camera (drivers see only their own van: cause 3a). */
async function pickByPlate(page, plate) {
  await page.getByPlaceholder('B-XY 123').first().fill(plate);
  await button(page, 'Find the van').click();
  await button(page, 'Take the photos to pick it up').click();
}
const walksOf = async (vehicleId, uid) => (await db.collection(`orgs/${CAM_ORG}/walkarounds`).where('vehicleId', '==', vehicleId).where('createdBy', '==', uid).get()).docs;

test('A1: leaving the camera with photos that aren\'t sent asks first (Close, Discard); the browser\'s back keeps them; throwing away is the driver\'s choice', async () => {
  await camWorld();
  const { ctx, page, errors } = await camPage(CAM1);
  try {
    await page.goto(`${URL0}/pickup`);
    await pickByPlate(page, 'QUIET 1');
    const { total } = await frameNow(page);
    await takePhotos(page);
    await visible(page, `${total}/${total}`).waitFor({ timeout: 30_000 });
    // The top button asks; "Back to the photos" keeps everything.
    await button(page, 'Close').click();
    await visible(page, `${total} photos aren't sent yet.`).waitFor({ timeout: 10_000 });
    await button(page, 'Pick up QUIET 1').waitFor({ timeout: 5000 });
    await button(page, 'Back to the photos').click();
    await visible(page, `${total}/${total}`).waitFor({ timeout: 5000 });
    // Discard asks too.
    await button(page, 'Discard').click();
    await visible(page, `${total} photos aren't sent yet.`).waitFor({ timeout: 10_000 });
    await button(page, 'Back to the photos').click();
    // The browser's own back button can't be held on the web: it leaves, but every photo is kept, and the camera
    // continues with them (the phone apps ask, like Close).
    await page.goBack();
    await page.waitForURL(/\/pickup/, { timeout: 30_000 });
    await page.goto(`${URL0}/pickup`);
    await pickByPlate(page, 'QUIET 1');
    await visible(page, `Continued where you stopped: ${total} photos kept.`).waitFor({ timeout: 30_000 });
    await visible(page, `${total}/${total}`).waitFor({ timeout: 10_000 });
    await button(page, 'Close').click();
    await visible(page, `${total} photos aren't sent yet.`).waitFor({ timeout: 10_000 });
    await button(page, `Throw away ${total} photos`).click();
    await page.waitForURL(/\/pickup/, { timeout: 30_000 });
    // Nothing was sent, and the van is still free.
    assert.equal((await walksOf(CAM_PICK, CAM1.uid)).length, 0);
    assert.equal((await db.doc(`orgs/${CAM_ORG}/vehicles/${CAM_PICK}`).get()).data().assignedTo ?? null, null);
    // Thrown away means gone: the camera starts again at frame 1 (here opened by its link, with the plate).
    await page.goto(`${URL0}/scan/${CAM_PICK}?handover=pickup&plate=QUIET%201`);
    assert.equal((await frameNow(page)).n, 1);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('A2: a reload part-way through keeps the photos already taken and goes on where it stopped', async () => {
  await camWorld();
  // Dirk's own van (drivers walk around only the van they have: cause 3a).
  const CAM_WALK = CAM_DROP;
  const { ctx, page } = await camPage(CAM2);
  try {
    await page.goto(`${URL0}/scan/${CAM_WALK}`);
    await frameNow(page);
    await takePhotos(page, 3);
    assert.equal((await frameNow(page)).n, 4);
    await page.waitForTimeout(1500); // the last photo is kept on the phone right after "Use photo"
    await page.reload();
    const f = await frameNow(page);
    assert.equal(f.n, 4, 'goes on at frame 4');
    await visible(page, 'Continued where you stopped: 3 photos kept.').waitFor({ timeout: 10_000 });
    // And again after closing the browser tab and opening the camera from the van page.
    const p2 = await ctx.newPage();
    await page.close();
    await p2.goto(`${URL0}/scan/${CAM_WALK}`);
    assert.equal((await frameNow(p2)).n, 4);
    // The note goes once the next photo is taken (blind tester: it stayed until the end).
    await takePhotos(p2, 1);
    assert.equal(await p2.locator('text=Continued where you stopped >> visible=true').count(), 0);
    // Thrown away: the next walk-around starts from scratch.
    await button(p2, 'Close').click();
    await button(p2, 'Throw away 4 photos').click();
    await p2.goto(`${URL0}/scan/${CAM_WALK}`);
    assert.equal((await frameNow(p2)).n, 1);
  } finally { await ctx.close(); }
});

test('new frames (23 Dec 2026), A1, A6: both mirrors are asked for; a walk-around started before the update is finished with its own 12 photos', async () => {
  await camWorld();
  const CAM_WALK = CAM_DROP; // Dirk's own van, a large van: 16 photos, 12 before
  const { ctx, page, errors } = await camPage(CAM2);
  try {
    await page.goto(`${URL0}/scan/${CAM_WALK}`);
    assert.equal((await frameNow(page)).total, 16);
    // After the cab: the left mirror's cover, then its glass.
    for (const [n, name, how] of [[4, 'Left mirror, front', 'Fit the mirror to the outline.'], [5, 'Left mirror, glass', 'Stand behind the mirror, the whole glass in frame.']]) {
      await page.getByLabel(`Frame ${n}, ${name}`, { exact: true }).click();
      await visible(page, name).waitFor({ timeout: 10_000 });
      await visible(page, how).waitFor({ timeout: 10_000 });
    }
    await page.getByLabel('Frame 1, Front', { exact: true }).click();
    await takePhotos(page, 2);
    await page.waitForTimeout(1500);
    // The kept photos as the app before the update wrote them: no version, 12 places.
    const was = await page.evaluate(() => {
      const k = Object.keys(localStorage).find((x) => x.startsWith('walkDraft:')), d = JSON.parse(localStorage.getItem(k));
      const ver = d.ver;
      delete d.ver;
      localStorage.setItem(k, JSON.stringify({ ...d, slots: [...d.slots.slice(0, 2), ...Array(10).fill(null)] }));
      return ver;
    });
    assert.equal(was, 6);
    await page.reload();
    const f = await frameNow(page);
    assert.deepEqual([f.n, f.total], [3, 12], 'goes on with the frames it was started with');
    await visible(page, 'Continued where you stopped: 2 photos kept.').waitFor({ timeout: 10_000 });
    assert.equal(await page.getByLabel(/mirror/).count(), 0);
    const before = (await walksOf(CAM_WALK, CAM2.uid)).length;
    await takePhotos(page);
    await page.locator('[role=button] >> text=/^Save 12 photos$/ >> visible=true').first().click();
    const w = await until(async () => { const all = await walksOf(CAM_WALK, CAM2.uid); return all.length > before ? all.map((x) => x.data()).sort((a, b) => b.createdAt - a.createdAt)[0] : null; }, 120_000, 'the walk-around to arrive');
    assert.deepEqual([w.overlay, w.frames, w.photos.length], [4, 12, 12]);
    // The next one has the new frames again.
    await page.goto(`${URL0}/scan/${CAM_WALK}`);
    assert.equal((await frameNow(page)).total, 16);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// ---------- All vehicles in 3D (27 Dec 2026) ----------
/** A company of its own: a Vito, a long Sprinter with damage on it, and a Ford Ranger, which has no model of its own. */
const M = { who: { email: 'mia.model@example.com', password: 'model-pass-1', name: 'Mia Model' }, org: 'modelOrg1', st: 'modelSt1', vito: 'modelVito1', sprinter: 'modelSprinter1', ranger: 'modelRanger1' };
let mMade = null;
const modelWorld = () => (mMade ??= (async () => {
  const { who, org, st } = M, now = Date.now();
  const u = await auth.createUser({ email: who.email, password: who.password, displayName: who.name });
  const van = (plate, cls, make, model) => ({ name: '', plate, cls, make, model, roof: 'unknown', slideL: 'no', slideR: 'yes', rear: 'unknown', stationId: st, createdAt: now, createdBy: u.uid, scanId: null });
  const b = db.batch();
  b.set(db.doc(`orgs/${org}`), { name: 'Model DSP', createdBy: u.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
  b.set(db.doc(`orgs/${org}/members/${u.uid}`), { role: 'owner', stationIds: [], email: who.email, name: who.name, joinedAt: now });
  b.set(db.doc(`orgs/${org}/stations/${st}`), { name: 'Model station', code: 'DMO1', createdAt: now });
  b.set(db.doc(`orgs/${org}/vehicles/${M.vito}`), { ...van('QUIET 4', 'midsize_van', 'Mercedes-Benz', 'Vito'), roof: 'low', rear: 'barn' });
  b.set(db.doc(`orgs/${org}/vehicles/${M.sprinter}`), van('QUIET 5', 'large_van_long', 'Mercedes-Benz', 'Sprinter'));
  b.set(db.doc(`orgs/${org}/vehicles/${M.ranger}`), van('QUIET 6', 'pickup', 'Ford', 'Ranger'));
  // Two damages a manager added by hand on the Sprinter: on its left side and on its front bumper.
  const by = { by: u.uid, byName: who.name, at: now - 1000 };
  b.set(db.doc(`orgs/${org}/checks/modelCheck1`), { vehicleId: M.sprinter, vehicleName: 'QUIET 5', cls: 'large_van_long', walkId: 'modelWalk1', stationId: st, createdAt: now - 5000, createdBy: u.uid, status: 'reviewed', submittedAt: now - 4000, tier: 'quick', model: 'test', photos: 0,
    spots: [], notVisible: [], missedNote: '', review: { decisions: {}, manual: [{ panel: 'Left side panel', type: 'dent', note: '', ...by, known: null }, { panel: 'Front bumper', type: 'scratch', note: '', ...by, known: null }], ...by } });
  b.set(db.doc(`users/${u.uid}`), { orgIds: [org], orgId: org, email: who.email, name: who.name });
  await b.commit();
})());
/** A browser that can draw in 3D without a graphics card (or `flat`: one that can't, like an old phone; `touch`: a phone's), signed in as Mia. */
async function modelBrowser({ flat = false, keep = false, touch = false } = {}) {
  await modelWorld();
  const gl = await chromium.launch({ args: flat ? ['--disable-gpu', '--disable-3d-apis'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  // (Without the offline store unless it's what is tested: it would answer from what it kept.)
  const ctx = await gl.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', serviceWorkers: keep ? 'allow' : 'block', ...(touch ? { hasTouch: true, isMobile: true } : null) });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await signIn(page, M.who);
  await visible(page, 'Model DSP').waitFor({ timeout: 60_000 });
  return { gl, ctx, page, errors, canvas: page.locator('canvas') };
}
/** The pictures of a vehicle's model that can be seen now: "vito" the one the page starts with, "vito-left" and so on. */
const picturesOf = (page) => page.evaluate(() => [...document.querySelectorAll('img')].flatMap((i) => {
  const m = decodeURI(i.currentSrc || i.src).match(/\/vans\/([a-z0-9-]+)\.[^/]*webp$|\/models\/([a-z0-9-]+)-[0-9a-f]{8}-(\w+)\.webp$/);
  if (!m || (m[1] || '').endsWith('-side') || !i.naturalWidth) return [];
  let seen = 1;
  for (let e = i; e; e = e.parentElement) { const c = getComputedStyle(e); seen *= c.display === 'none' || c.visibility === 'hidden' ? 0 : +c.opacity; }
  return seen > 0.9 ? [m[1] || `${m[2]}-${m[3]}`] : [];
}));
/** Waits until exactly this picture shows; if it doesn't, the error says what the page shows instead. */
const pictureOn = (page, want, ms = 20_000) => until(async () => ((await picturesOf(page)).join() === want) || null, ms, `the picture "${want}"`).catch(async (e) => {
  const now = await page.evaluate(() => ({ at: location.pathname, kept: !!navigator.serviceWorker?.controller, text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 500), images: [...document.querySelectorAll('img')].map((i) => `${(i.currentSrc || i.src).split('/').pop()} ${i.naturalWidth}${i.complete ? '' : ' loading'}`) }));
  throw new Error(`${e.message}. The page: ${JSON.stringify(now)}`);
});
/** The model itself is on (its picture has gone from over it). */
const modelOn = (page) => until(async () => ((await page.locator('canvas').count()) === 1 && (await picturesOf(page)).length === 0 && (await page.locator('text=/^Drag to turn/ >> visible=true').count()) > 0) || null, 90_000, 'the 3D model');
/** Nothing of the old drawing: it was made of polygons. */
const oldDrawing = (page) => page.locator('svg polygon').count();
/** The number plates drawn on the picture (on the model itself they're part of the canvas): the Q of "QUIET". */
const platesOn = (page) => page.locator('svg path[d$="ZM21 51L38 79"] >> visible=true').count();

test('All in 3D, A6, A2, A7: the Fleet list shows a small picture of each vehicle\'s model; a long Sprinter opens as a long one, a Ford Ranger as the similar model, which is named', async () => {
  const { gl, page, errors } = await modelBrowser();
  try {
    const small = () => page.evaluate(() => [...document.querySelectorAll('img')].filter((i) => /\/vans\/[a-z0-9-]+-side\./.test(i.src) && i.naturalWidth).map((i) => i.src.match(/\/vans\/([a-z0-9-]+)-side\./)[1]).sort());
    await until(async () => (await small()).length === 3 || null, 30_000, 'the three pictures');
    assert.deepEqual(await small(), ['amarok', 'sprinter-long', 'vito']);
    for (const [plate, file, like] of [['QUIET 5', /\/models\/sprinter-long-[0-9a-f]{8}\.glb$/, null], ['QUIET 6', /\/models\/amarok-[0-9a-f]{8}\.glb$/, 'Similar model: VW Amarok']]) {
      const got = page.waitForResponse((r) => file.test(r.url()), { timeout: 60_000 });
      await visible(page, plate).click();
      assert.equal((await got).headers()['content-type'], 'model/gltf-binary');
      await modelOn(page);
      assert.deepEqual(await page.locator('text=/^Similar model/ >> visible=true').allInnerTexts(), like ? [like] : []);
      await page.goto(URL0);
      await visible(page, 'QUIET 4').waitFor({ timeout: 60_000 });
    }
    assert.deepEqual(errors, []);
  } finally { await gl.close(); }
});

test('All in 3D, A1, A3: a van\'s page shows its model at once, first as a picture, never the old drawing; then the model, with its number plates, turns', async () => {
  const { gl, page, errors, canvas } = await modelBrowser(), van = db.doc(`orgs/${M.org}/vehicles/${M.vito}`);
  try {
    // A slow connection: the model takes six seconds longer.
    await page.route('**/models/*.glb', async (r) => { await new Promise((q) => setTimeout(q, 6000)); await r.continue().catch(() => {}); });
    await visible(page, 'QUIET 4').click();
    await visible(page, 'Loading the 3D model…').waitFor({ timeout: 30_000 });
    await pictureOn(page, 'vito', 4000);
    assert.equal(await platesOn(page), 1, 'its number is on the picture too');
    let old = 0;
    const watch = setInterval(() => { oldDrawing(page).then((n) => { old += n; }, () => {}); }, 150);
    await modelOn(page);
    clearInterval(watch);
    assert.equal(old + (await oldDrawing(page)), 0, 'nothing of the old drawing, not even for a moment');
    const picture = async () => (await canvas.screenshot()).toString('base64');
    const home = await picture();
    await button(page, 'Rear').click();
    await page.waitForTimeout(1500);
    const rear = await picture();
    assert.notEqual(rear, home, 'it turns with the buttons');
    // Its plates: the blue at a plate's left end is the only blue there is, front and rear.
    const points = async () => (await sharp(await canvas.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true })).data;
    const blue = async () => {
      const p = await points();
      let n = 0;
      for (let i = 0; i < p.length; i += 3) if (p[i + 2] > 90 && p[i + 2] > p[i] * 1.8 && p[i + 2] > p[i + 1] * 1.5) n++;
      return n;
    };
    const unlike = async (was) => { const p = await points(); let n = 0; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i] - was[i]) > 40) n++; return n; };
    assert.ok((await blue()) > 12, 'the plate at the rear');
    await button(page, 'Front').click();
    await page.waitForTimeout(1500);
    assert.ok((await blue()) > 12, 'the plate at the front');
    await button(page, 'Left').click();
    await page.waitForTimeout(1500);
    assert.equal(await blue(), 0, 'and nowhere else');
    // Another number (changed by somebody else, with the page open) is on the plates at once; without one there are none.
    await button(page, 'Rear').click();
    await page.waitForTimeout(1500);
    const own = await points();
    assert.ok((await unlike(own)) < 5, 'nothing moves by itself');
    await van.update({ plate: 'M-FR 2026' });
    await until(async () => (await unlike(own)) > 40 || null, 20_000, 'the new number on the model');
    assert.ok((await blue()) > 12);
    await van.update({ plate: '', name: 'Van 4' });
    await until(async () => (await blue()) === 0 || null, 20_000, 'no plates without a number');
    await van.update({ plate: 'QUIET 4', name: '' });
    await until(async () => (await unlike(own)) < 5 || null, 20_000, 'its own number again');
    const box = await canvas.boundingBox();
    await page.mouse.move(box.x + 80, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 260, box.y + 205, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    assert.notEqual(await picture(), rear, 'and with a finger or the mouse');
    assert.deepEqual(errors, []);
  } finally { await van.update({ plate: 'QUIET 4', name: '' }); await gl.close(); }
});

/**
 * Fingers on the screen, each dragged from `[x, y]` by `[dx, dy]`, as a phone's browser gets them: the page scrolls under
 * them unless the app holds it (a mouse, or `touchscreen.tap`, never scrolls).
 */
async function drag(page, ...fingers) {
  const cdp = await page.context().newCDPSession(page), steps = 12;
  const at = (i) => fingers.map(([[x, y], [dx, dy]], id) => ({ id, x: x + (dx * i) / steps, y: y + (dy * i) / steps }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) }); await page.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(700);
}

test('The page stays put while a finger is on the 3D model (29 Dec 2026), A1 to A5: up, down, slanted and sideways only turn the van; outside it the page scrolls; dots, buttons and two fingers work', async () => {
  const { gl, page, errors, canvas } = await modelBrowser({ touch: true });
  try {
    await visible(page, 'QUIET 5').tap();
    await modelOn(page);
    const here = page.url();
    // The page's own scrolling box: the one the model is in.
    const scroller = (to) => canvas.evaluate((el, y) => {
      let e = el.parentElement;
      while (e && !(/auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1)) e = e.parentElement;
      if (y != null) e.scrollTop = y;
      return { top: Math.round(e.scrollTop), room: e.scrollHeight - e.clientHeight, zoom: window.visualViewport.scale };
    }, to);
    assert.ok((await scroller()).room > 300, 'there is something to scroll to');
    // (Cut from the screen: "canvas.screenshot()" would scroll the page to show all of it.)
    const picture = async () => { const p = await canvas.boundingBox(); return (await page.screenshot({ clip: { x: p.x + 10, y: p.y + 80, width: p.width - 20, height: p.height - 120 } })).toString('base64'); };
    /** Where on the screen a place on the model is (0 to 1 across and down). */
    const on = async (u, v) => { const b = await canvas.boundingBox(); return [b.x + b.width * u, b.y + b.height * v]; };
    // A1, A2: scrolled down a little, so the page could go either way.
    for (const [way, u, v, by] of [['up', 0.5, 0.75, [0, -150]], ['down', 0.5, 0.35, [0, 150]], ['slanted', 0.3, 0.75, [70, -140]], ['to the right', 0.2, 0.5, [200, 0]], ['to the left', 0.8, 0.5, [-200, 0]]]) {
      await scroller(60);
      await page.waitForTimeout(300);
      const was = await picture();
      await drag(page, [await on(u, v), by]);
      assert.deepEqual([way, (await scroller()).top, page.url()], [way, 60, here], 'the page stays where it is');
      assert.notEqual(await picture(), was, `${way}: the van turns`);
    }
    // A3: below the model the page scrolls as ever.
    const { y, height } = await canvas.boundingBox();
    await drag(page, [[195, y + height + 120], [0, -150]]);
    assert.ok((await scroller()).top > 120, `below the model it scrolls (${(await scroller()).top} px)`);
    await scroller(0);
    // A4: the buttons, a dot, and two fingers.
    const turned = await picture();
    await button(page, 'Left').tap();
    await page.waitForTimeout(1200);
    assert.notEqual(await picture(), turned, 'the buttons turn it');
    const dot = page.locator('[role=button][aria-label="Damage 1"] >> visible=true').first();
    await dot.tap();
    // (The bubble it opens is no part of the model: it hangs over the page below, which scrolls under a finger on it.)
    const more = await page.locator('text=All details >> visible=true').first().boundingBox();
    await drag(page, [[more.x + 150, more.y], [0, -120]]);
    assert.ok((await scroller()).top > 60, 'a finger on the bubble scrolls the page');
    await scroller(0);
    await page.waitForTimeout(300);
    await dot.tap();
    await page.waitForTimeout(500);
    const small = await picture(), [cx, cy] = await on(0.5, 0.5);
    await drag(page, [[cx - 30, cy], [-70, 0]], [[cx + 30, cy], [70, 0]]);
    assert.notEqual(await picture(), small, 'two fingers zoom');
    assert.deepEqual(await scroller().then(({ top, zoom }) => ({ top, zoom })), { top: 0, zoom: 1 }, 'the van, not the page');
    assert.deepEqual(errors, []);
  } finally { await gl.close(); }
});

/** Presses each view button and tells which picture shows, which damages have a dot there, and whether its number plate shows. */
async function eachSide(page) {
  const out = {};
  for (const k of ['Front', 'Left', 'Rear', 'Right', 'Top']) {
    await button(page, k).click();
    await pictureOn(page, `sprinter-long-${k.toLowerCase()}`);
    await page.waitForTimeout(600);
    const dots = (await page.locator('[role=button][aria-label^="Damage "] >> visible=true').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')))).sort();
    out[k] = [...dots, ...((await platesOn(page)) ? ['plate'] : [])].join();
  }
  return out;
}
/** (From above the left side's dot shows at the edge.) */
const SIDES_WITH_DOTS = { Front: 'Damage 2,plate', Left: 'Damage 1', Rear: 'plate', Right: '', Top: 'Damage 1' };

test('All in 3D, A4: without the model every button still shows that side with its damage dots; once there\'s a connection the model comes by itself', async () => {
  const { gl, page, errors } = await modelBrowser();
  try {
    const no = (r) => r.abort();
    await page.route('**/models/*.glb', no);
    await visible(page, 'QUIET 5').click();
    await visible(page, 'Pictures only: use the buttons to turn the van.').waitFor({ timeout: 60_000 });
    await pictureOn(page, 'sprinter-long');
    assert.equal(await oldDrawing(page), 0);
    assert.deepEqual(await eachSide(page), SIDES_WITH_DOTS);
    // A dot opens its damage, as on the model.
    await button(page, 'Left').click();
    await page.locator('[role=button][aria-label="Damage 1"] >> visible=true').first().click();
    await page.locator('text=/dent/i >> visible=true').first().waitFor({ timeout: 10_000 });
    await page.locator('[role=button][aria-label="Damage 1"] >> visible=true').first().click();
    // The connection is back.
    await page.unroute('**/models/*.glb', no);
    await modelOn(page);
    assert.deepEqual(errors, []);
  } finally { await gl.close(); }
});

test('All in 3D, A4: on a device that can\'t draw in 3D the pictures of each side show with their dots', async () => {
  const { gl, page, errors } = await modelBrowser({ flat: true });
  try {
    await visible(page, 'QUIET 5').click();
    await visible(page, 'Pictures only: use the buttons to turn the van.').waitFor({ timeout: 60_000 });
    assert.deepEqual(await eachSide(page), SIDES_WITH_DOTS);
    assert.deepEqual(errors, []);
  } finally { await gl.close(); }
});

test('All in 3D, A1, A4: without a connection a van opened for the first time shows its model and each side, once the Fleet list was open; back online the models come by themselves', async () => {
  const { gl, ctx, page, errors } = await modelBrowser({ keep: true });
  try {
    // The Fleet list keeps the pictures of its vans ahead (the second time the app's own store answers for them).
    await page.waitForTimeout(3000);
    await page.reload();
    await visible(page, 'QUIET 5').waitFor({ timeout: 60_000 });
    await until(() => page.evaluate(async () => (await (await caches.open('fratius-app-v1')).keys()).filter((r) => /sprinter-long[.-]/.test(r.url) && /webp$/.test(r.url)).length >= 7), 30_000, 'the pictures to be kept');
    await ctx.setOffline(true);
    cut = true;
    await visible(page, 'QUIET 5').click();
    await pictureOn(page, 'sprinter-long');
    assert.equal(await oldDrawing(page), 0);
    assert.deepEqual(await eachSide(page), SIDES_WITH_DOTS);
    // The connection is back: this van's model comes by itself, and the next van has its own at once (blind test, 28 Dec
    // 2026: what draws the models had failed to load once, and was never asked for again).
    cut = false;
    await ctx.setOffline(false);
    await modelOn(page);
    await page.goBack();
    await visible(page, 'QUIET 6').click();
    await modelOn(page);
    assert.deepEqual(errors, []);
  } finally { cut = false; await gl.close(); }
});

test('Outlines from the 3D models (28 Dec 2026), A1, A4, A5, A6, A8: the camera shows the van\'s own outline and how far to stand, also without a connection; the same van of another brand has no lights and grille; a low one keeps its outline', async () => {
  await modelWorld();
  const van = (plate, make, more = {}) => ({ name: '', plate, cls: 'large_van', make, model: make === 'Fiat' ? 'Ducato' : 'Boxer', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', stationId: M.st, createdAt: Date.now(), createdBy: M.who.uid || 'qa', scanId: null, ...more });
  const vans = { outlineDucato: van('QUIET 71', 'Fiat'), outlineBoxer: van('QUIET 72', 'Peugeot'), outlineLow: van('QUIET 73', 'Fiat', { roof: 'low' }) };
  for (const [id, v] of Object.entries(vans)) await db.doc(`orgs/${M.org}/vehicles/${id}`).set(v);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', permissions: ['camera'] });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  /** The lines over the camera's picture, each once (they're drawn twice, dark and yellow), and what it says about the distance. */
  const outline = async () => {
    await frameNow(page);
    const lines = await until(() => page.evaluate(() => {
      const svg = [...document.querySelectorAll('svg')].find((x) => x.getAttribute('viewBox') === '0 0 300 400' && x.getBoundingClientRect().width > 200);
      const d = svg ? [...new Set([...svg.querySelectorAll('path')].map((x) => x.getAttribute('d')))] : [];
      return d.length ? d : null;
    }), 30_000, 'the outline');
    return { lines, says: (await page.locator('text=/About [\\d.]+ m away/ >> visible=true').first().innerText()).match(/About ([\d.]+) m/)[1] };
  };
  try {
    await signIn(page, M.who);
    await visible(page, 'Model DSP').waitFor({ timeout: 60_000 });
    await visible(page, 'QUIET 71').waitFor({ timeout: 60_000 });
    // No connection from here on, before the camera was ever opened.
    await ctx.setOffline(true);
    await visible(page, 'QUIET 71').click();
    await button(page, 'Start scanning').click();
    await button(page, 'Photos').click();
    const own = await outline();
    // The van, its windscreen, both headlights and the grille; from as near as this van needs (2.5 m before).
    assert.deepEqual([own.lines.length, own.says], [5, '1.6']);
    assert.equal((await frameNow(page)).total, 16);
    await ctx.setOffline(false);
    await page.goto(`${URL0}/scan/outlineBoxer`);
    const twin = await outline();
    assert.deepEqual([twin.lines, twin.says], [own.lines.filter((d) => twin.lines.includes(d)), own.says]);
    assert.equal(twin.lines.length, 2, 'the van and its windscreen');
    await page.goto(`${URL0}/scan/outlineLow`);
    const low = await outline();
    assert.equal(low.says, '2.5');
    assert.ok(!low.lines.some((d) => own.lines.includes(d)), 'its outline is the one it had');
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
    for (const id of Object.keys(vans)) await db.doc(`orgs/${M.org}/vehicles/${id}`).delete();
  }
});

/**
 * Guard test for cause 1: a walk-around, a pick-up and a drop-off, each on a camera page opened by its link (nothing
 * to go back to) and its button pressed twice: one walk-around, the handover done once, and the page moves on.
 */
test('A3, A4 (guard): walk-around, pick-up and drop-off from a link, pressed twice: saved once and the screen moves on', async () => {
  await camWorld();
  // Cara picks up QUIET 1 (by its link, with the plate as the plate page sends it), then walks around it, her van now.
  for (const [who, van, kind, label, url] of [
    [CAM1, CAM_PICK, 'pickup', /^Pick up QUIET 1$/, `/scan/${CAM_PICK}?handover=pickup&plate=QUIET%201`],
    [CAM1, CAM_PICK, 'walkaround', /^Save \d+ photos$/, `/scan/${CAM_PICK}`],
    [CAM2, CAM_DROP, 'dropoff', /^Drop off QUIET 3$/, `/scan/${CAM_DROP}?handover=dropoff`],
  ]) {
    const { ctx, page, errors } = await camPage(who);
    try {
      const before = (await walksOf(van, who.uid)).length;
      await page.goto(URL0 + url);
      await frameNow(page);
      await takePhotos(page);
      const send = page.locator(`[role=button] >> text=${label} >> visible=true`).first();
      await send.waitFor({ timeout: 30_000 });
      await send.dblclick();
      // The page moves on: the walk-around's page, the Vans tab after a pick-up by the plate, or the van's.
      await page.waitForURL(kind === 'walkaround' ? /\/walk\// : kind === 'pickup' ? (u) => u.pathname === '/' : new RegExp(`/vehicle/${van}`), { timeout: 120_000 });
      await until(async () => (await walksOf(van, who.uid)).length > before || null, 120_000, `the ${kind} to arrive`);
      await page.waitForTimeout(5000); // a second copy would have arrived by now
      const walks = await walksOf(van, who.uid);
      assert.equal(walks.length, before + 1, `${kind}: one walk-around`);
      const v = (await db.doc(`orgs/${CAM_ORG}/vehicles/${van}`).get()).data();
      if (kind === 'pickup') {
        await until(async () => (await db.doc(`orgs/${CAM_ORG}/vehicles/${van}`).get()).data().assignedTo?.driverId === who.uid || null, 60_000, 'the pick-up');
        const open = await db.collection(`orgs/${CAM_ORG}/assignments`).where('driverId', '==', who.uid).where('end', '==', null).get();
        assert.equal(open.size, 1, 'one pick-up');
      }
      if (kind === 'dropoff') {
        await until(async () => (await db.doc(`orgs/${CAM_ORG}/vehicles/${van}`).get()).data().assignedTo == null || null, 60_000, 'the drop-off');
        assert.equal((await db.doc(`orgs/${CAM_ORG}/assignments/camA1`).get()).data().endReason, 'dropped off');
        // Said with the van's plate (the van has no name of its own: it read "You dropped off ." in the blind test, cause 5.5).
        await visible(page, 'You dropped off QUIET 3.').waitFor({ timeout: 60_000 });
      }
      if (kind === 'walkaround') assert.equal(v.assignedTo?.driverId, who.uid, 'a walk-around doesn\'t change who has the van');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  }
});

// Blind tester, round 1 on this pull request (F01): a drop-off camera for a van the driver doesn't have opened, took
// 12 photos, and only then refused, leaving a stopped upload. It says so before any photo now.
test('F01: a drop-off of a van the driver doesn\'t have, or a pick-up while holding a van, says so before any photo', async () => {
  await camWorld();
  // After the guard test: Dirk dropped off QUIET 3 and has no van; Cara has QUIET 1.
  const d = await camPage(CAM2);
  try {
    await d.page.goto(`${URL0}/scan/${CAM_DROP}?handover=dropoff`);
    await visible(d.page, 'You don\'t have this van.').waitFor({ timeout: 60_000 });
    assert.equal(await d.page.getByRole('button', { name: 'Take photo 1', exact: true }).count(), 0, 'no camera');
  } finally { await d.ctx.close(); }
  const c = await camPage(CAM1);
  try {
    await c.page.goto(`${URL0}/scan/${CAM_PICK}?handover=pickup`);
    await visible(c.page, 'You have QUIET 1.').waitFor({ timeout: 60_000 });
    assert.equal(await c.page.getByRole('button', { name: 'Take photo 1', exact: true }).count(), 0, 'no camera');
    await c.page.goto(`${URL0}/scan/${CAM_WALK}?handover=pickup`);
    await visible(c.page, 'You have QUIET 1. Drop it off first').waitFor({ timeout: 60_000 });
    assert.equal(await c.page.getByRole('button', { name: 'Take photo 1', exact: true }).count(), 0, 'no camera');
    // A plain walk-around: of another van of the station it says so (cause 3a); of her own van the camera opens.
    await c.page.goto(`${URL0}/scan/${CAM_WALK}`);
    await visible(c.page, 'You don\'t have this van.').waitFor({ timeout: 60_000 });
    assert.equal(await c.page.getByRole('button', { name: 'Take photo 1', exact: true }).count(), 0, 'no camera');
    await c.page.goto(`${URL0}/scan/${CAM_PICK}`);
    assert.equal((await frameNow(c.page)).n, 1);
  } finally { await c.ctx.close(); }
});

test('A5: offline, a drop-off waits on the phone and goes through once when the connection is back', async () => {
  await camWorld();
  // Cara has QUIET 1 since the pick-up test above.
  await until(async () => (await db.doc(`orgs/${CAM_ORG}/vehicles/${CAM_PICK}`).get()).data().assignedTo?.driverId === CAM1.uid || null, 30_000, 'Cara to have QUIET 1');
  const { ctx, page } = await camPage(CAM1);
  try {
    const before = (await walksOf(CAM_PICK, CAM1.uid)).length;
    await page.goto(`${URL0}/scan/${CAM_PICK}?handover=dropoff`);
    await frameNow(page);
    await takePhotos(page);
    await ctx.setOffline(true);
    await button(page, 'Drop off QUIET 1').click();
    await visible(page, 'The photos are saved on this phone.').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    assert.equal((await walksOf(CAM_PICK, CAM1.uid)).length, before, 'nothing reached the server offline');
    // The page reloaded while it waits: every photo is still shown, none is asked for again (blind test, 23 Dec 2026).
    await page.reload();
    await visible(page, 'The photos are saved on this phone.').waitFor({ timeout: 60_000 });
    await until(async () => (await page.locator('text="No photo" >> visible=true').count()) === 0 || null, 15_000, 'every photo to show again');
    const [, taken, of] = /(\d+)\/(\d+)/.exec(await page.locator('text=/^\\d+\\/\\d+$/ >> visible=true').first().textContent());
    assert.ok(taken === of && Number(of) >= 14, `${taken} of ${of} photos shown`);
    assert.equal(await page.locator('text="0:00" >> visible=true').count(), 0, 'and how long it took');
    await ctx.setOffline(false);
    await until(async () => (await db.doc(`orgs/${CAM_ORG}/vehicles/${CAM_PICK}`).get()).data().assignedTo == null || null, 180_000, 'the drop-off after the connection is back');
    await page.waitForTimeout(5000);
    assert.equal((await walksOf(CAM_PICK, CAM1.uid)).length, before + 1, 'one walk-around');
  } finally { await ctx.close(); }
});

// ---------- Blind test, 26 Nov 2026, cause 3a: drivers see only their own van and pick one up by its plate ----------
// After the tests above: QUIET 1, 2 and 3 are free; neither Cara nor Dirk has a van.
const camGive = async (vanId, plate, assignmentId, driverId, name) => {
  const now = Date.now();
  await db.doc(`orgs/${CAM_ORG}/assignments/${assignmentId}`).set({ vehicleId: vanId, vehicleName: plate, plate, driverId, driverName: name, stationId: CAM_ST, start: now, end: null,
    startedBy: OWNER.uid, startedByName: OWNER.name, endedBy: null, endedByName: null, endReason: null, createdAt: now });
  await db.doc(`orgs/${CAM_ORG}/vehicles/${vanId}`).update({ assignedTo: { assignmentId, driverId, since: now, kmStart: null, kmEnd: null } });
};

test('A1 (cause 3a 1a, 1b, 1d): a driver sees only the van they have and picks one up by its plate; one its last driver didn\'t drop off the same way, with one line and no "Take it over?", photos only', async () => {
  await camWorld();
  await until(async () => (await db.doc(`orgs/${CAM_ORG}/vehicles/${CAM_PICK}`).get()).data().assignedTo == null || null, 60_000, 'QUIET 1 to be free');
  await camGive(CAM_WALK, 'QUIET 2', 'camA2', CAM2.uid, CAM2.name);
  const { ctx, page, errors } = await camPage(CAM1);
  try {
    // The Vans tab: none of the station's vans, and the way to pick one up.
    await page.goto(`${URL0}/`);
    await button(page, 'Pick up a van').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(2000);
    // No van to open (their own drop-off's AI result may name the van they had: it's their record, and it's named by
    // its plate since cause 5).
    for (const p of ['QUIET 1', 'QUIET 2', 'QUIET 3']) assert.equal(await page.locator(`[role=button][aria-label^="${p},"] >> visible=true`).count(), 0, `${p} isn't listed`);
    // A plate that isn't the company's: said so.
    await button(page, 'Pick up a van').click();
    await page.getByPlaceholder('B-XY 123').first().fill('QUIET 9');
    await button(page, 'Find the van').click();
    await visible(page, 'No van with the plate QUIET 9. Check the plate, or ask your fleet manager.').waitFor({ timeout: 60_000 });
    // Dirk's van, which he didn't drop off: one line, the normal button, no question, no video.
    await page.getByPlaceholder('B-XY 123').first().fill('quiet 2');
    await button(page, 'Find the van').click();
    await visible(page, 'The last driver didn\'t drop it off. Your fleet manager will be told.').waitFor({ timeout: 60_000 });
    assert.equal(await page.locator('text=/Take it over/ >> visible=true').count(), 0, 'no "Take it over?"');
    assert.equal(await button(page, 'More options').count(), 0, 'photos only: no video offered');
    await button(page, 'Take the photos to pick it up').click();
    await frameNow(page);
    await takePhotos(page);
    await button(page, 'Pick up QUIET 2').click();
    // To the Vans tab, which shows her van once the server has it.
    await page.waitForURL((u) => u.pathname === '/', { timeout: 120_000 });
    await until(async () => (await db.doc(`orgs/${CAM_ORG}/vehicles/${CAM_WALK}`).get()).data().assignedTo?.driverId === CAM1.uid || null, 180_000, 'the take-over');
    const prev = (await db.doc(`orgs/${CAM_ORG}/assignments/camA2`).get()).data();
    assert.deepEqual([prev.endReason, prev.endedBy], ['taken over', CAM1.uid]);
    await visible(page, 'QUIET 2').waitFor({ timeout: 60_000 });
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('cause 3a (1d): a van that got another driver after the photos were taken stops with "Take it over?"; taken over from the upload, it goes through', async () => {
  await camWorld();
  const { ctx, page, errors } = await camPage(CAM2);
  try {
    await page.goto(`${URL0}/pickup`);
    await page.getByPlaceholder('B-XY 123').first().fill('QUIET 3');
    await button(page, 'Find the van').click();
    await button(page, 'Take the photos to pick it up').click();
    await frameNow(page);
    await takePhotos(page);
    // Meanwhile the fleet manager gives QUIET 3 to someone else.
    await camGive(CAM_DROP, 'QUIET 3', 'camA3', 'camSomeoneElse', 'Sam Someone');
    await button(page, 'Pick up QUIET 3').click();
    // The camera says so, with "Take it over" in place of "Try again"; nothing happens to the other handover meanwhile.
    await visible(page, 'Another driver has this van now. Take it over?').waitFor({ timeout: 180_000 });
    await button(page, 'Take it over').waitFor({ timeout: 10_000 });
    assert.equal(await button(page, 'Try again').count(), 0);
    assert.equal((await db.doc(`orgs/${CAM_ORG}/vehicles/${CAM_DROP}`).get()).data().assignedTo.driverId, 'camSomeoneElse');
    // Closed and opened later from the stopped upload (the strip, then Uploads): taken over there.
    await button(page, 'Close').click();
    await page.locator('text=/upload stopped/ >> visible=true').first().click({ timeout: 60_000 });
    await visible(page, 'Another driver has this van now. Take it over?').waitFor({ timeout: 30_000 });
    await button(page, 'Take it over').click();
    await until(async () => (await db.doc(`orgs/${CAM_ORG}/vehicles/${CAM_DROP}`).get()).data().assignedTo?.driverId === CAM2.uid || null, 180_000, 'the take-over');
    assert.equal((await db.doc(`orgs/${CAM_ORG}/assignments/camA3`).get()).data().endReason, 'taken over');
    const open = await db.collection(`orgs/${CAM_ORG}/assignments`).where('driverId', '==', CAM2.uid).where('end', '==', null).get();
    assert.equal(open.size, 1, 'one pick-up');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

/** The number in a driver's row of the Data table, under a column. */
const dataCell = (page, driver, column) => page.evaluate(([driver, column]) => {
  const head = [...document.querySelectorAll(`[aria-label="Sort by ${column}"]`)].find((e) => e.getClientRects().length);
  if (!head) return null;
  const i = [...head.parentElement.children].indexOf(head), body = head.parentElement.parentElement;
  let table = body;
  while (table && !table.firstElementChild?.querySelector('[aria-label="Sort by Driver"]')) table = table.parentElement;
  const k = table ? [...table.firstElementChild.children].findIndex((e) => e.innerText.trim() === driver) : -1;
  return k < 0 ? null : body.children[k].children[i].innerText.trim();
}, [driver, column]);

test('A4: a van taken over is a missed drop-off: Review lists it under "Follow up" until "Done", and Data counts it against the previous driver', async () => {
  await camWorld();
  const now = Date.now(), ago = now - 6 * 3600_000;
  const MGR4 = { email: 'mona.missed@example.com', password: 'missed-pass-1', name: 'Mona Manager' };
  const { uid } = await auth.createUser({ email: MGR4.email, password: MGR4.password, displayName: MGR4.name });
  const b = db.batch();
  b.set(db.doc(`orgs/${CAM_ORG}/members/${uid}`), { role: 'manager', stationIds: [CAM_ST], email: MGR4.email, name: MGR4.name, joinedAt: ago });
  b.set(db.doc(`users/${uid}`), { orgIds: [CAM_ORG], orgId: CAM_ORG, email: MGR4.email, name: MGR4.name });
  b.set(db.doc(`orgs/${CAM_ORG}/members/camNils`), { role: 'driver', stationIds: [CAM_ST], email: 'nils@example.com', name: 'Nils Nodrop', joinedAt: ago });
  // The van itself, so the history row could offer a drop-off video for it.
  b.set(db.doc(`orgs/${CAM_ORG}/vehicles/camVanGone`), { name: '', plate: 'QUIET 4', cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', stationId: CAM_ST, createdAt: ago, createdBy: OWNER.uid, scanId: null, retired: true });
  // As the server records a take-over: the end carries the next driver's pick-up photos.
  b.set(db.doc(`orgs/${CAM_ORG}/assignments/camA4`), {
    vehicleId: 'camVanGone', vehicleName: 'QUIET 4', plate: 'QUIET 4', driverId: 'camNils', driverName: 'Nils Nodrop', stationId: CAM_ST, start: ago, end: now - 60_000,
    startedBy: OWNER.uid, startedByName: OWNER.name, endedBy: 'camNext', endedByName: null, endReason: 'taken over', createdAt: ago,
    startWalkId: 'camW0', endWalkId: 'camW4', startVideoId: null, endVideoId: null, pickupRequested: false,
  });
  await b.commit();
  const { ctx, page, errors } = await camPage(MGR4);
  try {
    await page.goto(`${URL0}/review`);
    const row = page.locator('[data-testid="review-row"] >> visible=true').filter({ hasText: 'Nils Nodrop' });
    await row.filter({ hasText: 'No drop-off video or photos.' }).waitFor({ timeout: 60_000 });
    await page.goto(`${URL0}/data`);
    await until(async () => (await dataCell(page, 'Nils Nodrop', 'Handovers without video')) === '1' || null, 60_000, 'Data to count it against Nils');
    // The history says so too, and offers no drop-off video to add: the end has the next driver's photos.
    await page.goto(`${URL0}/person/camNils?tab=vans`);
    await visible(page, 'No drop-off video or photos: Nils Nodrop didn\'t drop it off').first().waitFor({ timeout: 60_000 });
    assert.equal(await visible(page, 'Add the drop-off video').count(), 0);
    // "Done" takes it off Review.
    await page.goto(`${URL0}/review`);
    await row.locator('[role=button] >> text="Done"').click({ timeout: 60_000 });
    await until(async () => (await row.count()) === 0 || null, 60_000, 'the row to go');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

/* ---------- Design, 26 Dec 2026: thin grey frames round what only informs ---------- */
// Criteria A4 and A5 (pull request "Thin grey frames"). The company is the one of the empty rows above.

/** The frame of the box a text sits in, as drawn: width, line, colour and corner. */
const frameOf = (locator) => locator.first().evaluate((el) => {
  let b = el;
  while (!parseFloat(getComputedStyle(b).borderTopWidth)) b = b.parentElement;
  const s = getComputedStyle(b);
  return `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor} ${s.borderTopLeftRadius}`;
});
const THIN = { light: '1px solid rgb(205, 209, 215) 8px', dark: '1px solid rgb(56, 61, 69) 8px' };

test('A4: cards and list rows have a thin light grey frame with rounder corners, in dark mode too', async () => {
  for (const scheme of ['light', 'dark']) {
    const { ctx, page, errors } = await erPage(ER_MGR, () => `/person/${ER_OLD.uid}`, scheme);
    try {
      const of = (text) => frameOf(page.locator(`text=${text} >> visible=true`));
      await visible(page, 'Uta Rows').waitFor({ timeout: 60_000 });
      for (const box of ['"Licence checks"', '"Emergency contact"', '"Incidents"', '"Employment"']) assert.equal(await of(box), THIN[scheme], `${scheme}: ${box}`);
      await page.goto(`${URL0}/`);
      await visible(page, 'No walk-around yet').waitFor({ timeout: 60_000 });
      assert.equal(await of('"No walk-around yet"'), THIN[scheme], `${scheme}: the van's row on Fleet`);
      await page.goto(`${URL0}/people`);
      await visible(page, 'Driver sign-up link').waitFor({ timeout: 60_000 });
      assert.equal(await of('"Driver sign-up link"'), THIN[scheme], `${scheme}: the driver link's card`);
      // The fleet manager's row is a filled one: its own frame, not one of a box round it (blind test, 26 Dec 2026).
      const boss = page.locator(`[aria-label="${ER_MGR.name}, Fleet manager, open"] >> visible=true`).first();
      await boss.waitFor({ timeout: 60_000 });
      assert.equal(await boss.evaluate((b) => { const s = getComputedStyle(b); return `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor} ${s.borderTopLeftRadius}`; }),
        THIN[scheme], `${scheme}: the fleet manager's row on People`);
      await page.goto(`${URL0}/data`);
      await visible(page, 'new damage').waitFor({ timeout: 60_000 });
      assert.equal(await of('"new damage"'), THIN[scheme], `${scheme}: the numbers on Data`);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  }
});

test('A5: buttons, tabs, filters, text boxes, yellow panels and red warnings keep their frames', async () => {
  const { ctx, page, errors } = await erPage(ER_MGR, () => `/person/${ER_OLD.uid}`);
  try {
    const of = (text) => frameOf(page.locator(`text=${text} >> visible=true`));
    const black = '2px solid rgb(0, 0, 0) 4px';
    await visible(page, 'Uta Rows').waitFor({ timeout: 60_000 });
    assert.equal(await of('"Add an incident"'), black, 'a button');
    assert.equal(await of('"Record"'), black, 'the page\'s tabs');
    assert.equal(await of('"Fill in from a document"'), black, 'the yellow panel');
    assert.equal(await of('"Coming up"'), '2px solid rgb(196, 42, 31) 4px', 'a red warning');
    await page.goto(`${URL0}/`);
    await visible(page, 'No walk-around yet').waitFor({ timeout: 60_000 });
    assert.equal(await frameOf(page.locator('input >> visible=true')), black, 'a text box');
    await page.goto(`${URL0}/data`);
    await visible(page, 'new damage').waitFor({ timeout: 60_000 });
    assert.equal(await of('"30 days"'), black, 'a filter');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// ---------- Blind test, 26 Nov 2026, cause 2: what each role sees (the server refuses the rest: tests/history.test.mjs) ----------
// A company of its own: a fleet manager, Ada (has van RW 1) and Ben (no van) at one station; Ada's walk-around, her
// damage check still waiting for close-ups, and a check whose review is finished.
const RW_ORG = 'rwOrg1', RW_ST = 'rwSt1', RW_V1 = 'rwVan1', RW_V2 = 'rwVan2', RW_W1 = 'rwWalk1', RW_K1 = 'rwCheck1', RW_K2 = 'rwCheck2';
const RW_MGR = { email: 'rita.rules@example.com', password: 'rules-pass-1', name: 'Rita Manager' };
const RW_ADA = { email: 'ada.rules@example.com', password: 'rules-pass-2', name: 'Ada Driver' };
const RW_BEN = { email: 'ben.rules@example.com', password: 'rules-pass-3', name: 'Ben Driver' };
let rwReady = null;
function rwWorld() {
  rwReady ??= (async () => {
    const now = Date.now();
    for (const p of [RW_MGR, RW_ADA, RW_BEN]) p.uid = (await auth.createUser({ email: p.email, password: p.password, displayName: p.name })).uid;
    const b = db.batch();
    b.set(db.doc(`orgs/${RW_ORG}`), { name: 'Rules DSP', createdBy: OWNER.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
    b.set(db.doc(`orgs/${RW_ORG}/members/${OWNER.uid}`), { role: 'owner', stationIds: [], email: OWNER.email, name: OWNER.name, joinedAt: now });
    b.set(db.doc(`orgs/${RW_ORG}/stations/${RW_ST}`), { name: 'Rules station', code: 'DRW1', createdAt: now });
    for (const [p, role] of [[RW_MGR, 'manager'], [RW_ADA, 'driver'], [RW_BEN, 'driver']]) {
      b.set(db.doc(`orgs/${RW_ORG}/members/${p.uid}`), { role, stationIds: [RW_ST], email: p.email, name: p.name, joinedAt: now });
      b.set(db.doc(`users/${p.uid}`), { orgIds: [RW_ORG], orgId: RW_ORG, email: p.email, name: p.name });
    }
    b.set(db.doc(`orgs/${RW_ORG}/names/${RW_MGR.uid}`), { name: RW_MGR.name, at: now });
    const van = (plate) => ({ name: '', plate, cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', fuel: 'diesel', stationId: RW_ST, createdAt: now, createdBy: OWNER.uid, scanId: null });
    b.set(db.doc(`orgs/${RW_ORG}/vehicles/${RW_V1}`), { ...van('RW 1'), assignedTo: { assignmentId: 'rwA1', driverId: RW_ADA.uid, since: now - 3600_000, kmStart: null, kmEnd: null } });
    b.set(db.doc(`orgs/${RW_ORG}/vehicles/${RW_V2}`), van('RW 2'));
    b.set(db.doc(`orgs/${RW_ORG}/assignments/rwA1`), {
      vehicleId: RW_V1, vehicleName: 'RW 1', plate: 'RW 1', driverId: RW_ADA.uid, driverName: RW_ADA.name, stationId: RW_ST, start: now - 3600_000, end: null,
      startedBy: RW_MGR.uid, startedByName: RW_MGR.name, endedBy: null, endedByName: null, endReason: null, createdAt: now - 3600_000,
    });
    b.set(db.doc(`orgs/${RW_ORG}/walkarounds/${RW_W1}`), { vehicleId: RW_V1, vehicleName: 'RW 1', cls: 'large_van', stationId: RW_ST, source: 'camera', createdAt: now - 600_000,
      createdBy: RW_ADA.uid, totalMs: null, frames: 1, taken: 1, skipped: 0, retakes: 0, photos: [{ n: 1, label: 'Front', w: 900, h: 1200, takenAt: now - 600_000 }] });
    const spot = { photo: 0, photoLabel: 'Front', box: [0.3, 0.35, 0.5, 0.5], panel: 'front bumper', type: 'scratch', sizeCm: 6, conf: 0.8, mightBe: null,
      closeup: '', refPath: null, closeups: [], verdict: null, feedback: null, markPath: null };
    const check = { vehicleId: RW_V1, vehicleName: 'RW 1', cls: 'large_van', walkId: RW_W1, createdBy: RW_ADA.uid, walkBy: RW_ADA.uid, stationId: RW_ST,
      tier: 'quick', model: 'test', photos: 1, spots: [spot], notVisible: [], missedNote: '' };
    b.set(db.doc(`orgs/${RW_ORG}/checks/${RW_K1}`), { ...check, createdAt: now - 500_000, status: 'checking', submittedAt: null, review: null });
    b.set(db.doc(`orgs/${RW_ORG}/checks/${RW_K2}`), { ...check, createdAt: now - 400_000, status: 'reviewed', submittedAt: now - 300_000, reviewedAt: now - 200_000,
      review: { decisions: { 0: { damage: true, note: '', by: RW_MGR.uid, byName: RW_MGR.name, at: now - 200_000, known: null } }, manual: [], by: RW_MGR.uid, byName: RW_MGR.name, at: now - 200_000 } });
    await b.commit();
  })();
  return rwReady;
}
async function rwPage(who) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await signIn(page, who);
  await visible(page, 'Rules DSP').waitFor({ timeout: 60_000 }).catch(() => {});
  return { ctx, page, errors };
}

// Since cause 3a (drivers see only their own van, its walk-arounds and checks) Ben no longer sees Ada's at all: the
// links show nothing of them, and still start nothing (qa/FEATURES.md 5.27 is superseded by 5.31).
test('cause 2 (A1), 3a (1a): another driver gets nothing of a damage check of someone else\'s photos, also by link', async () => {
  await rwWorld();
  const ben = await rwPage(RW_BEN);
  try {
    // Ada's walk-around: not available to Ben, so no "Check for damage" either.
    await ben.page.goto(`${URL0}/walk/${RW_W1}`);
    // The one page for what can't be shown (blind test, cause 5; tests/links.e2e.mjs).
    await visible(ben.page, 'Drivers see only their own van and their own records.').waitFor({ timeout: 60_000 });
    for (const label of ['Check for damage', 'Check for damage again']) assert.equal(await button(ben.page, label).count(), 0, `no ${label}`);
    // The check's own link starts nothing.
    await ben.page.goto(`${URL0}/check/new?walk=${RW_W1}`);
    await visible(ben.page, 'Only the driver who took these photos, or a fleet manager, can do this.').waitFor({ timeout: 60_000 });
    // Ada's check: not available, without close-ups or sending.
    await ben.page.goto(`${URL0}/check/${RW_K1}`);
    await visible(ben.page, 'Drivers see only their own van and their own records.').waitFor({ timeout: 60_000 });
    assert.equal(await button(ben.page, 'Take close-ups of 1 spot').count(), 0, 'no close-ups');
    assert.equal(await button(ben.page, 'Send to the fleet manager').count(), 0, 'no sending');
    assert.equal((await db.doc(`orgs/${RW_ORG}/checks/${RW_K1}`).get()).data().status, 'checking');
    assert.deepEqual(ben.errors, []);
  } finally { await ben.ctx.close(); }
  // Ada has both.
  const ada = await rwPage(RW_ADA);
  try {
    await ada.page.goto(`${URL0}/check/${RW_K1}`);
    await button(ada.page, 'Take close-ups of 1 spot').waitFor({ timeout: 60_000 });
    await button(ada.page, 'Send to the fleet manager').waitFor({ timeout: 10_000 });
    await ada.page.goto(`${URL0}/walk/${RW_W1}`);
    await button(ada.page, 'Check for damage again').waitFor({ timeout: 60_000 });
  } finally { await ada.ctx.close(); }
});

test('cause 2 (A3): after "Finish review" nothing can change until "Change the review", which is recorded with who and when', async () => {
  await rwWorld();
  const { ctx, page, errors } = await rwPage(RW_MGR);
  try {
    await page.goto(`${URL0}/check/${RW_K2}`);
    await button(page, 'Change the review').waitFor({ timeout: 60_000 });
    for (const label of ['Damage', 'Not damage', 'Add damage the AI missed', 'Finish review']) assert.equal(await button(page, label).count(), 0, `no ${label}`);
    await button(page, 'Change the review').click();
    await visible(page, 'Review reopened by Rita Manager').waitFor({ timeout: 30_000 });
    await button(page, 'Not damage').waitFor({ timeout: 10_000 });
    // The screen shows the change at once; the server has it a moment later.
    const k = await until(async () => { const d = (await db.doc(`orgs/${RW_ORG}/checks/${RW_K2}`).get()).data(); return d.status === 'submitted' ? d : null; }, 30_000, 'the reopening on the server');
    assert.equal(k.reopens.length, 1);
    assert.equal(k.reopens[0].by, RW_MGR.uid);
    assert.ok(Math.abs(k.reopens[0].at - Date.now()) < 120_000);
    // Finished again: locked again, the reopening still shown. Tapped twice: done once, and nothing says "refused" (blind test, 23 Dec 2026, F02).
    await button(page, 'Finish review').dblclick();
    await button(page, 'Change the review').waitFor({ timeout: 30_000 });
    await page.waitForTimeout(3000);
    assert.equal(await page.locator('text=/refused/i >> visible=true').count(), 0, 'no false refusal after a double tap');
    assert.equal(await button(page, 'Not damage').count(), 0);
    await visible(page, 'Review reopened by Rita Manager').waitFor({ timeout: 10_000 });
    await until(async () => (await db.doc(`orgs/${RW_ORG}/checks/${RW_K2}`).get()).data().status === 'reviewed' || null, 30_000, 'the review finished again on the server');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('cause 2 (A4): drivers without a van see no Refuel or Wash, and Add vehicle by its link is not available to drivers', async () => {
  await rwWorld();
  const ben = await rwPage(RW_BEN);
  try {
    // Another van of the station by its link: not his (blind test, cause 3a), and no buttons.
    await ben.page.goto(`${URL0}/vehicle/${RW_V2}`);
    await visible(ben.page, 'Drivers see only their own van and their own records.').waitFor({ timeout: 60_000 });
    await ben.page.waitForTimeout(1500);
    assert.equal(await visible(ben.page, 'RW 2').count(), 0, 'nothing of the van');
    assert.equal(await button(ben.page, 'Refuel').count(), 0, 'no Refuel');
    assert.equal(await button(ben.page, 'Wash').count(), 0, 'no Wash');
    // The refuel page by its link says why.
    await ben.page.goto(`${URL0}/buy/new?van=${RW_V2}&kind=fuel`);
    await visible(ben.page, 'You don\'t have a van.').waitFor({ timeout: 60_000 });
    // Pick-ups are off at his station: the plate page says so before any plate, and the Vans tab says who gives vans.
    await ben.page.goto(`${URL0}/pickup`);
    await visible(ben.page, 'At this station your fleet manager gives out the vans.').waitFor({ timeout: 30_000 });
    assert.equal(await button(ben.page, 'Find the van').count(), 0);
    await ben.page.goto(`${URL0}/`);
    await visible(ben.page, 'You don\'t have a van now. Your fleet manager gives you one.').waitFor({ timeout: 30_000 });
    for (const path of ['/add', '/bulk']) {
      await ben.page.goto(URL0 + path);
      await visible(ben.page, 'Not available for drivers').waitFor({ timeout: 60_000 });
    }
    assert.deepEqual(ben.errors, []);
  } finally { await ben.ctx.close(); }
  // Ada has a van: she sees both.
  const ada = await rwPage(RW_ADA);
  try {
    await ada.page.goto(`${URL0}/vehicle/${RW_V1}`);
    await button(ada.page, 'Refuel').waitFor({ timeout: 60_000 });
    await button(ada.page, 'Wash').waitFor({ timeout: 10_000 });
  } finally { await ada.ctx.close(); }
});

// Blind tester, round 1 on cause 3a (F01): a driver whose van went to someone else kept a "refuel isn't finished"
// card that led only to "You don't have this van.". Their own one shows what happened and can be cancelled.
test('cause 3a (F01): a refuel of a van the driver no longer has opens, says so, and can be cancelled', async () => {
  await rwWorld();
  const now = Date.now();
  const id = 'rwBuyGone';
  await db.doc(`orgs/${RW_ORG}/purchases/${id}`).set({
    kind: 'fuel', status: 'waiting', vehicleId: RW_V2, vehicleName: 'RW 2', plate: 'RW 2', stationId: RW_ST, model: null, vanFuel: 'diesel', tankL: null,
    by: RW_BEN.uid, byName: RW_BEN.name, role: 'driver', vanDriverId: null, notTheirVan: false,
    dash: { path: `orgs/${RW_ORG}/buys/${RW_BEN.uid}/none.jpg`, at: now - 600_000, ai: null, confidence: null, readable: false, issue: null, done: true }, lastKm: null,
    card: { needed: true, expected: null, result: 'missing', read: null, tries: 1, why: null, expired: null, at: now - 500_000 },
    decision: null, receipt: null, parts: [], note: null, flags: [], corrected: [], odometerKm: null, fuelPct: null, litres: null, total: null, currency: null, merchant: null,
    cancel: null, createdAt: now - 600_000, updatedAt: now - 500_000, doneAt: null,
  });
  const ben = await rwPage(RW_BEN);
  try {
    await ben.page.goto(`${URL0}/buy/${id}`);
    await visible(ben.page, 'You don\'t have this van.').waitFor({ timeout: 60_000 });
    await visible(ben.page, 'What happened').waitFor({ timeout: 10_000 });
    assert.equal(await button(ben.page, 'Open RW 2').count(), 0, 'no way to a van that isn\'t his');
    await button(ben.page, 'Cancel the refuel').click();
    await until(async () => (await db.doc(`orgs/${RW_ORG}/purchases/${id}`).get()).data().status === 'cancelled' || null, 60_000, 'the cancel');
  } finally { await ben.ctx.close(); }
});

/* ---------- Design, 26 Dec 2026: on a computer the menu is at the side ---------- */
// Criteria A6–A10 (pull request "Computer layout"). A company of its own: a fleet manager with two vans at the station,
// one of them with a driver, and an app creator viewing it as that manager (for the "viewing as" strip).

const WD_ORG = 'wideOrg', WD_ST = 'wideSt', WD_OWN = 'wideOwn';
const WD_MGR = { email: 'wanda.wide@example.com', password: 'wide-pass-1', name: 'Wanda Wide' };
const WD_DRV = { email: 'will.wide@example.com', password: 'wide-pass-2', name: 'Will Wide' };
const WD_CR = { email: 'cleo.wide@example.com', password: 'wide-pass-3', name: 'Cleo Wide' };
let wdReady = null;
function wdWorld() {
  wdReady ??= (async () => {
    const now = Date.now();
    for (const p of [WD_MGR, WD_DRV, WD_CR]) p.uid = (await auth.createUser({ email: p.email, password: p.password, displayName: p.name })).uid;
    await auth.setCustomUserClaims(WD_CR.uid, { creator: true });
    const b = db.batch();
    b.set(db.doc(`orgs/${WD_ORG}`), { name: 'Wide DSP', createdBy: WD_MGR.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
    b.set(db.doc(`orgs/${WD_ORG}/stations/${WD_ST}`), { name: 'Wide station', code: 'DWD1', createdAt: now });
    for (const [p, role] of [[WD_MGR, 'manager'], [WD_DRV, 'driver']]) {
      b.set(db.doc(`orgs/${WD_ORG}/members/${p.uid}`), { role, stationIds: [WD_ST], email: p.email, name: p.name, joinedAt: now });
      b.set(db.doc(`users/${p.uid}`), { orgIds: [WD_ORG], orgId: WD_ORG, email: p.email, name: p.name });
    }
    const van = (plate) => ({ name: '', plate, cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', stationId: WD_ST, createdAt: now, createdBy: WD_MGR.uid });
    b.set(db.doc(`orgs/${WD_ORG}/vehicles/wideV1`), { ...van('WIDE 1'), assignedTo: { assignmentId: 'wideA1', driverId: WD_DRV.uid, since: now - 3600_000, kmStart: null } });
    b.set(db.doc(`orgs/${WD_ORG}/vehicles/wideV2`), van('WIDE 2'));
    b.set(db.doc(`orgs/${WD_ORG}/assignments/wideA1`), {
      vehicleId: 'wideV1', vehicleName: 'WIDE 1', plate: 'WIDE 1', driverId: WD_DRV.uid, driverName: WD_DRV.name, stationId: WD_ST, start: now - 3600_000, end: null,
      startedBy: WD_MGR.uid, startedByName: WD_MGR.name, endedBy: null, endedByName: null, endReason: null, createdAt: now - 3600_000,
    });
    b.set(db.doc(`orgs/${WD_OWN}`), { name: 'Wide Home', createdBy: WD_CR.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
    b.set(db.doc(`orgs/${WD_OWN}/members/${WD_CR.uid}`), { role: 'owner', stationIds: [], email: WD_CR.email, name: WD_CR.name, joinedAt: now });
    b.set(db.doc(`users/${WD_CR.uid}`), { orgIds: [WD_OWN], orgId: WD_OWN, email: WD_CR.email, name: WD_CR.name, viewAs: { org: WD_ORG, role: 'manager', st: WD_ST } });
    await b.commit();
  })();
  return wdReady;
}
/** Signed in on Fleet in a window of the given size; `lang` as chosen on this device. */
async function wdPage(who, { width = 1280, height = 900, lang } = {}) {
  await wdWorld();
  const ctx = await browser.newContext({ viewport: { width, height }, locale: 'en-GB' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${URL0}/sign-in`);
  if (lang) { await page.evaluate((l) => localStorage.setItem('fc.lang', l), lang); await page.goto(`${URL0}/sign-in`); }
  await page.locator('input[type=email] >> visible=true').fill(who.email);
  await page.locator('input[type=password] >> visible=true').fill(who.password);
  await page.locator('input[type=password] >> visible=true').press('Enter');
  await page.locator('input[type=password] >> visible=true').first().waitFor({ state: 'hidden', timeout: 60_000 });
  await visible(page, 'WIDE 1').waitFor({ timeout: 60_000 });
  return { ctx, page, errors };
}
/** The menu (the tabs with icons): where its box is, and whether its tabs stand one under the other or side by side. */
const menuOf = (page) => page.evaluate(() => {
  const list = [...document.querySelectorAll('[role=tablist]')].find((l) => l.querySelector('[role=tab] svg') && l.getBoundingClientRect().width);
  const box = list.parentElement.getBoundingClientRect();
  const tabs = [...list.querySelectorAll('[role=tab]')].map((t) => t.getBoundingClientRect()).filter((r) => r.width);
  return { x: Math.round(box.x), y: Math.round(box.y), wide: Math.round(box.width), high: Math.round(box.height),
    column: tabs.length > 1 && tabs.every((r) => Math.abs(r.x - tabs[0].x) < 2), row: tabs.length > 1 && tabs.every((r) => Math.abs(r.y - tabs[0].y) < 2) };
});
/** The vans' cards on Fleet, in the page's order: left edge and top. */
const vanCards = (page) => page.locator('[role=button][aria-label^="WIDE "] >> visible=true').evaluateAll((els) => els.map((e) => {
  const r = e.getBoundingClientRect();
  return { x: Math.round(r.x), y: Math.round(r.y), wide: Math.round(r.width) };
}));
const sideBySide = (c) => c.length === 2 && c[0].y === c[1].y && c[0].x !== c[1].x;
const oneColumn = (c) => c.length > 0 && c.every((v) => v.x === c[0].x) && c.every((v, i) => !i || v.y > c[i - 1].y);

test('A6: in a window 840 or wider the menu is at the side (left; right in Arabic and Persian), for managers and drivers', async () => {
  for (const who of [WD_MGR, WD_DRV]) {
    const { ctx, page, errors } = await wdPage(who);
    try {
      for (const width of [1280, 840]) {
        await page.setViewportSize({ width, height: 900 });
        await until(async () => (await menuOf(page)).column || null, 10_000, `the side menu at ${width}`);
        const m = await menuOf(page);
        assert.deepEqual([m.x, m.y, m.wide, m.high], [0, 0, 200, 900], `${who.name} at ${width}`);
      }
      await page.setViewportSize({ width: 839, height: 900 });
      await until(async () => (await menuOf(page)).row || null, 10_000, 'the bottom menu at 839');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  }
  for (const lang of ['ar', 'fa']) {
    const { ctx, page, errors } = await wdPage(WD_MGR, { lang });
    try {
      assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl', lang);
      const m = await menuOf(page);
      assert.deepEqual([m.x, m.wide, m.column], [1080, 200, true], `${lang}: the menu on the right`);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  }
});

test('A7: with two vans or more they stand two to a row from 1000 wide; with one van, or narrower, in one column', async () => {
  const { ctx, page, errors } = await wdPage(WD_MGR);
  try {
    for (const width of [1280, 1000]) {
      await page.setViewportSize({ width, height: 900 });
      await until(async () => sideBySide(await vanCards(page)) || null, 10_000, `two columns at ${width}`);
      const [a, b] = await vanCards(page);
      assert.equal(a.wide, b.wide, `both as wide at ${width}`);
      assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= width, `nothing wider than the window at ${width}`);
    }
    await page.setViewportSize({ width: 999, height: 900 });
    await until(async () => oneColumn(await vanCards(page)) || null, 10_000, 'one column at 999');
    assert.equal((await vanCards(page)).length, 2);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
  const own = await wdPage(WD_DRV);
  try {
    const cards = await vanCards(own.page);
    assert.equal(cards.length, 1);
    assert.ok(cards[0].wide > 700, `one van keeps the whole column (${cards[0].wide} px)`);
    assert.deepEqual(own.errors, []);
  } finally { await own.ctx.close(); }
});

test('A8: a phone keeps the bottom menu and one column, also sideways in the browser', async () => {
  for (const [width, height] of [[390, 844], [932, 430]]) {
    const { ctx, page, errors } = await wdPage(WD_MGR, { width, height });
    try {
      const m = await menuOf(page);
      assert.deepEqual([m.x, m.wide, m.row], [0, width, true], `${width}×${height}: the menu at the bottom`);
      assert.equal(m.y + m.high, height, `${width}×${height}`);
      assert.ok(oneColumn(await vanCards(page)), `${width}×${height}: one column`);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  }
});

test('A9: the "viewing as" strip still shows at the bottom: above the menu on a phone, across the foot of the window on a computer', async () => {
  const { ctx, page, errors } = await wdPage(WD_CR, { width: 390, height: 844 });
  try {
    await visible(page, 'Back to me').waitFor({ timeout: 30_000 });
    const strip = () => page.locator('[role=button] >> text="Back to me" >> visible=true').first().evaluate((el) => {
      let s = el;
      while (getComputedStyle(s).backgroundColor !== 'rgb(226, 255, 28)') s = s.parentElement;
      const r = s.getBoundingClientRect();
      return { x: Math.round(r.x), wide: Math.round(r.width), top: Math.round(r.top), foot: Math.round(r.bottom) };
    });
    let [s, menu] = [await strip(), await menuOf(page)];
    assert.deepEqual([s.x, s.wide, s.foot], [0, 390, menu.y], 'phone: across, right above the menu');
    await page.setViewportSize({ width: 1280, height: 900 });
    await until(async () => (await menuOf(page)).column || null, 10_000, 'the side menu');
    [s, menu] = [await strip(), await menuOf(page)];
    assert.deepEqual([s.x, s.wide, s.foot], [0, 1280, 900], 'computer: across the foot of the window');
    assert.equal(menu.high, s.top, 'the menu ends where the strip starts');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// ---------- Blind test, 26 Nov 2026, cause 3b: what happened meanwhile, offline, in another tab ----------
// A company of its own: an owner, a fleet manager, drivers Ali, Ben and Cem at station 1, Dev with van B-SB 3 and a
// refused wash, a second station; vans B-SB 1 to B-SB 5 (B-SB 5 with a damage check waiting for review).
const SB_ORG = 'sbOrg1', SB_ST = 'sbSt1', SB_ST2 = 'sbSt2', SB_K = 'sbCheck1', SB_BUY = 'sbWash1';
const SB_VAN = (n) => `sbVan${n}`;
const SB_OWN = { email: 'sofia.stale@example.com', password: 'stale-pass-1', name: 'Sofia Owner' };
const SB_MGR = { email: 'max.stale@example.com', password: 'stale-pass-2', name: 'Max Manager' };
const SB_ALI = { email: 'ali.stale@example.com', password: 'stale-pass-3', name: 'Ali Driver' };
const SB_BEN = { email: 'ben.stale@example.com', password: 'stale-pass-4', name: 'Ben Driver' };
const SB_CEM = { email: 'cem.stale@example.com', password: 'stale-pass-5', name: 'Cem Driver' };
const SB_DEV = { email: 'dev.stale@example.com', password: 'stale-pass-6', name: 'Dev Driver' };
let sbReady = null;
function sbWorld() {
  sbReady ??= (async () => {
    const now = Date.now();
    const all = [SB_OWN, SB_MGR, SB_ALI, SB_BEN, SB_CEM, SB_DEV];
    for (const p of all) p.uid = (await auth.createUser({ email: p.email, password: p.password, displayName: p.name })).uid;
    const b = db.batch();
    b.set(db.doc(`orgs/${SB_ORG}`), { name: 'Stale DSP', createdBy: SB_OWN.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
    b.set(db.doc(`orgs/${SB_ORG}/stations/${SB_ST}`), { name: 'Stale station', code: 'DSB1', createdAt: now });
    b.set(db.doc(`orgs/${SB_ORG}/stations/${SB_ST2}`), { name: 'Second station', code: 'DSB2', createdAt: now + 1 });
    for (const [p, role] of [[SB_OWN, 'owner'], [SB_MGR, 'manager'], [SB_ALI, 'driver'], [SB_BEN, 'driver'], [SB_CEM, 'driver'], [SB_DEV, 'driver']]) {
      b.set(db.doc(`orgs/${SB_ORG}/members/${p.uid}`), { role, stationIds: role === 'owner' ? [] : [SB_ST], email: p.email, name: p.name, joinedAt: now });
      b.set(db.doc(`orgs/${SB_ORG}/names/${p.uid}`), { name: p.name, at: now });
      b.set(db.doc(`users/${p.uid}`), { orgIds: [SB_ORG], orgId: SB_ORG, email: p.email, name: p.name });
    }
    const van = (n) => ({ name: '', plate: `B-SB ${n}`, cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', fuel: 'diesel', stationId: SB_ST, createdAt: now + n, createdBy: SB_OWN.uid, scanId: null });
    for (const n of [1, 2, 4, 5]) b.set(db.doc(`orgs/${SB_ORG}/vehicles/${SB_VAN(n)}`), van(n));
    b.set(db.doc(`orgs/${SB_ORG}/vehicles/${SB_VAN(3)}`), { ...van(3), assignedTo: { assignmentId: 'sbA3', driverId: SB_DEV.uid, since: now - 3600_000, kmStart: null, kmEnd: null } });
    b.set(db.doc(`orgs/${SB_ORG}/assignments/sbA3`), { vehicleId: SB_VAN(3), vehicleName: 'B-SB 3', plate: 'B-SB 3', driverId: SB_DEV.uid, driverName: SB_DEV.name, stationId: SB_ST,
      start: now - 3600_000, end: null, startedBy: SB_MGR.uid, startedByName: SB_MGR.name, endedBy: null, endedByName: null, endReason: null, createdAt: now - 3600_000 });
    // Dev's wash, refused by the manager: Dev cancels it.
    b.set(db.doc(`orgs/${SB_ORG}/purchases/${SB_BUY}`), {
      kind: 'wash', status: 'refused', vehicleId: SB_VAN(3), vehicleName: 'B-SB 3', plate: 'B-SB 3', stationId: SB_ST, model: null, vanFuel: 'diesel', tankL: null,
      by: SB_DEV.uid, byName: SB_DEV.name, role: 'driver', vanDriverId: SB_DEV.uid, notTheirVan: false,
      dash: { path: `orgs/${SB_ORG}/buys/${SB_DEV.uid}/none.jpg`, at: now - 600_000, ai: null, confidence: null, readable: false, issue: null, done: true }, lastKm: null,
      card: { needed: false, expected: null, result: null, read: null, tries: 0, why: null, expired: null, at: null },
      decision: { allow: false, by: SB_MGR.uid, byName: SB_MGR.name, at: now - 500_000, note: '' }, receipt: null, parts: [], note: null, flags: [], corrected: [],
      odometerKm: null, fuelPct: null, litres: null, total: null, currency: null, merchant: null, cancel: null, createdAt: now - 600_000, updatedAt: now - 500_000, doneAt: null,
    });
    // A damage check of B-SB 5 waiting for the manager's review.
    b.set(db.doc(`orgs/${SB_ORG}/walkarounds/sbWalk5`), { vehicleId: SB_VAN(5), vehicleName: 'B-SB 5', cls: 'large_van', stationId: SB_ST, source: 'camera', createdAt: now - 600_000,
      createdBy: SB_MGR.uid, totalMs: null, frames: 1, taken: 1, skipped: 0, retakes: 0, photos: [{ n: 1, label: 'Front', w: 900, h: 1200, takenAt: now - 600_000 }] });
    b.set(db.doc(`orgs/${SB_ORG}/checks/${SB_K}`), { vehicleId: SB_VAN(5), vehicleName: 'B-SB 5', cls: 'large_van', walkId: 'sbWalk5', createdBy: SB_MGR.uid, walkBy: SB_MGR.uid, stationId: SB_ST,
      tier: 'quick', model: 'test', photos: 1, notVisible: [], missedNote: '', createdAt: now - 500_000, status: 'submitted', submittedAt: now - 400_000, review: null,
      spots: [{ photo: 0, photoLabel: 'Front', box: [0.3, 0.35, 0.5, 0.5], panel: 'front bumper', type: 'scratch', sizeCm: 6, conf: 0.8, mightBe: null, closeup: '', refPath: null, closeups: [], verdict: null, feedback: null, markPath: null }] });
    await b.commit();
  })();
  return sbReady;
}
async function sbPage(who, ctx0) {
  const ctx = ctx0 || await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await signIn(page, who);
  await visible(page, 'B-SB').waitFor({ timeout: 60_000 }).catch(() => {});
  return { ctx, page, errors };
}
const sbVan = async (n) => (await db.doc(`orgs/${SB_ORG}/vehicles/${SB_VAN(n)}`).get()).data();
/** Gives a van the way another manager's phone would (the server's record of it), without this page doing anything. */
async function sbGive(n, p, id) {
  const now = Date.now();
  const cur = (await sbVan(n)).assignedTo;
  if (cur) await db.doc(`orgs/${SB_ORG}/assignments/${cur.assignmentId}`).update({ end: now, endedBy: SB_OWN.uid, endedByName: SB_OWN.name, endReason: 'reassigned' });
  await db.doc(`orgs/${SB_ORG}/assignments/${id}`).set({ vehicleId: SB_VAN(n), vehicleName: `B-SB ${n}`, plate: `B-SB ${n}`, driverId: p.uid, driverName: p.name, stationId: SB_ST,
    start: now, end: null, startedBy: SB_OWN.uid, startedByName: SB_OWN.name, endedBy: null, endedByName: null, endReason: null, createdAt: now });
  await db.doc(`orgs/${SB_ORG}/vehicles/${SB_VAN(n)}`).update({ assignedTo: { assignmentId: id, driverId: p.uid, since: now, kmStart: null, kmEnd: null } });
}

test('cause 3b (1, 5): a give that waited offline while someone else gave the van asks "Give it anyway?"; nothing changes until then, and nothing says it still waits', async () => {
  await sbWorld();
  const { ctx, page, errors } = await sbPage(SB_MGR);
  try {
    await page.goto(`${URL0}/vehicle/${SB_VAN(1)}`);
    await button(page, 'Give to a driver').click();
    await visible(page, SB_BEN.name).waitFor({ timeout: 30_000 });
    await page.waitForTimeout(3000);
    await ctx.setOffline(true);
    await visible(page, SB_BEN.name).click();
    await visible(page, 'Saved on this phone. It goes through by itself, you don\'t need to do it again.').waitFor({ timeout: 30_000 });
    // Meanwhile another manager gives the van to Ali.
    await sbGive(1, SB_ALI, 'sbA1');
    await ctx.setOffline(false);
    // Back online: asked, on the van's page, with "Give it anyway" in place of "Try again".
    await visible(page, 'Ali Driver has this van now. Give it to Ben Driver anyway?').waitFor({ timeout: 90_000 });
    await button(page, 'Give it anyway').waitFor({ timeout: 10_000 });
    assert.equal(await button(page, 'Try again').count(), 0, 'no "Try again" (it would only be refused again)');
    assert.equal(await visible(page, 'A change to who has this van is waiting to be sent').count(), 0, 'no "waiting" banner for a stopped change');
    assert.equal(await visible(page, 'Saved on this phone. It goes through by itself').count(), 0, 'nor "it goes through by itself"');
    assert.equal((await sbVan(1)).assignedTo.driverId, SB_ALI.uid, 'nothing changed');
    await visible(page, SB_ALI.name).waitFor({ timeout: 10_000 });
    await button(page, 'Give it anyway').click();
    await until(async () => (await sbVan(1)).assignedTo?.driverId === SB_BEN.uid || null, 60_000, 'the van to go to Ben');
    assert.equal((await db.doc(`orgs/${SB_ORG}/assignments/sbA1`).get()).data().endReason, 'reassigned');
    const ben = await db.collection(`orgs/${SB_ORG}/assignments`).where('vehicleId', '==', SB_VAN(1)).where('driverId', '==', SB_BEN.uid).get();
    assert.equal(ben.size, 1, 'given once');
    await until(async () => (await visible(page, 'Ali Driver has this van now').count()) === 0 || null, 30_000, 'the question to go');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('cause 3b (2): a van given out offline in a second tab survives a reload of that tab, and goes through once', async () => {
  await sbWorld();
  const a = await sbPage(SB_MGR);
  // The second tab of the same browser (the first one sends what waits).
  const page = await a.ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await page.goto(`${URL0}/vehicle/${SB_VAN(2)}`);
    await button(page, 'Give to a driver').click();
    await visible(page, SB_CEM.name).waitFor({ timeout: 30_000 });
    await page.waitForTimeout(3000);
    await a.ctx.setOffline(true);
    await visible(page, SB_CEM.name).click();
    await visible(page, 'Saved on this phone. It goes through by itself, you don\'t need to do it again.').waitFor({ timeout: 30_000 });
    await page.reload();
    // Still waiting after the reload, and not offered again.
    await visible(page, `Give B-SB 2 to ${SB_CEM.name}`).waitFor({ timeout: 60_000 });
    assert.equal(await button(page, 'Give to a driver').count(), 0);
    await a.ctx.setOffline(false);
    await until(async () => (await sbVan(2)).assignedTo?.driverId === SB_CEM.uid || null, 90_000, 'the give to reach the server');
    await page.waitForTimeout(3000);
    const given = await db.collection(`orgs/${SB_ORG}/assignments`).where('vehicleId', '==', SB_VAN(2)).get();
    assert.equal(given.size, 1, 'once');
    assert.deepEqual([...errors, ...a.errors], []);
  } finally { await a.ctx.close(); }
});

// Blind test, 23 Dec 2026: what the tester found, each as a test first.
test('23 Dec, F01: a van renamed offline in a second tab waits visibly, survives an offline reload of that tab, and goes through once', async () => {
  await sbWorld();
  const a = await sbPage(SB_MGR);
  // The first tab sends what waits. The change to the van itself was kept in the second tab's memory only, and went with it.
  const page = await a.ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await page.goto(`${URL0}/vehicle/${SB_VAN(4)}?tab=details`);
    await button(page, 'Plate, name and type').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    await a.ctx.setOffline(true);
    await button(page, 'Plate, name and type').click();
    await page.locator('input >> visible=true').nth(1).fill('Van Four');
    await button(page, 'Save changes').click();
    // Shown at once, and as waiting.
    await visible(page, 'Van Four').waitFor({ timeout: 15_000 });
    await visible(page, 'A change to a van').waitFor({ timeout: 15_000 });
    await page.reload();
    await visible(page, 'A change to a van').waitFor({ timeout: 60_000 });
    assert.equal((await sbVan(4)).name, '', 'nothing reached the server yet');
    // Changed once more in the tab loaded again: both wait, and the later one stays when both went through (the first is
    // sent by the other tab by now, this one by this tab: their order must not turn round).
    const waits = page.locator('text="A change to a van" >> visible=true');
    await button(page, 'Plate, name and type').click();
    await page.locator('input >> visible=true').nth(1).fill('Van Five');
    await button(page, 'Save changes').click();
    await until(async () => (await waits.count()) === 2 || null, 15_000, 'both changes to show as waiting');
    await a.ctx.setOffline(false);
    await until(async () => (await sbVan(4)).name === 'Van Five' || null, 90_000, 'the later name to reach the server');
    await until(async () => (await waits.count()) === 0 || null, 60_000, 'the waiting items to go');
    await page.waitForTimeout(4000);
    assert.equal((await sbVan(4)).name, 'Van Five', 'the first change doesn\'t come after the second');
    await visible(page, 'Van Five').waitFor({ timeout: 30_000 });
    // The same in this second tab with a connection: saved at once, nothing left waiting.
    await button(page, 'Plate, name and type').click();
    await page.locator('input >> visible=true').nth(1).fill('Van Vier');
    await button(page, 'Save changes').click();
    await until(async () => (await sbVan(4)).name === 'Van Vier' || null, 30_000, 'the second change');
    await until(async () => (await visible(page, 'A change to a van').count()) === 0 || null, 30_000, 'nothing left waiting');
    await page.waitForTimeout(5000);
    assert.equal((await sbVan(4)).name, 'Van Vier', 'the first change is not sent again after the second');
    assert.deepEqual([...errors, ...a.errors], []);
  } finally { await a.ctx.close(); }
});

// Round 2 of the same day: an app opened without a connection.
test('23 Dec, round 2, F01 and F02: a review made in an app opened without a connection shows each tap and saves what was tapped', async () => {
  await sbWorld();
  // A check whose one spot was called damage; the review was opened again, so the decision can still be changed.
  const now = Date.now(), K = 'sbCheckOff';
  await db.doc(`orgs/${SB_ORG}/walkarounds/sbWalkOff`).set({ vehicleId: SB_VAN(5), vehicleName: 'B-SB 5', cls: 'large_van', stationId: SB_ST, source: 'camera', createdAt: now - 300_000,
    createdBy: SB_MGR.uid, demo: true, totalMs: null, frames: 1, taken: 1, skipped: 0, retakes: 0, photos: [{ n: 1, label: 'Rear', w: 900, h: 1200, takenAt: now - 300_000 }] });
  await db.doc(`orgs/${SB_ORG}/checks/${K}`).set({ vehicleId: SB_VAN(5), vehicleName: 'B-SB 5', cls: 'large_van', walkId: 'sbWalkOff', createdBy: SB_MGR.uid, walkBy: SB_MGR.uid, stationId: SB_ST,
    tier: 'quick', model: 'test', photos: 1, notVisible: [], missedNote: '', createdAt: now - 200_000, status: 'submitted', submittedAt: now - 100_000,
    review: { decisions: { 0: { damage: true, note: '', by: SB_MGR.uid, byName: SB_MGR.name, at: now - 50_000, known: null } }, manual: [], by: null, byName: null, at: null },
    spots: [{ photo: 0, photoLabel: 'Rear', box: [0.3, 0.35, 0.5, 0.5], panel: 'rear bumper', type: 'dent', sizeCm: 6, conf: 0.8, mightBe: null, closeup: '', refPath: null, closeups: [], verdict: null, feedback: null, markPath: null }] });
  const { ctx, page, errors } = await sbPage(SB_MGR);
  try {
    await page.goto(`${URL0}/check/${K}`);
    await visible(page, '1 damage will go on the van\'s record.').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(5000);
    // The app is opened again in the garage: only this phone's copy is there.
    await ctx.setOffline(true);
    await page.reload();
    await visible(page, '1 damage will go on the van\'s record.').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    await button(page, 'Not damage').click();
    await visible(page, '0 damages will go on the van\'s record.').waitFor({ timeout: 5_000 });
    await button(page, 'Finish review').click();
    await button(page, 'Change the review').waitFor({ timeout: 10_000 });
    assert.equal(await button(page, 'Finish review').count(), 0, 'not offered again');
    // Opened once more, still in the garage: the same.
    await page.reload();
    await button(page, 'Change the review').waitFor({ timeout: 60_000 });
    assert.equal((await db.doc(`orgs/${SB_ORG}/checks/${K}`).get()).data().status, 'submitted', 'nothing reached the server yet');
    await ctx.setOffline(false);
    const k = await until(async () => { const d = (await db.doc(`orgs/${SB_ORG}/checks/${K}`).get()).data(); return d.status === 'reviewed' ? d : null; }, 90_000, 'the review on the server');
    assert.equal(k.review.decisions['0'].damage, false, 'the decision made in the garage, not the one before');
    await page.waitForTimeout(5000);
    assert.equal(await page.locator('text=/refused|stopped/i >> visible=true').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('23 Dec, round 2: an app opened without a connection never says "nothing" about what it can\'t know: damage, drivers, numbers', async () => {
  await sbWorld();
  const now = Date.now();
  // B-SB 5 has one approved damage, and Ali had it last week; a wash of Dev's that was refused.
  const K = 'sbCheckKept';
  await db.doc(`orgs/${SB_ORG}/checks/${K}`).set({ vehicleId: SB_VAN(5), vehicleName: 'B-SB 5', cls: 'large_van', walkId: 'sbWalk5', createdBy: SB_MGR.uid, walkBy: SB_MGR.uid, stationId: SB_ST,
    tier: 'quick', model: 'test', photos: 1, notVisible: [], missedNote: '', createdAt: now - 250_000, status: 'reviewed', submittedAt: now - 240_000, reviewedAt: now - 230_000,
    review: { decisions: { 0: { damage: true, note: '', by: SB_MGR.uid, byName: SB_MGR.name, at: now - 230_000, known: null } }, manual: [], by: SB_MGR.uid, byName: SB_MGR.name, at: now - 230_000 },
    spots: [{ photo: 0, photoLabel: 'Front', box: [0.6, 0.6, 0.7, 0.7], panel: 'left sliding door', type: 'scratch', sizeCm: 6, conf: 0.8, mightBe: null, closeup: '', refPath: null, closeups: [], verdict: null, feedback: null, markPath: null }] });
  await db.doc(`orgs/${SB_ORG}/assignments/sbA5old`).set({ vehicleId: SB_VAN(5), vehicleName: 'B-SB 5', plate: 'B-SB 5', driverId: SB_ALI.uid, driverName: SB_ALI.name, stationId: SB_ST,
    start: now - 7 * 86400_000, end: now - 6 * 86400_000, startedBy: SB_MGR.uid, startedByName: SB_MGR.name, endedBy: SB_MGR.uid, endedByName: SB_MGR.name, endReason: 'ended', createdAt: now - 7 * 86400_000 });
  await db.doc(`orgs/${SB_ORG}/purchases/sbWashNo`).set({ ...(await db.doc(`orgs/${SB_ORG}/purchases/${SB_BUY}`).get()).data(), status: 'refused', cancel: null, createdAt: now - 60_000 });
  const { ctx, page, errors } = await sbPage(SB_MGR);
  try {
    // A refused wash says so and nothing else ("Still going on." stood under "Refused").
    await page.goto(`${URL0}/buy/sbWashNo`);
    await visible(page, 'refused it').waitFor({ timeout: 60_000 });
    assert.equal(await visible(page, 'Still going on.').count(), 0);
    await page.goto(`${URL0}/vehicle/${SB_VAN(5)}`);
    await page.locator('text=/left sliding door/i >> visible=true').first().waitFor({ timeout: 60_000 });
    await page.waitForTimeout(5000);
    await ctx.setOffline(true);
    await page.reload();
    await page.locator('text=/left sliding door/i >> visible=true').first().waitFor({ timeout: 60_000 });
    // Firestore says "an empty list" once it has given up on the connection (10 s).
    await page.waitForTimeout(13_000);
    assert.ok(await page.locator('text=/left sliding door/i >> visible=true').count(), 'the damage is still listed');
    assert.equal(await visible(page, 'No damage on record').count(), 0);
    await tab(page, 'Drivers').click();
    await visible(page, SB_ALI.name).waitFor({ timeout: 10_000 });
    assert.equal(await visible(page, 'Nobody has had this van').count(), 0);
    // The Data tab adds up nothing it doesn't have.
    await tab(page, 'Data').click();
    await visible(page, 'This comes once you\'re back online.').waitFor({ timeout: 20_000 });
    assert.equal(await page.locator('text="tours" >> visible=true').count(), 0, 'no "0 tours"');
    await ctx.setOffline(false);
    await page.locator('text="tours" >> visible=true').first().waitFor({ timeout: 60_000 });
    await until(async () => (await visible(page, 'Loading the numbers…').count()) === 0 || null, 60_000, 'the numbers');
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
    // The next tests start from this world: B-SB 5 without damage.
    for (const path of [`checks/${K}`, 'assignments/sbA5old', 'purchases/sbWashNo']) await db.doc(`orgs/${SB_ORG}/${path}`).delete();
  }
});

// Blind test, 23 Dec 2026, round 3.
test('23 Dec, round 3, F03: decisions made offline before and after a reload and in a second tab reach the server in their order, before "Finish review"; nothing is refused', async () => {
  await sbWorld();
  const now = Date.now(), K = 'sbCheckMany', at = db.doc(`orgs/${SB_ORG}/checks/${K}`);
  const spot = (panel) => ({ photo: 0, photoLabel: 'Rear', box: [0.3, 0.35, 0.5, 0.5], panel, type: 'dent', sizeCm: 6, conf: 0.8, mightBe: null, closeup: '', refPath: null, closeups: [], verdict: null, feedback: null, markPath: null });
  await db.doc(`orgs/${SB_ORG}/walkarounds/sbWalkMany`).set({ vehicleId: SB_VAN(4), vehicleName: 'B-SB 4', cls: 'large_van', stationId: SB_ST, source: 'camera', createdAt: now - 300_000,
    createdBy: SB_MGR.uid, demo: true, totalMs: null, frames: 1, taken: 1, skipped: 0, retakes: 0, photos: [{ n: 1, label: 'Rear', w: 900, h: 1200, takenAt: now - 300_000 }] });
  await at.set({ vehicleId: SB_VAN(4), vehicleName: 'B-SB 4', cls: 'large_van', walkId: 'sbWalkMany', createdBy: SB_MGR.uid, walkBy: SB_MGR.uid, stationId: SB_ST,
    tier: 'quick', model: 'test', photos: 1, notVisible: [], missedNote: '', createdAt: now - 200_000, status: 'submitted', submittedAt: now - 100_000, review: null,
    spots: [spot('rear bumper'), spot('left rear door'), spot('right rear door')] });
  const { ctx, page, errors } = await sbPage(SB_MGR);
  const tap = (p, i, what) => p.locator(`[role=button] >> text="${what}" >> visible=true`).nth(i).click();
  const says = (p, n) => visible(p, `${n} damage${n === 1 ? '' : 's'} will go on the van's record.`);
  try {
    await page.goto(`${URL0}/check/${K}`);
    await button(page, 'Not damage').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(5000);
    await ctx.setOffline(true);
    await page.reload();
    await button(page, 'Not damage').waitFor({ timeout: 60_000 });
    for (const i of [0, 1, 2]) await tap(page, i, 'Damage');
    await says(page, 3).waitFor({ timeout: 10_000 });
    // Loaded again: of what waits only the oldest is started by itself. What's tapped now used to overtake the others.
    await page.reload();
    await says(page, 3).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    await tap(page, 0, 'Not damage');
    await says(page, 2).waitFor({ timeout: 10_000 });
    const two = await ctx.newPage();
    two.on('pageerror', (e) => errors.push(String(e)));
    await two.goto(`${URL0}/check/${K}`);
    await says(two, 2).waitFor({ timeout: 60_000 });
    await tap(two, 1, 'Not damage');
    await says(page, 1).waitFor({ timeout: 20_000 });
    await tap(page, 2, 'Not damage');
    await says(page, 0).waitFor({ timeout: 10_000 });
    await button(page, 'Finish review').click();
    await button(page, 'Change the review').waitFor({ timeout: 10_000 });
    assert.equal((await at.get()).data().review, null, 'nothing reached the server yet');
    await ctx.setOffline(false);
    const said = async () => { const k = (await at.get()).data(); return k.status === 'reviewed' ? Object.keys(k.review.decisions).sort().map((i) => k.review.decisions[i].damage) : null; };
    assert.deepEqual(await until(said, 90_000, 'the review on the server'), [false, false, false]);
    await page.waitForTimeout(10_000);
    assert.deepEqual(await said(), [false, false, false], 'no older decision comes after it');
    for (const p of [page, two]) assert.equal(await p.locator('text=/stopped|refused/i >> visible=true').count(), 0, 'nothing is refused');
    await page.goto(`${URL0}/uploads`);
    await visible(page, 'Nothing waiting. Everything is sent.').waitFor({ timeout: 60_000 });
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('23 Dec, round 3, F04, F06, F09: "No connection" is said also with a stopped item on the phone; offline, 0 km is refused at once and the driver link says it comes later', async () => {
  await sbWorld();
  const { ctx, page, errors } = await sbPage(SB_MGR);
  try {
    // A give that was refused some time ago, still on this phone.
    await page.evaluate((job) => localStorage.setItem('fc.outbox.v1', JSON.stringify([job])), {
      id: 'sbStopped1', type: 'change', what: 'change', orgId: SB_ORG, uid: SB_MGR.uid, vehicleId: SB_VAN(5), vehicleName: 'B-SB 5', assignmentId: null, then: null, createdAt: Date.now() - 60_000,
      files: [], status: 'failed', title: 'Give B-SB 5 to Ali Driver', error: 'This change was refused. Check that you still belong to this company and may change it.', errorCode: 'permission-denied',
      change: { kind: 'call', fn: 'assignVan', data: { orgId: SB_ORG, vehicleId: SB_VAN(5), driverId: SB_ALI.uid, expect: null, rid: 'rsbstopped1' } },
    });
    await page.goto(`${URL0}/vehicle/${SB_VAN(4)}`);
    await visible(page, '1 item stopped. Tap to see why.').waitFor({ timeout: 60_000 });
    assert.equal(await visible(page, 'No connection').count(), 0);
    await page.waitForTimeout(5000);
    await ctx.setOffline(true);
    await visible(page, 'No connection').waitFor({ timeout: 15_000 });
    assert.ok(await visible(page, '1 item stopped. Tap to see why.').count(), 'the stopped one is still said');
    // As with a connection: refused at once, not kept and refused much later.
    await tab(page, 'Service').click();
    await button(page, 'Add service').click();
    await button(page, 'Tyres').click();
    await page.getByRole('textbox', { name: 'Odometer (km)', exact: true }).fill('0');
    await button(page, 'Save').click();
    await visible(page, 'The km must be more than 0.').waitFor({ timeout: 5_000 });
    assert.equal(await visible(page, 'item waits on this phone').count(), 0, 'nothing was kept to be sent');
    // The app opened without a connection: the link isn't known, and there's no wheel turning for ever.
    await page.goto(`${URL0}/people`);
    await visible(page, 'Driver sign-up link').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(13_000);
    assert.ok(await visible(page, 'This comes once you\'re back online.').count());
    assert.equal(await page.locator('[role=progressbar] >> visible=true').count(), 0, 'no wheel');
    await ctx.setOffline(false);
    await button(page, 'Share').waitFor({ timeout: 60_000 });
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('23 Dec, round 3, F05, F07: "Stopped 10 min ago" goes on counting; a driver\'s own record is there without a connection', async () => {
  await sbWorld();
  const now = Date.now(), wash = (await db.doc(`orgs/${SB_ORG}/purchases/${SB_BUY}`).get()).data();
  await db.doc(`orgs/${SB_ORG}/purchases/sbWait1`).set({ ...wash, status: 'waiting', by: SB_BEN.uid, byName: SB_BEN.name, decision: null, cancel: null, createdAt: now - 700_000, updatedAt: now - 620_000,
    card: { needed: true, expected: '4821', result: 'mismatch', read: { kind: 'fuel', issuer: 'DKV', last4: '1111', plate: null, expiry: null }, tries: 1, why: 'Another card.', expired: false, at: now - 620_000 } });
  await db.doc(`orgs/${SB_ORG}/driverRecords/${SB_BEN.uid}`).set({ stationId: SB_ST, createdAt: now, updatedAt: now, updatedByName: SB_MGR.name, licenceClasses: ['B', 'C1'], emergencyName: 'Berta Bestfriend' });
  const m = await sbPage(SB_MGR);
  try {
    await m.page.goto(`${URL0}/buy/sbWait1`);
    const since = async () => Number(/Stopped (\d+) min ago/.exec(await m.page.locator('body').innerText())?.[1] || 0);
    const first = await until(since, 60_000, 'how long ago Ben was stopped');
    await until(async () => (await since()) > first || null, 100_000, `more than ${first} min`);
    assert.deepEqual(m.errors, []);
  } finally { await m.ctx.close(); await db.doc(`orgs/${SB_ORG}/purchases/sbWait1`).delete(); }
  const b = await sbPage(SB_BEN);
  try {
    await b.page.goto(`${URL0}/person/${SB_BEN.uid}`);
    await visible(b.page, 'Berta Bestfriend').waitFor({ timeout: 60_000 });
    await b.page.waitForTimeout(6000);
    await b.ctx.setOffline(true);
    await b.page.reload();
    await visible(b.page, 'Berta Bestfriend').waitFor({ timeout: 60_000 });
    await b.page.waitForTimeout(13_000);
    assert.ok(await visible(b.page, 'Berta Bestfriend').count(), 'what this phone last saw stays');
    assert.deepEqual(b.errors, []);
  } finally { await b.ctx.close(); await db.doc(`orgs/${SB_ORG}/driverRecords/${SB_BEN.uid}`).delete(); }
});

test('23 Dec, F03: the list to give a van names the van somebody has by its plate, never with nothing', async () => {
  await sbWorld();
  // B-SB 2 has no name of its own; Cem has it since "cause 3b (2)".
  assert.equal((await sbVan(2)).name, '');
  const who = (await sbVan(2)).assignedTo?.driverId;
  const { ctx, page, errors } = await sbPage(SB_MGR);
  try {
    if (!who) await sbGive(2, SB_CEM, 'sbA2b');
    await page.goto(`${URL0}/vehicle/${SB_VAN(5)}`);
    await button(page, 'Give to a driver').click();
    await visible(page, 'Has B-SB 2 now').waitFor({ timeout: 30_000 });
    assert.equal(await page.locator('text=/Has\\s+now/ >> visible=true').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('cause 3b (3): while "Cancel the wash" waits offline, no button offers it again; back online it is done once', async () => {
  await sbWorld();
  const { ctx, page, errors } = await sbPage(SB_DEV);
  try {
    await page.goto(`${URL0}/buy/${SB_BUY}`);
    await button(page, 'Cancel the wash').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    await ctx.setOffline(true);
    await button(page, 'Cancel the wash').click();
    await visible(page, 'Waiting to be sent').waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    assert.equal(await button(page, 'Cancel the wash').count(), 0, 'not offered again while it waits');
    await ctx.setOffline(false);
    await until(async () => (await db.doc(`orgs/${SB_ORG}/purchases/${SB_BUY}`).get()).data().status === 'cancelled' || null, 60_000, 'the cancel');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('cause 3b (4): the "No connection" strip comes within 10 s of losing the connection and goes within 10 s of it coming back; what waited is sent', async () => {
  await sbWorld();
  const { ctx, page, errors } = await sbPage(SB_MGR);
  try {
    await page.goto(`${URL0}/vehicle/${SB_VAN(4)}`);
    await tab(page, 'Details').click();
    await button(page, 'Retire van').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    await ctx.setOffline(true);
    let t0 = Date.now();
    await page.locator('text=/No connection/ >> visible=true').first().waitFor({ timeout: 10_000 });
    assert.ok(Date.now() - t0 < 10_000);
    // A change made without the connection waits.
    await button(page, 'Retire van').click();
    await button(page, 'Tap again to retire').click();
    await page.waitForTimeout(3000);
    await ctx.setOffline(false);
    t0 = Date.now();
    await until(async () => (await sbVan(4)).retired === true || null, 10_000, 'the retire within 10 s of the connection coming back');
    await until(async () => (await page.locator('text=/No connection/ >> visible=true').count()) === 0 || null, 10_000, 'the strip to go within 10 s');
    // Brought back for the next test.
    await db.doc(`orgs/${SB_ORG}/vehicles/${SB_VAN(4)}`).update({ retired: false });
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('cause 3b (5): after a retire or a move, nothing still says who "has it now"', async () => {
  await sbWorld();
  const { ctx, page, errors } = await sbPage(SB_OWN);
  const banner = () => page.locator('text=/has B-SB 4 now/ >> visible=true');
  try {
    for (const then of ['retire', 'move']) {
      await page.goto(`${URL0}/vehicle/${SB_VAN(4)}`);
      if (then === 'move') {
        // Back into the fleet after the retire.
        await tab(page, 'Details').click();
        await button(page, 'Bring back into the fleet').click();
        await until(async () => (await sbVan(4)).retired === false || null, 30_000, 'the van back in the fleet');
        await page.goto(`${URL0}/vehicle/${SB_VAN(4)}`);
      }
      await button(page, 'Give to a driver').click();
      await visible(page, SB_ALI.name).click();
      await banner().waitFor({ timeout: 60_000 });
      await tab(page, 'Details').click();
      if (then === 'retire') {
        await button(page, 'Retire van').click();
        await button(page, 'Tap again to retire').click();
        await until(async () => (await sbVan(4)).retired === true || null, 30_000, 'the retire');
      } else {
        await button(page, 'Plate, name and type').click();
        await visible(page, 'Second station').click();
        await button(page, 'Save changes').click();
        await until(async () => (await sbVan(4)).stationId === SB_ST2 || null, 30_000, 'the move');
      }
      await until(async () => (await banner().count()) === 0 || null, 15_000, `the "has it now" banner to go after the ${then}`);
    }
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('cause 3b (5): the van page shows the review right after it is finished, without a reload', async () => {
  await sbWorld();
  const { ctx, page, errors } = await sbPage(SB_MGR);
  try {
    // The van page seen before the review, then the check.
    await page.goto(`${URL0}/vehicle/${SB_VAN(5)}`);
    await visible(page, 'No damage on record').waitFor({ timeout: 60_000 });
    await page.goto(`${URL0}/check/${SB_K}`);
    await button(page, 'Damage').click();
    await button(page, 'Finish review').click();
    await button(page, 'Change the review').waitFor({ timeout: 30_000 });
    // To the van the way a manager would: Fleet, then the van.
    await tab(page, 'Fleet').click();
    await visible(page, 'B-SB 5').click();
    await page.locator('text=/front bumper/i >> visible=true').first().waitFor({ timeout: 5_000 });
    assert.equal(await visible(page, 'No damage on record').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// Blind test round 1 of cause 3b (27 Nov 2026): what the tester found, each as a test first.
test('cause 3b, round 1, F01: a van made free offline in a second tab, from the person page, waits visibly, survives an offline reload, goes through once', async () => {
  await sbWorld();
  const a = await sbPage(SB_MGR);
  // The second tab of the same browser: the first one sends what waits (the tester had two tabs).
  const page = await a.ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await page.goto(`${URL0}/person/${SB_DEV.uid}`);
    await visible(page, 'B-SB 3 ›').click();
    await button(page, 'Make the van free').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    await a.ctx.setOffline(true);
    await button(page, 'Make the van free').click();
    await button(page, 'Tap again: the van becomes free').click();
    // Waiting, visibly, in place of the button; the strip says there's no connection (not "Sending").
    await visible(page, 'A change to who has this van is waiting to be sent').waitFor({ timeout: 30_000 });
    await visible(page, 'Waiting to be sent').waitFor({ timeout: 10_000 });
    assert.equal(await button(page, 'Make the van free').count(), 0, 'not offered again while it waits');
    await page.locator('text=/No connection/ >> visible=true').first().waitFor({ timeout: 15_000 });
    assert.equal(await page.locator('text=/^Sending/ >> visible=true').count(), 0, 'not "Sending" without a connection');
    // Reloaded without a connection: still there.
    await page.reload();
    await visible(page, 'Make B-SB 3 free').waitFor({ timeout: 60_000 });
    assert.equal(await button(page, 'Make the van free').count(), 0);
    await a.ctx.setOffline(false);
    await until(async () => (await sbVan(3)).assignedTo == null || null, 60_000, 'the van to become free');
    await page.waitForTimeout(3000);
    const dev = (await db.doc(`orgs/${SB_ORG}/assignments/sbA3`).get()).data();
    assert.equal(dev.endReason, 'ended');
    const all = await db.collection(`orgs/${SB_ORG}/assignments`).where('vehicleId', '==', SB_VAN(3)).get();
    assert.equal(all.size, 1, 'nothing else happened to the van');
    await until(async () => (await visible(page, 'Make B-SB 3 free').count()) === 0 || null, 30_000, 'the waiting item to go');
    assert.deepEqual([...errors, ...a.errors], []);
  } finally { await a.ctx.close(); }
});

test('cause 3b, round 1, F03: the question about a give that waited has Cancel, which changes nothing', async () => {
  await sbWorld();
  const { ctx, page, errors } = await sbPage(SB_MGR);
  try {
    await page.goto(`${URL0}/vehicle/${SB_VAN(2)}`);
    await button(page, 'Give to someone else').click();
    await visible(page, SB_BEN.name).waitFor({ timeout: 30_000 });
    await page.waitForTimeout(3000);
    await ctx.setOffline(true);
    await visible(page, SB_BEN.name).click();
    await visible(page, 'Saved on this phone. It goes through by itself, you don\'t need to do it again.').waitFor({ timeout: 30_000 });
    await sbGive(2, SB_ALI, 'sbA2b');
    await ctx.setOffline(false);
    await visible(page, 'Ali Driver has this van now. Give it to Ben Driver anyway?').waitFor({ timeout: 90_000 });
    assert.equal(await button(page, 'Remove').count(), 0, 'Cancel, not Remove');
    assert.equal(await button(page, 'Try again').count(), 0);
    await button(page, 'Cancel').click();
    await until(async () => (await visible(page, 'Ali Driver has this van now').count()) === 0 || null, 30_000, 'the question to go');
    await page.waitForTimeout(3000);
    assert.equal((await sbVan(2)).assignedTo.driverId, SB_ALI.uid, 'nothing changed');
    const ben = await db.collection(`orgs/${SB_ORG}/assignments`).where('vehicleId', '==', SB_VAN(2)).where('driverId', '==', SB_BEN.uid).get();
    assert.equal(ben.size, 0, 'not given to Ben');
    await visible(page, SB_ALI.name).waitFor({ timeout: 10_000 });
    assert.equal(await visible(page, 'A change to who has this van').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('cause 3b, round 1, F02: a fleet manager retiring a van they just gave out: "has it now" goes at the tap, not after a reload', async () => {
  await sbWorld();
  const { ctx, page, errors } = await sbPage(SB_MGR);
  const banner = () => page.locator('text=/has B-SB 5 now/ >> visible=true');
  try {
    await page.goto(`${URL0}/vehicle/${SB_VAN(5)}`);
    await button(page, 'Give to a driver').click();
    await visible(page, SB_ALI.name).click();
    await banner().waitFor({ timeout: 60_000 });
    await tab(page, 'Details').click();
    await button(page, 'Retire van').click();
    await button(page, 'Tap again to retire').click();
    // Looked at 3 s after the tap, as the tester did: gone, whether or not the server has answered yet.
    await until(async () => (await banner().count()) === 0 || null, 3000, 'the banner to go within 3 s of the tap');
    await until(async () => (await sbVan(5)).retired === true || null, 30_000, 'the retire');
    await page.waitForTimeout(2000);
    assert.equal(await banner().count(), 0, 'and it doesn\'t come back');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('cause 3b (1), online: a give or make-free from a page that missed a change asks on the screen; "Give it anyway" goes through, Cancel changes nothing', async () => {
  await sbWorld();
  const { ctx, page, errors } = await sbPage(SB_MGR);
  try {
    await page.goto(`${URL0}/vehicle/${SB_VAN(1)}`);
    await button(page, 'Give to someone else').click();
    await visible(page, SB_DEV.name).waitFor({ timeout: 30_000 });
    // The page stops hearing about changes, so it shows Ben while someone gives the van to Cem: its live updates are
    // cut (the stream open now keeps going, so the connection drops for a moment and the new one is refused).
    await page.route('**/google.firestore.v1.Firestore/Listen/**', (r) => r.abort());
    await ctx.setOffline(true);
    await page.waitForTimeout(1500);
    await ctx.setOffline(false);
    await page.waitForTimeout(3000);
    await sbGive(1, SB_CEM, 'sbA1c');
    await visible(page, SB_DEV.name).click();
    await visible(page, 'Cem Driver has this van now. Give it to Dev Driver anyway?').waitFor({ timeout: 60_000 });
    assert.equal((await sbVan(1)).assignedTo.driverId, SB_CEM.uid, 'nothing changed yet');
    assert.equal(await button(page, 'Try again').count(), 0);
    await button(page, 'Give it anyway').click();
    await until(async () => (await sbVan(1)).assignedTo?.driverId === SB_DEV.uid || null, 60_000, 'the van to go to Dev');
    assert.equal((await db.doc(`orgs/${SB_ORG}/assignments/sbA1c`).get()).data().endReason, 'reassigned');
    // Still not hearing: someone gives it to Ben, and the manager makes it free from the page that shows Dev.
    await sbGive(1, SB_BEN, 'sbA1d');
    await button(page, 'Make the van free').click();
    await button(page, 'Tap again: the van becomes free').click();
    await visible(page, 'Ben Driver has this van now. Make it free anyway?').waitFor({ timeout: 60_000 });
    await button(page, 'Make it free anyway').waitFor({ timeout: 5000 });
    await button(page, 'Cancel').click();
    await page.waitForTimeout(3000);
    assert.equal((await sbVan(1)).assignedTo?.assignmentId, 'sbA1d', 'Cancel changed nothing');
    assert.equal((await db.doc(`orgs/${SB_ORG}/assignments/sbA1d`).get()).data().end, null);
    await page.unroute('**/google.firestore.v1.Firestore/Listen/**');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// Blind test round 2 of cause 3b (27 Nov 2026).
test('cause 3b, round 2, F01: a licence check saved offline: back online, it is sent and the "No connection" strip goes within 10 s', async () => {
  await sbWorld();
  const { ctx, page, errors } = await sbPage(SB_MGR);
  try {
    await page.goto(`${URL0}/person/${SB_CEM.uid}`);
    await button(page, 'Record a licence check').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    await ctx.setOffline(true);
    await button(page, 'Record a licence check').click();
    await button(page, 'Save the check').click();
    await visible(page, 'Waiting to be sent').waitFor({ timeout: 30_000 });
    assert.equal(await button(page, 'Record a licence check').count(), 0, 'not offered again while it waits');
    // Long enough offline for the tries to back off as far as they go.
    await page.waitForTimeout(20_000);
    await ctx.setOffline(false);
    const t0 = Date.now();
    await until(async () => ((await db.doc(`orgs/${SB_ORG}/driverRecords/${SB_CEM.uid}`).get()).data()?.checks || []).length === 1 || null, 10_000, 'the check within 10 s');
    await until(async () => (await page.locator('text=/No connection/ >> visible=true').count()) === 0 || null, Math.max(1000, 10_000 - (Date.now() - t0)), 'the strip to go within 10 s');
    await until(async () => (await visible(page, 'Waiting to be sent').count()) === 0 || null, 10_000, 'the waiting text to go');
    console.log(`licence check sent and strip gone ${Date.now() - t0} ms after the connection came back`);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('cause 3b, round 2, F03: an incident added offline says it waits and can\'t be changed until it\'s through; it arrives once', async () => {
  await sbWorld();
  const { ctx, page, errors } = await sbPage(SB_MGR);
  try {
    await page.goto(`${URL0}/person/${SB_CEM.uid}`);
    await button(page, 'Add an incident').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    await ctx.setOffline(true);
    await button(page, 'Add an incident').click();
    await page.getByLabel('What happened').fill('Parking fine, stale test');
    await button(page, 'Add the incident').dblclick();
    await visible(page, 'Parking fine, stale test').waitFor({ timeout: 30_000 });
    await visible(page, 'Waiting to be sent').waitFor({ timeout: 10_000 });
    const row = () => page.locator('[role=button]:has-text("Parking fine, stale test") >> visible=true');
    assert.equal(await row().count(), 0, 'not offered for changing while it waits');
    await ctx.setOffline(false);
    await until(async () => (await db.collection(`orgs/${SB_ORG}/incidents`).where('driverId', '==', SB_CEM.uid).get()).size === 1 || null, 60_000, 'the incident to arrive');
    await until(async () => (await visible(page, 'Waiting to be sent').count()) === 0 || null, 30_000, 'the waiting text to go');
    await row().first().waitFor({ timeout: 10_000 });
    await page.waitForTimeout(2000);
    assert.equal((await db.collection(`orgs/${SB_ORG}/incidents`).where('driverId', '==', SB_CEM.uid).get()).size, 1, 'once');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('cause 3b, round 2, F02: the driver whose van was given to someone else is told in the app too', async () => {
  await sbWorld();
  // Ben has B-SB 1 now (the online test above gave it back to him); the manager gives it to Cem.
  const m = await sbPage(SB_MGR);
  try {
    await m.page.goto(`${URL0}/vehicle/${SB_VAN(1)}`);
    await button(m.page, 'Give to someone else').click();
    await visible(m.page, SB_CEM.name).click();
    await until(async () => (await sbVan(1)).assignedTo?.driverId === SB_CEM.uid || null, 60_000, 'the van to go to Cem');
  } finally { await m.ctx.close(); }
  const { ctx, page, errors } = await sbPage(SB_BEN);
  try {
    await visible(page, 'B-SB 1 isn\'t yours any more').waitFor({ timeout: 60_000 });
    await visible(page, 'It was given to another driver.').waitFor({ timeout: 10_000 });
    assert.equal(await visible(page, SB_CEM.name).count(), 0, 'without the other driver\'s name');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('cause 3b, round 2, F05: a person page opened without a connection never says the person left the company', async () => {
  await sbWorld();
  const { ctx, page, errors } = await sbPage(SB_MGR);
  try {
    await page.waitForTimeout(3000);
    await ctx.setOffline(true);
    await page.goto(`${URL0}/person/${SB_BEN.uid}`).catch(() => {});
    await page.waitForTimeout(6000);
    assert.equal(await visible(page, 'Left the company').count(), 0);
    assert.equal(await visible(page, 'is no longer in').count(), 0);
    await ctx.setOffline(false);
    await visible(page, SB_BEN.name).waitFor({ timeout: 60_000 });
    assert.equal(await visible(page, 'Left the company').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// Blind test, 27 Nov 2026 (cause 3b, rounds 1 and 3): a slow second tap on "Tap again to retire" did nothing, because the
// button had gone back after 3 s. Product owner: fix the buttons, don't wait longer.
test('a confirmation waits for the second tap however slow it comes, and Cancel beside it changes nothing', async () => {
  await sbWorld();
  const { ctx, page, errors } = await sbPage(SB_MGR);
  try {
    // B-SB 1 is Cem's now (the test above).
    await page.goto(`${URL0}/vehicle/${SB_VAN(1)}`);
    await button(page, 'Make the van free').click();
    await page.waitForTimeout(6000);
    await button(page, 'Tap again: the van becomes free').waitFor({ timeout: 5000 });
    await button(page, 'Cancel').click();
    await button(page, 'Make the van free').waitFor({ timeout: 5000 });
    await page.waitForTimeout(1000);
    assert.equal((await sbVan(1)).assignedTo?.driverId, SB_CEM.uid, 'Cancel changed nothing');
    await button(page, 'Make the van free').click();
    await page.waitForTimeout(6000);
    await button(page, 'Tap again: the van becomes free').click();
    await until(async () => (await sbVan(1)).assignedTo == null || null, 30_000, 'the van to become free after a slow second tap');
    await tab(page, 'Details').click();
    await button(page, 'Retire van').click();
    await page.waitForTimeout(6000);
    await button(page, 'Tap again to retire').click();
    await until(async () => (await sbVan(1)).retired === true || null, 30_000, 'the retire after a slow second tap');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// ---------- 27 Nov 2026: the app creator stuck on "The plan has ended" while viewing a company as a manager ----------
// The product owner opened a company that signed up with Stripe's test keys and looked at it as a manager. Its plan had
// ended, so the payment screen came instead of the tabs, without the strip that has "Back to me"; View as is kept on the
// account, so signing out and in led back to the same screen.
test('the app creator viewing a company whose plan ended as a manager gets back to their own company from that screen', async () => {
  const now = Date.now();
  const CR = { email: 'casey.gate@example.com', password: 'gate-pass-1', name: 'Casey Creator' };
  CR.uid = (await auth.createUser({ email: CR.email, password: CR.password, displayName: CR.name })).uid;
  await auth.setCustomUserClaims(CR.uid, { creator: true });
  const own = 'gateOwnOrg', gate = 'gateOrg', gst = 'gateSt';
  const b = db.batch();
  // Payments on with Stripe's test keys: companies that signed up through Stripe wait for their plan.
  b.set(db.doc('config/payments'), { mode: 'test', publishableKey: 'pk_test_gate' });
  b.set(db.doc(`orgs/${own}`), { name: 'Creator Home', createdBy: CR.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
  b.set(db.doc(`orgs/${own}/members/${CR.uid}`), { role: 'owner', stationIds: [], email: CR.email, name: CR.name, joinedAt: now });
  b.set(db.doc(`orgs/${gate}`), { name: 'Fairy Test', createdBy: 'someoneElse', createdAt: now - 90 * 86400_000, stationsReady: true, aiTier: 'quick',
    billing: { via: 'stripe', status: 'canceled', plan: 'pro', interval: 'month', cancelAt: now - 60 * 86400_000, periodEnd: now - 60 * 86400_000 } });
  b.set(db.doc(`orgs/${gate}/stations/${gst}`), { name: 'Fairy station', code: 'DFT1', createdAt: now });
  b.set(db.doc(`users/${CR.uid}`), { orgIds: [own], orgId: own, email: CR.email, name: CR.name, viewAs: { org: gate, role: 'manager', st: gst } });
  await b.commit();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await signIn(page, CR);
    await visible(page, 'The plan has ended').waitFor({ timeout: 60_000 });
    await visible(page, 'Fairy Test').waitFor({ timeout: 10_000 });
    // The way back is on that screen.
    await button(page, 'Back to me').click();
    await until(async () => (await db.doc(`users/${CR.uid}`).get()).data().viewAs == null || null, 60_000, 'View as to end');
    await visible(page, 'Creator Home').waitFor({ timeout: 60_000 });
    assert.equal(await visible(page, 'The plan has ended').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
    await db.doc('config/payments').delete();
  }
});

// ---------- Blind test, 26 Nov 2026, cause 2b (B1, B2): the driver link on People ----------
test('cause 2b (B1, B2): a fleet manager sees the driver link with Share and Make a new link; a new one is asked first and replaces the old', async () => {
  await rwWorld();
  // Made with the company (the trigger), without anyone asking for it.
  const first = await until(async () => (await db.doc(`orgs/${RW_ORG}/links/drivers`).get()).data() || null, 60_000, 'the driver link of the company');
  const { ctx, page, errors } = await rwPage(RW_MGR);
  try {
    await page.goto(`${URL0}/people`);
    await visible(page, 'Driver sign-up link').waitFor({ timeout: 60_000 });
    await visible(page, first.token).waitFor({ timeout: 30_000 });
    await button(page, 'Share').waitFor({ timeout: 10_000 });
    assert.equal(await button(page, 'Make the driver link').count(), 0);
    await button(page, 'Make a new link').click();
    await visible(page, 'The old link stops working at once, for every station.').waitFor({ timeout: 10_000 });
    // Cancel changes nothing.
    await button(page, 'Cancel').click();
    assert.equal((await db.doc(`orgs/${RW_ORG}/links/drivers`).get()).data().token, first.token);
    await button(page, 'Make a new link').click();
    await visible(page, 'The old link stops working at once, for every station.').waitFor({ timeout: 10_000 });
    await button(page, 'Make a new link').click();
    const next = await until(async () => { const l = (await db.doc(`orgs/${RW_ORG}/links/drivers`).get()).data(); return l?.token !== first.token ? l : null; }, 30_000, 'the new link');
    await visible(page, next.token).waitFor({ timeout: 30_000 });
    await visible(page, 'Made by Rita Manager').waitFor({ timeout: 10_000 });
    assert.equal((await db.doc(`companyLinks/${first.token}`).get()).data().active, false);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// Blind tester, round 2 on #54 (F01): the manager saw no flag of a km typed lower than the van's. It's in Review.
test('cause 2b (B4, F01): a km typed lower than the van\'s shows in the manager\'s Review with both numbers', async () => {
  await rwWorld();
  await db.doc(`orgs/${RW_ORG}/vehicles/${RW_V1}`).update({ kmLower: { typed: 48200, kept: 50000, at: Date.now(), by: RW_ADA.uid } });
  const { ctx, page, errors } = await rwPage(RW_MGR);
  try {
    await page.goto(`${URL0}/review`);
    // (28 Dec 2026, the new Review: who and which van on the first line, both numbers on the second.)
    const row = page.locator('[data-testid="review-row"] >> visible=true').filter({ hasText: 'Km typed lower: 48,200 (van has 50,000)' }).first();
    await row.waitFor({ timeout: 60_000 });
    assert.match(await row.innerText(), /Ada Driver – RW 1/);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
  await db.doc(`orgs/${RW_ORG}/vehicles/${RW_V1}`).update({ kmLower: FieldValue.delete() });
});

// ---------- Product owner, 2026-12-23: the driver's van page (photos first, drop-off the way of the pick-up) ----------
// A company of its own: a driver where drivers pick up vans themselves, their fleet manager, and two vans.
const DP_ORG = 'dpOrg1', DP_ST = 'dpSt1', DP_VAN = 'dpVan1', DP_FREE = 'dpVan2';
const DP_DRIVER = { email: 'pia.photos@example.com', password: 'pickup-pass-1', name: 'Pia Photos' };
const DP_MANAGER = { email: 'mira.manager@example.com', password: 'pickup-pass-2', name: 'Mira Manager' };
let dpReady = null;
function dpWorld() {
  dpReady ??= (async () => {
    const now = Date.now();
    const b = db.batch();
    b.set(db.doc(`orgs/${DP_ORG}`), { name: 'Pickup DSP', createdBy: OWNER.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
    b.set(db.doc(`orgs/${DP_ORG}/stations/${DP_ST}`), { name: 'Pickup station', code: 'DPU1', createdAt: now, selfAssign: true, selfAssignBy: DP_MANAGER.name, selfAssignAt: now });
    for (const [p, role] of [[DP_DRIVER, 'driver'], [DP_MANAGER, 'manager']]) {
      const u = await auth.createUser({ email: p.email, password: p.password, displayName: p.name });
      p.uid = u.uid;
      b.set(db.doc(`orgs/${DP_ORG}/members/${p.uid}`), { role, stationIds: [DP_ST], email: p.email, name: p.name, joinedAt: now });
      b.set(db.doc(`users/${p.uid}`), { orgIds: [DP_ORG], orgId: DP_ORG, email: p.email, name: p.name });
    }
    for (const [id, plate] of [[DP_VAN, 'QUIET 10'], [DP_FREE, 'QUIET 11']]) {
      b.set(db.doc(`orgs/${DP_ORG}/vehicles/${id}`), { name: '', plate, cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', stationId: DP_ST, createdAt: now, createdBy: OWNER.uid, scanId: null });
    }
    await b.commit();
  })();
  return dpReady;
}
/** The manager gives the driver QUIET 10 and asks for the pick-up photos or video, as assignVan does. */
let dpGiven = null;
function dpGive() {
  dpGiven ??= (async () => {
    await dpWorld();
    const now = Date.now();
    await db.doc(`orgs/${DP_ORG}/assignments/dpA1`).set({ vehicleId: DP_VAN, vehicleName: 'QUIET 10', plate: 'QUIET 10', driverId: DP_DRIVER.uid, driverName: DP_DRIVER.name, stationId: DP_ST,
      start: now, end: null, startedBy: DP_MANAGER.uid, startedByName: DP_MANAGER.name, endedBy: null, endedByName: null, endReason: null, createdAt: now, pickupRequested: true });
    await db.doc(`orgs/${DP_ORG}/vehicles/${DP_VAN}`).update({ assignedTo: { assignmentId: 'dpA1', driverId: DP_DRIVER.uid, since: now, kmStart: null, kmEnd: null } });
  })();
  return dpGiven;
}
/** The pick-up is done, noted on the van as the server does it ('photos' or 'video'). */
const dpPickedUp = (how) => db.doc(`orgs/${DP_ORG}/vehicles/${DP_VAN}`).update({ 'assignedTo.pickup': how });
async function dpPage(who) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await signIn(page, who);
  await visible(page, 'Account').waitFor({ timeout: 60_000 });
  return { ctx, page, errors };
}
/** Buttons and texts on the screen, counted: by exact words or a pattern. */
const buttons = (page, words) => page.locator(`[role=button] >> text=${words} >> visible=true`);
const words = (page, w) => page.locator(`text=${w} >> visible=true`);
const PHOTOS_PICKUP = '/^Take the \\d+ pick-up photos$/', PHOTOS_DROP = '/^Drop off with \\d+ photos$/';

test('A1: a driver picking up a van is offered the photos first; the video is behind "More options"', async () => {
  await dpWorld();
  const { ctx, page, errors } = await dpPage(DP_DRIVER);
  try {
    // By the number plate (no van yet).
    await button(page, 'Pick up a van').waitFor({ timeout: 60_000 });
    await button(page, 'Pick up a van').click();
    await page.getByPlaceholder('B-XY 123').first().fill('QUIET 11');
    await button(page, 'Find the van').click();
    await button(page, 'Take the photos to pick it up').waitFor({ timeout: 60_000 });
    assert.equal(await buttons(page, '"Record a video instead"').count(), 0, 'plate page: no video button yet');
    await button(page, 'More options').click();
    await button(page, 'Record a video instead').waitFor({ timeout: 10_000 });
    // Given by the manager: the card on the Vans tab, then on the van's page.
    await dpGive();
    for (const url of ['/', `/vehicle/${DP_VAN}`]) {
      await page.goto(URL0 + url);
      await buttons(page, PHOTOS_PICKUP).first().waitFor({ timeout: 60_000 });
      assert.equal(await buttons(page, '"Record the pick-up video"').count(), 0, `${url}: no video button yet`);
      await button(page, 'More options').click();
      await button(page, 'Record the pick-up video').waitFor({ timeout: 10_000 });
    }
    // The history under "Drivers" doesn't offer them a video either.
    await tab(page, 'Drivers').click();
    await visible(page, 'No pick-up video or photos yet.').waitFor({ timeout: 30_000 });
    assert.equal(await buttons(page, '"Add a pick-up video"').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('A2, A3: "Drop off" comes only after the pick-up, and only the way it was done: photos or a video', async () => {
  await dpGive();
  const { ctx, page, errors } = await dpPage(DP_DRIVER);
  try {
    await page.goto(`${URL0}/vehicle/${DP_VAN}`);
    await visible(page, 'Take the pick-up video or photos').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(2000);
    assert.equal(await words(page, '"Drop off"').count(), 0, 'no drop-off before the pick-up');
    assert.equal(await buttons(page, PHOTOS_DROP).count() + await buttons(page, '"Drop off with a video"').count(), 0);
    // Picked up with photos: photos only.
    await dpPickedUp('photos');
    await visible(page, 'You picked it up with photos, so drop it off with photos too.').waitFor({ timeout: 30_000 });
    await buttons(page, PHOTOS_DROP).first().waitFor({ timeout: 10_000 });
    assert.equal(await buttons(page, '"Drop off with a video"').count(), 0);
    assert.equal(await buttons(page, '"More options"').count(), 0);
    // Picked up with a video: a video only, also by the camera's link.
    await dpPickedUp('video');
    await button(page, 'Drop off with a video').waitFor({ timeout: 30_000 });
    assert.equal(await buttons(page, PHOTOS_DROP).count(), 0);
    await page.goto(`${URL0}/scan/${DP_VAN}?handover=dropoff`);
    await visible(page, 'You picked it up with a video, so drop it off with a video too.').waitFor({ timeout: 60_000 });
    assert.equal(await page.getByRole('button', { name: 'Take photo 1', exact: true }).count(), 0, 'no camera');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('A4, A5, A6: the driver\'s van page has no "Start scanning", no damage checks, no gallery photos, no walk-around list', async () => {
  await dpGive();
  await dpPickedUp('photos');
  const { ctx, page, errors } = await dpPage(DP_DRIVER);
  try {
    await page.goto(`${URL0}/vehicle/${DP_VAN}`);
    await buttons(page, PHOTOS_DROP).first().waitFor({ timeout: 60_000 });
    await tab(page, 'Details').waitFor({ timeout: 30_000 });
    await page.waitForTimeout(2000);
    assert.equal(await buttons(page, '"Start scanning"').count(), 0);
    assert.equal(await words(page, '"Damage checks"').count(), 0);
    assert.equal(await buttons(page, '"Check photos from your library"').count(), 0);
    assert.equal(await words(page, '"Walk-arounds"').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('A7: the fleet manager keeps them on the van page, and the driver keeps "Start scanning" on the Vans tab', async () => {
  await dpGive();
  await dpPickedUp('photos');
  const m = await dpPage(DP_MANAGER);
  try {
    await m.page.goto(`${URL0}/vehicle/${DP_VAN}`);
    await button(m.page, 'Start scanning').waitFor({ timeout: 60_000 });
    await words(m.page, '"Damage checks"').first().waitFor({ timeout: 30_000 });
    await button(m.page, 'Check photos from your library').waitFor({ timeout: 10_000 });
    await words(m.page, '"Walk-arounds"').first().waitFor({ timeout: 10_000 });
    assert.deepEqual(m.errors, []);
  } finally { await m.ctx.close(); }
  const d = await dpPage(DP_DRIVER);
  try {
    await button(d.page, 'Start scanning').waitFor({ timeout: 60_000 });
    assert.deepEqual(d.errors, []);
  } finally { await d.ctx.close(); }
});

// The van's history kept short (product owner, 24 Dec 2026, after two looks: "still feels a bit crowded"): A1–A4.
const HC_ORG = 'hcOrg1', HC_ST = 'hcSt1', HC_VAN = 'hcVan1';
const HC_MANAGER = { email: 'hanna.history@example.com', password: 'history-pass-1', name: 'Hanna Manager' };
const HC_ALI = { email: 'ali.history@example.com', password: 'history-pass-2', name: 'Ali Calm' };
const HC_BEA = { email: 'bea.history@example.com', password: 'history-pass-3', name: 'Bea Calm' };
/** A clock time some days ago (the test and the browser run in one time zone). */
const daysAgo = (days, h, m) => { const d = new Date(); d.setDate(d.getDate() - days); d.setHours(h, m, 0, 0); return d.getTime(); };
let hcReady;
function hcWorld() {
  hcReady ??= (async () => {
    const now = Date.now();
    for (const p of [HC_MANAGER, HC_ALI, HC_BEA]) p.uid = (await auth.createUser({ email: p.email, password: p.password, displayName: p.name })).uid;
    const b = db.batch();
    b.set(db.doc(`orgs/${HC_ORG}`), { name: 'Calm DSP', createdBy: HC_MANAGER.uid, createdAt: now, stationsReady: true, aiTier: 'quick', aiCompare: false });
    b.set(db.doc(`orgs/${HC_ORG}/stations/${HC_ST}`), { name: 'Calm station', code: 'DHC1', createdAt: now });
    for (const [p, role] of [[HC_MANAGER, 'manager'], [HC_ALI, 'driver'], [HC_BEA, 'driver']]) {
      b.set(db.doc(`orgs/${HC_ORG}/members/${p.uid}`), { role, stationIds: [HC_ST], email: p.email, name: p.name, joinedAt: now });
      b.set(db.doc(`users/${p.uid}`), { orgIds: [HC_ORG], orgId: HC_ORG, email: p.email, name: p.name });
    }
    b.set(db.doc(`orgs/${HC_ORG}/names/${HC_MANAGER.uid}`), { name: HC_MANAGER.name, at: now });
    b.set(db.doc(`orgs/${HC_ORG}/vehicles/${HC_VAN}`), { name: '', plate: 'CALM 1', cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', fuel: 'diesel',
      stationId: HC_ST, createdAt: now, createdBy: HC_MANAGER.uid, scanId: null, assignedTo: { assignmentId: 'hcNow', driverId: HC_ALI.uid, since: daysAgo(1, 7, 0), kmStart: null, kmEnd: null } });
    const handover = (id, p, start, end, more = {}) => b.set(db.doc(`orgs/${HC_ORG}/assignments/${id}`), {
      vehicleId: HC_VAN, vehicleName: 'CALM 1', plate: 'CALM 1', driverId: p.uid, driverName: p.name, stationId: HC_ST, start, end,
      startedBy: HC_MANAGER.uid, startedByName: HC_MANAGER.name, endedBy: end ? p.uid : null, endedByName: end ? p.name : null,
      endReason: end ? 'dropped off' : null, createdAt: start, ...more });
    const walk = (id, by, at) => b.set(db.doc(`orgs/${HC_ORG}/walkarounds/${id}`), { vehicleId: HC_VAN, vehicleName: 'CALM 1', cls: 'large_van', stationId: HC_ST,
      source: 'camera', createdAt: at, createdBy: by.uid, totalMs: null, frames: 1, taken: 1, skipped: 0, retakes: 0, photos: [{ n: 1, label: 'Front', w: 900, h: 1200, takenAt: at }] });
    handover('hcNow', HC_ALI, daysAgo(1, 7, 0), null, { startWalkId: 'hcW1' });
    walk('hcW1', HC_ALI, daysAgo(1, 7, 12));
    handover('hcKm', HC_BEA, daysAgo(2, 6, 45), daysAgo(2, 17, 31), { kmStart: 47840, kmEnd: 47980, startWalkId: 'hcW2', endWalkId: 'hcW3' });
    walk('hcW2', HC_BEA, daysAgo(2, 6, 50));
    walk('hcW3', HC_BEA, daysAgo(2, 17, 30));
    handover('hcFreed', HC_ALI, daysAgo(3, 7, 0), daysAgo(3, 18, 5), { startWalkId: 'hcW4', endedBy: HC_MANAGER.uid, endedByName: HC_MANAGER.name, endReason: 'ended' });
    walk('hcW4', HC_ALI, daysAgo(3, 7, 6));
    // Overnight. Its pick-up photos were added by the manager (Bea can't read them); its drop-off video has no
    // createdAt, so the list the app keeps loaded (newest 500 by createdAt) doesn't hold it, as with an old one.
    handover('hcNight', HC_BEA, daysAgo(5, 22, 0), daysAgo(4, 6, 0), { startWalkId: 'hcW5', endVideoId: 'hcV1' });
    walk('hcW5', HC_MANAGER, daysAgo(5, 22, 5));
    b.set(db.doc(`orgs/${HC_ORG}/videos/hcV1`), { vehicleId: HC_VAN, vehicleName: 'CALM 1', stationId: HC_ST, kind: 'dropoff', assignmentId: 'hcNight', late: false,
      by: HC_BEA.uid, byName: HC_BEA.name, recordedAt: daysAgo(4, 5, 55), durationMs: 20000, path: 'none', size: 1000, contentType: 'video/mp4', status: 'ready' });
    const spot = { photo: 0, photoLabel: 'Front', box: [0.3, 0.35, 0.5, 0.5], panel: 'front bumper', type: 'scratch', sizeCm: 6, conf: 0.8, mightBe: null,
      closeup: '', refPath: null, closeups: [], verdict: null, feedback: null, markPath: null };
    const said = { by: HC_MANAGER.uid, byName: HC_MANAGER.name, at: daysAgo(2, 18, 0) };
    b.set(db.doc(`orgs/${HC_ORG}/checks/hcK1`), { vehicleId: HC_VAN, vehicleName: 'CALM 1', cls: 'large_van', walkId: 'hcW3', createdBy: HC_BEA.uid, walkBy: HC_BEA.uid,
      stationId: HC_ST, tier: 'quick', model: 'test', photos: 1, spots: [spot], notVisible: [], missedNote: '', createdAt: daysAgo(2, 17, 40), status: 'reviewed',
      submittedAt: daysAgo(2, 17, 45), reviewedAt: said.at, review: { decisions: { 0: { damage: true, note: '', known: null, ...said } }, manual: [], ...said } });
    await b.commit();
  })();
  return hcReady;
}
async function hcPage(who, path) {
  const { ctx, page, errors } = await dpPage(who);
  await page.goto(URL0 + path);
  return { ctx, page, errors };
}
/** A day as the list writes it ("23 Dec"), from the browser's own formatting. */
const hcDay = (page, ms) => page.evaluate((x) => new Date(x).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), ms);
/** Waits until what `pick` takes from the history entries (one list of lines per entry, without the "›") is `want`. */
async function historyReads(page, want, pick = (rows) => rows) {
  let got = [];
  await until(async () => {
    got = pick((await page.locator('[data-testid="history-row"] >> visible=true').allInnerTexts())
      .map((x) => x.split('\n').map((l) => l.trim()).filter((l) => l && l !== '›')));
    return JSON.stringify(got) === JSON.stringify(want);
  }, 60_000, 'the history').catch(() => {});
  assert.deepEqual(got, want);
}
const proofLines = (rows) => rows.map((r) => r.filter((l) => /^(Pick-up|Drop-off)/.test(l)));
/** CALM 1's history as its station's manager opens it. */
async function hcManagerPage(fn) {
  await hcWorld();
  const { ctx, page, errors } = await hcPage(HC_MANAGER, `/vehicle/${HC_VAN}?tab=history`);
  try {
    await fn(page, await Promise.all([1, 2, 3, 4, 5].map((n) => hcDay(page, daysAgo(n, 12, 0)))));
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
}

test('A1: each history entry is the name with the km driven, or "Now" while the van is still with them', async () => {
  await hcManagerPage(async (page) => {
    // The first two lines; without km the second line is already the date.
    await historyReads(page, [['Ali Calm', 'Now'], ['Bea Calm', '140 km'], ['Ali Calm', false], ['Bea Calm', false]],
      (rows) => rows.map((r) => [r[0], /^(Now|[\d,.]+ km)$/.test(r[1] || '') ? r[1] : false]));
  });
});

test('A2: the date is written once, with start and end time; both dates for a night', async () => {
  await hcManagerPage(async (page, [d1, d2, d3, d4, d5]) => {
    await historyReads(page, [`${d1}, since 07:00`, `${d2}, 06:45 – 17:31`, `${d3}, 07:00 – 18:05`, `${d5}, 22:00 – ${d4}, 06:00`],
      (rows) => rows.map((r) => r.find((l) => /\d\d:\d\d/.test(l) && !/^(Pick-up|Drop-off)/.test(l))));
  });
});

test('A3: "Pick-up" and "Drop-off" carry the time the photos or video were taken, and a tap opens them', async () => {
  await hcManagerPage(async (page) => {
    await historyReads(page, [['Pick-up 07:12'], ['Pick-up 06:50', 'Drop-off 17:30'], ['Pick-up 07:06'], ['Pick-up 22:05', 'Drop-off 05:55']], proofLines);
    await button(page, 'Pick-up 07:12').click();
    await page.waitForURL(/\/walk\/hcW1$/);
    await page.goBack();
    await button(page, 'Drop-off 05:55').click();
    await page.waitForURL(/\/video\/hcV1$/);
  });
});

test('A4: another line only when something is unusual; who gave the van, the readings and the counts are gone', async () => {
  await hcManagerPage(async (page, [d1, d2, d3, d4, d5]) => {
    await historyReads(page, [
      ['Ali Calm', 'Now', `${d1}, since 07:00`, 'Pick-up 07:12'],
      ['Bea Calm', '140 km', `${d2}, 06:45 – 17:31`, 'Pick-up 06:50', 'Drop-off 17:30', '1 approved damage'],
      ['Ali Calm', `${d3}, 07:00 – 18:05`, 'Pick-up 07:06', 'Made free by Hanna Manager'],
      ['Bea Calm', `${d5}, 22:00 – ${d4}, 06:00`, 'Pick-up 22:05', 'Drop-off 05:55'],
    ]);
    for (const gone of ['Given by', 'In this time', 'km driven', 'This history is kept for good', 'Everyone who had this van']) {
      assert.equal(await words(page, gone).count(), 0, gone);
    }
  });
});

test('A1–A4 for the driver: the same short entries, on the van page as "You" and on their own page', async () => {
  await hcWorld();
  const ali = await hcPage(HC_ALI, `/vehicle/${HC_VAN}?tab=history`);
  try {
    const [d1, d3] = await Promise.all([1, 3].map((n) => hcDay(ali.page, daysAgo(n, 12, 0))));
    await historyReads(ali.page, [
      ['You', 'Now', `${d1}, since 07:00`, 'Pick-up 07:12'],
      ['You', `${d3}, 07:00 – 18:05`, 'Pick-up 07:06', 'Made free by Hanna Manager'],
    ]);
    assert.equal(await words(ali.page, 'The times you had this van').count(), 0);
    assert.deepEqual(ali.errors, []);
  } finally { await ali.ctx.close(); }
  const bea = await hcPage(HC_BEA, `/person/${HC_BEA.uid}?tab=vans`);
  try {
    const [d2, d4, d5] = await Promise.all([2, 4, 5].map((n) => hcDay(bea.page, daysAgo(n, 12, 0))));
    await historyReads(bea.page, [
      ['CALM 1', '140 km', `${d2}, 06:45 – 17:31`, 'Pick-up 06:50', 'Drop-off 17:30', '1 approved damage'],
      // Photos a manager added: the driver can't read them, so no time.
      ['CALM 1', `${d5}, 22:00 – ${d4}, 06:00`, 'Pick-up photos', 'Drop-off 05:55'],
    ]);
    assert.equal(await words(bea.page, 'Newest first. Kept for good.').count(), 0);
    assert.deepEqual(bea.errors, []);
  } finally { await bea.ctx.close(); }
});

test('A4: a finished entry with a pick-up but no drop-off says so, also after a manager made the van free', async () => {
  await hcWorld();
  const station = db.doc(`orgs/${HC_ORG}/stations/${HC_ST}`);
  // Finished without any photos: no drop-off was ever possible, so nothing to say about one.
  const bare = db.doc(`orgs/${HC_ORG}/assignments/hcBare`);
  await bare.set({ vehicleId: HC_VAN, vehicleName: 'CALM 1', plate: 'CALM 1', driverId: HC_BEA.uid, driverName: HC_BEA.name, stationId: HC_ST,
    start: daysAgo(6, 7, 0), end: daysAgo(6, 16, 0), startedBy: HC_MANAGER.uid, startedByName: HC_MANAGER.name, endedBy: HC_MANAGER.uid,
    endedByName: HC_MANAGER.name, endReason: 'ended', createdAt: daysAgo(6, 7, 0) });
  // Drivers drop vans off themselves at this station, so a missing drop-off is worth saying.
  await station.update({ selfAssign: true, selfAssignBy: HC_MANAGER.name, selfAssignAt: Date.now() });
  const said = (rows) => rows.map((r) => r.filter((l) => l.startsWith('No drop-off')));
  const line = ['No drop-off video or photos.'];
  try {
    const m = await hcPage(HC_MANAGER, `/vehicle/${HC_VAN}?tab=history`);
    try {
      // Newest first: still with Ali, dropped off, made free, dropped off overnight, made free without photos.
      await historyReads(m.page, [[], [], line, [], []], said);
      assert.equal(await button(m.page, 'Add the drop-off video').count(), 0, 'no extra button on these entries');
      assert.deepEqual(m.errors, []);
    } finally { await m.ctx.close(); }
    const ali = await hcPage(HC_ALI, `/vehicle/${HC_VAN}?tab=history`);
    try {
      await historyReads(ali.page, [[], line], said);
      assert.deepEqual(ali.errors, []);
    } finally { await ali.ctx.close(); }
  } finally {
    await station.update({ selfAssign: false });
    await bare.delete();
  }
});

test('A3: a driver can open the photos of a van they no longer have, from their own page', async () => {
  await hcWorld();
  // Bea doesn't have CALM 1 any more, so her entry for it opens nothing. Its links still have to work.
  const bea = await hcPage(HC_BEA, `/person/${HC_BEA.uid}?tab=vans`);
  try {
    const link = button(bea.page, 'Pick-up 06:50');
    await link.waitFor({ timeout: 60_000 });
    assert.equal(await link.isEnabled(), true, 'a screen reader must not be told the link is switched off');
    await link.click();
    await bea.page.waitForURL(/\/walk\/hcW2$/);
    assert.deepEqual(bea.errors, []);
  } finally { await bea.ctx.close(); }
});

/* ---------- After a drop-off the van isn't the driver's, also while the app's list is behind (map 4.16 to 4.18) ---------- */

// Blind tester, 27 Dec 2026: "You dropped off B-DS 105" and, 30 s later, still "Driver: You" with "Drop off" offered.
// Why the list was late that time isn't known, so these tests make it late for certain: the server's "done" is answered
// without changing anything, and the app's lists never hear of the drop-off.
const LATE_ORG = 'lateOrg1', LATE_ST = 'lateSt1', LATE_VAN = 'lateVan1';
const LATE_DRIVER = { email: 'lea.late@example.com', password: 'late-pass-1', name: 'Lea Late' };
let lateReady = null;
function lateWorld() {
  lateReady ??= (async () => {
    const now = Date.now();
    LATE_DRIVER.uid = (await auth.createUser({ email: LATE_DRIVER.email, password: LATE_DRIVER.password, displayName: LATE_DRIVER.name })).uid;
    const b = db.batch();
    b.set(db.doc(`orgs/${LATE_ORG}`), { name: 'Late DSP', createdBy: OWNER.uid, createdAt: now, stationsReady: true, aiTier: 'quick', aiCompare: false });
    b.set(db.doc(`orgs/${LATE_ORG}/stations/${LATE_ST}`), { name: 'Late station', code: 'DLT1', createdAt: now, selfAssign: true, selfAssignBy: OWNER.name, selfAssignAt: now });
    b.set(db.doc(`orgs/${LATE_ORG}/members/${LATE_DRIVER.uid}`), { role: 'driver', stationIds: [LATE_ST], email: LATE_DRIVER.email, name: LATE_DRIVER.name, joinedAt: now });
    b.set(db.doc(`users/${LATE_DRIVER.uid}`), { orgIds: [LATE_ORG], orgId: LATE_ORG, email: LATE_DRIVER.email, name: LATE_DRIVER.name });
    b.set(db.doc(`orgs/${LATE_ORG}/vehicles/${LATE_VAN}`), { name: '', plate: 'QUIET 20', cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', stationId: LATE_ST, createdAt: now, createdBy: OWNER.uid, scanId: null });
    await b.commit();
  })();
  return lateReady;
}
/** A new handover of the van to the driver, the one before closed first: picked up (`pickup`) or still to be (`requested`). */
let lateCount = 0;
async function lateGive({ pickup, requested } = {}) {
  await lateWorld();
  const now = Date.now(), van = db.doc(`orgs/${LATE_ORG}/vehicles/${LATE_VAN}`);
  const before = (await van.get()).data().assignedTo?.assignmentId;
  if (before) await db.doc(`orgs/${LATE_ORG}/assignments/${before}`).update({ end: now, endedBy: LATE_DRIVER.uid, endedByName: LATE_DRIVER.name, endReason: 'dropped off' });
  const id = `lateA${++lateCount}`;
  await db.doc(`orgs/${LATE_ORG}/assignments/${id}`).set({ vehicleId: LATE_VAN, vehicleName: 'QUIET 20', plate: 'QUIET 20', driverId: LATE_DRIVER.uid, driverName: LATE_DRIVER.name, stationId: LATE_ST,
    start: now, end: null, startedBy: OWNER.uid, startedByName: OWNER.name, endedBy: null, endedByName: null, endReason: null, createdAt: now, ...(requested ? { pickupRequested: true } : {}) });
  await van.update({ assignedTo: { assignmentId: id, driverId: LATE_DRIVER.uid, since: now, kmStart: null, kmEnd: null, ...(pickup ? { pickup } : {}) } });
}
/** The driver's phone, with its camera, and a server that answers "dropped off" while the data stays as it was. */
async function latePage() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', permissions: ['camera'], serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [], calls = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await ctx.route('**/dropOffVan', (r) => {
    if (r.request().method() !== 'POST') return r.continue();
    calls.push(r.request().postDataJSON()?.data);
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ result: { ok: true } }) });
  });
  await signIn(page, LATE_DRIVER);
  await visible(page, 'Account').waitFor({ timeout: 60_000 });
  return { ctx, page, errors, calls };
}
/** What on the van's page still says the van is the driver's. */
async function stillTheirs(page) {
  await page.waitForTimeout(3000);
  const still = [];
  if (await buttons(page, '/^Drop off/').count()) still.push('a "Drop off" button');
  if (await words(page, '"Drop off"').count()) still.push('the "Drop off" part');
  if (await words(page, '"You"').count()) still.push('"You" as its driver');
  return still;
}

test('A1, A2: after a drop-off with photos the van is gone from the driver\'s page and Vans tab, also while the list is behind', async () => {
  await lateGive({ pickup: 'photos' });
  const { ctx, page, errors, calls } = await latePage();
  try {
    await page.goto(`${URL0}/vehicle/${LATE_VAN}`);
    await buttons(page, PHOTOS_DROP).first().click({ timeout: 60_000 });
    await frameNow(page);
    await takePhotos(page);
    const send = page.locator('[role=button] >> text="Drop off QUIET 20" >> visible=true').first();
    await send.waitFor({ timeout: 30_000 });
    await send.dblclick(); // as the tester did
    await visible(page, 'You dropped off QUIET 20.').waitFor({ timeout: 120_000 });
    assert.ok(calls.length >= 1, 'the server was asked');
    const still = await stillTheirs(page);
    // A2: the Vans tab, without loading the app again.
    await tab(page, 'Vans').click();
    await page.waitForTimeout(3000);
    if (await words(page, '"Your van"').count()) still.push('"Your van" on the Vans tab');
    else if (!(await button(page, 'Pick up a van').count())) still.push('no "Pick up a van" on the Vans tab');
    assert.deepEqual(still, []);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('A1, A3: the same after a drop-off with a video; given the same van again, it shows as the driver\'s again', async () => {
  await lateGive({ pickup: 'video' });
  const { ctx, page, errors, calls } = await latePage();
  try {
    await page.goto(`${URL0}/vehicle/${LATE_VAN}`);
    const drop = button(page, 'Drop off with a video');
    await drop.waitFor({ timeout: 60_000 });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), drop.click()]);
    // The phone's camera app: any bytes do, the server (answered above) is what would look at them.
    await chooser.setFiles({ name: 'dropoff.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(4096, 1) });
    await visible(page, 'You dropped off QUIET 20.').waitFor({ timeout: 120_000 });
    assert.ok(calls.length >= 1, 'the server was asked');
    assert.deepEqual(await stillTheirs(page), []);
    // A3: the manager gives the van again (a new handover, asking for the pick-up as ever).
    await lateGive({ requested: true });
    await words(page, '"You"').first().waitFor({ timeout: 30_000 });
    await tab(page, 'Vans').click();
    await buttons(page, PHOTOS_PICKUP).first().waitFor({ timeout: 30_000 });
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

/* ---------- The new Review: To do and Done (product owner, 28 Dec 2026; qa/FEATURES.md 6.21 to 6.27) ---------- */
// A company of its own with one of everything the Review tab lists at station RV 1, and a second station with its
// own fleet manager and nothing to do.
const RV_ORG = 'rvOrg1', RV_ST = 'rvSt1', RV_ST2 = 'rvSt2';
const RV_OWNER = { email: 'olga.review@example.com', password: 'review-pass-1', name: 'Olga Owner' };
const RV_MGR = { email: 'mia.review@example.com', password: 'review-pass-2', name: 'Mia Manager' };
const RV_MGR2 = { email: 'max.review@example.com', password: 'review-pass-3', name: 'Max Manager' };
const RV_D1 = { email: 'dora.review@example.com', password: 'review-pass-4', name: 'Dora Driver' };
const RV_D2 = { email: 'finn.review@example.com', password: 'review-pass-5', name: 'Finn Driver' };
// The five follow-ups, each by a text only its row has.
const RV_FOLLOW = ['No pick-up video or photos', 'Warning light: Check engine', 'Tyre pressure: Front left looks low',
  '81 l is more than the 70 l tank holds.', 'Km typed lower: 30,100 (van has 30,450)'];
// The few words each one has under "Done", in the same order.
const RV_SHORT = ['No pick-up video', 'Check engine', 'Tyre pressure', 'Refuel 81 l', 'Km typed lower'];
const RV_COUNT = 8; // 2 to decide (a damage check, a sign-up), the 5 follow-ups, 1 due within 7 days.
const rvDoc = (path) => db.doc(`orgs/${RV_ORG}/${path}`);
/** A dashboard photo's tour of RV 2 with the engine light on, ended at `at`. */
const rvTour = (id, at) => rvDoc(`tours/${id}`).set({ driverId: RV_D2.uid, driverName: RV_D2.name, vehicleId: 'rvV2', vehicleName: 'RV 2', plate: 'RV 2', stationId: RV_ST,
  model: null, cls: 'large_van', fuel: 'diesel', assignmentId: null, start: { at: at - 3600_000, by: RV_D2.uid }, end: { at, by: RV_D2.uid }, endedHow: 'photo',
  refuel: null, km: 40, hours: 1, used: null, unit: null, warnings: ['Check engine'], createdAt: at - 3600_000, startAt: at - 3600_000 });
const rvProblem = (id, at) => rvDoc(`routineDone/${id}`).set({ routineId: 'rvRt', key: 'Tyre pressure', name: 'Tyre pressure', vehicleId: 'rvV2', vehicleName: 'RV 2', plate: 'RV 2',
  stationId: RV_ST, by: RV_D2.uid, byName: RV_D2.name, driverId: RV_D2.uid, ok: false, note: 'Front left looks low', path: null, at, createdAt: at });
const rvKm = (at) => ({ typed: 30100, kept: 30450, at, by: RV_D2.uid });
let rvReady = null, rvKmAt = 0;
function rvWorld() {
  rvReady ??= (async () => {
    const now = Date.now();
    rvKmAt = now - 3600_000;
    for (const p of [RV_OWNER, RV_MGR, RV_MGR2, RV_D1, RV_D2]) p.uid = (await auth.createUser({ email: p.email, password: p.password, displayName: p.name })).uid;
    const b = db.batch();
    b.set(db.doc(`orgs/${RV_ORG}`), { name: 'Review DSP', createdBy: RV_OWNER.uid, createdAt: now, stationsReady: true, aiTier: 'quick', aiCompare: false });
    b.set(rvDoc(`stations/${RV_ST}`), { name: 'Review station', code: 'DRV1', createdAt: now });
    b.set(rvDoc(`stations/${RV_ST2}`), { name: 'Other station', code: 'DRV2', createdAt: now + 1 });
    for (const [p, role, st] of [[RV_OWNER, 'owner', []], [RV_MGR, 'manager', [RV_ST]], [RV_MGR2, 'manager', [RV_ST2]], [RV_D1, 'driver', [RV_ST]], [RV_D2, 'driver', [RV_ST]]]) {
      b.set(rvDoc(`members/${p.uid}`), { role, stationIds: st, email: p.email, name: p.name, joinedAt: now });
      b.set(rvDoc(`names/${p.uid}`), { name: p.name, at: now });
      b.set(db.doc(`users/${p.uid}`), { orgIds: [RV_ORG], orgId: RV_ORG, email: p.email, name: p.name });
    }
    const van = (id, plate, extra = {}) => b.set(rvDoc(`vehicles/${id}`), { name: '', plate, cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', fuel: 'diesel',
      stationId: RV_ST, createdAt: now, createdBy: RV_OWNER.uid, scanId: null, ...extra });
    van('rvV1', 'RV 1', { assignedTo: { assignmentId: 'rvA1', driverId: RV_D1.uid, since: now - 3 * 3600_000, kmStart: null, kmEnd: null } });
    van('rvV2', 'RV 2', { assignedTo: { assignmentId: 'rvA2', driverId: RV_D2.uid, since: now - 3600_000, kmStart: null, kmEnd: null },
      todo: [{ id: 'rvRt2', key: 'Oil level', name: 'Oil level', photo: false, since: now - 5 * 3600_000, period: 'now' }] });
    van('rvV3', 'RV 3', { kmLower: rvKm(rvKmAt) });
    const asg = (id, vehicleId, plate, driver, start, extra = {}) => b.set(rvDoc(`assignments/${id}`), { vehicleId, vehicleName: plate, plate, driverId: driver.uid, driverName: driver.name,
      stationId: RV_ST, start, end: null, startedBy: RV_MGR.uid, startedByName: RV_MGR.name, endedBy: null, endedByName: null, endReason: null, createdAt: start, ...extra });
    // Given 3 hours ago and still no pick-up photos: a follow-up. (RV 2's driver was not asked for them.)
    asg('rvA1', 'rvV1', 'RV 1', RV_D1, now - 3 * 3600_000, { pickupRequested: true });
    asg('rvA2', 'rvV2', 'RV 2', RV_D2, now - 3600_000);
    b.set(rvDoc('purchases/rvP1'), { kind: 'fuel', status: 'done', vehicleId: 'rvV2', vehicleName: 'RV 2', plate: 'RV 2', stationId: RV_ST, vanFuel: 'diesel', tankL: 70,
      by: RV_D2.uid, byName: RV_D2.name, role: 'driver', vanDriverId: RV_D2.uid, notTheirVan: false,
      dash: { path: 'x', at: now - 3600_000, ai: null, confidence: null, readable: true, issue: null, done: true }, lastKm: null,
      card: { needed: false, expected: null, result: null, read: null, tries: 0, why: null, expired: null, at: null }, decision: null, receipt: null, parts: [], note: null,
      litres: 81, total: 130, currency: 'EUR', merchant: 'Shell', odometerKm: 12000, corrected: [], createdAt: now - 3600_000,
      flags: [{ key: 'litres', text: '81 l is more than the 70 l tank holds.', t: '{litres} l is more than the {tank} l tank holds.', v: { litres: 81, tank: 70 } }] });
    const check = { vehicleName: 'RV 1', cls: 'large_van', stationId: RV_ST, tier: 'quick', model: 'test', photos: 1, notVisible: [], missedNote: '' };
    const spot = { photo: 0, photoLabel: 'Front', box: [0.3, 0.35, 0.5, 0.5], panel: 'front bumper', type: 'scratch', sizeCm: 6, conf: 0.8, mightBe: null,
      closeup: '', refPath: null, closeups: [], verdict: { verdict: 'damage', reason: 'x', type: 'scratch', sizeCm: 6 }, feedback: null, markPath: null };
    b.set(rvDoc('checks/rvK1'), { ...check, vehicleId: 'rvV1', walkId: 'rvW1', createdBy: RV_D1.uid, walkBy: RV_D1.uid, spots: [spot],
      createdAt: now - 1800_000, status: 'submitted', submittedAt: now - 1700_000, review: null });
    b.set(rvDoc('checks/rvK2'), { ...check, vehicleId: 'rvV2', vehicleName: 'RV 2', walkId: 'rvW2', createdBy: RV_D2.uid, walkBy: RV_D2.uid, spots: [{ ...spot, verdict: null }],
      createdAt: now - 900_000, status: 'checking', submittedAt: null, review: null });
    b.set(rvDoc('checks/rvK3'), { ...check, vehicleId: 'rvV3', vehicleName: 'RV 3', walkId: 'rvW3', createdBy: RV_D2.uid, walkBy: RV_D2.uid, spots: [spot],
      createdAt: now - 2 * 86400_000, status: 'reviewed', submittedAt: now - 2 * 86400_000, reviewedAt: now - 86400_000,
      review: { decisions: { 0: { damage: true, note: '', by: RV_MGR.uid, byName: RV_MGR.name, at: now - 86400_000, known: null } }, manual: [], by: RV_MGR.uid, byName: RV_MGR.name, at: now - 86400_000 } });
    b.set(rvDoc('joinRequests/rvJoiner'), { uid: 'rvJoiner', name: 'Jonas Join', firstName: 'Jonas', lastName: 'Join', email: 'jonas.join@example.com', phone: '', transporterId: '',
      stationId: RV_ST, stationName: 'Review station', link: 'rvLink', createdAt: now - 3600_000, expiresAt: now + 13 * 86400_000, status: 'pending', sameTransporterId: null, decidedByName: null, decidedAt: null });
    const day = (d) => new Date(now + d * 86400_000).toISOString().slice(0, 10);
    b.set(rvDoc('vehicleDetails/rvV1'), { stationId: RV_ST, insuranceRenewal: day(3), createdAt: now });
    b.set(rvDoc('vehicleDetails/rvV2'), { stationId: RV_ST, insuranceRenewal: day(20), createdAt: now });
    await b.commit();
    await rvTour('rvT1', now - 3600_000);
    await rvProblem('rvR1', now - 3600_000);
  })();
  return rvReady;
}
/** As the world was made: nothing cleared, and without what a test added. */
async function rvReset() {
  await rvWorld();
  for (const d of (await db.collection(`orgs/${RV_ORG}/reviewDone`).get()).docs) await d.ref.delete();
  await rvDoc('routineDone/rvR2').delete();
  await rvDoc('tours/rvT2').delete();
  await rvDoc('vehicles/rvV3').update({ kmLower: rvKm(rvKmAt) });
}
async function rvOpen(who) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await signIn(page, who);
  await page.goto(`${URL0}/review`);
  await tab(page, 'To do').waitFor({ timeout: 30_000 });
  return { ctx, page, errors };
}
const rvRow = (page, text) => page.locator('[data-testid="review-row"] >> visible=true').filter({ hasText: text });
const rvDone = (page, text) => rvRow(page, text).locator('[role=button] >> text="Done"');
/** A tap on "Done" or "Undo", then the half second in which the screen takes no next one (a double tap). */
const rvTap = async (target) => { await target.click(); await new Promise((r) => setTimeout(r, 700)); };
/** The number on the "To do" tab, and the one on the Review tab of the app's menu. */
const rvTodo = async (page) => Number(((await page.locator('[role=tab] >> visible=true').filter({ hasText: 'To do' }).first().innerText()).match(/\d+/) || [0])[0]);
const rvBadge = (page) => page.evaluate(() => {
  const t = [...document.querySelectorAll('[role=tab]')].find((e) => /Review/.test(e.textContent));
  return Number(t?.innerText.match(/\b\d+\b/)?.[0] || 0);
});
const rvShows = (page, n) => until(async () => (await rvTodo(page)) === n && (await rvBadge(page)) === n, 60_000, `"To do ${n}", the same as on the Review tab`);
const rvMarks = async () => (await db.collection(`orgs/${RV_ORG}/reviewDone`).get()).docs.map((d) => d.data()).filter((d) => d.done);

test('Review A1: "To do" lists what is open, with its number; "Done" shows what was cleared and the damage reviewed', async () => {
  await rvReset();
  const { ctx, page, errors } = await rvOpen(RV_MGR);
  try {
    await rvShows(page, RV_COUNT);
    for (const h of ['Decide', 'Follow up', 'Due soon']) await words(page, `"${h}"`).first().waitFor({ timeout: 10_000 });
    for (const text of ['1 new damage, waiting', ...RV_FOLLOW, 'Insurance renewal']) await rvRow(page, text).first().waitFor({ timeout: 10_000 });
    await words(page, '"Jonas Join"').first().waitFor({ timeout: 10_000 });
    await tab(page, 'Done').click();
    await visible(page, 'Nothing cleared yet.').waitFor({ timeout: 10_000 });
    await rvRow(page, '1 damage, Mia').first().waitFor({ timeout: 10_000 });
    assert.equal(await rvRow(page, 'Check engine').count(), 0, 'nothing open is listed on Done');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('Review A2: every follow-up has "Done", and "Undo" brings it back; what to decide and what is due have none', async () => {
  await rvReset();
  const { ctx, page, errors } = await rvOpen(RV_MGR);
  try {
    await rvShows(page, RV_COUNT);
    for (const text of RV_FOLLOW) assert.equal(await rvDone(page, text).count(), 1, `a Done on "${text}"`);
    assert.equal(await page.locator('[role=button] >> text="Done" >> visible=true').count(), RV_FOLLOW.length, 'and on nothing else');
    for (const [i, text] of RV_FOLLOW.entries()) {
      await rvTap(rvDone(page, text));
      await until(async () => (await rvRow(page, text).count()) === 0, 10_000, `"${text}" to leave To do`);
      await rvShows(page, RV_COUNT - 1);
      await tab(page, 'Done').click();
      await rvTap(rvRow(page, RV_SHORT[i]).locator('[role=button] >> text="Undo"'));
      await visible(page, 'Nothing cleared yet.').waitFor({ timeout: 10_000 });
      await tab(page, 'To do').click();
      await rvRow(page, text).first().waitFor({ timeout: 10_000 });
      await rvShows(page, RV_COUNT);
    }
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('Review A3: "Done" only hides the alert: nothing on the van or the driver changes', async () => {
  await rvReset();
  const paths = ['vehicles/rvV1', 'vehicles/rvV2', 'vehicles/rvV3', 'assignments/rvA1', 'assignments/rvA2', 'tours/rvT1', 'routineDone/rvR1', 'purchases/rvP1'];
  const snap = () => Promise.all(paths.map(async (p) => [p, (await rvDoc(p).get()).data()]));
  const { ctx, page, errors } = await rvOpen(RV_MGR);
  try {
    await rvShows(page, RV_COUNT);
    const before = await snap();
    for (const text of RV_FOLLOW) {
      await rvTap(rvDone(page, text));
      await until(async () => (await rvRow(page, text).count()) === 0, 10_000, `"${text}" to leave To do`);
    }
    await until(async () => (await rvMarks()).length === RV_FOLLOW.length, 30_000, 'the five Done marks on the server');
    await page.waitForTimeout(3000);
    assert.deepEqual(await snap(), before);
    await rvShows(page, RV_COUNT - RV_FOLLOW.length);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('Review A4: a cleared item is cleared for the owner and that station\'s managers, with name and time; nothing is deleted', async () => {
  await rvReset();
  const mgr = await rvOpen(RV_MGR);
  try {
    await rvShows(mgr.page, RV_COUNT);
    await rvDone(mgr.page, 'Warning light: Check engine').click();
    await until(async () => (await rvMarks()).length === 1, 30_000, 'the Done mark on the server');
    assert.deepEqual(mgr.errors, []);
  } finally { await mgr.ctx.close(); }
  const [mark] = await rvMarks();
  assert.equal(mark.by, RV_MGR.uid);
  assert.equal(mark.stationId, RV_ST);
  assert.ok(Math.abs(mark.at - Date.now()) < 10 * 60_000, 'with the time it was cleared');
  const owner = await rvOpen(RV_OWNER);
  try {
    await rvShows(owner.page, RV_COUNT - 1);
    assert.equal(await rvRow(owner.page, 'Warning light: Check engine').count(), 0, 'not open for the owner either');
    await tab(owner.page, 'Done').click();
    const row = rvRow(owner.page, 'Check engine').first();
    await row.waitFor({ timeout: 10_000 });
    assert.match(await row.innerText(), /Mia \d{1,2}:\d{2}/, 'who and when');
    assert.deepEqual(owner.errors, []);
  } finally { await owner.ctx.close(); }
  const other = await rvOpen(RV_MGR2);
  try {
    await visible(other.page, 'Nothing to do right now.').waitFor({ timeout: 60_000 });
    await tab(other.page, 'Done').click();
    await visible(other.page, 'Nothing cleared yet.').waitFor({ timeout: 10_000 });
    assert.equal(await visible(other.page, 'RV 2').count(), 0, 'nothing of the other station');
    assert.deepEqual(other.errors, []);
  } finally { await other.ctx.close(); }
  assert.ok((await rvDoc('tours/rvT1').get()).exists, 'the photo with the light is still there');
});

test('Review A5: the same problem happening again shows up again', async () => {
  await rvReset();
  const again = ['Warning light: Check engine', 'Tyre pressure: Front left looks low', 'Km typed lower: 30,100 (van has 30,450)'];
  const { ctx, page, errors } = await rvOpen(RV_MGR);
  try {
    await rvShows(page, RV_COUNT);
    for (const text of again) {
      await rvTap(rvDone(page, text));
      await until(async () => (await rvRow(page, text).count()) === 0, 10_000, `"${text}" to leave To do`);
    }
    await until(async () => (await rvMarks()).length === again.length, 30_000, 'the Done marks on the server');
    await rvShows(page, RV_COUNT - again.length);
    const now = Date.now();
    await rvTour('rvT2', now);
    await rvProblem('rvR2', now);
    await rvDoc('vehicles/rvV3').update({ kmLower: rvKm(now) });
    for (const text of again) await rvRow(page, text).first().waitFor({ timeout: 30_000 });
    await rvShows(page, RV_COUNT);
    await tab(page, 'Done').click();
    await until(async () => (await rvRow(page, /Mia \d{1,2}:\d{2}/).count()) === again.length, 10_000, 'the earlier ones still cleared');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('Review A6: "Done" works without signal and reaches the server later', async () => {
  await rvReset();
  const text = 'Km typed lower: 30,100 (van has 30,450)';
  const { ctx, page, errors } = await rvOpen(RV_MGR);
  try {
    await rvShows(page, RV_COUNT);
    // The app keeps its files and what it saw (a few seconds after the data arrived).
    await page.waitForTimeout(6000);
    await ctx.setOffline(true);
    await rvDone(page, text).click();
    await until(async () => (await rvRow(page, text).count()) === 0, 10_000, 'the item to go at once');
    await rvShows(page, RV_COUNT - 1);
    // Closed and opened again, still without signal: still cleared.
    await page.reload();
    await tab(page, 'To do').waitFor({ timeout: 30_000 });
    await visible(page, 'No connection').waitFor({ timeout: 30_000 });
    await rvRow(page, 'Warning light: Check engine').first().waitFor({ timeout: 30_000 });
    assert.equal(await rvRow(page, text).count(), 0, 'still cleared after reopening');
    assert.equal((await rvMarks()).length, 0, 'nothing reached the server yet');
    await ctx.setOffline(false);
    await until(async () => (await rvMarks()).length === 1, 90_000, 'the Done mark to reach the server');
    assert.equal((await rvMarks())[0].by, RV_MGR.uid);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('Review A7: drivers\' unfinished checks and later due dates are folded away and not counted', async () => {
  await rvReset();
  const { ctx, page, errors } = await rvOpen(RV_MGR);
  try {
    await rvShows(page, RV_COUNT);
    const later = rvRow(page, 'Insurance renewal').filter({ hasText: 'RV 2' });
    assert.equal(await rvRow(page, 'Oil level').count(), 0, 'the driver\'s check is folded away');
    assert.equal(await rvRow(page, 'started').count(), 0, 'the check still at the van too');
    assert.equal(await later.count(), 0, 'the renewal in 20 days too');
    await button(page, 'Waiting on drivers').click();
    await rvRow(page, 'Oil level').first().waitFor({ timeout: 10_000 });
    await rvRow(page, 'started').first().waitFor({ timeout: 10_000 });
    await button(page, 'Later').click();
    await later.first().waitFor({ timeout: 10_000 });
    assert.equal(await page.locator('[role=button] >> text="Done" >> visible=true').count(), RV_FOLLOW.length, 'no Done on any of them');
    await rvShows(page, RV_COUNT);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// Blind test, 28 Dec 2026 (A4): the owner cleared an item while a manager had no connection; the manager's own "Done"
// arrived later and replaced who had cleared it and when.
test('Review A4: a "Done" made without signal doesn\'t replace who cleared it first', async () => {
  await rvReset();
  const text = 'Tyre pressure: Front left looks low';
  const mgr = await rvOpen(RV_MGR), owner = await rvOpen(RV_OWNER);
  try {
    await rvShows(mgr.page, RV_COUNT);
    await rvShows(owner.page, RV_COUNT);
    await mgr.page.waitForTimeout(6000);
    await mgr.ctx.setOffline(true);
    await rvDone(owner.page, text).click();
    await until(async () => (await rvMarks()).length === 1, 30_000, 'the owner\'s Done on the server');
    const [first] = await rvMarks();
    // The manager's phone still lists it.
    await rvDone(mgr.page, text).click();
    await until(async () => (await rvRow(mgr.page, text).count()) === 0, 10_000, 'it to go on the manager\'s phone');
    await mgr.ctx.setOffline(false);
    await tab(mgr.page, 'Done').click();
    await until(async () => /Olga/.test(await rvRow(mgr.page, 'Tyre pressure').first().innerText()), 90_000, 'the manager to see that Olga cleared it');
    const [mark] = await rvMarks();
    assert.equal(mark.by, RV_OWNER.uid);
    assert.equal(mark.at, first.at);
    // Nothing is left waiting or stopped on the manager's phone.
    await until(async () => (await mgr.page.locator('text=/stopped\\. Tap to see why/ >> visible=true').count()) === 0
      && (await mgr.page.locator('text=/wait(s)? on this phone/ >> visible=true').count()) === 0, 60_000, 'nothing left waiting or stopped');
    assert.deepEqual([...mgr.errors, ...owner.errors], []);
  } finally { await mgr.ctx.close(); await owner.ctx.close(); }
});

// Blind test, 28 Dec 2026 (MUST 11.7): a "Done" waiting for a connection looked already sent.
test('Review A6: a "Done" or "Undo" still waiting for a connection says so, in place of the button', async () => {
  await rvReset();
  const text = 'Km typed lower: 30,100 (van has 30,450)';
  const { ctx, page, errors } = await rvOpen(RV_MGR);
  const waits = async (row) => /Waiting to be sent/.test(await row.innerText());
  try {
    await rvShows(page, RV_COUNT);
    await page.waitForTimeout(6000);
    await ctx.setOffline(true);
    await rvDone(page, text).click();
    await tab(page, 'Done').click();
    const cleared = rvRow(page, 'Km typed lower').first();
    const undo = cleared.locator('[role=button] >> text="Undo"');
    await until(() => waits(cleared), 10_000, '"Waiting to be sent" on the cleared item');
    assert.equal(await undo.count(), 0, 'no "Undo" meanwhile');
    await ctx.setOffline(false);
    await until(async () => (await undo.count()) === 1 && !(await waits(cleared)), 90_000, '"Undo" once it is sent');
    // The other way round: an "Undo" still waiting shows on the item under "To do".
    await ctx.setOffline(true);
    await undo.click();
    await tab(page, 'To do').click();
    const back = rvRow(page, text).first();
    await until(() => waits(back), 10_000, '"Waiting to be sent" on the item that came back');
    assert.equal(await rvDone(page, text).count(), 0, 'no "Done" meanwhile');
    await ctx.setOffline(false);
    await until(async () => (await rvDone(page, text).count()) === 1 && !(await waits(back)), 90_000, '"Done" once it is sent');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// Blind test, 28 Dec 2026: "… on the dashboard photo)., 22 Dec". An owner sees the station after each sentence.
test('Review: a row with more after its sentence has no full stop before the comma', async () => {
  await rvReset();
  const { ctx, page, errors } = await rvOpen(RV_OWNER);
  try {
    await rvShows(page, RV_COUNT);
    const rows = () => page.locator('[data-testid="review-row"] >> visible=true').allInnerTexts();
    assert.match((await rows()).join('\n'), /tank holds, Review station/, 'the station is named after the sentence');
    assert.deepEqual((await rows()).filter((x) => /[.]\s*,/.test(x)), []);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// Blind test, 28 Dec 2026 (second round, MUST 14.4): the next item moves up under the finger, and the second tap of a
// double tap cleared it too.
test('Review: a double tap on "Done" clears one item, not also the one that moves up', async () => {
  await rvReset();
  const { ctx, page, errors } = await rvOpen(RV_MGR);
  try {
    await page.setViewportSize({ width: 390, height: 2000 });  // nothing scrolls, so the rows only move up
    await rvShows(page, RV_COUNT);
    const at = await rvDone(page, RV_FOLLOW[0]).boundingBox();
    const tap = () => page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await tap();
    await rvRow(page, RV_FOLLOW[0]).first().waitFor({ state: 'hidden', timeout: 10_000 });
    await tap();
    await page.waitForTimeout(3000);
    assert.equal((await rvMarks()).length, 1);
    await rvShows(page, RV_COUNT - 1);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

// Blind test, 28 Dec 2026 (second round): the first tap counts, not the first to reach the server.
test('Review A4: who tapped "Done" first keeps the name, also when it arrives later', async () => {
  await rvReset();
  const text = 'Warning light: Check engine';
  const mgr = await rvOpen(RV_MGR), owner = await rvOpen(RV_OWNER);
  try {
    await rvShows(mgr.page, RV_COUNT);
    await rvShows(owner.page, RV_COUNT);
    await mgr.page.waitForTimeout(6000);
    await mgr.ctx.setOffline(true);
    await rvDone(mgr.page, text).click();
    await mgr.page.waitForTimeout(2000);
    await rvDone(owner.page, text).click();
    await until(async () => (await rvMarks())[0]?.by === RV_OWNER.uid, 30_000, 'the owner\'s later Done on the server');
    await mgr.ctx.setOffline(false);
    await until(async () => (await rvMarks())[0]?.by === RV_MGR.uid, 90_000, 'the manager\'s earlier Done to take its place');
    await tab(owner.page, 'Done').click();
    await until(async () => /Mia/.test(await rvRow(owner.page, 'Check engine').first().innerText()), 30_000, 'the owner to see it was Mia');
    assert.deepEqual([...mgr.errors, ...owner.errors], []);
  } finally { await mgr.ctx.close(); await owner.ctx.close(); }
});

// Blind test, 28 Dec 2026 (second round, A2): "Undo" on an older warning took the entry away and brought nothing back.
test('Review A2: "Undo" is there only while it brings the item back', async () => {
  await rvReset();
  const text = 'Warning light: Check engine';
  const { ctx, page, errors } = await rvOpen(RV_MGR);
  try {
    await rvShows(page, RV_COUNT);
    await rvTap(rvDone(page, text));
    await until(async () => (await rvMarks()).length === 1, 30_000, 'the Done on the server');
    await rvTour('rvT2', Date.now());  // a newer dashboard photo with the same light
    await rvRow(page, text).first().waitFor({ timeout: 30_000 });
    await rvTap(rvDone(page, text));
    await until(async () => (await rvMarks()).length === 2, 30_000, 'both on the server');
    await tab(page, 'Done').click();
    const rows = rvRow(page, 'Check engine'), undo = rows.locator('[role=button] >> text="Undo"');
    await until(async () => (await rows.count()) === 2, 10_000, 'both under "Cleared"');
    await until(async () => (await undo.count()) === 1, 10_000, '"Undo" only on the newer one');
    await rvTap(undo);
    await tab(page, 'To do').click();
    await rvDone(page, text).waitFor({ timeout: 10_000 });
    await rvShows(page, RV_COUNT);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

/* ---------- Checks started by hand get the 30 minutes too (product owner, 2026-12-28; A2, A3) ---------- */

const htTime = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** RV 2's waiting check (started by hand, one spot, no close-up), as a copy a test can change and delete. */
const htCheck = async (id, extra) => {
  await rvReset();
  const k = (await rvDoc('checks/rvK2').get()).data();
  await rvDoc(`checks/${id}`).set({ ...k, createdAt: Date.now() - 10 * 60_000, ...(extra ? extra(k) : {}) });
  await rvDoc('walkarounds/rvW2').set({ vehicleId: 'rvV2', vehicleName: 'RV 2', cls: 'large_van', stationId: RV_ST, source: 'camera',
    createdAt: Date.now() - 15 * 60_000, createdBy: RV_D2.uid, totalMs: null, frames: 1, taken: 1, skipped: 0, retakes: 0,
    photos: [{ n: 1, label: 'Front', w: 900, h: 1200, takenAt: Date.now() - 15 * 60_000 }] });
};
const htClean = async (id) => { await rvDoc(`checks/${id}`).delete(); await rvDoc('walkarounds/rvW2').delete(); };

test('Timer A2: a check started by hand says on its page by when it goes by itself', async () => {
  const by = Date.now() + 20 * 60_000;
  await htCheck('rvT1', () => ({ closeupBy: by }));
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await signIn(page, RV_D2);
    await page.goto(`${URL0}/check/rvT1`);
    await visible(page, 'Send to the fleet manager').waitFor({ timeout: 30_000 });
    await visible(page, `If it isn't sent by ${htTime(by)}, it goes to the fleet manager automatically.`).waitFor({ timeout: 10_000 });
    // Its walk-around says there is a spot to check, not "0 damage" (blind test, 28 Dec 2026).
    await page.goto(`${URL0}/walk/rvW2`);
    await words(page, '/Damage check, 1 spot to check/').first().waitFor({ timeout: 30_000 });
    assert.equal(await words(page, '/0 damage/').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); await htClean('rvT1'); }
});

test('Timer A3: a check sent without close-ups says how many spots nobody checked, not that the AI found no damage', async () => {
  // As the server writes one it sent by itself.
  const skipped = { verdict: 'skipped', type: null, sizeCm: null, severity: null, confidence: null, reason: '', closeupBox: null };
  await htCheck('rvT2', (k) => ({ status: 'submitted', submittedAt: Date.now() - 60_000, submittedBy: null, sentLate: true, noCloseups: true,
    closeupBy: Date.now() - 60_000, spots: k.spots.map((p) => ({ ...p, verdict: skipped })) }));
  const { ctx, page, errors } = await rvOpen(RV_MGR);
  try {
    const row = rvRow(page, '1 spot not checked').filter({ hasText: 'RV 2' });
    await row.first().waitFor({ timeout: 30_000 });
    assert.equal(await rvRow(page, 'AI found no damage').count(), 0);
    await new Promise((r) => setTimeout(r, 800));  // the list takes no tap right after it moved
    await row.first().click();
    await visible(page, 'Nobody sent this within 30 minutes, so it was sent automatically.').waitFor({ timeout: 30_000 });
    await visible(page, '1 spot not checked').waitFor({ timeout: 10_000 });
    await page.goto(`${URL0}/vehicle/rvV2`);
    await words(page, '/1 spot not checked/').first().waitFor({ timeout: 30_000 });
    await words(page, '/1 spot to check/').first().waitFor({ timeout: 10_000 });  // the other one, still waiting
    assert.equal(await words(page, '/0 damage/').count(), 0);
    await page.goto(`${URL0}/walk/rvW2`);
    await words(page, '/Damage check, 1 spot not checked/').first().waitFor({ timeout: 30_000 });
    assert.equal(await words(page, '/0 damage/').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); await htClean('rvT2'); }
});

// Blind test, 28 Dec 2026: a double tap on "Check for damage" made two checks, each with its own 30 minutes.
test('MUST 14.4: a double tap on "Check for damage" starts one check', async () => {
  await htCheck('rvT3');
  const { ctx, page, errors } = await rvOpen(RV_MGR);
  const asked = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/findDamage')) asked.push(r.url()); });
  try {
    await page.goto(`${URL0}/walk/rvW2`);
    await button(page, 'Check for damage again').dblclick({ timeout: 30_000 });
    await until(async () => asked.length > 0, 30_000, 'the search to be asked for');
    await new Promise((r) => setTimeout(r, 2000));
    assert.equal(asked.length, 1);
    // One page on top of the walk-around: one step back is the walk-around again, not a second search.
    await page.goBack();
    await button(page, 'Check for damage again').waitFor({ timeout: 30_000 });
    assert.match(page.url(), /\/walk\/rvW2$/);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); await htClean('rvT3'); }
});

// ---------- Test photos (30 Dec 2026, ROLES.md): chosen instead of taken, in a demo company only ----------
test('A1, A2, A4: only the app creator has "Test photos", in a demo company, off at first; on, the photo steps offer "Choose photo"', async () => {
  const now = Date.now();
  const ORG_T = 'testPhotoOrg', ST_T = 'testPhotoSt', VAN_T = 'testPhotoVan', ORG_R = 'testPhotoRealOrg';
  const CR = { email: 'cleo.creator@example.com', password: 'creator-pass-1', name: 'Cleo Creator' };
  const OW = { email: 'otto.owner@example.com', password: 'otto-pass-12', name: 'Otto Owner' };
  const cr = await auth.createUser({ email: CR.email, password: CR.password, displayName: CR.name });
  const ow = await auth.createUser({ email: OW.email, password: OW.password, displayName: OW.name });
  await auth.setCustomUserClaims(cr.uid, { creator: true });
  const b = db.batch();
  b.set(db.doc(`orgs/${ORG_T}`), { name: 'Photo demo DSP', createdBy: cr.uid, createdAt: now, stationsReady: true, aiTier: 'quick', demo: true, dashScans: true });
  b.set(db.doc(`orgs/${ORG_R}`), { name: 'Photo real DSP', createdBy: cr.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
  for (const org of [ORG_T, ORG_R]) {
    b.set(db.doc(`orgs/${org}/members/${cr.uid}`), { role: 'owner', stationIds: [], email: CR.email, name: CR.name, joinedAt: now });
    b.set(db.doc(`orgs/${org}/stations/${ST_T}`), { name: 'Main station', code: 'DBE6', createdAt: now });
  }
  b.set(db.doc(`orgs/${ORG_T}/members/${ow.uid}`), { role: 'owner', stationIds: [], email: OW.email, name: OW.name, joinedAt: now });
  // The creator has the van, so its page asks for a dashboard photo.
  b.set(db.doc(`orgs/${ORG_T}/vehicles/${VAN_T}`), { name: '', plate: 'QUIET 7', cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', stationId: ST_T, createdAt: now, createdBy: cr.uid, scanId: null,
    assignedTo: { assignmentId: 'tpA1', driverId: cr.uid, since: now, kmStart: null, kmEnd: null } });
  b.set(db.doc(`orgs/${ORG_T}/assignments/tpA1`), { vehicleId: VAN_T, vehicleName: 'QUIET 7', plate: 'QUIET 7', driverId: cr.uid, driverName: CR.name, stationId: ST_T, start: now, end: null,
    startedBy: cr.uid, startedByName: CR.name, endedBy: null, endedByName: null, endReason: null, createdAt: now });
  // A damage check of the creator's photos, waiting for close-ups.
  b.set(db.doc(`orgs/${ORG_T}/walkarounds/tpW0`), { vehicleId: VAN_T, vehicleName: 'QUIET 7', cls: 'large_van', stationId: ST_T, source: 'camera', createdAt: now - 60_000, createdBy: cr.uid, demo: true,
    totalMs: null, frames: 1, taken: 1, skipped: 0, retakes: 0, photos: [{ n: 1, label: 'Front', w: 900, h: 1200, takenAt: now - 60_000 }] });
  b.set(db.doc(`orgs/${ORG_T}/checks/tpK1`), { vehicleId: VAN_T, vehicleName: 'QUIET 7', cls: 'large_van', walkId: 'tpW0', createdAt: now - 50_000, createdBy: cr.uid, walkBy: cr.uid, stationId: ST_T,
    status: 'checking', submittedAt: null, review: null, closeupBy: now + 29 * 60_000, tier: 'quick', model: 'test', photos: 1, notVisible: [], missedNote: '',
    spots: [{ photo: 0, photoLabel: 'Front', box: [0.3, 0.35, 0.5, 0.5], panel: 'front bumper', type: 'scratch', sizeCm: 6, conf: 0.8, mightBe: null, closeup: '', refPath: null, closeups: [], verdict: null, feedback: null, markPath: null }] });
  for (const [u, who, orgs] of [[cr, CR, [ORG_T, ORG_R]], [ow, OW, [ORG_T]]]) b.set(db.doc(`users/${u.uid}`), { orgIds: orgs, orgId: ORG_T, email: who.email, name: who.name });
  await b.commit();

  const newPage = async (who) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', permissions: ['camera'] });
    const page = await ctx.newPage();
    await signIn(page, who);
    await visible(page, 'Photo demo DSP').waitFor({ timeout: 60_000 }).catch(() => {});
    return { ctx, page };
  };
  const choose = (p) => p.locator('[role=button] >> text="Choose photo" >> visible=true');
  const switchRow = () => page.getByRole('radiogroup', { name: 'Test photos' });
  // What Off and On are drawn like: the chosen one is the dark half (the web page says no aria-checked for it).
  const halves = () => Promise.all(['Off', 'On'].map((x) => switchRow().getByRole('radio', { name: x, exact: true }).evaluate((el) => getComputedStyle(el).backgroundColor)));
  const gone = (p, what) => until(async () => (await choose(p).count()) === 0 || null, 30_000, what);
  const switchShown = (p) => switchRow().waitFor({ timeout: 30_000 }).catch(async (e) => {
    const me = (await db.doc(`users/${cr.uid}`).get()).data();
    const seen = await p.locator('[aria-label="Test photos"]').evaluateAll((els) => els.map((x) => `${x.getAttribute('role')} ${Math.round(x.getBoundingClientRect().width)}x${Math.round(x.getBoundingClientRect().height)}${x.closest('[aria-hidden="true"]') ? ' hidden' : ''}`));
    const text = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
    throw new Error(`No "Test photos" switch at ${p.url()}. Open company on the profile: ${me.orgId}. Labelled: ${JSON.stringify(seen)}. The page ends: ${text.slice(-900)}\n${e.message}`);
  });

  // Another owner of the demo company, not the app creator: no switch (A1). Their phone stays open on a damage
  // check's close-ups, to see the button come and go there without loading again.
  const other = await newPage(OW);
  await accountTab(other.page);
  assert.equal(await other.page.getByRole('radiogroup', { name: 'Test photos' }).count(), 0);
  await other.page.goto(`${URL0}/check/tpK1`);
  await button(other.page, 'Take close-ups of 1 spot').click({ timeout: 30_000 });
  await button(other.page, 'Take photo').waitFor({ timeout: 10_000 });
  assert.equal(await choose(other.page).count(), 0);

  const { ctx, page } = await newPage(CR);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    // The demo company: the switch, off (A1); no "Choose photo" on any step (A4).
    await accountTab(page);
    await switchShown(page);
    const [offAtFirst, onAtFirst] = await halves();
    assert.notEqual(offAtFirst, onAtFirst);
    await page.goto(`${URL0}/scan/${VAN_T}`);
    await frameNow(page);
    assert.equal(await choose(page).count(), 0);
    await page.goto(`${URL0}/check/tpK1`);
    await button(page, 'Take close-ups of 1 spot').click({ timeout: 30_000 });
    await button(page, 'Take photo').waitFor({ timeout: 10_000 });
    assert.equal(await choose(page).count(), 0);
    await page.goto(`${URL0}/vehicle/${VAN_T}`);
    await button(page, 'Photo of the dashboard').click({ timeout: 30_000 });
    await button(page, 'Take the photo').waitFor({ timeout: 10_000 });
    assert.equal(await choose(page).count(), 0);
    // On.
    await page.goto(`${URL0}/`);
    await accountTab(page);
    await switchRow().getByRole('radio', { name: 'On', exact: true }).click();
    await until(async () => (await db.doc(`orgs/${ORG_T}`).get()).data().testPhotos === true, 30_000, 'test photos on');
    // The two halves swapped, so Off was the chosen one before (A1).
    await until(async () => { const [off, on] = await halves(); return off === onAtFirst && on === offAtFirst; }, 10_000, 'On drawn as chosen');
    // The other phone gets the button without loading again (A2).
    await choose(other.page).first().waitFor({ timeout: 30_000 });
    // Every photo step offers "Choose photo" (A2).
    await page.goto(`${URL0}/check/tpK1`);
    await button(page, 'Take close-ups of 1 spot').click({ timeout: 30_000 });
    await choose(page).first().waitFor({ timeout: 10_000 });
    assert.equal(await choose(page).count(), 2);
    await page.goto(`${URL0}/vehicle/${VAN_T}`);
    await button(page, 'Photo of the dashboard').click({ timeout: 30_000 });
    await choose(page).first().waitFor({ timeout: 10_000 });
    // The walk-around: a chosen photo goes in like a taken one, and the walk-around says it was chosen (A3).
    await page.goto(`${URL0}/scan/${VAN_T}`);
    await frameNow(page);
    const buffer = await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#8a8f98' } }).jpeg().toBuffer();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30_000 }), choose(page).first().click()]);
    await chooser.setFiles({ name: 'front.jpg', mimeType: 'image/jpeg', buffer });
    // The plain grey picture is flagged as blurred, and the two buttons swap places when the check is done: a click
    // made before that can land on "Retake".
    await button(page, 'Use anyway').click({ timeout: 30_000 });
    await visible(page, 'frame 2 of').waitFor({ timeout: 10_000 });
    await button(page, 'Close').click();
    await button(page, 'Save 1 photo').click({ timeout: 10_000 });
    const saved = await until(async () => (await db.collection(`orgs/${ORG_T}/walkarounds`).where('vehicleId', '==', VAN_T).get()).docs.find((d) => d.id !== 'tpW0'), 60_000, 'the walk-around');
    assert.equal(saved.data().chosen, true);
    assert.equal(saved.data().source, 'camera');
    await page.goto(`${URL0}/walk/${saved.id}`);
    await visible(page, 'Chosen photos').waitFor({ timeout: 30_000 });
    // Off again: the button goes on the other phone too, without loading again (A4).
    await page.goto(`${URL0}/`);
    await accountTab(page);
    await switchRow().getByRole('radio', { name: 'Off', exact: true }).click();
    await until(async () => (await db.doc(`orgs/${ORG_T}`).get()).data().testPhotos === false, 30_000, 'test photos off');
    await gone(other.page, 'the button to go on the other phone');
    // A real company: no switch, even for the app creator (A1); back in the demo company it is there again.
    // (Not openCompany: the app creator's account lists every company twice, "Your companies" and "All companies",
    // so counting the name can't say which one is open. The company card does.)
    const openAsCreator = async (name) => {
      await accountTab(page);
      await page.locator(`text="${name}" >> visible=true`).first().click();
      await until(async () => {
        await accountTab(page);
        return new RegExp(`Company\\s+${name}`, 'i').test(await page.locator('body').innerText()) || null;
      }, 90_000, `${name} to open`);
    };
    await openAsCreator('Photo real DSP');
    assert.equal(await switchRow().count(), 0);
    await openAsCreator('Photo demo DSP');
    await switchShown(page);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); await other.ctx.close(); }
});

// The tests below share a demo company with "Test photos" on: a driver who has a van, and an owner.
let chosenSeed;
const chosenCompany = () => (chosenSeed ||= (async () => {
  const now = Date.now(), ORG = 'chosenOrg', ST = 'chosenSt', VAN = 'chosenVan';
  const DR = { email: 'dina.driver@example.com', password: 'dina-pass-12', name: 'Dina Driver' };
  const OW = { email: 'olaf.owner@example.com', password: 'olaf-pass-12', name: 'Olaf Owner' };
  const dr = await auth.createUser({ email: DR.email, password: DR.password, displayName: DR.name });
  const ow = await auth.createUser({ email: OW.email, password: OW.password, displayName: OW.name });
  const b = db.batch();
  b.set(db.doc(`orgs/${ORG}`), { name: 'Chosen demo DSP', createdBy: ow.uid, createdAt: now, stationsReady: true, aiTier: 'quick', demo: true, testPhotos: true, dashScans: true });
  b.set(db.doc(`orgs/${ORG}/stations/${ST}`), { name: 'Main station', code: 'DBE6', createdAt: now });
  b.set(db.doc(`orgs/${ORG}/members/${dr.uid}`), { role: 'driver', stationIds: [ST], email: DR.email, name: DR.name, joinedAt: now });
  b.set(db.doc(`orgs/${ORG}/members/${ow.uid}`), { role: 'owner', stationIds: [], email: OW.email, name: OW.name, joinedAt: now });
  b.set(db.doc(`orgs/${ORG}/vehicles/${VAN}`), { name: '', plate: 'CHOSE 1', cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', stationId: ST, createdAt: now, createdBy: ow.uid, scanId: null,
    assignedTo: { assignmentId: 'chA1', driverId: dr.uid, since: now, kmStart: null, kmEnd: null } });
  b.set(db.doc(`orgs/${ORG}/assignments/chA1`), { vehicleId: VAN, vehicleName: 'CHOSE 1', plate: 'CHOSE 1', driverId: dr.uid, driverName: DR.name, stationId: ST, start: now, end: null,
    startedBy: ow.uid, startedByName: OW.name, endedBy: null, endedByName: null, endReason: null, createdAt: now });
  for (const [u, who] of [[dr, DR], [ow, OW]]) b.set(db.doc(`users/${u.uid}`), { orgIds: [ORG], orgId: ORG, email: who.email, name: who.name });
  await b.commit();
  return { ORG, VAN, DR, OW };
})());
/** A signed-in phone that may use the (fake) camera. */
async function cameraPhone(who) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', permissions: ['camera'] });
  const page = await ctx.newPage();
  await signIn(page, who);
  return { ctx, page };
}
/** "Choose photo", with a plain grey picture. */
async function chooseGrey(page) {
  const buffer = await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#8a8f98' } }).jpeg().toBuffer();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30_000 }), button(page, 'Choose photo').click({ timeout: 30_000 })]);
  await chooser.setFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer });
}

test('A3: a dashboard reading from a chosen photo says "Chosen photos", on the van and in the tour table', async () => {
  const { VAN, DR, OW } = await chosenCompany();
  const driver = await cameraPhone(DR), owner = await cameraPhone(OW);
  try {
    await driver.page.goto(`${URL0}/vehicle/${VAN}`);
    await button(driver.page, 'Photo of the dashboard').click({ timeout: 60_000 });
    await chooseGrey(driver.page);
    await button(driver.page, 'Save and start the tour').click({ timeout: 60_000 });
    await visible(driver.page, 'Chosen photos').waitFor({ timeout: 30_000 });
    await owner.page.goto(`${URL0}/data`);
    await tab(owner.page, 'Tours').click({ timeout: 60_000 });
    await visible(owner.page, 'Chosen photos').waitFor({ timeout: 30_000 });
  } finally { await driver.ctx.close(); await owner.ctx.close(); }
});

test('A3, A4: a walk-around refused because "Test photos" went off says so, and "Try again" sends it once it\'s on', async () => {
  const { ORG, VAN, DR } = await chosenCompany();
  const { ctx, page } = await cameraPhone(DR);
  const testPhotos = (on) => db.doc(`orgs/${ORG}`).update({ testPhotos: on });
  try {
    await page.goto(`${URL0}/scan/${VAN}`);
    await frameNow(page);
    await chooseGrey(page);
    // Flagged as blurred: the buttons swap when the photo check is done.
    await button(page, 'Use anyway').click({ timeout: 30_000 });
    await visible(page, 'frame 2 of').waitFor({ timeout: 10_000 });
    // Switched off before the photos are sent.
    await testPhotos(false);
    await until(async () => (await page.locator('[role=button] >> text="Choose photo" >> visible=true').count()) === 0 || null, 30_000, 'the button to go');
    await button(page, 'Close').click();
    await button(page, 'Save 1 photo').click({ timeout: 10_000 });
    await button(page, 'Try again').waitFor({ timeout: 60_000 });
    const said = await page.locator('body').innerText();
    await testPhotos(true);
    await button(page, 'Try again').click();
    const walk = await until(async () => (await db.collection(`orgs/${ORG}/walkarounds`).where('vehicleId', '==', VAN).get()).docs[0], 60_000, 'the walk-around, sent by "Try again"');
    assert.equal(walk.data().chosen, true);
    // And the refusal had said why.
    assert.match(said, /Chosen photos only work in the demo company/);
  } finally { await testPhotos(true); await ctx.close(); }
});

test('A2, A3: the dashboard step of a refuel, wash or parts offers "Choose photo" too, and the record says "Chosen photos"', async () => {
  const { ORG, VAN, DR, OW } = await chosenCompany();
  const driver = await cameraPhone(DR), owner = await cameraPhone(OW);
  const testPhotos = (on) => db.doc(`orgs/${ORG}`).update({ testPhotos: on });
  try {
    // Off: only the camera (A4).
    await testPhotos(false);
    await driver.page.goto(`${URL0}/buy/new?van=${VAN}&kind=wash`);
    await button(driver.page, 'Photo of the dashboard').waitFor({ timeout: 60_000 });
    assert.equal(await button(driver.page, 'Choose photo').count(), 0);
    await testPhotos(true);
    await chooseGrey(driver.page);
    const wash = await until(async () => (await db.collection(`orgs/${ORG}/purchases`).where('vehicleId', '==', VAN).get()).docs[0], 60_000, 'the wash');
    assert.equal(wash.data().dash.chosen, true);
    await owner.page.goto(`${URL0}/buy/${wash.id}`);
    await visible(owner.page, 'Chosen photos').waitFor({ timeout: 30_000 });
    await owner.page.goto(`${URL0}/data`);
    await tab(owner.page, 'Fuel, wash').click({ timeout: 60_000 });
    await visible(owner.page, 'Chosen photos').waitFor({ timeout: 30_000 });
  } finally { await testPhotos(true); await driver.ctx.close(); await owner.ctx.close(); }
});

// The other camera steps (2 January 2027): a company of its own, so the marks above aren't taken for these.
let restSeed;
const restCompany = () => (restSeed ||= (async () => {
  const now = Date.now(), ORG = 'restOrg', ST = 'restSt', VAN = 'restVan', FREE = 'restFree';
  const DR = { email: 'rosa.driver@example.com', password: 'rosa-pass-12', name: 'Rosa Driver' };
  const WALKER = { email: 'walt.driver@example.com', password: 'walt-pass-12', name: 'Walt Driver' };
  const OW = { email: 'otto.owner@example.com', password: 'otto-pass-12', name: 'Otto Owner' };
  const [dr, wa, ow] = await Promise.all([DR, WALKER, OW].map((x) => auth.createUser({ email: x.email, password: x.password, displayName: x.name })));
  const b = db.batch();
  b.set(db.doc(`orgs/${ORG}`), { name: 'Rest demo DSP', createdBy: ow.uid, createdAt: now, stationsReady: true, aiTier: 'quick', demo: true, testPhotos: true });
  b.set(db.doc(`orgs/${ORG}/stations/${ST}`), { name: 'Main station', code: 'DBE7', createdAt: now, selfAssign: true });
  for (const [u, who, role] of [[dr, DR, 'driver'], [wa, WALKER, 'driver'], [ow, OW, 'owner']]) {
    b.set(db.doc(`orgs/${ORG}/members/${u.uid}`), { role, stationIds: role === 'owner' ? [] : [ST], email: who.email, name: who.name, joinedAt: now });
    b.set(db.doc(`users/${u.uid}`), { orgIds: [ORG], orgId: ORG, email: who.email, name: who.name });
  }
  const check = { key: 'Oil level', name: 'Oil level', photo: true };
  b.set(db.doc(`orgs/${ORG}/routines/restOil`), { ...check, how: 'daily', days: null, vans: 'all', stationId: ST, createdAt: now });
  const van = { name: '', cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', fuel: 'diesel', stationId: ST, createdAt: now, createdBy: ow.uid, scanId: null };
  b.set(db.doc(`orgs/${ORG}/vehicles/${VAN}`), { ...van, plate: 'REST 1', todo: [{ id: 'restOil', ...check, since: now, period: 'now' }],
    assignedTo: { assignmentId: 'reA1', driverId: dr.uid, since: now, kmStart: null, kmEnd: null } });
  // The plate the made-up AI reads on every photo of one.
  b.set(db.doc(`orgs/${ORG}/vehicles/${FREE}`), { ...van, plate: 'B-FR 1234', assignedTo: null });
  b.set(db.doc(`orgs/${ORG}/assignments/reA1`), { vehicleId: VAN, vehicleName: 'REST 1', plate: 'REST 1', driverId: dr.uid, driverName: DR.name, stationId: ST, start: now, end: null,
    startedBy: ow.uid, startedByName: OW.name, endedBy: null, endedByName: null, endReason: null, createdAt: now });
  // A refuel and a parts purchase whose dashboard photo was taken with the camera.
  const buy = (u, who, role, kind) => ({ kind, status: 'open', vehicleId: VAN, vehicleName: 'REST 1', plate: 'REST 1', stationId: ST, model: null, vanFuel: 'diesel', tankL: 70, by: u.uid, byName: who.name, role,
    vanDriverId: dr.uid, notTheirVan: false, dash: { path: 'x', at: now, ai: null, confidence: null, readable: false, issue: null, done: true }, lastKm: null,
    card: { needed: kind === 'fuel', expected: kind === 'fuel' ? '4471' : null, result: null, read: null, tries: 0, why: null, expired: null, at: null }, decision: null, receipt: null, parts: [], note: null,
    flags: [], corrected: [], odometerKm: null, fuelPct: null, litres: null, total: null, currency: null, merchant: null, cancel: null, createdAt: now, updatedAt: now, doneAt: null });
  b.set(db.doc(`orgs/${ORG}/purchases/restFuel`), buy(dr, DR, 'driver', 'fuel'));
  b.set(db.doc(`orgs/${ORG}/purchases/restParts`), buy(ow, OW, 'owner', 'parts'));
  await b.commit();
  return { ORG, VAN, DR, WALKER, OW };
})());
const restPhotos = (ORG, on) => db.doc(`orgs/${ORG}`).update({ testPhotos: on });

test('A1, A3, A5: a driver finds the van from a chosen photo of its plate; no such button while test photos are off', async () => {
  const { ORG, WALKER } = await restCompany();
  const { ctx, page } = await cameraPhone(WALKER);
  try {
    await restPhotos(ORG, false);
    await page.goto(`${URL0}/pickup`);
    await button(page, 'Take a photo of the plate').waitFor({ timeout: 60_000 });
    assert.equal(await button(page, 'Choose photo').count(), 0);
    await restPhotos(ORG, true);
    await chooseGrey(page);
    await button(page, 'Take the photos to pick it up').waitFor({ timeout: 60_000 });
  } finally { await restPhotos(ORG, true); await ctx.close(); }
});

test('A1, A3, A4, A5: a chosen fuel card and a chosen receipt go through, and the refuel says "Chosen photos"', async () => {
  const { ORG, DR, OW } = await restCompany();
  const driver = await cameraPhone(DR), owner = await cameraPhone(OW);
  const buy = async () => (await db.doc(`orgs/${ORG}/purchases/restFuel`).get()).data();
  try {
    await owner.page.goto(`${URL0}/buy/restFuel`);
    await visible(owner.page, 'Refuel: REST 1').waitFor({ timeout: 60_000 });
    assert.equal(await visible(owner.page, 'Chosen photos').count(), 0);
    await restPhotos(ORG, false);
    await driver.page.goto(`${URL0}/buy/restFuel`);
    await button(driver.page, 'Photo of the fuel card').waitFor({ timeout: 60_000 });
    assert.equal(await button(driver.page, 'Choose photo').count(), 0);
    await restPhotos(ORG, true);
    await chooseGrey(driver.page);
    await visible(driver.page, 'ending 4471').waitFor({ timeout: 60_000 });
    assert.equal((await buy()).chosen, true);
    await visible(owner.page, 'Chosen photos').waitFor({ timeout: 30_000 });
    await button(driver.page, 'Photo of the receipt').waitFor({ timeout: 30_000 });
    await chooseGrey(driver.page);
    await until(async () => (await buy()).receipt, 60_000, 'the receipt');
  } finally { await restPhotos(ORG, true); await driver.ctx.close(); await owner.ctx.close(); }
});

test('A2, A4, A5: parts and their receipt can be chosen too, and the purchase says "Chosen photos"', async () => {
  const { ORG, OW } = await restCompany();
  const { ctx, page } = await cameraPhone(OW);
  const buy = async () => (await db.doc(`orgs/${ORG}/purchases/restParts`).get()).data();
  const choose = () => page.locator('[role=button] >> text="Choose photo" >> visible=true');
  const pick = async (i) => {
    const buffer = await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#8a8f98' } }).jpeg().toBuffer();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30_000 }), choose().nth(i).click({ timeout: 30_000 })]);
    await chooser.setFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer });
  };
  try {
    await restPhotos(ORG, false);
    await page.goto(`${URL0}/buy/restParts`);
    await button(page, 'Photo of the parts').waitFor({ timeout: 60_000 });
    assert.equal(await choose().count(), 0);
    await restPhotos(ORG, true);
    // One under the parts, one under the receipt.
    await until(async () => (await choose().count()) === 2 || null, 30_000, 'both buttons');
    await pick(0);
    await button(page, 'Add another photo').waitFor({ timeout: 60_000 });
    await page.locator('textarea').first().fill('New wiper blades');
    await pick(1);
    await until(async () => (await buy()).receipt, 60_000, 'the receipt of the parts');
    assert.deepEqual([(await buy()).chosen, (await buy()).parts.length], [true, 1]);
  } finally { await restPhotos(ORG, true); await ctx.close(); }
});

test('A1, A4, A5: the photo of a driver\'s check can be chosen, and the van\'s details say so', async () => {
  const { ORG, VAN, DR, OW } = await restCompany();
  const driver = await cameraPhone(DR), owner = await cameraPhone(OW);
  try {
    await restPhotos(ORG, false);
    await driver.page.goto(`${URL0}/vehicle/${VAN}`);
    await button(driver.page, 'Take the photo').waitFor({ timeout: 60_000 });
    assert.equal(await button(driver.page, 'Choose photo').count(), 0);
    await restPhotos(ORG, true);
    await chooseGrey(driver.page);
    await button(driver.page, 'Photo taken. Take again').waitFor({ timeout: 30_000 });
    await button(driver.page, 'Done, all fine').click();
    const done = await until(async () => (await db.collection(`orgs/${ORG}/routineDone`).get()).docs[0], 60_000, 'the check done');
    assert.equal(done.data().chosen, true);
    await owner.page.goto(`${URL0}/vehicle/${VAN}?tab=details`);
    await visible(owner.page, 'Checks for drivers').waitFor({ timeout: 60_000 });
    await visible(owner.page, 'Chosen photos').waitFor({ timeout: 30_000 });
  } finally { await restPhotos(ORG, true); await driver.ctx.close(); await owner.ctx.close(); }
});
