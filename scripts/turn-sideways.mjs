// Turns upright the walk-around photos an Android bug stored lying on their side (tester, 8 Dec 2026; the cause and
// the fix in src/lib/sideways.ts). A photo of a frame taken with the phone sideways (version 4 outlines) must be wider
// than tall; one taller than wide was turned twice. Its file is turned a quarter clockwise, its size in the
// walk-around swapped (marked `turnedAt`), and the boxes of damage spots marked on it in that walk-around's damage
// checks moved with it, so they still point at the same place. Each walk-around is looked at once (`sidewaysChecked`);
// safe to run again. The damage record is built from the checks and needs nothing else.
//
// Run by the Deploy workflow (job "Rules and AI functions", after the functions) with the Firebase service account:
//   node --import ./tests/alias.mjs scripts/turn-sideways.mjs
// and by tests/sideways.e2e.mjs on the emulators (FIRESTORE_EMULATOR_HOST, FIREBASE_STORAGE_EMULATOR_HOST set).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { buildFrames, makeSpec } from '@/lib/frames';
import { sidewaysPhotos, turnBox } from '@/lib/sideways';

const fnRequire = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp } = fnRequire('firebase-admin/app');
const { getFirestore } = fnRequire('firebase-admin/firestore');
const { getStorage } = fnRequire('firebase-admin/storage');
const sharp = fnRequire('sharp');

const web = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')).expo.extra.firebase;
const PROJECT = process.env.PROJECT || web.projectId;
const BUCKET = process.env.BUCKET || web.storageBucket;

/** The frame names taken sideways for this van (version 4 outlines). */
const landscapeOf = (v) => new Set(buildFrames(makeSpec(v.cls, v, 4)).filter((f) => f.orient === 'landscape').map((f) => f.label));

export async function turnSideways(db, bucket, log = console.log) {
  let walks = 0, photos = 0, spots = 0;
  for (const org of (await db.collection('orgs').get()).docs) {
    const vans = new Map();
    const todo = (await org.ref.collection('walkarounds').where('overlay', '==', 4).get()).docs.filter((d) => !d.data().sidewaysChecked);
    for (const wd of todo) {
      const w = wd.data();
      if (!vans.has(w.vehicleId)) {
        const v = w.vehicleId ? (await org.ref.collection('vehicles').doc(w.vehicleId).get()).data() : null;
        vans.set(w.vehicleId, v ? landscapeOf(v) : null);
      }
      const land = vans.get(w.vehicleId);
      const bad = land && !w.mediaDeletedAt ? sidewaysPhotos(w.photos || [], land) : [];
      const turned = new Set();
      for (const p of bad) {
        const file = bucket.file(p.path);
        const [there] = await file.exists();
        if (!there) continue;
        const [buf] = await file.download();
        const [meta] = await file.getMetadata();
        const out = await sharp(buf).rotate(90).jpeg({ quality: 90 }).toBuffer();
        await file.save(out, { contentType: 'image/jpeg', resumable: false, metadata: { cacheControl: meta.cacheControl, metadata: { ...(meta.metadata || {}), turned: 'clockwise' } } });
        turned.add(p.n);
      }
      const now = Date.now();
      const nextPhotos = (w.photos || []).map((p) => (turned.has(p.n) ? { ...p, w: p.h, h: p.w, turnedAt: now } : p));
      const batch = db.batch();
      batch.update(wd.ref, { ...(turned.size ? { photos: nextPhotos } : {}), sidewaysChecked: now });
      if (turned.size) {
        for (const cd of (await org.ref.collection('checks').where('walkId', '==', wd.id).get()).docs) {
          const c = cd.data();
          let moved = 0;
          const nextSpots = (c.spots || []).map((s) => (turned.has(s.photo) && Array.isArray(s.box) && s.box.length === 4 ? (moved++, { ...s, box: turnBox(s.box) }) : s));
          if (moved) { batch.update(cd.ref, { spots: nextSpots, spotsTurnedAt: now }); spots += moved; }
        }
        walks++; photos += turned.size;
        log(`${org.id}/${wd.id}: turned photo${turned.size === 1 ? '' : 's'} ${[...turned].join(', ')} upright`);
      }
      await batch.commit();
    }
  }
  return { walks, photos, spots };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  initializeApp({ projectId: PROJECT, storageBucket: BUCKET });
  turnSideways(getFirestore(), getStorage().bucket()).then((r) => {
    console.log(r.photos ? `Turned ${r.photos} photo${r.photos === 1 ? '' : 's'} of ${r.walks} walk-around${r.walks === 1 ? '' : 's'} upright; moved ${r.spots} damage spot${r.spots === 1 ? '' : 's'} with them.`
      : 'No photos lying on their side.');
  }).catch((e) => { console.error(e); process.exit(1); });
}
