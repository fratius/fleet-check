// Tester, 8 Dec 2026, on an Android phone low on storage and memory: Add vehicle said "Couldn't open the photos.",
// and a walk-around kept only its newest photo ("Couldn't save the photos on this phone"): the camera's and the
// picker's full-size files sat in the app's temporary folder, which Android empties by itself when storage runs low,
// and every photo was opened at full size (a 50 MP photo is 200 MB in memory), three at once on Add vehicle.
// Now every photo is opened already shrunk, shrunk as soon as it's taken or picked, and kept in the app's own folder.
// Run: node --import ./tests/alias.mjs --test tests/photos.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { photoError } from '@/lib/photoerr';

const root = new URL('../src/', import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), 'utf8');
const files = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : /\.tsx?$/.test(f) ? [join(d, f)] : []));
const fn = (src, start) => { const i = src.indexOf(start); assert.ok(i >= 0, `found: ${start}`); return src.slice(i, src.indexOf('\n  };\n', i) + 5); };
const scan = read('app/scan/[id].tsx');

test('A1: a walk-around photo is shrunk as soon as it is taken, and the camera\'s full-size file deleted after', () => {
  const shoot = fn(scan, 'const shoot = async () => {');
  const taken = shoot.indexOf('takePictureAsync');
  assert.ok(shoot.indexOf('await prepare(p.uri', taken) > taken && shoot.indexOf('await upright(p.uri', taken) > taken, 'prepare/upright right after the photo');
  assert.match(shoot, /setPending\(\{ \.\.\.shot, view: p\.uri \}\)/, 'the shrunk copy is the one used; the full-size file is only shown');
  const use = fn(scan, 'const use = () => {');
  assert.match(use, /small: true/, 'marked as already shrunk');
  assert.match(use, /dropTemp\(pending\.view\)/, 'the camera\'s file goes once the photo is used');
  const retake = fn(scan, 'const retake = () => {');
  assert.match(retake, /dropTemp\(pending\.view\); dropTemp\(pending\.uri\)/, 'a retake deletes both files');
});

