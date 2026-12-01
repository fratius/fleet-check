// A van that moves takes all its records with it (product owner, 1 Dec 2026; functions/src/vanmove.ts). Vans moved
// before that left theirs at the old station: this moves them to the van's station, once per company (marked
// vanRecordsMoved). Safe to run again.
// Run by the Deploy workflow with the Firebase service account, after the functions are built.
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { moveAllVanRecords } = require('../lib/vanmove.js');

(async () => {
  initializeApp({ projectId: process.env.PROJECT || process.env.GCLOUD_PROJECT });
  const db = getFirestore();
  let orgs = 0, vans = 0, records = 0;
  for (const org of (await db.collection('orgs').get()).docs) {
    if (org.data().vanRecordsMoved) continue;
    const r = await moveAllVanRecords(org.ref, () => db.batch());
    await org.ref.update({ vanRecordsMoved: Date.now() });
    orgs++; vans += r.vans; records += r.records;
  }
  console.log(orgs ? `Moved ${records} record${records === 1 ? '' : 's'} of ${vans} van${vans === 1 ? '' : 's'} to their van's station (${orgs} compan${orgs === 1 ? 'y' : 'ies'}).`
    : 'No companies to change.');
})().catch((e) => { console.error(e); process.exit(1); });
