// Before the story tester starts (on the live project, with Deploy's credentials): finds the app creator's demo company,
// reads its two demo sign-ins, adds an owner to play (the demo has none), and makes up the people who will join
// during the stories. Writes people.json for stories/phone.py: passwords are in it, so it never goes into a log, an
// artifact or the tester's folder.
//
// Changes only accounts it made itself, and the language of the demo's own two: never a real person's sign-in. Stops when there's no demo
// company or its "Test photos" are off (only the app creator switches them on, ROLES.md).
//
// Run: node stories/setup.mjs <people.json>
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const fnRequire = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp } = fnRequire('firebase-admin/app');
const { getAuth } = fnRequire('firebase-admin/auth');
const { getFirestore } = fnRequire('firebase-admin/firestore');

const out = process.argv[2];
if (!out) throw new Error('Where to? node stories/setup.mjs <people.json>');
const web = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')).expo.extra.firebase;
const app = initializeApp({ projectId: process.env.PROJECT || web.projectId }, 'story-tester');
const db = getFirestore(app), auth = getAuth(app);
const stop = (msg) => { console.log(`::error title=Story tester::${msg}`); process.exit(1); };
const password = () => `Story-${randomBytes(9).toString('base64url')}-7`;

// The newest demo company with logins, as the live check after each Deploy takes it.
const demos = (await db.collection('orgs').where('demo', '==', true).get()).docs
  .filter((d) => (d.data().demoLogins || []).some((l) => l.role === 'manager')).sort((a, b) => (b.data().createdAt || 0) - (a.data().createdAt || 0));
if (!demos.length) stop('There is no demo company. Open one in the app (Account).');
const org = demos[0], o = org.data();
if (o.testPhotos !== true && process.env.STORY_NEEDS_PHOTOS === '1') stop('"Test photos" is off in the demo company. Switch it on in the app (Account), then start again.');

const people = {};
const redact = [];
// The demo's own driver and manager, with the passwords they have: never changed here, because the manager's sign-in is
// the one the app stores' reviewers use.
for (const role of ['driver', 'manager']) {
  const l = o.demoLogins.find((x) => x.role === role);
  people[role] = { key: role, role, name: l.name, email: l.email, password: l.password };
  // They start in English, whatever was tried with them before (the language belongs to the person).
  const u = await auth.getUserByEmail(l.email).catch(() => null);
  if (u) await db.doc(`users/${u.uid}`).set({ lang: 'en' }, { merge: true });
}
// An owner to play, with a new password each run. Not in the company's list of demo sign-ins: drivers can read that.
{
  const pw = password(), email = `demo.owner.${org.id.slice(0, 6).toLowerCase()}@example.com`, name = 'Olivia Demo';
  const old = await auth.getUserByEmail(email).catch(() => null);
  const u = old ? await auth.updateUser(old.uid, { password: pw, displayName: name }) : await auth.createUser({ email, password: pw, displayName: name });
  const b = db.batch();
  b.set(org.ref.collection('members').doc(u.uid), { role: 'owner', stationIds: [], name, firstName: 'Olivia', lastName: 'Demo', email, phone: '+49 151 0000 0197', joinedAt: Date.now(), demo: true, login: true });
  b.set(db.doc(`users/${u.uid}`), { orgIds: [org.id], orgId: org.id, email, name, demo: true, storyTester: true });
  await b.commit();
  people.owner = { key: 'owner', role: 'owner', name, email, password: pw };
  // Owners made for a demo company that was started over since: their accounts go.
  for (const d of (await db.collection('users').where('storyTester', '==', true).get()).docs) {
    if (d.id === u.uid || (d.data().orgIds || []).length) continue;
    await auth.deleteUser(d.id).catch(() => {});
    await d.ref.delete();
  }
}

// The people who join during the stories. Their emails go to the app creator's own inbox (name+story-…@gmail.com), so the
// welcome emails arrive somewhere; with another mail provider nobody gets them.
const boss = await auth.getUser(o.createdBy).catch(() => null);
const [local, domain] = String(boss?.email || '').split('@');
const mail = (x) => (/^(gmail|googlemail)\.com$/i.test(domain || '') ? `${local}+story-${x}@${domain}` : `story.${x}.${org.id.slice(0, 6).toLowerCase()}@example.com`);
for (const [key, first, last, role] of [['newdriver', 'Nina', 'Neu', 'driver'], ['stranger', 'Sam', 'Stranger', 'driver'], ['newmanager', 'Petra', 'Park', 'manager']]) {
  const email = mail(key), pw = password();
  const u = await auth.getUserByEmail(email).catch(() => null);
  // Joined in an earlier run: a new password for this one.
  if (u) await auth.updateUser(u.uid, { password: pw });
  people[key] = { key, role, name: `${first} ${last}`, first, last, email, password: pw, joined: !!u };
  redact.push([email, `${key}@…`]);
}
// Real people in the demo company (the app creator, and a second manager he adds) aren't named in the public report.
for (const d of (await org.ref.collection('members').get()).docs) {
  const m = d.data();
  if (m.demo || Object.values(people).some((p) => p.email === m.email)) continue;
  for (const x of [m.email, m.name, m.phone, ...String(m.name || '').split(/\s+/).filter((p) => p.length > 3)]) if (x && String(x).trim().length > 2) redact.push([String(x), `[a real ${m.role}]`]);
}
if (boss?.email) redact.push([boss.email, '[the app creator]'], ...[boss.displayName || '', ...String(boss.displayName || '').split(/\s+/).filter((p) => p.length > 3)].map((x) => [x, '[the app creator]']));
const link = (await org.ref.collection('links').doc('drivers').get()).data();
const url = link?.token ? `https://app.fratius.com/join/${link.token}` : null;
writeFileSync(out, JSON.stringify({ people, links: { 'driver link': url, 'old driver link': url }, redact: redact.filter(([a]) => a) }), { mode: 0o600 });
console.log(`Ready: ${Object.values(people).map((p) => p.key).join(', ')}. Test photos: ${o.testPhotos === true ? 'on' : 'off'}.`);
process.exit(0);
