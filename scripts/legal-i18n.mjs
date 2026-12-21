#!/usr/bin/env node
/* The legal pages in every language (website/legal/<code>/<page>.html + chrome.json).
   node scripts/legal-i18n.mjs             lists what each language misses or changes
   node scripts/legal-i18n.mjs --strict    exits 1 on any problem (CI)
   node scripts/legal-i18n.mjs --sync-en   rewrites website/legal/en/<page>.html from the English pages
   node scripts/legal-i18n.mjs --lang fr   checks one language
   See i18n/LEGAL.md. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const W = path.join(root, 'website');
export const PAGES = ['impressum', 'datenschutz', 'app-privacy', 'delete-account', 'terms', 'dpa'];
export const LANGS = 'de fr es it pt nl pl ro bg cs sk hu hr sr sl sq el lt lv et fi sv da nb tr ru uk ar fa hi vi'.split(' ');
/* German visitors read the binding German contracts (/agb, /avv): no German terms or dpa fragment. */
export const needs = (lang, page) => !(lang === 'de' && (page === 'terms' || page === 'dpa'));
export const CHROME_KEYS = ['back', 'tagline', 'imprint', 'privacy', 'appPrivacy', 'deleteAccount', 'terms', 'dpa', 'language', 'chooseLanguage'];

const read = (f) => fs.readFileSync(f, 'utf8');
/* The English page → its fragment: <title>, <meta description>, then what is inside <main>. */
export function fragmentOf(html) {
  const title = (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] ?? '';
  const desc = (html.match(/<meta name="description" content="([^"]*)">/) || [])[1] ?? '';
  const main = (html.match(/<main class="wrap">\n?([\s\S]*?)<\/main>/) || [])[1] ?? '';
  return `<title>${title}</title>\n<meta name="description" content="${desc}">\n${main.trim()}\n`;
}
const SKIP_ATTR = new Set(['aria-label', 'alt', 'title', 'content', 'lang', 'dir']);
/* The skeleton: every tag with its attributes (not the words), in order. */
export function skeleton(frag) {
  const out = [];
  for (const m of frag.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g)) {
    const attrs = [...m[3].matchAll(/([a-zA-Z-]+)(?:="([^"]*)")?/g)].filter((a) => !SKIP_ATTR.has(a[1])).map((a) => `${a[1]}=${a[2] ?? ''}`).sort();
    out.push(`${m[1]}${m[2].toLowerCase()} ${attrs.join(' ')}`.trim());
  }
  return out;
}
const DIGITS = { '٠': 0, '١': 1, '٢': 2, '٣': 3, '٤': 4, '٥': 5, '٦': 6, '٧': 7, '٨': 8, '٩': 9, '۰': 0, '۱': 1, '۲': 2, '۳': 3, '۴': 4, '۵': 5, '۶': 6, '۷': 7, '۸': 8, '۹': 9, '०': 0, '१': 1, '२': 2, '३': 3, '४': 4, '५': 5, '६': 6, '७': 7, '८': 8, '९': 9 };
const text = (frag) => frag.replace(/<title>[\s\S]*?<\/title>/, '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ');
export const numbers = (frag) => (text(frag).replace(/[٠-٩۰-۹०-९]/g, (c) => String(DIGITS[c])).match(/\d+/g) || []).sort();
export const emails = (frag) => (frag.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || []).sort();
const letters = (frag) => (text(frag).match(/\p{L}/gu) || []).length;

export function checkLang(lang) {
  const problems = [];
  const dir = path.join(W, 'legal', lang);
  for (const p of PAGES) {
    if (!needs(lang, p)) continue;
    const f = path.join(dir, p + '.html');
    if (!fs.existsSync(f)) { problems.push(`${p}: missing`); continue; }
    const en = read(path.join(W, 'legal', 'en', p + '.html'));
    const tr = read(f);
    if (!/^<title>[^<]+<\/title>\n<meta name="description" content="[^"]+">\n/.test(tr)) problems.push(`${p}: must start with <title>…</title> and <meta name="description" content="…"> lines`);
    const a = skeleton(en), b = skeleton(tr);
    if (a.length !== b.length) problems.push(`${p}: ${b.length} tags, English has ${a.length}`);
    else { const i = a.findIndex((x, k) => x !== b[k]); if (i >= 0) problems.push(`${p}: tag ${i + 1} is <${b[i]}>, English has <${a[i]}>`); }
    const na = numbers(en), nb = numbers(tr);
    if (na.join() !== nb.join()) {
      const miss = na.filter((x) => { const k = nb.indexOf(x); if (k < 0) return true; nb.splice(k, 1); return false; });
      problems.push(`${p}: numbers differ (missing ${miss.slice(0, 8).join(' ') || '-'}; extra ${nb.slice(0, 8).join(' ') || '-'})`);
    }
    if (emails(en).join() !== emails(tr).join()) problems.push(`${p}: email addresses differ`);
    if (/[{}]|\bTODO\b|<!--/.test(tr)) problems.push(`${p}: stray {}, TODO or comment`);
    if (letters(tr) < letters(en) * 0.35) problems.push(`${p}: far shorter than English (cut off?)`);
    if (/<mark|<script|<style|<img|<iframe|\son[a-z]+=/.test(tr)) problems.push(`${p}: contains a tag that is not allowed`);
    if ((p === 'terms' || p === 'dpa') && !tr.includes(p === 'terms' ? 'href="/agb"' : 'href="/avv"')) problems.push(`${p}: the binding-version line must link to the German page`);
  }
  const cf = path.join(dir, 'chrome.json');
  if (!fs.existsSync(cf)) problems.push('chrome.json: missing');
  else {
    try {
      const c = JSON.parse(read(cf));
      for (const k of CHROME_KEYS) if (typeof c[k] !== 'string' || !c[k].trim()) problems.push(`chrome.json: "${k}" missing`);
      for (const k of Object.keys(c)) if (!CHROME_KEYS.includes(k)) problems.push(`chrome.json: unknown key "${k}"`);
    } catch (e) { problems.push('chrome.json: not valid JSON'); }
  }
  return problems;
}

export function checkEnglish() {
  const problems = [];
  for (const p of PAGES) {
    const f = path.join(W, 'legal', 'en', p + '.html');
    if (!fs.existsSync(f) || read(f) !== fragmentOf(read(path.join(W, p + '.html')))) problems.push(`en/${p}.html is out of date: run node scripts/legal-i18n.mjs --sync-en`);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--sync-en')) {
    fs.mkdirSync(path.join(W, 'legal', 'en'), { recursive: true });
    for (const p of PAGES) fs.writeFileSync(path.join(W, 'legal', 'en', p + '.html'), fragmentOf(read(path.join(W, p + '.html'))));
    console.log('English fragments written.');
    process.exit(0);
  }
  const only = args.includes('--lang') ? [args[args.indexOf('--lang') + 1]] : LANGS;
  let bad = 0;
  for (const p of checkEnglish()) { console.log('✗ ' + p); bad++; }
  for (const l of only) {
    const pr = checkLang(l);
    if (!pr.length) console.log(`✓ ${l}`);
    else { bad += pr.length; console.log(`✗ ${l}`); pr.forEach((x) => console.log('    ' + x)); }
  }
  console.log(bad ? `${bad} problem(s).` : 'All good.');
  if (args.includes('--strict') && bad) process.exit(1);
}
