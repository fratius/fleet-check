// One time, read only (product owner's OK, 27 Dec 2026): which makes and models the app holds, and the newest
// walk-around photos of one vehicle per model, to build the 3D models from. Writes nothing to Firebase and prints
// counts only: this log is public. The workflow encrypts what lands in `out` and keeps it for one day.
process.setMaxListeners(0);
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const need = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp } = need('firebase-admin/app');
const { getFirestore } = need('firebase-admin/firestore');
const { getStorage } = need('firebase-admin/storage');
const web = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')).expo.extra.firebase;
const app = initializeApp({ projectId: process.env.PROJECT || web.projectId, storageBucket: web.storageBucket }, 'van-photos');
const db = getFirestore(app), bucket = getStorage(app).bucket(), out = process.argv[2];
const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const groups = new Map();
for (const o of (await db.collection('orgs').get()).docs) {
  const demo = !!o.data().demo;
  const walks = (await o.ref.collection('walkarounds').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  for (const d of (await o.ref.collection('vehicles').get()).docs) {
    const v = d.data(), key = `${plain(v.cls)}_${plain(`${v.make || ''} ${v.model || ''}`) || 'unknown'}`;
    if (!groups.has(key)) groups.set(key, { key, cls: v.cls || null, make: v.make || null, model: v.model || null, n: 0, nDemo: 0, kinds: {}, walks: [] });
    const g = groups.get(key), kind = JSON.stringify([v.roof, v.slideL, v.slideR, v.rear, v.modelYear || null, v.color || null]);
    g.n += 1; if (demo) g.nDemo += 1; g.kinds[kind] = (g.kinds[kind] || 0) + 1;
    for (const w of walks) {
      const photos = (w.photos || []).filter((p) => p.path);
      if (w.vehicleId === d.id && !w.mediaDeletedAt && photos.length >= 6) g.walks.push({ demo, vehicle: d.id, at: w.createdAt || 0, overlay: w.overlay || 1, source: w.source || null, about: [v.roof, v.slideL, v.slideR, v.rear, v.modelYear || null, v.color || null], photos });
    }
  }
}
mkdirSync(out, { recursive: true });
let copied = 0;
for (const g of groups.values()) {
  // Real companies before demo ones, then the newest that still has its photos.
  g.walks.sort((a, b) => (a.demo - b.demo) || (b.at - a.at));
  g.walkCount = g.walks.length; g.vehiclesWithPhotos = new Set(g.walks.map((w) => w.vehicle)).size;
  for (const w of g.walks) {
    const dir = `${out}/${g.key}`, got = [];
    mkdirSync(dir, { recursive: true });
    for (const p of w.photos) {
      try {
        const [buf] = await bucket.file(p.path).download();
        const name = `${String(p.n).padStart(2, '0')}_${plain(p.label)}.jpg`;
        writeFileSync(`${dir}/${name}`, buf); got.push({ file: name, n: p.n, label: p.label, w: p.w, h: p.h, q: p.q || null }); copied += 1;
      } catch { /* this photo is gone */ }
    }
    if (got.length >= 4) { g.taken = { demo: w.demo, overlay: w.overlay, source: w.source, about: w.about, photos: got }; break; }
  }
  delete g.walks;
}
writeFileSync(`${out}/models.json`, JSON.stringify([...groups.values()], null, 1));
console.log(`models: ${groups.size}, photos: ${copied}`);
