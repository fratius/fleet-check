// The Fratius icon is one file, assets/brand/fratius-icon.svg, and every icon of the app and the website is made
// from it by `node scripts/icons.mjs` (product owner, 29 Dec 2026: "We will save this as the icon in all places we
// have an icon. This should be in the rules."). The script writes what it made, by SHA-256, to
// assets/brand/icons.json; these tests fail when an icon was changed or added by hand, when the master changed
// without running the script, or when the app or website points at an icon the script doesn't make.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const root = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(root + p);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const made = JSON.parse(read('assets/brand/icons.json'));
const RUN = 'run `node scripts/icons.mjs` after changing assets/brand/fratius-icon.svg, never edit an icon by hand';

test('A1: the icons were made from the master as it is now', () => {
  assert.equal(made.master, sha(read('assets/brand/fratius-icon.svg')), `the master changed: ${RUN}`);
});

test('A1: every icon file is exactly what the script made', () => {
  for (const [path, want] of Object.entries(made.files)) {
    assert.ok(existsSync(root + path), `${path} is missing: ${RUN}`);
    assert.equal(sha(read(path)), want, `${path} isn't the one made from the master: ${RUN}`);
  }
});

test('A1: no icon in the repo that the script doesn\'t make', () => {
  const files = execSync('git ls-files', { cwd: root, encoding: 'utf8' }).split('\n');
  const words = (f) => f.split('/').pop().toLowerCase().split(/[-_.]/);
  const iconish = files.filter((f) => /\.(png|svg|ico|webp)$/.test(f) && words(f).some((w) => ['icon', 'favicon', 'logo', 'splash', 'og'].includes(w)));
  // The master, and the social preview without its icons, which the script draws them on.
  const known = new Set([...Object.keys(made.files), 'assets/brand/fratius-icon.svg', 'assets/brand/og-base.png']);
  assert.deepEqual(iconish.filter((f) => !known.has(f)), [], `icons not made by scripts/icons.mjs: add them to ICONS there`);
});

test('A2/A3: the app\'s icons, Android\'s adaptive, themed and notification icons and the start-up screen come from the script', () => {
  const app = JSON.parse(read('app.json')).expo;
  const paths = [
    app.icon, app.web.favicon,
    app.android.adaptiveIcon.foregroundImage, app.android.adaptiveIcon.backgroundImage, app.android.adaptiveIcon.monochromeImage,
  ];
  const plugin = (name) => app.plugins.find((p) => Array.isArray(p) && p[0] === name)?.[1];
  paths.push(plugin('expo-splash-screen').image, plugin('expo-notifications').icon);
  for (const p of paths) assert.ok(made.files[p.replace(/^\.\//, '')], `app.json uses ${p}, which scripts/icons.mjs doesn't make`);
  assert.equal(app.android.adaptiveIcon.backgroundColor.toUpperCase(), '#E2FF1C');
});

test('A2: the web app\'s home-screen icons come from the script', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  const used = manifest.icons.map((i) => i.src);
  used.push(...[...read('public/index.html').toString().matchAll(/rel="(?:apple-touch-icon|icon)"[^>]*href="([^"]+)"/g)].map((m) => m[1]));
  assert.ok(used.length >= 4);
  for (const src of used) assert.ok(made.files[`public${src}`], `the web app uses ${src}, which scripts/icons.mjs doesn't make`);
});

test('A4: every website page shows the icon from the script (tab, home screen, header, link preview)', () => {
  const pages = execSync('git ls-files website', { cwd: root, encoding: 'utf8' }).split('\n').filter((f) => /^website\/[^/]+\.html$/.test(f));
  assert.ok(pages.length > 5);
  for (const page of pages) {
    const html = read(page).toString();
    for (const [, href] of html.matchAll(/(?:href|src|content)="(?:https:\/\/fratius\.com)?(\/[^"]*\.(?:png|svg|ico))"/g)) {
      if (!/icon|favicon|logo|og\./.test(href)) continue;
      assert.ok(made.files[`website${href}`], `${page} uses ${href}, which scripts/icons.mjs doesn't make`);
    }
    assert.match(html, /rel="icon"[^>]*href="\/favicon\.png"/, `${page} has no tab icon`);
    if (/id="appicon"/.test(html)) {
      const block = html.match(/<!-- icon:start[\s\S]*?<!-- icon:end -->/);
      assert.ok(block, `${page} draws the icon itself instead of the script's symbols`);
      assert.equal(html.match(/id="appicon"/g).length, 1, `${page} has a second #appicon`);
      assert.equal(sha(block[0]), made.symbols, `${page}'s icon symbols were changed by hand: ${RUN}`);
    }
  }
  const home = read('website/index.html').toString();
  assert.match(home, /<svg class="logo"[^>]*><use href="#appicon"\/><\/svg>/, 'the homepage header shows the icon');
  assert.match(home, /og:image" content="https:\/\/fratius\.com\/og\.png"/, 'the link preview is og.png');
  assert.ok(made.files['website/og.png'], 'og.png is made by the script');
});

test('A5: the rule is written down for coding agents', () => {
  const agents = read('AGENTS.md').toString();
  assert.match(agents, /assets\/brand\/fratius-icon\.svg/);
  assert.match(agents, /node scripts\/icons\.mjs/);
});
