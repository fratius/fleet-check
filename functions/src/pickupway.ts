import type { DocumentReference } from 'firebase-admin/firestore';

/**
 * Notes on each van that's out how it was picked up (assignedTo.pickup), so its driver gets "Drop off": the driver's app
 * doesn't load photos or a video a manager added. New pick-ups and added proof write the note themselves (index.ts);
 * this is for the ones from before. Run by Deploy (scripts/pickup-way.cjs); safe to run again. Returns how many vans
 * got the note.
 */
export async function notePickupWays(org: DocumentReference): Promise<number> {
  let noted = 0;
  for (const van of (await org.collection('vehicles').get()).docs) {
    const on = van.data().assignedTo as { assignmentId?: string; pickup?: string } | null | undefined;
    const id = on?.assignmentId;
    if (!id || on?.pickup) continue;
    const a = (await org.collection('assignments').doc(id).get()).data() as { startWalkId?: string | null; startVideoId?: string | null } | undefined;
    let way = a?.startWalkId ? 'photos' : a?.startVideoId ? 'video' : null;
    if (!way) {
      const [walks, videos] = await Promise.all([
        org.collection('walkarounds').where('handover.assignmentId', '==', id).where('handover.kind', '==', 'pickup').limit(1).get(),
        org.collection('videos').where('assignmentId', '==', id).where('kind', '==', 'pickup').limit(1).get(),
      ]);
      way = !walks.empty ? 'photos' : !videos.empty ? 'video' : null;
    }
    if (!way) continue;
    // Only while the van is still on that handover and nothing noted it meanwhile.
    const wrote = await org.firestore.runTransaction(async (tx) => {
      const now = (await tx.get(van.ref)).data()?.assignedTo;
      if (now?.assignmentId !== id || now.pickup) return false;
      tx.update(van.ref, { 'assignedTo.pickup': way });
      return true;
    });
    if (wrote) noted++;
  }
  return noted;
}