test('A1: each used photo is moved into the draft\'s folder (which Android does not empty) and shown from there', () => {
  const keep = fn(scan, 'const keep = (next: Slot[]) => {');
  assert.match(keep, /keepDraftPhoto\(d\.id, x\.n, x\.uri, !!x\.small\)/, 'moved, not copied, when it is the app\'s own shrunk copy');
  assert.match(keep, /draftPhotoUri\(key\)/, 'its new place');
  assert.match(keep, /setSlots\(\(cur\) => cur\.map/, 'the screen (thumbnails) uses the kept file');
  assert.match(keep, /k\.from !== x\.uri/, 'a moved photo is not kept twice');
  assert.match(keep, /setCamErr\(whyFailed\(err\)\)/, 'a photo that could not be kept is said at once, not only in the console');
  const wd = read('lib/walkdraft.ts');
  assert.match(wd, /keepDraftPhoto\(id: string, n: number, uri: string, move = false\)/);
});

test('A2: saving a walk-around uses the kept, already shrunk photos: none is opened again at full size', () => {
  const save = fn(scan, 'const save = async () => {');
  assert.match(save, /kept\.current\.get\(x\.n\)/, 'the photos as kept in the draft');
  assert.match(save, /shots: kshots/);
  const ob = read('lib/outbox.ts');
  assert.match(ob, /s\.small \? \{ uri: s\.uri, w: s\.w, h: s\.h \} : await prepare\(/, 'queueWalk: no second shrink');
  assert.match(ob, /keepFile\(id, name, \{ uri: p\.uri, move: !s\.small \}\)/, 'copied from the draft, which goes after');
  assert.match(ob, /throw photoError\(e, s\.n\)/, 'which photo, when one fails');
  assert.match(read('lib/walks.ts'), /s\.small \? \{ uri: s\.uri, w: s\.w, h: s\.h \} : await prepare\(/);
});

test('A3: Add vehicle and a fleet list from photos shrink each photo when it is added, one after another, and send them as they are', () => {
  for (const p of ['app/(tabs)/(fleet)/add.tsx', 'app/(tabs)/(fleet)/bulk.tsx']) {
    const src = read(p);
    assert.match(src, /shrinkPicked\(/, `${p}: shrunk when added`);
    assert.match(src, /sendPicked\(/, `${p}: sent as kept`);
    assert.doesNotMatch(src, /\bprepare\(/, `${p}: no shrinking at send time`);
    assert.doesNotMatch(src, /Promise\.all\(shots/, `${p}: not all at once`);
    assert.match(src, /dropPicked\(/, `${p}: removed and left photos are deleted`);
  }
  const img = read('lib/images.ts');
  const sp = img.slice(img.indexOf('export async function shrinkPicked'), img.indexOf('export async function sendPicked'));
  assert.match(sp, /for \(let i = 0; i < assets\.length; i\+\+\)/, 'one after another');
  assert.match(sp, /dropTemp\(a\.uri\)/, 'the picker\'s full-size copy goes');
  assert.match(sp, /keepPicked\(p\.uri\)/, 'kept in the app\'s own folder');
  const keep = read('lib/keep.ts');
  assert.match(keep, /new Directory\(Paths\.document, PICKED\)/, 'the documents folder, which Android does not empty');
  assert.match(keep, /if \(!uri\.startsWith\(tmp\)\) return;/, 'only the app\'s temporary files are ever deleted, never the gallery');
  assert.match(read('lib/outbox.ts'), /sweepPicked\(\);/, 'left-over picked photos are tidied on start');
});

test('A4: every photo in the app is opened already shrunk, and its memory let go right after', () => {
  const calls = [];
  for (const f of files(root)) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/ImageManipulator\.manipulate\(([^)]*)\)/g)) calls.push({ f: f.replace(root, 'src/'), args: m[1], src });
  }
  assert.ok(calls.length >= 2, 'found the image calls');
  for (const c of calls) {
    assert.match(c.args, /maxWidth: .+maxHeight: /, `${c.f}: opened shrunk (${c.args})`);
    assert.match(c.src, /img\?\.release\(\)/, `${c.f}: the image let go`);
    assert.match(c.src, /ctx\?\.release\(\)/, `${c.f}: the context let go`);
  }
  assert.match(read('lib/quality.ts'), /dropTemp\(out\.uri\)/, 'the photo check deletes its small copy');
});

test('A5: a full phone is said plainly, with what is free, where it matters', () => {
  const keep = read('lib/keep.ts');
  assert.match(keep, /Paths\.availableDiskSpace/);
  assert.match(keep, /code: 'photo\/nospace', free/);
  assert.match(read('lib/images.ts'), /async function manip[\s\S]{0,120}needSpace\(\);/, 'before a photo is shrunk');
  assert.match(fn(scan, 'const use = () => {'), /needSpace\(\)/, 'at Use photo, keeping the photo on the screen');
  assert.match(read('lib/outbox.ts'), /needSpace\(\);\n    for \(let i = 0; i < o\.shots\.length/, 'before a walk-around is saved');
  const store = read('lib/store.ts');
  assert.match(store, /t\('Your phone is almost full \(\{mb\} MB free\)\. Free up some space, then try again\.'/);
  // The phone's words for it are understood too.
  for (const why of ['ENOSPC (No space left on device)', 'write failed: No space left on device']) assert.equal(photoError(new Error(why)).code, 'photo/nospace', why);
});

test('A6: which photo, and the phone\'s own reason in small print', () => {
  const e = photoError(new Error('Could not load the image: file:///data/user/0/com.fratius.app/cache/Camera/abc.jpg → Caused by: Failed to load resource'), 2);
  assert.equal(e.code, 'photo/unreadable');
  assert.equal(e.n, 2);
  assert.ok(!/file:\/\//.test(e.detail), 'no file paths in what people see');
  assert.match(e.detail, /Could not load the image: … → Caused by: Failed to load resource/);
  assert.ok(e.detail.length <= 140);
  assert.equal(photoError(new Error('java.io.FileNotFoundException: open failed: ENOENT (No such file or directory)'), 3).code, 'photo/missing');
  // An error that is already a photo error keeps its code and gets its number.
  const missing = Object.assign(new Error('gone'), { code: 'photo/missing' });
  assert.equal(photoError(missing, 4).n, 4);
  assert.match(read('lib/images.ts'), /if \(!fileThere\(uri\)\) throw Object\.assign\(new Error\('The photo is not on this phone any more'\), \{ code: 'photo\/missing' \}\)/, 'a file Android deleted is said as such');
  const store = read('lib/store.ts');
  assert.match(store, /t\('Photo \{n\} isn\\'t on this phone any more\. Take or add it again\.'/);
  assert.match(store, /t\('Couldn\\'t open photo \{n\}\.'/);
  for (const p of ['app/(tabs)/(fleet)/add.tsx', 'app/(tabs)/(fleet)/bulk.tsx', 'app/scan/[id].tsx']) assert.match(read(p), /t\('Details: \{why\}'/, `${p} shows the reason`);
});

test('A7: the new texts are in every language', () => {
  const keys = ['Your phone is almost full ({mb} MB free). Free up some space, then try again.', 'Your phone is almost full. Free up some space, then try again.',
    'Photo {n} isn\'t on this phone any more. Take or add it again.', 'A photo isn\'t on this phone any more. Take or add it again.', 'Couldn\'t open photo {n}.', 'Details: {why}', 'Getting the photos ready'];
  const dir = new URL('../public/i18n/', import.meta.url);
  for (const f of readdirSync(dir)) {
    const tr = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    for (const k of keys) assert.ok(typeof tr[k] === 'string' && tr[k].length > 0, `${f}: "${k}"`);
  }
});
