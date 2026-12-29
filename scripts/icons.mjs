// Makes every icon of the app and the website from the one master file, assets/brand/fratius-icon.svg (the Fratius
// icon, product owner, 29 Dec 2026: "this is the icon in all places we have an icon"). Run after changing the master:
//   node scripts/icons.mjs
// It writes the PNGs below, the icon symbols in the website pages, and assets/brand/icons.json (what it made, by
// SHA-256), which tests/icons.test.mjs checks: an icon changed by hand, or a master changed without running this,
// fails the tests. Uses sharp from the functions (npm ci --prefix functions).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const root = new URL('..', import.meta.url).pathname;
const sharp = createRequire(`${root}functions/package.json`)('sharp');
const MASTER = 'assets/brand/fratius-icon.svg';
const master = readFileSync(root + MASTER, 'utf8');
const sha = (b) => createHash('sha256').update(b).digest('hex');

// The master's parts, by id.
const el = (id) => { const m = master.match(new RegExp(`<[a-z]+ id="${id}"[^>]*/>`)); if (!m) throw new Error(`no #${id} in ${MASTER}`); return m[0]; };
const attr = (id, a) => el(id).match(new RegExp(` ${a}="([^"]*)"`))[1];
const BG = attr('bg', 'fill');
const mark = master.match(/<g id="mark">[\s\S]*?<\/g>/)[0];
const svg = (inner, vb = '0 0 512 512') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${inner}</svg>`;
// The mark alone, scaled to `k` of the canvas around its middle (Android's adaptive icons keep a safe zone).
const MID = { x: 256, y: 270 };
const fit = (inner, k) => `<g transform="translate(256 256) scale(${k}) translate(${-MID.x} ${-MID.y})">${inner}</g>`;
// One colour (white), for Android's notification and themed icons: the van filled, its window and the check cut out.
const silhouette = (road) => `
  <defs><mask id="cut" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
    <rect width="512" height="512" fill="#fff"/>
    <path d="${attr('window', 'd')}" fill="#000"/>
    <path d="${attr('check', 'd')}" fill="none" stroke="#000" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
  </mask></defs>
  <path d="M78 312 V250 L150 166 H424 Q436 166 436 182 V300 Q436 312 424 312 Z" fill="#fff" stroke="#fff" stroke-width="20" stroke-linejoin="round" mask="url(#cut)"/>
  <circle cx="${attr('wheel1', 'cx')}" cy="${attr('wheel1', 'cy')}" r="40" fill="#fff"/>
  <circle cx="${attr('wheel2', 'cx')}" cy="${attr('wheel2', 'cy')}" r="40" fill="#fff"/>
  ${road ? el('road').replace(/stroke="[^"]*"/, 'stroke="#fff"') : ''}`;
const full = master;
const rounded = svg(`<rect width="512" height="512" rx="112" fill="${BG}"/>${mark}`);

// Every icon: file, size, picture, and whether it may be see-through.
const ICONS = [
  ['assets/images/icon.png', 1024, full, false], // App Store and the phone apps' icon
  ['assets/images/android-icon-foreground.png', 512, svg(fit(mark, 0.62)), true], // Android adaptive: the mark in the safe zone
  ['assets/images/android-icon-background.png', 512, svg(`<rect width="512" height="512" fill="${BG}"/>`), false],
  ['assets/images/android-icon-monochrome.png', 432, svg(fit(silhouette(true), 0.62)), true], // Android 13 themed icons
  ['assets/images/notification-icon.png', 96, svg(fit(silhouette(false), 1.1)), true], // Android status bar
  ['assets/images/splash-icon.png', 512, rounded, true], // start-up screen, light and dark
  ['assets/images/favicon.png', 48, full, false], // web app tab
  ['public/icons/icon-192.png', 192, full, false], // web app on the home screen
  ['public/icons/icon-512.png', 512, full, false],
  ['public/icons/icon-maskable-512.png', 512, svg(`<rect width="512" height="512" fill="${BG}"/>${fit(mark, 0.78)}`), false],
  ['public/icons/apple-touch-icon.png', 180, full, false],
  ['website/favicon.png', 64, full, false], // website tab
  ['website/apple-touch-icon.png', 180, full, false],
  ['store/icon-512.png', 512, full, false], // Google Play store listing (uploaded by hand in the Play Console)
];

// The website pages' symbols: #appicon (the icon) and #van (the mark alone, for the drawings).
const SYMBOLS = `<!-- icon:start (made by scripts/icons.mjs from ${MASTER}; don't edit) -->
  <symbol id="appicon" viewBox="0 0 512 512">${el('bg')}${mark}</symbol>
  <symbol id="van" viewBox="34 152 448 229">${mark}</symbol>
  <!-- icon:end -->`;
const PAGES = ['website/index.html', 'website/features.html'];

const made = { master: sha(master), files: {}, symbols: sha(SYMBOLS) };
for (const [path, size, picture, clear] of ICONS) {
  let img = sharp(Buffer.from(picture), { density: Math.max(72, (72 * size) / 512 * 2) }).resize(size, size);
  if (!clear) img = img.flatten({ background: BG });
  const png = await img.png({ compressionLevel: 9 }).toBuffer();
  writeFileSync(root + path, png);
  made.files[path] = sha(png);
}
for (const page of PAGES) {
  let html = readFileSync(root + page, 'utf8');
  const marked = /<!-- icon:start[\s\S]*?<!-- icon:end -->/;
  if (marked.test(html)) html = html.replace(marked, SYMBOLS);
  else {
    // The first time: the old symbols are replaced.
    const old = /<symbol id="appicon"[\s\S]*?<\/symbol>(\s*<symbol id="van"[\s\S]*?<\/symbol>)?/;
    if (!old.test(html)) throw new Error(`no icon symbols in ${page}`);
    html = html.replace(old, SYMBOLS);
  }
  writeFileSync(root + page, html);
}
writeFileSync(`${root}assets/brand/icons.json`, JSON.stringify(made, null, 2) + '\n');
console.log(`Made ${ICONS.length} icons and the symbols in ${PAGES.length} pages from ${MASTER}.`);

// Pictures that show the icon on a background of their own: the website's social preview (og.png, black) has it
// twice, as rounded squares. Drawn on a clean copy of the picture without them (assets/brand/og-base.png).
const OG = [[72, 142, 68], [828, 165, 300]]; // left, top, size
const base = `${root}assets/brand/og-base.png`;
let og = sharp(base);
const layers = [];
for (const [left, top, size] of OG) {
  const k = 112 / 512; // the corners of the start-up icon
  const pic = Buffer.from(svg(`<rect width="512" height="512" rx="${512 * k}" fill="${BG}"/>${mark}`));
  layers.push({ input: await sharp(pic, { density: 300 }).resize(size, size).png().toBuffer(), left, top });
}
const ogPng = await og.composite(layers).png({ compressionLevel: 9 }).toBuffer();
writeFileSync(`${root}website/og.png`, ogPng);
made.files['website/og.png'] = sha(ogPng);
writeFileSync(`${root}assets/brand/icons.json`, JSON.stringify(made, null, 2) + '\n');
console.log('Drew the icon on website/og.png.');
