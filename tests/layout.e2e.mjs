// Blind test, 26 Nov 2026, cause 4: the layout in every language, at phone width, in a real browser against the
// emulators (Test workflow, job "Layout in every language").
//   - Arabic and Persian: after signing in, the whole app is on screen and every button works (it was drawn 10,000 px
//     off the screen, and nothing could be tapped, not even the language switch).
//   - The guard: Fleet, a van, Review, People, Data, Account and the camera in all 32 languages: the app is on the
//     screen, nothing runs off its edge, the app's own texts aren't cut or tiny, and no English is left on a
//     translated screen (tests/layoutcheck.mjs says what counts).
//   - Long names (no spaces, an emoji) don't run off a card; a name over 40 characters is refused with a message.
// Run: emulators:exec --only auth,firestore,functions,storage "npm --prefix tests run layout" (APP_DIR = the web build).
import assert from 'node:assert/strict';
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { after, before, test } from 'node:test';

import { chromium } from 'playwright';

import { layoutProblems } from './layoutcheck.mjs';

const fnRequire = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp } = fnRequire('firebase-admin/app');
const { getAuth } = fnRequire('firebase-admin/auth');
const { FieldValue, getFirestore } = fnRequire('firebase-admin/firestore');

const APP_DIR = process.env.APP_DIR || new URL('../dist-e2e', import.meta.url).pathname;
const PORT = 8098;
const URL0 = `http://127.0.0.1:${PORT}`;
const app = initializeApp({ projectId: 'demo-fleet-check' }, 'layout-e2e');
const db = getFirestore(app);
const auth = getAuth(app);
const I18N = new URL('../public/i18n/', import.meta.url).pathname;
// English and the 31 translations.
const ALL = ['en', ...readdirSync(I18N).filter((f) => /^[a-z]{2}\.json$/.test(f)).map((f) => f.slice(0, 2)).sort()];
// LAYOUT_LANGS=de,ar: only those, to look into a problem on this computer (CI always checks all of them).
const CODES = process.env.LAYOUT_LANGS ? process.env.LAYOUT_LANGS.split(',') : ALL;

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, URL0).pathname);
  let f = join(APP_DIR, p);
  if (!existsSync(f) || statSync(f).isDirectory()) f = join(APP_DIR, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'cache-control': p === '/sw.js' ? 'no-cache' : 'no-store' });
  createReadStream(f).pipe(res);
});

// A company with what the main screens show: a van with a driver whose name has no spaces, a free van, a damage check
// waiting for review by that driver, a driver whose name starts with an emoji, and a change of this phone that stopped.
const ORG = 'layoutOrg1', ST = 'layoutSt1', VAN = 'layoutVan1', VAN2 = 'layoutVan2', CHECK = 'layoutCheck1';
// Blind QA of cause 4, round 1: two drivers called Yilmaz, one with the Turkish dotless ı (the Data tab's search
// missed one of them), a phone number (it read "0198 0000 151 49+" in Arabic), and a deadline whose German name is one
// long word ("Versicherungsverlängerung" broke in the middle on the Fleet card).
const YILMAZ = [['lyYilmaz1', 'Ali Yilmaz'], ['lyYilmaz2', 'Ayşe Yılmaz']];
const PHONE = '+49 151 0000 0198';
const OWNER = { email: 'lena.layout@example.com', password: 'layout-pass-1', name: 'Lena Owner' };
const LONG = { email: 'long.layout@example.com', password: 'layout-pass-2', name: 'Maximilianalexanderwilhelmfriedrich Schwarzenbergerhausen' };
const EMOJI = { email: 'emoji.layout@example.com', password: 'layout-pass-3', name: '😀 Emma Stone' };
// An owner of their own for the right-to-left test: it switches the language, which follows the person (their profile).
const RTL = { email: 'rami.layout@example.com', password: 'layout-pass-4', name: 'Rami Owner' };
let browser;

