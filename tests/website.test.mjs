// The website (fratius.com) as the product owner asked for it on 18 Dec 2026: the homepage "B4" (black, three ideas,
// nothing to tap), Google Play next to the App Store, the Android test download gone (A1 to A10; A11 and A12, the
// app's side of A5, are in tests/stores.test.mjs), and the same day "B5": everything centered, the three ideas as
// numbered cards on a dashed road, two photos of a real van, and the design details he picked (A13 to A21). One test
// per criterion. They read the files the website is made of, so they need no browser.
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
  assert.match(home, /\.hero \{ display: flex; flex-direction: column; align-items: center; min-height: min\(calc\(100vh - var\(--top-h, 67px\)\), 900px\); \}/);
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
    ['damage', '01', 'Damage', 'Who damaged the van?', 'AI compares the photos of every pick-up and drop-off with the ones before.', /<div class="shots vis">/g],
    ['costs', '02', 'Costs', 'What did it cost?', 'Every service is saved to the van, with km and cost.', /<dl class="costs vis">/g],
    ['data', '03', 'Data', 'Which van costs more?', 'Fuel and service for every van, side by side.', /<div class="bars vis">/g],
  ];
  for (const [id, no, name, question, sentence, picture] of cats) {
    const s = section(id);
    assert.deepEqual(all(s, /<span class="stop" translate="no">(\d\d)<\/span>/g), [no], `${id}: its number`);
    assert.deepEqual(all(s, /<p class="label">([\s\S]*?)<\/p>/g).map(text), [name], `${id}: its name`);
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
  assert.match(home, /store\('appStore', CONFIG\.stores\.appStore, [^\n]*'App Store'\)/);
  assert.match(home, /store\('googlePlay', CONFIG\.stores\.googlePlay, [^\n]*'Google Play'\)/);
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
  assert.match(home, /<\/section>\s*<\/div>\s*<!--[^>]*-->\s*<p class="wrap after"><a class="more" href="\/features">All features<svg /, 'right under the three cards');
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

/* ───────── "B5" (18 Dec 2026, afternoon): his feedback on the live B4 page, and the design details he picked ───────── */
// A rule of the homepage's stylesheet, by its selector (the first one outside the given media query, or inside it).
const css = home.slice(home.indexOf('<style>'), home.indexOf('</style>'));
const rule = (selector, within = css) => {
  const i = within.indexOf(`\n${selector} {`) >= 0 ? within.indexOf(`\n${selector} {`) + 1 : within.indexOf(`  ${selector} {`);
  assert.ok(i >= 0, `the page has a rule for ${selector}`);
  return within.slice(i, within.indexOf('}', i) + 1);
};
const media = (query) => {
  const blocks = css.split(`@media ${query} {`).slice(1).map((b) => b.slice(0, b.indexOf('\n}')));
  assert.ok(blocks.length, `the page has rules for ${query}`);
  return blocks.join('\n');
};

test('A13: everything on the homepage is centered, on a phone and on a computer', () => {
  assert.match(css, /\nmain \{ text-align: center; \}/);
  assert.match(rule('.hero'), /align-items: center/);
  assert.match(rule('.hero-in'), /align-content: center; justify-items: center/);
  assert.match(rule('.card'), /flex-direction: column; align-items: center/);
  assert.match(rule('.sec'), /display: grid; justify-items: center/);
  assert.match(rule('.panel'), /display: grid; justify-items: center/);
  assert.match(rule('.stores'), /justify-content: center/);
  assert.match(rule('.foot'), /text-align: center/);
  // Pricing, Download and Good to know are such centered sections; lists that read better from their start keep it.
  for (const id of ['pricing', 'download', 'faq']) assert.match(section(id), new RegExp(`^<section class="wrap sec" id="${id}">`));
  for (const sel of ['.costs', '.bars', '.plans', '.faq']) assert.match(rule(sel), /text-align: start/, `${sel} reads from its start`);
});

test('A14: the three ideas are three separate cards, each with its number, an icon and its own frame; side by side on a computer, stacked on a phone', () => {
  for (const id of ['damage', 'costs', 'data']) {
    const s = section(id);
    assert.match(s, /^<section class="idea reveal" id="\w+">\s*<span class="stop" translate="no">\d\d<\/span>\s*<div class="card">/, `${id}: a number on a card`);
    assert.match(s, /<p class="label"><svg [^>]*aria-hidden="true">/, `${id}: an icon by its name`);
  }
  assert.match(rule('.card'), /border: 1px solid var\(--line\); border-radius: var\(--R\); background: var\(--card\)/);
  assert.match(rule('.stop'), /border-radius: 50%; background: var\(--marker\)/);
  assert.match(rule('.ideas'), /display: grid; justify-items: center/, 'stacked on a phone');
  assert.match(rule('.ideas', media('(min-width: 960px)')), /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/, 'side by side on a computer');
});

test('A15: "costs you." is black on a tilted yellow marker block', () => {
  assert.match(section('hero'), /<h1>See what every van <span class="hl">costs you\.<\/span><\/h1>/);
  assert.match(rule('.hl'), /display: table;[^}]*background: var\(--marker\); color: var\(--on-marker\); transform: rotate\(-1\.5deg\);/);
});

