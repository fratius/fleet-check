import type { DocumentReference, WriteBatch } from 'firebase-admin/firestore';

/**
 * A van that moves to another station takes all its records with it (product owner, 1 Dec 2026; ROLES.md, "A van
 * moves"): the new station's fleet managers see the van's whole history, the old station's no longer see it, the
 * owner sees everything. Nothing is deleted; the only change to a record is its station (also on handovers, which are
 * otherwise never changed but to close them). moveVan also writes the move itself (vanMoves: from, to, who, when),
 * which goes with the van like the rest.
 *
 * Every collection here has the van's id in `vehicleId` and its station in `stationId`. The van's business side
 * (vehicleDetails, doc id = the van's id) moves too: moveVan in its transaction, moveAllVanRecords here. Records only
 * the app creator reads (the AI's usage and readings) keep their station: nobody else sees them either way.
 */
export const VAN_RECORDS = [
  'assignments', 'walkarounds', 'checks', 'videos', 'damageNotes', 'damageLog', 'tours', 'readings', 'purchases', 'routineDone',
  'incidents', 'kmCorrections', 'services', 'serviceAppointments', 'vanMoves', 'reviewDone',
] as const;

/** Moves every record of a van to its station. Safe to run again: records already there aren't touched. */
export async function moveVanRecords(org: DocumentReference, vehicleId: string, stationId: string, batch: () => WriteBatch): Promise<number> {
  let n = 0;
  for (const coll of VAN_RECORDS) {
    const snap = await org.collection(coll).where('vehicleId', '==', vehicleId).get();
    // Only records that belong to a station (a record without one isn't anybody's station's to see).
    const away = snap.docs.filter((d) => { const st = d.data().stationId; return typeof st === 'string' && st && st !== stationId; });
    for (let i = 0; i < away.length; i += 400) {
      const b = batch();
      away.slice(i, i + 400).forEach((d) => b.update(d.ref, { stationId }));
      await b.commit();
    }
    n += away.length;
  }
  return n;
}

/**
 * Every van of a company with its records at the van's station: for vans moved before records went with them. Run
 * once per company by the Deploy workflow (functions/scripts/van-records.cjs).
 */
export async function moveAllVanRecords(org: DocumentReference, batch: () => WriteBatch): Promise<{ vans: number; records: number }> {
  let vans = 0, records = 0;
  for (const v of (await org.collection('vehicles').get()).docs) {
    const st = v.data().stationId;
    if (typeof st !== 'string' || !st) continue;
    let n = await moveVanRecords(org, v.id, st, batch);
    const det = await org.collection('vehicleDetails').doc(v.id).get();
    if (det.exists && det.data()?.stationId !== st) { await det.ref.update({ stationId: st }); n++; }
    if (n) { vans++; records += n; }
  }
  return { vans, records };
}