before(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const now = Date.now();
  for (const p of [OWNER, LONG, EMOJI, RTL]) p.uid = (await auth.createUser({ email: p.email, password: p.password, displayName: p.name })).uid;
  const b = db.batch();
  b.set(db.doc(`orgs/${ORG}`), { name: 'Layout DSP', createdBy: OWNER.uid, createdAt: now, stationsReady: true, aiTier: 'quick' });
  b.set(db.doc(`orgs/${ORG}/stations/${ST}`), { name: 'Layout station', code: 'DLY1', createdAt: now });
  for (const [p, role] of [[OWNER, 'owner'], [LONG, 'driver'], [EMOJI, 'driver'], [RTL, 'owner']]) {
    b.set(db.doc(`orgs/${ORG}/members/${p.uid}`), { role, stationIds: role === 'owner' ? [] : [ST], email: p.email, name: p.name, joinedAt: now, ...(p === LONG ? { phone: PHONE } : null) });
    b.set(db.doc(`orgs/${ORG}/names/${p.uid}`), { name: p.name, at: now });
    b.set(db.doc(`users/${p.uid}`), { orgIds: [ORG], orgId: ORG, email: p.email, name: p.name });
  }
  for (const [id, name] of YILMAZ) {
    b.set(db.doc(`orgs/${ORG}/members/${id}`), { role: 'driver', stationIds: [ST], email: `${id}@example.com`, name, joinedAt: now });
    b.set(db.doc(`orgs/${ORG}/names/${id}`), { name, at: now });
  }
  b.set(db.doc(`orgs/${ORG}/vehicleDetails/${VAN}`), { stationId: ST, insuranceRenewal: new Date(now + 25 * 86400_000).toISOString().slice(0, 10) });
  const van = (n) => ({ name: '', plate: `B-LY ${n}`, cls: 'large_van', roof: 'high', slideL: 'no', slideR: 'yes', rear: 'barn', fuel: 'diesel', stationId: ST, createdAt: now + n, createdBy: OWNER.uid, scanId: null });
  b.set(db.doc(`orgs/${ORG}/vehicles/${VAN}`), { ...van(1), assignedTo: { assignmentId: 'lyA1', driverId: LONG.uid, since: now - 3600_000, kmStart: null, kmEnd: null } });
  b.set(db.doc(`orgs/${ORG}/vehicles/${VAN2}`), van(2));
  b.set(db.doc(`orgs/${ORG}/assignments/lyA1`), { vehicleId: VAN, vehicleName: 'B-LY 1', plate: 'B-LY 1', driverId: LONG.uid, driverName: LONG.name, stationId: ST,
    start: now - 3600_000, end: null, startedBy: OWNER.uid, startedByName: OWNER.name, endedBy: null, endedByName: null, endReason: null, createdAt: now - 3600_000 });
  b.set(db.doc(`orgs/${ORG}/walkarounds/lyWalk1`), { vehicleId: VAN, vehicleName: 'B-LY 1', cls: 'large_van', stationId: ST, source: 'camera', createdAt: now - 600_000,
    createdBy: LONG.uid, totalMs: null, frames: 1, taken: 1, skipped: 0, retakes: 0, photos: [{ n: 1, label: 'Front', w: 900, h: 1200, takenAt: now - 600_000 }] });
  b.set(db.doc(`orgs/${ORG}/checks/${CHECK}`), { vehicleId: VAN, vehicleName: 'B-LY 1', cls: 'large_van', walkId: 'lyWalk1', createdBy: LONG.uid, walkBy: LONG.uid, stationId: ST,
    tier: 'quick', model: 'test', photos: 1, notVisible: [], missedNote: '', createdAt: now - 500_000, status: 'submitted', submittedAt: now - 400_000, review: null,
    spots: [{ photo: 0, photoLabel: 'Front', box: [0.3, 0.35, 0.5, 0.5], panel: 'front bumper', type: 'scratch', sizeCm: 6, conf: 0.8, mightBe: null, closeup: '', refPath: null, closeups: [], verdict: null, feedback: null, markPath: null }] });
  await b.commit();
  // CHROME_PATH: a Chrome already on this computer, to run the test without Playwright's own browser.
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(process.env.CHROME_PATH ? ['--no-sandbox'] : [])] });
});

after(async () => {
  await browser?.close();
  server.close();
  setTimeout(() => process.exit(process.exitCode || 0), 500).unref();
});

const dictOf = (code) => (code === 'en'
  ? Object.fromEntries(Object.keys(JSON.parse(readFileSync(join(I18N, 'de.json'), 'utf8'))).map((k) => [k, k]))
  : JSON.parse(readFileSync(join(I18N, `${code}.json`), 'utf8')));

/** A change made on this phone in English that stopped: its card must show in the language chosen later (4.4). */
const stoppedChange = (uid) => ({
  id: 'lyJob1', type: 'change', what: 'change', orgId: ORG, uid, vehicleId: VAN2, vehicleName: 'B-LY 2', assignmentId: null, then: null,
  createdAt: Date.now() - 60_000, files: [], status: 'failed', personId: EMOJI.uid,
  title: 'Give B-LY 2 to 😀 Emma Stone', titleSrc: { k: 'Give {van} to {name}', v: { van: 'B-LY 2', name: '😀 Emma Stone' } },
  error: 'This change was refused. Check that you still belong to this company and may change it.',
  errorSrc: { k: 'This change was refused. Check that you still belong to this company and may change it.' },
  errorCode: 'permission-denied', change: { kind: 'call', fn: 'assignVan', data: { orgId: ORG, vehicleId: VAN2, driverId: EMOJI.uid, expect: null, rid: 'rlayout1' } },
});

