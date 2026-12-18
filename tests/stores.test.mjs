// A5 (driver sign-up, 2026-11-24): "Get Fratius" offers the phone's own app: the App Store on an iPhone, Google Play
// on an Android phone, both on a computer. Since 18 Dec 2026 the Android app is in Google Play and the test version
// on fratius.com/android is gone (website redesign, A5, A11, A12).
// Run: node --import ./tests/alias.mjs --test tests/stores.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { existsSync, readFileSync, readdirSync } from 'node:fs';

import { APP_STORE, GOOGLE_PLAY, appTarget } from '../src/lib/stores.ts';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const there = (f) => existsSync(new URL(`../${f}`, import.meta.url));

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';
const MAC = IPAD;
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

test('A5: an iPhone (and an iPad, which says it is a Mac with a touch screen) gets the App Store', () => {
  assert.equal(appTarget(IPHONE, 5), 'ios');
  assert.equal(appTarget(IPAD, 5), 'ios');
});
test('A5: an Android phone gets the Android app', () => assert.equal(appTarget(ANDROID, 5), 'android'));
test('A5: a computer gets both', () => {
  assert.equal(appTarget(MAC, 0), 'both');
  assert.equal(appTarget(WINDOWS, 0), 'both');
});
test('A5: the links are the App Store page and Fratius in Google Play', () => {
  assert.match(APP_STORE, /^https:\/\/apps\.apple\.com\/app\/id\d+$/);
  assert.equal(GOOGLE_PLAY, 'https://play.google.com/store/apps/details?id=com.fratius.app');
});
test('the app, the website and the welcome email point at the same stores', () => {
  const site = read('website/index.html');
  const mail = read('functions/src/joinmail.ts');
  assert.ok(site.includes(`appStore: '${APP_STORE}'`), 'website CONFIG.stores.appStore');
  assert.ok(site.includes(`googlePlay: '${GOOGLE_PLAY}'`), 'website CONFIG.stores.googlePlay');
  assert.ok(mail.includes(`APP_STORE = '${APP_STORE}'`), 'functions/src/joinmail.ts');
  assert.ok(mail.includes(`GOOGLE_PLAY = '${GOOGLE_PLAY}'`), 'functions/src/joinmail.ts');
});
test('A11: a driver on an Android phone is sent to Google Play, from "Get Fratius" and from the welcome email', () => {
  const join = read('src/app/join/[token].tsx');
  assert.match(join, /title=\{t\('Android: open Google Play'\)\} onPress=\{\(\) => openOut\(GOOGLE_PLAY\)\}/, 'the Android button opens Google Play');
  assert.doesNotMatch(join, /download the app|isn\\?'t in Google Play/, 'no download from the browser any more');
  assert.match(read('functions/src/joinmail.ts'), /\['Android', GOOGLE_PLAY\]/, 'the welcome email links Android to Google Play');
});
test('A12: nothing of the Android test version is left in the app', () => {
  for (const f of ['src/lib/apk.ts', 'src/lib/apk.web.ts', 'src/components/apkstrip.tsx']) assert.ok(!there(f), `${f} is gone`);
  assert.doesNotMatch(read('src/app/(tabs)/(me)/account.tsx'), /Android test version/, 'the Account page says "phone app"');
  assert.doesNotMatch(read('src/app/(tabs)/_layout.tsx'), /ApkStrip/, 'no "new version, download" strip above the tab bar');
  // No screen, server file or email links to fratius.com/android or its file any more.
  const walk = (dir) => readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.(ts|tsx)$/.test(e.name) ? [`${dir}/${e.name}`] : []));
  for (const f of [...walk('src'), ...walk('functions/src')]) {
    assert.doesNotMatch(read(f), /fratius\.com\/(android|downloads)/, `${f} still links to the test version`);
  }
});
