// The website (fratius.com) as the product owner asked for it on 18 Dec 2026: the homepage "B4" (black, three ideas,
// nothing to tap), Google Play next to the App Store, the Android test download gone. One test per criterion (A1 to
// A10 of that change; A11 and A12, the app's side of A5, are in tests/stores.test.mjs). They read the files the
// website is made of, so they need no browser.
// Run: node --test tests/website.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const there = (f) => existsSync(new URL(f, root));

const home = read('website/index.html');
const features = read('website/features.html');
// What a visitor reads: tags, comments and drawings out, white space collapsed.
const text = (html) => html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<svg\b[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
// A section of the homepage by its id (sections aren't nested).
const section = (id) => {
  const m = home.match(new RegExp(`<section\\b[^>]*\\bid="${id}"[^>]*>[\\s\\S]*?</section>`));
  assert.ok(m, `the homepage has a section "${id}"`);
  return m[0];
};
const all = (html, re) => [...html.matchAll(re)].map((m) => m[1] ?? m[0]);
const count = (html, re) => all(html, re).length;
// The settings at the top of the homepage's script.
const config = home.slice(home.indexOf('const CONFIG = {'), home.indexOf('/* The 32 languages'));

test('A1: on a phone the first screen is the logo, the language, Log in, the headline, one line, the one button and the price', () => {
  const hero = section('hero');
  assert.equal(text(hero), 'See what every van costs you. The fleet app for delivery partners with their own vans. Start 30 days free From €0.99 per van a month');
  assert.equal(count(hero, /<a\b/g), 1, 'one button, nothing else to tap');
  assert.match(hero, /<h1>See what every van <span class="hl">costs you\.<\/span><\/h1>/);
  // "Only": the hero fills what the header leaves of the first screen, so the first category starts below it.
  assert.match(home, /\.hero \{ display: grid; align-items: center; min-height: min\(calc\(100vh - var\(--top-h, 67px\)\), 900px\); \}/);
  assert.match(home, /@supports \(height: 100svh\) \{ \.hero \{ min-height: min\(calc\(100svh - var\(--top-h, 67px\)\), 900px\); \} \}/);
  assert.match(home, /setProperty\('--top-h', \$\('\.top'\)\.offsetHeight \+ 'px'\)/, 'the header\'s real height, whatever the language');
  // The price under the button is the product owner's figure (18 Dec 2026: "let's put from €0.99")…
  assert.match(config, /perVanFrom: 0\.99,/);
  // …never less than the cheapest full plan really works out at, and the regular prices once the early bird is over.
  assert.match(home, /const perVan = \(\) => \(earlyOn\(\) \? Math\.max\(CONFIG\.perVanFrom \|\| 0, lowest\('early'\)\) : lowest\('price'\)\);/);
  assert.match(home, /t\('From \{price\} per van a month', \{ price: cents\(perVan\(\)\) \}\)/);
  // The header: the logo, the languages, Log in. The sections and the header's own Start button are for wider
  // screens (the big button is right under the header on a phone); Log in is never hidden by the screen's width.
  const top = home.slice(home.indexOf('<header class="top">'), home.indexOf('</header>'));
  for (const part of ['class="brand"', 'class="logo"', 'id="lang"', 'data-login>Log in</a>']) assert.ok(top.includes(part), `the header has ${part}`);
  assert.match(home, /@media \(max-width: 1180px\) \{\s*\.nav \{ display: none; \}/);
  assert.match(home, /@media \(max-width: 560px\) \{\s*\.top \.cta \{ display: none; \}/);
  assert.doesNotMatch(home, /@media[^{]*\{[^{}]*\.login \{ display: none/, 'no screen width hides Log in');
  assert.match(home, /const FIT_STEPS = \[[^\]]*'t-login'\];/, 'when a language is too long for one line, Log in is the last thing to go');
});

test('A2: three categories, all open with nothing to tap: a number and a name, one question, one short sentence, one picture', () => {
  const cats = [
    ['damage', '01 · Damage', 'Who damaged the van?', 'AI compares the photos of every pick-up and drop-off with the ones before.', /<div class="shots">/g],
    ['costs', '02 · Costs', 'What did it cost?', 'Every service is saved to the van, with km and cost.', /<dl class="costs">/g],
    ['data', '03 · Data', 'Which van costs more?', 'Fuel and service for every van, side by side.', /<div class="bars">/g],
  ];
  for (const [id, label, question, sentence, picture] of cats) {
    const s = section(id);
    assert.deepEqual(all(s, /<p class="label">([\s\S]*?)<\/p>/g).map(text), [label], `${id}: its number and name`);
    assert.deepEqual(all(s, /<h2>([\s\S]*?)<\/h2>/g).map(text), [question], `${id}: one question`);
    assert.deepEqual(all(s, /<p class="say">([\s\S]*?)<\/p>/g).map(text), [sentence], `${id}: one short sentence`);
    assert.ok(sentence.split(' ').length <= 15, `${id}: the sentence is short`);
    assert.equal(count(s, picture), 1, `${id}: one picture`);
    assert.equal(count(s, /<details|<button|\shidden[\s>=]|role="tab"/g), 0, `${id}: open, nothing to tap`);
  }
  // The example figures add up: three services and the year's total.
  const costs = all(section('costs'), /data-eur="(\d+)"/g).map(Number);
  assert.equal(costs.slice(0, 3).reduce((a, b) => a + b, 0), costs[3]);
});

test('A3: then, in this order: Pricing with the four plans and the countdown, Sign up, Download, Good to know (closed), footer', () => {
  const main = home.slice(home.indexOf('<main>'), home.indexOf('</main>'));
  assert.deepEqual(all(main, /<section\b[^>]*\bid="([\w-]+)"/g), ['hero', 'damage', 'costs', 'data', 'pricing', 'start', 'download', 'faq']);
  assert.ok(home.indexOf('</main>') < home.indexOf('<footer class="foot">'), 'the footer comes last');
  // Pricing: the four plans, the early-bird prices, the time left.
  const pricing = section('pricing');
  for (const id of ['id="early"', 'id="plans"', 'id="price-note"']) assert.ok(pricing.includes(id), `pricing has ${id}`);
  assert.equal(count(config, /\{ id: '\w+', name: '\w+', price: \d+, early: \d+, vans: \d+ \}/g), 4, 'four plans');
  assert.match(home, /t\('Early bird: \{n\} % off until \{date\}'/);
  assert.match(home, /class="count" role="timer"/, 'the countdown');
  assert.match(home, /setInterval\(tick, 1000\)/, 'the countdown runs');
  assert.deepEqual(all(section('start'), /<h2>([\s\S]*?)<\/h2>/g).map(text), ['Start your 30 days']);
  assert.deepEqual(all(section('download'), /<h2>([\s\S]*?)<\/h2>/g).map(text), ['Get Fratius']);
  // Good to know: the eight questions, each closed until it's tapped.
  const faq = section('faq');
  assert.equal(count(faq, /<details>/g), 8, 'eight questions');
  assert.equal(count(faq, /<details[^>]*\bopen\b/g), 0, 'closed until tapped');
  assert.equal(count(faq, /<summary>[^<]+\?<\/summary>/g), 8);
});

test('A4: Download shows the App Store, Google Play and "Open the web app", each opening its page; no test-version button', () => {
  assert.match(config, /appStore: 'https:\/\/apps\.apple\.com\/app\/id6829174647'/);
  assert.match(config, /googlePlay: 'https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.fratius\.app'/);
  assert.match(config, /webApp: 'https:\/\/app\.fratius\.com'/);
  assert.match(home, /store\(CONFIG\.stores\.appStore, [^\n]*'App Store'\)/);
  assert.match(home, /store\(CONFIG\.stores\.googlePlay, [^\n]*'Google Play'\)/);
  assert.match(home, /href="\$\{esc\(CONFIG\.stores\.webApp\)\}"[^\n]*t\('Open the web app'\)/);
  assert.doesNotMatch(home, /androidTest|Test version|test version/);
});

test('A5: the Android download page is removed, with the file and every link to it', () => {
  assert.ok(!there('website/android.html'), 'website/android.html is gone, so fratius.com/android shows "Page not found"');
  assert.ok(there('website/404.html'));
  assert.ok(!there('scripts/website-apk.sh'), 'Deploy no longer puts the app file on the website');
  assert.doesNotMatch(read('.github/workflows/deploy.yml'), /website-apk|Android test app/);
  const hosting = JSON.parse(read('firebase.json')).hosting.find((h) => h.target === 'website');
  for (const h of hosting.headers) assert.doesNotMatch(h.source, /downloads|android/, `firebase.json still has rules for ${h.source}`);
  for (const f of readdirSync(new URL('website/', root)).filter((f) => /\.(html|xml|txt)$/.test(f))) {
    assert.doesNotMatch(read(`website/${f}`), /\/android\b|\/downloads\b|\.apk\b/, `website/${f} still points at the download`);
  }
});

test('A6: the homepage is black with white text and yellow accents for every visitor, whatever their light or dark setting', () => {
  for (const [name, page] of [['index.html', home], ['features.html', features]]) {
    assert.doesNotMatch(page, /prefers-color-scheme|data-theme/, `${name} doesn't follow the phone's light or dark setting`);
    assert.match(page, /--page: #000000;/, `${name}: black`);
    assert.match(page, /--ink: #F2F3F5;/, `${name}: white text`);
    assert.match(page, /--marker: #E2FF1C;/, `${name}: yellow accents`);
    assert.match(page, /color-scheme: dark;/);
    assert.match(page, /<meta name="theme-color" content="#000000">/);
    assert.match(page, /--display: "Tessera Display"/, `${name}: the site's own font`);
  }
});

test('A7: the website no longer says AI damage detection is "coming soon" or "its own plan"', () => {
  for (const [name, page] of [['index.html', home], ['features.html', features]]) {
    assert.doesNotMatch(page, /its own plan|aiPlan|AI damage · soon|soon-badge|The next version checks|Tell me when it's ready|Price to follow/i, name);
  }
  // "Coming soon" is left only for a store without a link (neither store is, today).
  assert.deepEqual(all(home, /N_\('(Coming soon[^']*)'\)/g), ['Coming soon to the', 'Coming soon on']);
  assert.equal(count(features, /coming soon/gi), 0);
  // The features page says what it does today.
  assert.match(text(features), /AI damage detection After every walk-around · driver and manager Fratius compares every walk-around with the van's earlier photos/);
});

test('A8: the ten feature topics are on their own page, reached by "All features"', () => {
  assert.match(section('data'), /<a class="more" href="\/features">All features<\/a>/);
  assert.match(home, /<nav class="nav"[^>]*>\s*<a href="\/features">Features<\/a>/);
  assert.doesNotMatch(home, /class="slider"|class="slide"|id="track"/, 'the slider left the homepage');
  const ids = all(features, /<section class="blk" id="([\w-]+)">/g);
  assert.deepEqual(ids, ['glance', 'handovers', 'ai', 'tours', 'pump', 'review', 'history', 'deadlines', 'paperwork', 'team']);
  assert.deepEqual(all(features, /<span translate="no">(\d\d) · <\/span>/g), ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10']);
  for (const h of ['The answers you used to phone around for', 'Pick-up and drop-off with proof', 'AI damage detection', 'The tour starts with a dashboard photo',
    'Every refuel checked at the pump', 'One list at the end of the day', 'The van history nobody can rewrite', 'Deadlines and driver records',
    'Paperwork from a photo, numbers to Excel', 'Each role sees what it needs, in its own language']) {
    assert.ok(features.includes(`<h2>${h}</h2>`), `the features page has "${h}"`);
  }
  assert.match(read('website/sitemap.xml'), /<loc>https:\/\/fratius\.com\/features<\/loc>/);
});

test('A9: every text of both pages is in all 32 languages', () => {
  const langs = readdirSync(new URL('website/i18n/', root)).filter((f) => f.endsWith('.json'));
  assert.equal(langs.length, 31, '31 languages besides English');
  // The same check CI runs: no language misses a text, loses a {placeholder} or invents one.
  const out = execFileSync(process.execPath, [fileURLToPath(new URL('scripts/site-i18n.mjs', root)), '--strict'], { encoding: 'utf8' });
  assert.equal(count(out, /: 0 missing, 0 broken/g), 31, out);
  // The features page is in that check, and Arabic and Persian read right to left on both pages.
  assert.match(read('scripts/site-i18n.mjs'), /const PAGES = \['index\.html', 'features\.html'\]/);
  for (const page of [home, features]) assert.match(page, /if \(lang === 'ar' \|\| lang === 'fa'\) h\.dir = 'rtl';/);
});

test('A10: unchanged: the plan prices, sign-up with the card in the web app, Log in, the language choice, the legal pages', () => {
  // The plans and their prices, and the same numbers as the app charges (src/lib/billing.ts).
  const plans = all(config, /\{ id: '(\w+)', name: '\w+', price: (\d+), early: (\d+), vans: (\d+) \}/g);
  const rows = [...config.matchAll(/\{ id: '(\w+)', name: '\w+', price: (\d+), early: (\d+), vans: (\d+) \}/g)].map((m) => m.slice(1).map((x, i) => (i ? +x : x)));
  assert.deepEqual(rows, [['basic', 100, 40, 50], ['pro', 300, 120, 150], ['business', 800, 320, 400], ['ultimate', 2000, 800, 1000]]);
  assert.equal(plans.length, 4);
  const billing = read('src/lib/billing.ts');
  const cents = (name) => billing.slice(billing.indexOf(`export const ${name}`)).split('};')[0];
  for (const [id, price, early, vans] of rows) {
    assert.match(cents('PRICE_CENTS'), new RegExp(`${id}: \\{ month: ${price * 100},`), `${id}: the regular price is what the app charges`);
    assert.match(cents('EARLY_CENTS'), new RegExp(`${id}: \\{ month: ${early * 100},`), `${id}: the early-bird price is what the app charges`);
    assert.match(billing, new RegExp(`PLAN_VANS[^\\n]*\\b${id}: ${vans}\\b`), `${id}: up to ${vans} vans`);
  }
  assert.match(config, /earlyBird: \{ end: Date\.UTC\(2027, 2, 31, 22, 0, 0\), off: 60 \}/);
  assert.match(billing, /EARLY_BIRD_END = Date\.UTC\(2027, 2, 31, 22, 0, 0\)/);
  // Sign-up and Log in open the web app.
  assert.match(config, /app: \{ url: 'https:\/\/app\.fratius\.com' \}/);
  assert.match(home, /const signupUrl = \(planId\) => `\$\{CONFIG\.app\.url\}\/start/);
  assert.ok(count(home, /data-signup/g) >= 3, 'the Start buttons');
  assert.match(home, /querySelectorAll\('\[data-login\]'\)\.forEach\(\(a\) => \{ a\.href = CONFIG\.app\.url \+ '\/'; \}\);/);
  assert.match(home, /t\(CONFIG\.cardNote\)/, 'the card at sign-up is still said');
  // The language choice: ?lang=, then the visitor's earlier choice, then the browser's languages; 32 to pick from.
  const boot = home.slice(0, home.indexOf('</head>'));
  assert.ok(boot.indexOf("new URLSearchParams(location.search).get('lang')") < boot.indexOf("localStorage.getItem('fratius.lang')"), 'the link first, then the earlier choice');
  assert.match(boot, /navigator\.languages/);
  assert.match(home, /localStorage\.setItem\('fratius\.lang', c\)/, 'a choice is kept');
  const langs = home.match(/const LANGS = (\[\[.*\]\]);/);
  assert.equal(count(langs[1], /\['[\w-]+', '/g), 32, '32 languages to pick from');
  // The legal pages and their links.
  assert.match(config, /legal: \{ imprint: '\/impressum', privacy: '\/datenschutz', appPrivacy: '\/app-privacy', deleteAccount: '\/delete-account', terms: '\/agb', dpa: '\/avv' \}/);
  for (const f of ['impressum', 'datenschutz', 'app-privacy', 'delete-account', 'agb', 'avv', 'terms', 'dpa']) assert.ok(there(`website/${f}.html`), `${f}.html`);
});