async function signedIn(code, viewport = { width: 390, height: 844 }, who = OWNER) {
  const ctx = await browser.newContext({ viewport, locale: 'en-GB' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${URL0}/sign-in`);
  await page.evaluate(({ l, job }) => { localStorage.setItem('fc.lang', l); localStorage.setItem('fc.outbox.v1', JSON.stringify([job])); }, { l: code, job: stoppedChange(who.uid) });
  await page.goto(`${URL0}/sign-in`);
  await page.locator('input[type=email] >> visible=true').fill(who.email);
  await page.locator('input[type=password] >> visible=true').fill(who.password);
  await page.locator('input[type=password] >> visible=true').press('Enter');
  await page.locator('[role=tablist] >> visible=true').last().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  // Signed in, the app must still be in the language asked for (and keep it on a reload).
  const shown = await page.evaluate(() => ({ html: document.documentElement.lang, kept: localStorage.getItem('fc.lang') }));
  const prof = (await db.doc(`users/${who.uid}`).get()).data() || {};
  if (shown.html !== code || shown.kept !== code) console.log(`signed in for ${code}: shown ${shown.html}, kept ${shown.kept}, profile lang ${prof.lang} appLang ${prof.appLang}`);
  return { ctx, page, errors };
}

const SCREENS = [
  ['Fleet', '/'], ['a van', `/vehicle/${VAN}`], ['Review', '/review'], ['People', '/people'], ['Data', '/data'], ['Account', '/account'],
  ['the van with the stopped change', `/vehicle/${VAN2}`], ['the camera', `/scan/${VAN2}`],
];

/**
 * Blind QA of cause 4, round 1, in Arabic and Persian: the back arrow points back (to the right); the names of a page's
 * parts (a van's Damage, Details; a person's Record, Tours) sit in the middle of their tabs, not at the top; a phone
 * number reads left to right ("+49 151 …", not "… 151 49+").
 */
async function rightToLeftDetails(page, code) {
  const back = dictOf(code).Back;
  const open = [
    ['a van', async () => { await page.goto(`${URL0}/`); await page.locator('[role=button][aria-label^="B-LY 1"] >> visible=true').first().click({ timeout: 30_000 }); }],
    ['a person', async () => { await page.goto(`${URL0}/people`); await page.locator('text=/Maximilian/ >> visible=true').first().click({ timeout: 30_000 }); }],
  ];
  for (const [what, go] of open) {
    await go();
    await page.locator(`[aria-label="${back}"] >> visible=true`).first().waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1000);
    const seen = await page.evaluate((back) => {
      const b = [...document.querySelectorAll(`[aria-label="${back}"]`)].find((e) => e.getBoundingClientRect().width > 0);
      // The arrow as drawn: the first picture inside the button, turned round by itself or by anything around it.
      const pic = [...b.querySelectorAll('*')].find((e) => getComputedStyle(e).backgroundImage !== 'none' || ['IMG', 'svg'].includes(e.tagName));
      let sign = 1;
      for (let e = pic; e && e !== document.body; e = e.parentElement) {
        const t = getComputedStyle(e).transform;
        if (t && t !== 'none') sign *= Math.sign(new DOMMatrix(t).a) || 1;
      }
      // The page's own tabs (not the tab bar at the bottom): each name in the middle of its tab, top to bottom.
      const off = [];
      for (const list of document.querySelectorAll('[role=tablist]')) {
        if (list.getBoundingClientRect().top > innerHeight - 120) continue;
        for (const tab of list.querySelectorAll('[role=tab]')) {
          const name = [...tab.querySelectorAll('div[dir="auto"]')].find((e) => e.textContent.trim());
          if (!name) continue;
          const a = tab.getBoundingClientRect(), n = name.getBoundingClientRect();
          const d = Math.abs((n.top + n.bottom) / 2 - (a.top + a.bottom) / 2);
          if (d > 4) off.push(`"${name.textContent.trim()}" ${Math.round(d)} px from the middle`);
        }
      }
      return { mirrored: sign < 0, off };
    }, back);
    assert.ok(seen.mirrored, `${code} ${what}: the back arrow points to the right`);
    assert.deepEqual(seen.off, [], `${code} ${what}: the tabs' names are in the middle of their tabs`);
  }
  // The phone number is on the person's page (the People list shows a driver's van instead).
  await page.goto(`${URL0}/person/${LONG.uid}`);
  await page.locator('text=/0198/ >> visible=true').first().waitFor({ timeout: 30_000 });
  const order = await page.evaluate(() => {
    const w = document.createTreeWalker(document.getElementById('root'), NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const i = n.textContent.indexOf('+49'), j = n.textContent.indexOf('0198');
      if (i < 0 || j < 0) continue;
      const at = (k) => { const r = document.createRange(); r.setStart(n, k); r.setEnd(n, k + 1); return r.getBoundingClientRect().left; };
      return { plus: at(i), last: at(j + 3) };
    }
    return null;
  });
  assert.ok(order && order.plus < order.last, `${code}: the phone number reads left to right (${JSON.stringify(order)})`);
}

/**
 * Blind QA of cause 4, round 2: on a desktop the tab bar puts each tab's name beside its icon; the names were drawn at
 * 10 px at the top of the bar, partly over the icons.
 */
async function desktopTabNames(page, code) {
  const tabs = await page.evaluate(() => {
    const bar = [...document.querySelectorAll('[role=tablist]')].find((l) => l.getBoundingClientRect().top > innerHeight - 120);
    return [...bar.querySelectorAll('[role=tab]')].map((tab) => {
      const icon = tab.querySelector('svg')?.getBoundingClientRect();
      // The name, not the count badge that sits on the icon.
      const name = [...tab.querySelectorAll('div[dir="auto"]')].find((e) => e.textContent.trim() && !/^[\d٠-٩۰-۹]+\+?$/.test(e.textContent.trim()));
      const n = name.getBoundingClientRect();
      return { text: name.textContent.trim(), px: parseFloat(getComputedStyle(name).fontSize), apart: !icon || n.left >= icon.right - 1 || n.right <= icon.left + 1,
        level: !icon || Math.abs((n.top + n.bottom) / 2 - (icon.top + icon.bottom) / 2) <= 4 };
    });
  });
  const bad = tabs.filter((x) => x.px < 12 || !x.apart || !x.level);
  assert.deepEqual(bad, [], `${code} at desktop width: each tab's name beside its icon, at 12 px or more`);
}


test('hunt: a van tapped right after the app opens, cold', async () => {
  const back = dictOf('ar').Back;
  await db.doc(`users/${RTL.uid}`).set({ lang: FieldValue.delete(), appLang: FieldValue.delete() }, { merge: true });
  const { ctx, page, errors } = await signedIn('ar', { width: 390, height: 844 }, RTL);
  const log = [], nav = []; let t0 = Date.now();
  page.on('console', (m) => log.push(`${Date.now() - t0} ${m.text().slice(0, 260)}`));
  page.on('framenavigated', (f) => nav.push(`${Date.now() - t0} ${f.url()}`));
  await page.addInitScript(() => {
    const t = performance.timeOrigin, say = (x) => console.log(`@ ${Math.round(performance.now())} ${x}`);
    for (const ev of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'pointercancel']) document.addEventListener(ev, (e) => say(`${ev} on ${e.target?.closest?.('[role=button]')?.getAttribute('aria-label') || e.target?.tagName} still there ${document.contains(e.target)}`), true);
    for (const k of ['pushState', 'replaceState']) { const o = history[k].bind(history); history[k] = (...a) => { say(`${k} ${a[2]}`); return o(...a); }; }
    addEventListener('popstate', () => say('popstate ' + location.href));
    new MutationObserver(() => { const n = document.querySelectorAll('[role=button][aria-label^="B-LY 1"]').length, h = document.querySelectorAll('[data-testid=header-back]').length, k = `${n}/${h}/${document.querySelectorAll('[role=progressbar]').length}`; if (k !== window.__k) { window.__k = k; say(`rows/back/wheels ${k} at ${location.pathname}`); } }).observe(document.documentElement, { childList: true, subtree: true });
  });
  for (let round = 0; round < 8; round++) {
    for (const [what, url, row] of [['van', '/', '[role=button][aria-label^="B-LY 1"] >> visible=true'], ['person', '/people', 'text=/Maximilian/ >> visible=true']]) {
      log.length = 0; nav.length = 0; t0 = Date.now();
      await page.goto(`${URL0}${url}`);
      await page.locator(row).first().click({ timeout: 30_000 });
      const clicked = Date.now() - t0;
      const ok = await page.locator(`[aria-label="${back}"] >> visible=true`).first().waitFor({ timeout: 15_000 }).then(() => true, () => false);
      if (ok) { console.log(`COLD ok ${round} ${what}, clicked ${clicked}, back ${Date.now() - t0}`); await page.waitForTimeout(1000); continue; }
      const st = await page.evaluate(() => ({ url: location.href, lang: document.documentElement.lang, text: document.getElementById('root').innerText.replace(/\s+/g, ' ').slice(0, 700),
        header: [...document.querySelectorAll('[data-testid=header-back]')].map((e) => `${e.getAttribute('aria-label')} ${JSON.stringify(e.getBoundingClientRect())}`) }));
      console.log(`COLD FAILED ${round} ${what} clicked ${clicked}`, JSON.stringify(st), JSON.stringify(nav), JSON.stringify(errors)); for (const l of log) console.log(`COLD log ${l}`);
    }
  }
  await ctx.close();
});
