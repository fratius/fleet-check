// Tester, 7 Dec 2026: a correct password reset, then "Email or password is wrong." on an Android phone (the web took the
// same password). React Native starts every text box with a capital letter unless the box says otherwise
// (TextInput.js: `props.autoCapitalize || 'sentences'`), and Samsung's keyboard honours that in password boxes on
// Android: "abc12345" reached Firebase as "Abc12345" behind the dots. iPhones and browsers never capitalise there.
// Every password box is a PasswordField (components/ui.tsx), which turns that off; this test keeps it so.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const root = new URL('../src/', import.meta.url).pathname;
const files = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : /\.tsx?$/.test(f) ? [join(d, f)] : []));
const ui = readFileSync(join(root, 'components/ui.tsx'), 'utf8');
const field = ui.slice(ui.indexOf(' * Every password box of the app'), ui.indexOf('/** A search box that filters'));

test('A1: no password box outside PasswordField (every one never capitalises on Android)', () => {
  const wrong = [];
  for (const f of files(root)) {
    const name = f.replace(root, 'src/');
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/secureTextEntry/.test(line) && !(name === 'src/components/ui.tsx' && field.includes(line.trim()))) wrong.push(`${name}:${i + 1}`);
    });
  }
  assert.deepEqual(wrong, [], 'password boxes must be <PasswordField>, not <Field secureTextEntry>');
});

test('A1: PasswordField never capitalises, corrects or suggests, and offers Android\'s password autofill', () => {
  assert.ok(field.length > 200, 'PasswordField found in components/ui.tsx');
  for (const want of ['autoCapitalize="none"', 'autoCorrect={false}', 'spellCheck={false}', "'current-password'", "'new-password'", 'importantForAutofill="yes"', "'visible-password'"]) {
    assert.ok(field.includes(want), `PasswordField sets ${want}`);
  }
  // The settings come after the caller's props, so no screen can switch them back on.
  const tag = field.slice(field.indexOf('<Field {...props}'));
  assert.ok(tag.indexOf('{...props}') < tag.indexOf('autoCapitalize="none"'), 'set after {...props}');
});

test('A1: every screen with a password uses PasswordField (sign-in, create account, driver link, plan setup, delete account)', () => {
  const uses = (p) => (readFileSync(join(root, p), 'utf8').match(/<PasswordField\b/g) || []).length;
  assert.equal(uses('app/sign-in.tsx'), 1);
  assert.equal(uses('app/join/[token].tsx'), 2);
  assert.equal(uses('components/plansetup.tsx'), 1);
  assert.equal(uses('components/deleteaccount.tsx'), 1);
});

test('A2: the eye shows and hides the password, named for screen readers in every language', () => {
  assert.match(field, /secureTextEntry=\{!show\}/);
  assert.match(field, /t\('Hide password'\)/);
  assert.match(field, /t\('Show password'\)/);
  for (const f of readdirSync(new URL('../public/i18n/', import.meta.url))) {
    const tr = JSON.parse(readFileSync(new URL(`../public/i18n/${f}`, import.meta.url), 'utf8'));
    for (const k of ['Show password', 'Hide password']) assert.ok(tr[k] && tr[k] !== k, `${f}: "${k}" translated`);
  }
});
