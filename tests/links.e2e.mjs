// Blind test, 26 Nov 2026, cause 5: pages opened by a link, and the messages around them, in a real browser against
// the emulators (Test workflow, job "Pages opened by link").
//   - The guard: a person, a van, a damage check, a walk-around and a refuel or parts purchase, each opened by its link
//     as the owner, a fleet manager, a driver, another company's owner and with a made-up link. What may be seen
//     opens; anything else shows the one "Not available" page within 5 seconds (no bare spinner), with nothing of what
//     it is, the same for "not allowed" and "not there". "Left the company" only for someone who really left.
//   - Without a connection: a page this phone doesn't have says it opens once back online, never that it's gone.
//   - A driver reads "You", not their own name, on their van's page; after the owner moves a van, its new fleet manager
//     sees who had it before and the moves (1 Dec 2026); Account never says "Not at a station yet" while it loads; a
//     wrong password on Delete account says so on each try, and goes when you type again.
// Run: emulators:exec --only auth,firestore,functions,storage "npm --prefix tests run links" (APP_DIR = the web build).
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
const PORT = 8097;
const URL0 = `http://127.0.0.1:${PORT}`;
const app = initializeApp({ projectId: 'demo-fleet-check' }, 'links-e2e');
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

// What the pages say (English).
const NA = 'Not available';
const NA_STAFF = 'This isn\'t in your company or at your station.';
const NA_DRIVER = 'Drivers see only their own van and their own records.';
const OFFLINE = 'This page opens once you\'re back online.';
const LEFT = 'Left the company';

// A company with two stations: Berlin (a fleet manager, a driver with a van) and Potsdam (another driver with a van);
// a van that moved from Potsdam to Berlin; someone who left; and another company.
const ORG = 'lkOrg1', ST1 = 'lkSt1', ST2 = 'lkSt2', ORG2 = 'lkOrg2', ST9 = 'lkSt9';
const OWNER = { email: 'olga.links@example.com', password: 'links-pass-1', name: 'Olga Owner' };
const MGR = { email: 'mona.links@example.com', password: 'links-pass-2', name: 'Mona Manager' };
const D1 = { email: 'dario.links@example.com', password: 'links-pass-3', name: 'Dario Driver' };
const D2 = { email: 'petra.links@example.com', password: 'links-pass-4', name: 'Petra Potsdam' };
const RIVAL = { email: 'rita.links@example.com', password: 'links-pass-5', name: 'Rita Rival' };
const GONE = { uid: 'lkLeft1', name: 'Lars Left' };
// Blind QA of cause 5, round 1 (F01): someone who drove in Potsdam and left read as "Left the company" to Berlin's
// fleet manager, who may know nothing of Potsdam's people.
const GONE2 = { uid: 'lkLeft2', name: 'Paula Gone' };
const VAN1 = 'lkVan1', VAN2 = 'lkVan2', VAN3 = 'lkVan3';
const PLATE = { [VAN1]: 'B-LN 1', [VAN2]: 'P-LN 2', [VAN3]: 'B-LN 3' };
let browser;

