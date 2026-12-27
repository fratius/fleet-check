// Pictures of the app's screens as the code in this folder draws them, with the sample company of world.mjs: builds
// the web app with the stand-ins in fakes/, opens each page at phone size and saves a PNG. See README.md.
//   node preview/preview.mjs [--as owner|manager|driver] [--tap TEXT]… [--from TEXT] [--to TEXT] [--lang de-DE]
//                            [--out DIR] [--no-build] /vehicle/v1?tab=history …
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { NOW, world } from './world.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = join(tmpdir(), 'fratius-preview');
const args = process.argv.slice(2);
function take(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args.splice(i, 2)[1];
}
const as = take('as', 'manager');
const from = take('from');
const to = take('to');
const lang = take('lang', 'en-GB');
const out = resolve(take('out', join(work, 'shots')));
const taps = [];
while (args.includes('--tap')) taps.push(take('tap'));
const build = !args.includes('--no-build');
const pages = args.filter((a) => a !== '--no-build').map((a) => (a.startsWith('/') || a.startsWith('--') ? a : `/${a}`));
const unknown = pages.find((a) => a.startsWith('--'));
if (unknown) {
  console.error(`Unknown option ${unknown}. See preview/README.md.`);
  process.exit(1);
}
if (!pages.length) pages.push('/');
const sample = world(as);

let chromium;
try {
  ({ chromium } = createRequire(join(root, 'tests/package.json'))('playwright'));
} catch {
  console.error('Playwright is missing: run "npm ci --prefix tests" once.');
  process.exit(1);
}

// One build per folder, so a sketch's build never stands in for the app's.
const dist = join(work, `dist-${createHash('sha1').update(root).digest('hex').slice(0, 8)}`);
if (build) {
  mkdirSync(join(work, 'cache'), { recursive: true });
  const built = spawnSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', dist], {
    cwd: root, encoding: 'utf8',
    env: { ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1', TMPDIR: join(work, 'cache'),
      EXPO_OVERRIDE_METRO_CONFIG: join(root, 'preview/metro.config.js'),
      FLEET_TEST_MODE: '1', FIREBASE_WEB_CONFIG: JSON.stringify({ apiKey: 'preview', appId: 'preview', projectId: 'preview' }) },
  });
  if (built.status !== 0) {
    console.error(`${built.stdout}${built.stderr}`.slice(-4000));
    process.exit(1);
  }
}

if (!existsSync(join(dist, 'index.html'))) {
  console.error('Nothing built in this folder yet: run once without --no-build.');
  process.exit(1);
}
/** What shows this text now: the exact text if there is one. Pages under the open one stay in the document, hidden. */
async function shown(page, text) {
  const exact = page.getByText(text, { exact: true }).filter({ visible: true });
  return (await exact.count()) ? exact : page.getByText(text).filter({ visible: true });
}
/** What to tap for this text: the tab, choice, button or link that says just that (with its count), else the text. */
async function tappable(page, text) {
  const said = new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\d*\\s*$`);
  const control = page.locator('[role=tab], [role=radio], [role=button], [role=link], a, button, [tabindex="0"]').filter({ visible: true, hasText: said });
  return (await control.count()) ? control.first() : (await shown(page, text)).first();
}
const port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => done(p)); }); });
const server = spawn(process.execPath, [join(root, 'qa/serve.mjs')], { env: { ...process.env, APP_DIR: dist, QA_PORT: String(port) }, stdio: 'ignore' });
let failed = false;
try {
  for (let i = 0; !(await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)); i++) {
    if (i >= 50) throw new Error("The web server didn't start.");
    await new Promise((r) => setTimeout(r, 100));
  }
  mkdirSync(out, { recursive: true });
  const chrome = '/usr/bin/google-chrome';
  const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : { channel: 'chrome' });
  for (const path of pages) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: lang, timezoneId: 'Europe/Berlin' });
    // Nothing outside this computer is asked for anything (the app would load sign-in and card scripts).
    await context.route((url) => url.protocol.startsWith('http') && url.hostname !== '127.0.0.1', (route) => route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.setFixedTime(NOW);
    await page.addInitScript((w) => { window.__PREVIEW__ = w; }, sample);
    await page.goto(`http://127.0.0.1:${port}${path}`);
    await page.waitForFunction(() => window.__PREVIEW_FAKE__, null, { timeout: 30000 })
      .catch(() => { throw new Error(`The build didn't use preview/fakes${errors.length ? `: ${errors[0]}` : '.'}`); });
    await page.waitForTimeout(3000);
    for (const text of taps) {
      await (await tappable(page, text)).click({ timeout: 10000 });
      await page.waitForTimeout(1000);
    }
    // Make the window as tall as the page, so what the screen would scroll to is in the picture.
    const hidden = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('div')]
      .filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => e.scrollHeight - e.clientHeight)));
    if (hidden) {
      await page.setViewportSize({ width: 390, height: 844 + hidden });
      await page.waitForTimeout(1500);
    }
    const height = page.viewportSize().height;
    const top = from ? (await (await shown(page, from)).first().boundingBox()).y - 12 : 0;
    const box = to ? await (await shown(page, to)).last().boundingBox() : null;
    const bottom = box ? Math.min(height, box.y + box.height + 36) : height;
    const file = join(out, `${as}${path.replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '')}.png`);
    await page.screenshot({ path: file, clip: { x: 0, y: top, width: 390, height: bottom - top } });
    console.log(file);
    const missing = await page.evaluate(() => window.__PREVIEW_MISSING__ || []);
    if (missing.length) console.log(`  Server calls with no sample answer (world.mjs, "calls"): ${[...new Set(missing)].join(', ')}`);
    if (errors.length) console.log(`  Errors on the page: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
    await context.close();
  }
  await browser.close();
} catch (e) {
  console.error(e.message);
  failed = true;
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
