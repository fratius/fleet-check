// A damage check started by hand had no time limit, so one nobody sent waited for good (product owner, 28 Dec 2026).
// New ones get 30 minutes (findDamage); this gives the ones already waiting their time, once per company (marked
// checksTimed), and closeupSweep sends them. Safe to run again.
// Run by the Deploy workflow with the Firebase service account, after the functions are built.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { timeWaitingChecks } = require('../lib/closeups.js');

(async () => {
  initializeApp({ projectId: process.env.PROJECT || process.env.GCLOUD_PROJECT });
  const db = getFirestore();
  let orgs = 0, checks = 0;
  for (const org of (await db.collection('orgs').get()).docs) {
    if (org.data().checksTimed) continue;
    checks += await timeWaitingChecks(org.ref);
    await org.ref.update({ checksTimed: Date.now() });
    orgs++;
  }
  console.log(orgs ? `Gave ${checks} waiting check${checks === 1 ? '' : 's'} a time (${orgs} compan${orgs === 1 ? 'y' : 'ies'}).`
    : 'No companies to change.');
})().catch((e) => { console.error(e); process.exit(1); });