before(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const now = Date.now();
  for (const p of [OWNER, MGR, D1, D2, RIVAL]) p.uid = (await auth.createUser({ email: p.email, password: p.password, displayName: p.name })).uid;
  const b = db.batch();
  b.set(db.doc(`orgs/${ORG}`), { name: 'Links DSP', createdBy: OWNER.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
  b.set(db.doc(`orgs/${ORG}/stations/${ST1}`), { name: 'Berlin', code: 'DLK1', createdAt: now });
  b.set(db.doc(`orgs/${ORG}/stations/${ST2}`), { name: 'Potsdam', code: 'DLK2', createdAt: now });
  for (const [p, role, st] of [[OWNER, 'owner', null], [MGR, 'manager', ST1], [D1, 'driver', ST1], [D2, 'driver', ST2]]) {
    b.set(db.doc(`orgs/${ORG}/members/${p.uid}`), { role, stationIds: st ? [st] : [], email: p.email, name: p.name, joinedAt: now });
    b.set(db.doc(`orgs/${ORG}/names/${p.uid}`), { name: p.name, at: now });
    b.set(db.doc(`users/${p.uid}`), { orgIds: [ORG], orgId: ORG, email: p.email, name: p.name, lang: 'en' });
  }
  // Lars drove van 1 in Berlin, then left: only his name stays (src/lib/names.ts).
  b.set(db.doc(`orgs/${ORG}/names/${GONE.uid}`), { name: GONE.name, at: now - 30 * 86400_000 });
  b.set(db.doc(`orgs/${ORG}/names/${GONE2.uid}`), { name: GONE2.name, at: now - 30 * 86400_000 });
  b.set(db.doc(`orgs/${ORG2}`), { name: 'Rival DSP', createdBy: RIVAL.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
  b.set(db.doc(`orgs/${ORG2}/stations/${ST9}`), { name: 'Rival station', code: 'DRV1', createdAt: now });
  b.set(db.doc(`orgs/${ORG2}/members/${RIVAL.uid}`), { role: 'owner', stationIds: [], email: RIVAL.email, name: RIVAL.name, joinedAt: now });
  b.set(db.doc(`users/${RIVAL.uid}`), { orgIds: [ORG2], orgId: ORG2, email: RIVAL.email, name: RIVAL.name, lang: 'en' });

  const van = (id, st, extra = {}) => ({ name: '', plate: PLATE[id], cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', fuel: 'diesel', stationId: st, createdAt: now, createdBy: OWNER.uid, scanId: null, ...extra });
  const held = (a, driver) => ({ assignedTo: { assignmentId: a, driverId: driver.uid, since: now - 3600_000, kmStart: null, kmEnd: null } });
  b.set(db.doc(`orgs/${ORG}/vehicles/${VAN1}`), van(VAN1, ST1, held('lkA1', D1)));
  b.set(db.doc(`orgs/${ORG}/vehicles/${VAN2}`), van(VAN2, ST2, held('lkA2', D2)));
  // Its last dashboard photo is Petra's, from Potsdam (blind QA of cause 5, round 2, F04: Berlin's manager read her name).
  b.set(db.doc(`orgs/${ORG}/vehicles/${VAN3}`), van(VAN3, ST1, { dash: { km: 51234, fuelPct: 62, batteryPct: null, rangeKm: null, warnings: [], at: now - 9.5 * 86400_000, by: D2.uid, from: 'tour' } }));
  const asg = (id, vehicleId, driver, st, start, end, endReason) => b.set(db.doc(`orgs/${ORG}/assignments/${id}`), {
    vehicleId, vehicleName: PLATE[vehicleId], plate: PLATE[vehicleId], driverId: driver.uid, driverName: driver.name, stationId: st, start, end,
    startedBy: OWNER.uid, startedByName: OWNER.name, endedBy: end ? OWNER.uid : null, endedByName: end ? OWNER.name : null, endReason, createdAt: start,
    startWalkId: null, endWalkId: null, startVideoId: null, endVideoId: null, pickupRequested: false, kmStart: null, kmEnd: null,
  });
  asg('lkA0', VAN1, GONE, ST1, now - 20 * 86400_000, now - 19 * 86400_000, 'ended');
  asg('lkA1', VAN1, D1, ST1, now - 3600_000, null, null);
  asg('lkA4', VAN2, GONE2, ST2, now - 25 * 86400_000, now - 24 * 86400_000, 'driver removed');
  asg('lkA2', VAN2, D2, ST2, now - 3600_000, null, null);
  // Van 3 was Petra's in Potsdam, then moved to Berlin: Berlin's fleet manager doesn't see Potsdam's history.
  asg('lkA3', VAN3, D2, ST2, now - 10 * 86400_000, now - 9 * 86400_000, 'van moved');

  const walk = (id, vehicleId, driver, st) => b.set(db.doc(`orgs/${ORG}/walkarounds/${id}`), { vehicleId, vehicleName: PLATE[vehicleId], cls: 'large_van', stationId: st,
    source: 'camera', createdAt: now - 600_000, createdBy: driver.uid, totalMs: null, frames: 1, taken: 1, skipped: 0, retakes: 0, photos: [{ n: 1, label: 'Front', w: 900, h: 1200, takenAt: now - 600_000 }] });
  walk('lkW1', VAN1, D1, ST1);
  walk('lkW2', VAN2, D2, ST2);
  const check = (id, vehicleId, walkId, driver, st) => b.set(db.doc(`orgs/${ORG}/checks/${id}`), { vehicleId, vehicleName: PLATE[vehicleId], cls: 'large_van', walkId,
    createdBy: driver.uid, walkBy: driver.uid, stationId: st, tier: 'quick', model: 'test', photos: 1, notVisible: [], missedNote: '', createdAt: now - 500_000,
    status: 'submitted', submittedAt: now - 400_000, review: null, spots: [] });
  check('lkK1', VAN1, 'lkW1', D1, ST1);
  check('lkK2', VAN2, 'lkW2', D2, ST2);
  const buy = (id, vehicleId, driver, st) => b.set(db.doc(`orgs/${ORG}/purchases/${id}`), {
    kind: 'fuel', status: 'done', vehicleId, vehicleName: PLATE[vehicleId], plate: PLATE[vehicleId], stationId: st, model: null, vanFuel: 'diesel', tankL: 80,
    by: driver.uid, byName: driver.name, role: 'driver', vanDriverId: driver.uid, notTheirVan: false,
    dash: { path: '', at: now - 7200_000, ai: null, confidence: null, readable: true, issue: null, done: true }, lastKm: null,
    card: { needed: false, expected: null, result: null, read: null, tries: 0, why: null, expired: null, at: null }, decision: null, receipt: null,
    parts: [], note: null, flags: [], corrected: [], odometerKm: 48213, fuelPct: 90, litres: 52.4, total: 89.6, currency: 'EUR', merchant: 'Tankstelle',
    cancel: null, createdAt: now - 7200_000, updatedAt: now - 7000_000, doneAt: now - 7000_000,
  });
  buy('lkP1', VAN1, D1, ST1);
  buy('lkP2', VAN2, D2, ST2);
  // Dario's tour with van 1, for "You" on the van's page.
  b.set(db.doc(`orgs/${ORG}/tours/lkT1`), { driverId: D1.uid, driverName: D1.name, vehicleId: VAN1, vehicleName: PLATE[VAN1], plate: PLATE[VAN1], stationId: ST1,
    model: null, cls: 'large_van', fuel: 'diesel', assignmentId: 'lkA1', start: { readingId: 'r1', at: now - 3000_000, km: 48100, fuelPct: 90, batteryPct: null },
    end: { readingId: 'r2', at: now - 1000_000, km: 48213, fuelPct: 70, batteryPct: null }, endedHow: 'photo', refuel: null, km: 113, hours: 0.55, used: null,
    unit: null, per100: null, warnings: [], startAt: now - 3000_000, createdAt: now - 3000_000 });
  await b.commit();
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: process.env.CHROME_PATH ? ['--no-sandbox'] : [] });
});

after(async () => {
  if (boots.length) {
    const xs = boots.slice().sort((a, b) => a - b);
    console.log(`App drawn after opening a link: median ${xs[Math.floor(xs.length / 2)]} ms, slowest ${xs[xs.length - 1]} ms (${xs.length} opens)`);
  }
  await browser?.close();
  server.close();
});

async function signedIn(who) {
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

const bodyText = (page) => page.evaluate(() => document.getElementById('root')?.innerText || '');

/**
 * Opens a page by its link and waits until the app is drawn; from then on what it shows must be clear within 5
 * seconds: `want` (all of these texts) and none of `not`. Returns what it showed.
 */
// How long the app takes to open by a link (until it's drawn), to tell the app's start from the page's answer.
const boots = [];
async function opened(page, path, want, not = []) {
  const b0 = Date.now();
  await page.goto(URL0 + path);
  await page.locator('[role=tablist] >> visible=true').last().waitFor({ timeout: 60_000 });
  boots.push(Date.now() - b0);
  const t0 = Date.now();
  let text = '';
  // What must never show, also for a moment while it loads ("Refuel" over a parts page: blind QA of cause 5, round 2).
  const never = not.filter((w) => w !== 'Loading…');
  const flashed = new Set();
  while (Date.now() - t0 < 5000) {
    text = await bodyText(page) + '\n' + await page.title();
    for (const w of never) if (text.includes(w)) flashed.add(w);
    if (want.every((w) => text.includes(w))) break;
    await page.waitForTimeout(100);
  }
  // Settled: what it shows a moment later too (a refusal that only comes late, a name that shows after all).
  await page.waitForTimeout(1500);
  text = await bodyText(page);
  return { ok: want.every((w) => text.includes(w)), bad: [...new Set([...flashed, ...not.filter((w) => text.includes(w))])], text };
}

// What each page shows when it opens, and what of it must never show to someone who may not see it.
const PAGES = {
  person: (p) => ({ path: `/person/${p.uid}`, shows: [p.name], secret: [p.name] }),
  van: (id) => ({ path: `/vehicle/${id}`, shows: [PLATE[id]], secret: [PLATE[id]] }),
  check: (id, vanId) => ({ path: `/check/${id}`, shows: [PLATE[vanId]], secret: [PLATE[vanId]] }),
  walk: (id, vanId) => ({ path: `/walk/${id}`, shows: ['Walk-around'], secret: [PLATE[vanId]] }),
  buy: (id, vanId) => ({ path: `/buy/${id}`, shows: [PLATE[vanId]], secret: [PLATE[vanId], 'Refuel'] }),
};
const MADE_UP = [
  ['person', { path: '/person/nobodyLk9', secret: [] }],
  ['van', { path: '/vehicle/noVanLk9', secret: [] }],
  ['check', { path: '/check/noCheckLk9', secret: [] }],
  ['walk', { path: '/walk/noWalkLk9', secret: [] }],
  ['buy', { path: '/buy/noBuyLk9', secret: ['Refuel'] }],
];

async function guard(who, cases, naText) {
  const { ctx, page, errors } = await signedIn(who);
  const problems = [];
  try {
    for (const [what, pg, expect] of cases) {
      if (expect === 'open') {
        const r = await opened(page, pg.path, pg.shows, [NA, LEFT, OFFLINE]);
        if (!r.ok || r.bad.length) problems.push(`${what} ${pg.path}: should open (${r.bad.join(', ') || 'not shown within 5 s'})`);
      } else if (expect === 'left') {
        const r = await opened(page, pg.path, [...pg.shows, LEFT], [NA]);
        if (!r.ok || r.bad.length) problems.push(`${what} ${pg.path}: should say ${pg.shows[0]} left (${r.bad.join(', ') || 'not shown within 5 s'})`);
      } else {
        const r = await opened(page, pg.path, [NA, naText], [LEFT, OFFLINE, 'Loading…', ...pg.secret]);
        if (!r.ok || r.bad.length) problems.push(`${what} ${pg.path}: should be "${NA}" (${r.bad.length ? `shows ${r.bad.join(', ')}` : 'not within 5 s'}): ${r.text.slice(0, 160).replace(/\s+/g, ' ')}`);
      }
    }
    assert.deepEqual(problems, [], `as ${who.name}`);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
}

const made = (expect) => MADE_UP.map(([what, pg]) => [`made-up ${what}`, pg, expect]);

test('cause 5 guard: the owner opens everything of the company; a made-up link is "Not available"', async () => {
  await guard(OWNER, [
    ['person', PAGES.person(D1), 'open'], ['person', PAGES.person(D2), 'open'], ['person who left', PAGES.person(GONE), 'left'],
    ['person who left Potsdam', PAGES.person(GONE2), 'left'],
    ['van', PAGES.van(VAN1), 'open'], ['van', PAGES.van(VAN2), 'open'],
    ['check', PAGES.check('lkK2', VAN2), 'open'], ['walk', PAGES.walk('lkW2', VAN2), 'open'], ['buy', PAGES.buy('lkP2', VAN2), 'open'],
    ...made('na'),
  ], NA_STAFF);
});

test('cause 5 guard: a fleet manager opens their station\'s; another station\'s is "Not available", with nothing of it', async () => {
  await guard(MGR, [
    ['person', PAGES.person(D1), 'open'], ['person who left', PAGES.person(GONE), 'left'],
    ['van', PAGES.van(VAN1), 'open'], ['check', PAGES.check('lkK1', VAN1), 'open'], ['walk', PAGES.walk('lkW1', VAN1), 'open'], ['buy', PAGES.buy('lkP1', VAN1), 'open'],
    ['another station\'s person', PAGES.person(D2), 'na'], ['another station\'s van', PAGES.van(VAN2), 'na'],
    ['someone who left another station', PAGES.person(GONE2), 'na'],
    ['another station\'s check', PAGES.check('lkK2', VAN2), 'na'], ['another station\'s walk-around', PAGES.walk('lkW2', VAN2), 'na'],
    ['another station\'s refuel', PAGES.buy('lkP2', VAN2), 'na'],
    ['parts for another station\'s van', { path: `/buy/new?van=${VAN2}&kind=parts`, secret: [PLATE[VAN2], 'Refuel'] }, 'na'],
    ...made('na'),
  ], NA_STAFF);
});

test('cause 5 guard: a driver opens their own van and records; anything else is "Not available", never "Left the company"', async () => {
  await guard(D1, [
    ['own page', PAGES.person(D1), 'open'], ['own van', PAGES.van(VAN1), 'open'],
    ['own check', PAGES.check('lkK1', VAN1), 'open'], ['own walk-around', PAGES.walk('lkW1', VAN1), 'open'], ['own refuel', PAGES.buy('lkP1', VAN1), 'open'],
    ['another driver', PAGES.person(D2), 'na'], ['the owner', PAGES.person(OWNER), 'na'], ['someone who left', PAGES.person(GONE), 'na'],
    ['another van', PAGES.van(VAN2), 'na'], ['a van of their station', PAGES.van(VAN3), 'na'],
    ['another driver\'s check', PAGES.check('lkK2', VAN2), 'na'], ['another driver\'s walk-around', PAGES.walk('lkW2', VAN2), 'na'],
    ['another driver\'s refuel', PAGES.buy('lkP2', VAN2), 'na'],
    ...made('na'),
  ], NA_DRIVER);
});

test('cause 5 guard: another company\'s owner gets "Not available" for everything of this company, never "Left the company"', async () => {
  await guard(RIVAL, [
    ['person', PAGES.person(D1), 'na'], ['person who left', PAGES.person(GONE), 'na'], ['owner', PAGES.person(OWNER), 'na'],
    ['van', PAGES.van(VAN1), 'na'], ['check', PAGES.check('lkK1', VAN1), 'na'], ['walk-around', PAGES.walk('lkW1', VAN1), 'na'], ['refuel', PAGES.buy('lkP1', VAN1), 'na'],
  ], NA_STAFF);
});

test('cause 5 guard: without a connection, a page this phone doesn\'t have says it opens once back online, never that it\'s gone', async () => {
  const { ctx, page, errors } = await signedIn(MGR);
  try {
    // What the phone saw: Fleet and People.
    await page.goto(`${URL0}/people`);
    await page.locator(`text=${D1.name} >> visible=true`).first().waitFor({ timeout: 30_000 });
    await page.waitForTimeout(3000);
    await ctx.setOffline(true);
    const problems = [];
    // What this phone saw (Berlin's lists) may open from its copy, showing what it is; the rest (Potsdam's, a made-up
    // link) says it opens once back online.
    for (const [path, saved] of [[`/person/${D1.uid}`, D1.name], [`/person/${D2.uid}`, null], [`/vehicle/${VAN2}`, null], ['/check/lkK1', 'Damage check'],
      ['/walk/lkW1', 'Walk-around, B-LN 1'], ['/buy/lkP1', 'Refuel: B-LN 1'], ['/vehicle/noVanLk9', null]]) {
      await page.goto(URL0 + path).catch(() => {});
      await page.locator('[role=tablist] >> visible=true').last().waitFor({ timeout: 60_000 });
      const t0 = Date.now();
      let text = '';
      const clear = (x) => x.includes(OFFLINE) || (!!saved && x.includes(saved) && !x.includes('Loading…'));
      // Within 5 seconds, and never "Not available", "Left the company" or "isn't in the fleet any more" (nobody
      // asked the server).
      while (Date.now() - t0 < 5000) {
        text = await bodyText(page);
        if (clear(text)) break;
        await page.waitForTimeout(100);
      }
      await page.waitForTimeout(1000);
      text = await bodyText(page);
      const settled = clear(text);
      const wrong = [NA, LEFT, 'isn\'t in the fleet any more', 'isn\'t available'].filter((w) => text.includes(w));
      if (!settled || wrong.length) problems.push(`${path}: ${wrong.length ? `says ${wrong.join(', ')}` : 'no clear page within 5 s'}: ${text.slice(0, 160).replace(/\s+/g, ' ')}`);
    }
    await ctx.setOffline(false);
    assert.deepEqual(problems, []);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test('cause 5.4: a driver reads "You" on their van\'s page, never their own name', async () => {
  const { ctx, page, errors } = await signedIn(D1);
  try {
    await page.goto(`${URL0}/vehicle/${VAN1}?tab=history`);
    await page.locator('text=Drivers of this van >> visible=true').first().waitFor({ timeout: 30_000 });
    await page.waitForTimeout(3000);
    const text = await bodyText(page);
    // The tour, the refuel and the time they've had the van.
    assert.ok(!text.includes(D1.name), `no "${D1.name}" on their van's page: ${text.replace(/\s+/g, ' ').slice(0, 400)}`);
    assert.ok(text.includes('Tours') && text.includes('Fuel, wash and parts'), 'the tour and the refuel are shown');
    assert.ok(/\bYou\b/.test(text), '"You" instead');
    // At the start of a line too, never "you – 30 Nov" (blind QA of cause 5, round 1: the walk-arounds list).
    await page.goto(`${URL0}/vehicle/${VAN1}`);
    // (Drivers have no walk-around list since 2026-12-23: the whole Damage tab is read.)
    await page.locator('[role=tab] >> text="Details" >> visible=true').first().waitFor({ timeout: 30_000 });
    await page.waitForTimeout(2000);
    const damage = await bodyText(page);
    assert.doesNotMatch(damage, /(^|\n)\s*you\b/, `no line starting with "you": ${damage.replace(/\s+/g, ' ').slice(0, 400)}`);
    // Their own refuel (MUST 14.19; blind test, 23 Dec 2026: "Alex Demo took the dashboard photo." to Alex).
    await page.goto(`${URL0}/buy/lkP1`);
    await page.locator('text=You took the dashboard photo >> visible=true').first().waitFor({ timeout: 30_000 });
    const refuel = await bodyText(page);
    assert.ok(!refuel.includes(D1.name), `no "${D1.name}" on their own refuel: ${refuel.replace(/\s+/g, ' ').slice(0, 400)}`);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

/** A server action as someone (the emulators' sign-in and functions, as the app calls them). */
async function callAs(p, fn, data) {
  const r = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: p.email, password: p.password, returnSecureToken: true }) });
  const { idToken } = await r.json();
  const res = await (await fetch(`http://127.0.0.1:5001/demo-fleet-check/us-central1/${fn}`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}` }, body: JSON.stringify({ data }) })).json();
  assert.ok(!res.error, `${fn}: ${JSON.stringify(res.error)}`);
  return res.result;
}

// Product owner, 1 Dec 2026 (fix plan, criterion 4, in place of cause 5.3): a van that moves takes its records with
// it, so its new fleet manager sees who had it before, and the van's history shows each move.
test('a van moved by the owner: its new fleet manager sees who had it before, and the moves in its history', async () => {
  // Van 3 was Petra's in Potsdam. The owner moves it to Potsdam (where its records are) and back to Berlin.
  await callAs(OWNER, 'moveVan', { orgId: ORG, vehicleId: VAN3, stationId: ST2, expect: null });
  await callAs(OWNER, 'moveVan', { orgId: ORG, vehicleId: VAN3, stationId: ST1, expect: null });
  const { ctx, page, errors } = await signedIn(MGR);
  try {
    await page.goto(`${URL0}/vehicle/${VAN3}?tab=history`);
    await page.locator(`text=${D2.name} >> visible=true`).first().waitFor({ timeout: 30_000 });
    await page.locator('text=Moved from Potsdam to Berlin >> visible=true').first().waitFor({ timeout: 30_000 });
    const text = await bodyText(page);
    assert.match(text, /Moved from Berlin to Potsdam/, 'both moves');
    assert.ok(text.includes(OWNER.name), `who moved it: ${text.replace(/\s+/g, ' ').slice(0, 400)}`);
    assert.ok(!text.includes('Nobody has had this van'), 'not "Nobody has had this van at your station yet"');
    // Petra works in Potsdam: her page stays closed to Berlin's manager, also now that a van she had is in Berlin, and
    // she hasn't left (blind test, 23 Dec 2026, F02: "Left the company", with her record to fill in).
    await page.goto(`${URL0}/person/${D2.uid}`);
    await page.locator(`text=${NA} >> visible=true`).first().waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    const hers = await bodyText(page);
    for (const w of [D2.name, LEFT, 'is no longer in', 'Record', 'Add an incident']) assert.ok(!hers.includes(w), `her page says "${w}": ${hers.replace(/\s+/g, ' ').slice(0, 300)}`);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
  // Drivers see nothing of it: Petra opens her old handover's van by link and reads "Not available", as before.
  const d = await signedIn(D2);
  try {
    await d.page.goto(`${URL0}/vehicle/${VAN3}?tab=history`);
    await d.page.locator('text=Not available >> visible=true').first().waitFor({ timeout: 30_000 });
    assert.ok(!(await bodyText(d.page)).includes('Moved from'), 'no moves for a driver');
  } finally { await d.ctx.close(); }
});

test('cause 5.6: Account never says "Not at a station yet" while it loads; Delete account answers each try', async () => {
  const { ctx, page, errors } = await signedIn(MGR);
  try {
    // Opened by its link: watched from the first moment the page is drawn.
    await page.goto(`${URL0}/account`);
    let seen = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 8000) {
      if ((await bodyText(page)).includes('Not at a station yet')) { seen = true; break; }
      await page.waitForTimeout(50);
    }
    assert.equal(seen, false, 'a fleet manager of Berlin read "Not at a station yet"');
    await page.locator('text=Station: Berlin. >> visible=true').first().waitFor({ timeout: 30_000 });

    // A wrong password: said on each try, and gone as soon as you type again.
    await page.locator('[role=button] >> text="Delete account" >> visible=true').first().click();
    const pw = page.locator('input[type=password] >> visible=true').first();
    await pw.waitFor({ timeout: 30_000 });
    // "The password is wrong.": the form asks only for the password (blind QA of cause 5; fix plan, Other).
    const wrong = page.locator('text=The password is wrong. >> visible=true');
    for (const attempt of [1, 2]) {
      await pw.fill(`not-the-password-${attempt}`);
      assert.equal(await wrong.count(), 0, `try ${attempt}: no old message while typing`);
      await page.locator('[role=button] >> text="Delete my account" >> visible=true').first().click();
      await page.locator('[role=button] >> text="Tap again to delete your account for good" >> visible=true').first().click();
      await wrong.first().waitFor({ timeout: 15_000 });
      await pw.press('End');
      await pw.type('x');
      assert.equal(await wrong.count(), 0, `try ${attempt}: the message goes when you type again`);
    }
    assert.ok((await auth.getUser(MGR.uid)).uid, 'the account is still there');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
