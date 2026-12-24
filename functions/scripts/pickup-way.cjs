// A driver who has a van with a pick-up on record gets "Drop off" the same way (product owner, 24 Dec 2026;
// functions/src/pickupway.ts). Vans given out before the app noted which way had no note, so a driver whose manager had
// added the photos or video saw no "Drop off": this notes it, once per company (marked pickupWaysNoted). Safe to run again.
// Run by the Deploy workflow with the Firebase service account, after the functions are built.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { notePickupWays } = require('../lib/pickupway.js');

(async () => {
  initializeApp({ projectId: process.env.PROJECT || process.env.GCLOUD_PROJECT });
  const db = getFirestore();
  let orgs = 0, vans = 0;
  for (const org of (await db.collection('orgs').get()).docs) {
    if (org.data().pickupWaysNoted) continue;
    vans += await notePickupWays(org.ref);
    await org.ref.update({ pickupWaysNoted: Date.now() });
    orgs++;
  }
  console.log(orgs ? `Noted the pick-up of ${vans} van${vans === 1 ? '' : 's'} out now (${orgs} compan${orgs === 1 ? 'y' : 'ies'}).`
    : 'No companies to change.');
})().catch((e) => { console.error(e); process.exit(1); });
