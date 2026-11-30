// Blind QA of 30 Nov 2026 (round 2, "not in the map"): in a desktop-wide window, right after switching between
// Review and Fleet, the tester's snapshot showed both pages at once, and a click on a Fleet row was blocked by the
// Review page until a reload. This drives the same world (the demo company, its fleet manager) at desktop width, in a
// desktop browser and in a phone browser made wide (the tester's), switching tabs and opening pages in the app, and
// checks after every step: one tab page is shown (the others aria-hidden), it is the one on top everywhere, and a van
// row on Fleet takes a click.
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
const PROJECT = 'demo-fleet-check';
const app = initializeApp({ projectId: PROJECT }, 'tabs-e2e');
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

let browser, manager;

before(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  // The app creator opens a demo company, as the tester's world does (qa/seed.mjs); its fleet manager is ours.
  const email = 'cleo.tabs@example.com', password = 'tabs-pass-1';
  const u = await auth.createUser({ email, password, displayName: 'Cleo Tabs' });
  await auth.setCustomUserClaims(u.uid, { creator: true });
  await db.doc(`users/${u.uid}`).set({ orgIds: [], email, name: 'Cleo Tabs' });
  const r = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
  const { idToken } = await r.json();
  const made = await (await fetch(`http://127.0.0.1:5001/${PROJECT}/us-central1/createDemoCompany`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}` }, body: JSON.stringify({ data: {} }) })).json();
  const org = made.result?.orgId;
  assert.ok(org, `demo company made: ${JSON.stringify(made)}`);
  const l = (await db.doc(`orgs/${org}`).get()).data().demoLogins.find((x) => x.role === 'manager');
  manager = { email: l.email, password: l.password };
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: process.env.CHROME_PATH ? ['--no-sandbox'] : [] });
});

after(async () => {
  await browser?.close();
  server.close();
});

/** The tab pages: the children of the box next to the tab bar; which is shown (not aria-hidden) and which is on top. */
const pages = (page) => page.evaluate(() => {
  // The app's tab bar is the last tab list (a van page has tabs of its own, inside the page).
  const tl = [...document.querySelectorAll('[role=tablist]')].pop();
  let box = null;
  for (let a = tl; a?.parentElement && !box; a = a.parentElement) {
    box = [...a.parentElement.children].find((ch) => ch !== a && !ch.contains(tl) && ch.offsetHeight > innerHeight * 0.5
      && [...ch.children].some((k) => getComputedStyle(k).position === 'absolute')) || null;
  }
  if (!box) return { box: null, tablists: document.querySelectorAll('[role=tablist]').length };
  const kids = [...box.children];
  const label = (k) => (k.innerText || '').trim().split('\n')[0].slice(0, 40);
  const r = box.getBoundingClientRect();
  const top = {};
  for (let x = r.left + 20; x < r.right; x += 90) for (let y = r.top + 20; y < r.bottom - 10; y += 70) {
    const el = document.elementFromPoint(x, y);
    const i = kids.findIndex((k) => k.contains(el));
    const key = i < 0 ? `outside:${el?.tagName}` : String(i);
    top[key] = (top[key] || 0) + 1;
  }
  return {
    scenes: kids.map((k, i) => ({ i, label: label(k), z: getComputedStyle(k).zIndex, shown: k.firstElementChild?.getAttribute('aria-hidden') !== 'true', display: getComputedStyle(k).display })),
    top,
    selected: tl.querySelector('[role=tab][aria-selected=true]')?.innerText.trim().replace(/\n/g, ' '),
    url: location.pathname,
  };
});

/** After a step: exactly one tab page shown, and it is the one on top everywhere in the box. */
async function oneShown(page, what) {
  let last;
  const until = Date.now() + 5000;
  while (Date.now() < until) {
    last = await pages(page);
    const shown = last?.scenes.filter((s) => s.shown) || [];
    const keys = Object.keys(last?.top || {});
    if (shown.length === 1 && keys.length === 1 && keys[0] === String(shown[0].i)) return last;
    await page.waitForTimeout(100);
  }
  assert.fail(`${what}: not one page shown and on top after 5 s: ${JSON.stringify(last)}`);
}

/** A tab of the app's tab bar (the last tab list). */
const bar = (page, name) => page.locator('[role=tablist]').last().locator('[role=tab]', { hasText: name }).first();

async function tab(page, name, log) {
  const t0 = Date.now();
  await bar(page, name).click();
  const snap = await page.locator('body').ariaSnapshot();
  const both = /What needs your attention/.test(snap) && /With a driver \(\d+\)/.test(snap);
  await page.waitForFunction((n) => [...document.querySelectorAll('[role=tablist]')].pop()?.querySelector('[role=tab][aria-selected=true]')?.innerText.includes(n), name, { timeout: 5000 });
  const p = await oneShown(page, `switch to ${name}`);
  log.push(`${name}: ${Date.now() - t0} ms${both ? ' (snapshot at once had both pages)' : ''} → ${p.url} [${p.scenes.map((x) => `${x.label}${x.shown ? '*' : ''}`).join(', ')}]`);
  return p;
}

/** A van row on Fleet takes a click (Playwright refuses when anything else covers it, and says what). */
async function openVan(page, log) {
  const row = page.locator('[role=button][aria-label*="B-DS"] >> visible=true').first();
  await row.click({ timeout: 8000 });
  await page.waitForURL(/\/vehicle\//, { timeout: 10_000 });
  log.push(`van opened → ${new URL(page.url()).pathname}`);
  await oneShown(page, 'van page');
}

for (const kind of ['desktop browser', 'phone browser made wide']) {
  test(`Review and Fleet at desktop width (${kind}): one page at a time, on top, van rows take a click`, async () => {
    const ctx = await browser.newContext(kind === 'desktop browser'
      ? { viewport: { width: 1280, height: 800 }, locale: 'en-GB', timezoneId: 'Europe/Berlin' }
      : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'en-GB', timezoneId: 'Europe/Berlin' });
    const page = await ctx.newPage();
    const errors = [], log = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    try {
      await page.goto(`${URL0}/sign-in`);
      await page.evaluate(() => localStorage.setItem('fc.lang', 'en'));
      await page.goto(`${URL0}/sign-in`);
      await page.locator('input[type=email] >> visible=true').fill(manager.email);
      await page.locator('input[type=password] >> visible=true').fill(manager.password);
      await page.locator('input[type=password] >> visible=true').press('Enter');
      await page.locator('[role=tablist] >> visible=true').last().waitFor({ timeout: 60_000 });
      if (kind !== 'desktop browser') await page.setViewportSize({ width: 1280, height: 800 });
      await page.locator('[role=button][aria-label*="B-DS"] >> visible=true').first().waitFor({ timeout: 30_000 });
      await oneShown(page, 'Fleet after sign-in');
      // Review, Fleet, a van, Review, a check from Review, Fleet (the van page), Fleet again (its list), a van.
      await tab(page, 'Review', log);
      await tab(page, 'Fleet', log);
      await openVan(page, log);
      await tab(page, 'Review', log);
      const card = page.locator('[role=button][aria-label^="Review "] >> visible=true').first();
      if (await card.count()) {
        await card.click({ timeout: 8000 });
        await page.waitForURL((u) => !/\/review$/.test(u.pathname), { timeout: 10_000 });
        log.push(`from Review → ${new URL(page.url()).pathname}`);
        await oneShown(page, 'page opened from Review');
      } else log.push('no check to open from Review');
      await tab(page, 'Fleet', log);
      await tab(page, 'Fleet', log);
      await openVan(page, log);
      // Quick switches, as fast as clicks go, then Fleet and a van.
      for (let i = 0; i < 4; i++) {
        await bar(page, 'Review').click();
        await bar(page, 'Fleet').click();
      }
      await tab(page, 'Fleet', log);
      await openVan(page, log);
      // People and Account in between, then Fleet.
      await tab(page, 'People', log);
      await tab(page, 'Account', log);
      await tab(page, 'Fleet', log);
      await tab(page, 'Fleet', log);
      await openVan(page, log);
      assert.deepEqual(errors, []);
    } finally {
      console.log(`${kind}:\n  ${log.join('\n  ')}`);
      await page.screenshot({ path: `tabs-${kind.replace(/ /g, '-')}.png` }).catch(() => {});
      await ctx.close();
    }
  });
}