test('A16: a dashed road runs from the hero to the stops 01, 02, 03, and shows at the foot of the first screen', () => {
  assert.match(section('hero'), /<\/div>\s*<div class="road" aria-hidden="true"><\/div>\s*<\/section>$/, 'the hero ends with the road');
  assert.match(rule('.road'), /flex: none; width: 3px; height: 64px; background: repeating-linear-gradient\(to bottom/);
  assert.match(rule('.hero-in'), /flex: 1;/, 'the text takes the room, the road stays at the foot');
  assert.match(rule('.idea + .idea::before'), /width: 3px; height: 56px; background: repeating-linear-gradient\(to bottom/, 'from card to card on a phone');
  assert.match(rule('.ideas::before', media('(min-width: 960px)')), /repeating-linear-gradient\(to right/, 'through the three stops on a computer');
});

test('A17: the Damage card shows the two van photos with camera corners, the new damage boxed and tagged; services have icons and km; the comparison shows plates', () => {
  const damage = section('damage');
  for (const f of ['van-before.jpg', 'van-now.jpg']) {
    const bytes = readFileSync(new URL(`website/img/${f}`, root));
    assert.ok(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes.length > 10_000 && bytes.length < 120_000, `${f} is a photo of a sensible size`);
  }
  assert.deepEqual(all(damage, /<img src="(\/img\/[\w-]+\.jpg)" alt="" width="480" height="320"/g), ['/img/van-before.jpg', '/img/van-now.jpg']);
  assert.equal(count(damage, /<path class="corners"/g), 2, 'camera corners on both');
  const [before, now] = damage.split('<figure>').slice(1);
  assert.equal(count(before, /class="found"/g), 0, 'nothing marked before');
  assert.equal(count(now, /<rect class="found"/g), 2, 'the dent and the scratches boxed');
  assert.equal(text(before), 'Before');
  assert.equal(text(now), 'Now New damage');
  // The photos show no other vehicle's plate or company name: they are cut to the van's own front corner (checked by eye).
  const costs = section('costs');
  assert.equal(count(costs, /<span class="ico" aria-hidden="true"><svg /g), 3, 'an icon per service');
  assert.deepEqual(all(costs, /<bdi dir="ltr" data-km="(\d+)">/g).map(Number), [84213, 79640, 71905], 'km per service, newest first');
  assert.match(home, /\$\$\('\[data-km\]'\)\.forEach\(\(el\) => \{ el\.textContent = `\$\{num\(\+el\.dataset\.km\)\}\\u00a0km`; \}\);/, 'written the way the language writes numbers');
  assert.deepEqual(all(section('data'), /<span class="plate" translate="no" dir="ltr">([^<]+)<\/span>/g), ['M FR 2041', 'M FR 2052', 'M FR 2038']);
});

test('A18: a strip of three facts under the cards: 32 languages, iPhone, Android and web, works without signal', () => {
  const strip = home.slice(home.indexOf('<ul class="facts reveal">'), home.indexOf('</ul>'));
  assert.deepEqual(all(strip, /<li>([\s\S]*?)<\/li>/g).map(text), ['32 languages', 'iPhone, Android and web', 'Works without signal']);
  assert.ok(home.indexOf('id="data"') < home.indexOf('<ul class="facts') && home.indexOf('<ul class="facts') < home.indexOf('id="pricing"'), 'between the cards and Pricing');
  assert.equal(LANGS_ON_PAGE(), 32, 'and 32 is the number of languages the page offers');
});
function LANGS_ON_PAGE() { return count(home.match(/const LANGS = (\[\[.*\]\]);/)[1], /\['[\w-]+', '/g); }

test('A19: Pricing is one framed list on a phone and four cards on a computer', () => {
  assert.match(rule('.plans'), /border: 1px solid var\(--line\); border-radius: var\(--R\); background: var\(--card\); overflow: hidden/);
  const wide = media('(min-width: 960px)');
  assert.match(rule('.plans', wide), /display: grid; grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); gap: 16px; border: 0;/);
  assert.match(rule('.plan, .plan:first-child', wide), /flex-direction: column;[^}]*border: 1px solid var\(--line\); border-radius: var\(--R\)/);
  // "Start with Basic": read out on a phone (the whole row is the link), a button on the card on a computer.
  assert.match(home, /<span class="start-with">\$\{esc\(t\('Start with \{plan\}', \{ plan: p\.name \}\)\)\}<\/span>/);
  assert.match(rule('.start-with', media('(max-width: 959px)')), /position: absolute; width: 1px; height: 1px;/);
  assert.match(rule('.start-with', wide), /border: 1\.5px solid var\(--marker\)/);
});

test('A20: Sign up is one yellow panel with the van', () => {
  const start = section('start');
  assert.match(start, /<div class="panel reveal">\s*<svg class="van" viewBox="0 0 880 450" aria-hidden="true"><use href="#van"\/><\/svg>\s*<h2>Start your 30 days<\/h2>/);
  assert.match(start, /<a class="btn btn-ink btn-lg" href="https:\/\/app\.fratius\.com\/start" data-signup>Create your account<\/a>/);
  assert.match(home, /<symbol id="van" viewBox="60 290 880 450">/);
  assert.match(rule('.panel'), /background: var\(--marker\); color: var\(--on-marker\)/);
  assert.match(rule('.btn-ink'), /background: #000; color: var\(--marker\)/);
  assert.match(css, /\.panel :focus-visible \{ outline-color: #000; \}/, 'the focus ring shows on yellow');
});

test('A21: gentle motion, none for visitors who turned motion off; on a phone "Start 30 days free" stays at the foot of the screen after the first screen', () => {
  // Hidden-until-seen only under html.motion, which the script sets only when motion is allowed: without the script,
  // or with motion turned off, everything is simply there.
  for (const line of css.split('\n').filter((l) => /\.reveal\b/.test(l) && /opacity: 0|width: 0/.test(l))) assert.match(line, /^\s*\.motion /, line.trim());
  assert.match(css, /\.motion \.reveal \{ opacity: 0; transform: translateY\(18px\);/);
  assert.match(css, /\.motion \.reveal\.in \{ opacity: 1; transform: none; \}/);
  assert.match(css, /\.motion #data:not\(\.in\) \.track i \{ width: 0; \}/, 'the bars grow');
  assert.match(home, /const reduce = matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches;/);
  assert.match(home, /if \(!reduce\) \{\s*const seen = new IntersectionObserver\([\s\S]*?document\.documentElement\.classList\.add\('motion'\);\s*\$\$\('\.reveal'\)\.forEach\(\(el\) => seen\.observe\(el\)\);\s*\}/);
  assert.match(home, /if \(e\.target\.id === 'costs'\) countUp\(\);/, 'the year\'s total counts up when its card is seen');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after \{ animation: none !important; transition: none !important; \}/);
  assert.equal(count(home, /class="[^"]*\breveal\b/g), 6, 'the three cards, the facts, the plans, the yellow panel');
  // The phone's button: off on the first screen, at the yellow panel's own button and at the footer; never on a computer.
  assert.match(home, /<\/main>\s*<!--[^>]*-->\s*<div class="stick" id="stick"><a class="btn btn-marker" href="https:\/\/app\.fratius\.com\/start" data-signup>Start 30 days free<\/a><\/div>/);
  assert.match(rule('.stick'), /position: fixed; inset: auto 0 0;[^}]*visibility: hidden;/);
  assert.match(css, /@media \(min-width: 701px\) \{ \.stick \{ display: none; \} \}/);
  assert.match(home, /stick\.classList\.toggle\('on', inView\.size === 0\);/);
  assert.match(home, /\[\$\('#hero'\), \$\('#start'\), \$\('\.foot'\)\]\.forEach\(\(el\) => quiet\.observe\(el\)\);/);
});

test('A22: the Download buttons are the stores\' official badges, the App Store first, in the visitor\'s language where the store has one', () => {
  const dir = new URL('website/img/badges/', root);
  const files = readdirSync(dir);
  const list = (id) => home.match(new RegExp(`${id}: \\{ file: [^\\n]*langs: '([a-z ]+)'\\.split`))[1].split(' ');
  const all32 = ['en', ...readdirSync(new URL('website/i18n/', root)).map((f) => f.replace('.json', ''))];
  // Every badge the page can ask for is there, and is the store's own file: Apple's drawing by its own title,
  // Google's picture at the size Google hands it out.
  for (const l of ['en', ...list('appStore')]) {
    assert.ok(all32.includes(l), `appstore-${l} is one of the page's languages`);
    assert.match(readFileSync(new URL(`appstore-${l}.svg`, dir), 'utf8'), /<title>Download_on_the_App_Store_Badge_[\w-]+_blk_[\w]+<\/title>/, `appstore-${l}.svg`);
  }
  for (const l of ['en', ...list('googlePlay')]) {
    const png = readFileSync(new URL(`googleplay-${l}.png`, dir));
    assert.equal(png.toString('latin1', 1, 4), 'PNG', `googleplay-${l}.png`);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [646, 250], `googleplay-${l}.png is Google's size`);
  }
  assert.equal(files.length, list('appStore').length + list('googlePlay').length + 2, 'no stray files');
  assert.deepEqual(['en', ...list('googlePlay')].sort(), all32.sort(), 'Google Play: every language of the page');
  // A language without its own badge gets the English one; the picture says what it is to a screen reader.
  assert.match(home, /src = b\.file\(b\.langs\.includes\(lang\) \? lang : 'en'\);/);
  assert.match(home, /<a class="badge \$\{id\}[^"]*" href="\$\{esc\(url\)\}" target="_blank" rel="noopener"><img src="\$\{src\}" width="\$\{b\.w\}" height="\$\{b\.h\}" alt="\$\{esc\(t\(before\.live\)\)\} \$\{name\}"><\/a>/);
  // Shown as they are: the page sets their size and nothing else (no filter, colour, turn or animation).
  for (const r of css.split('\n').filter((l) => /^\.badge/.test(l))) assert.doesNotMatch(r, /filter|transform|animation|opacity|background|border:/, r);
  assert.ok(home.indexOf("store('appStore'") < home.indexOf("store('googlePlay'"), 'the App Store badge comes first');
  // The same height for both (product owner, 20 Dec 2026): 48 px. Google's picture has empty space round the badge
  // (167 of 250 px is badge, 191 of 250 in the files listed as tight), so its picture is drawn taller by that much.
  assert.match(css, /\n\.badge img \{ display: block; width: auto; height: 48px; \}/);
  assert.match(css, /\n\.badge\.googlePlay img \{ height: 72px; \}/);
  assert.match(css, /\n\.badge\.googlePlay\.tight img \{ height: 63px; \}/);
  assert.equal(Math.round(72 * 167 / 250), 48); assert.equal(Math.round(63 * 191 / 250), 48);
});
