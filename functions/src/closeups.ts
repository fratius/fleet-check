import { getFirestore, type DocumentReference } from 'firebase-admin/firestore';

/**
 * How long a damage check waits at the van before it goes to the fleet manager by itself (closeupSweep in index.ts
 * sends it once its closeupDue entry is due): the comparison's checks, and since 28 Dec 2026 the ones started with
 * "Check for damage".
 */
export const CLOSEUP_MS = 30 * 60_000;

/**
 * Checks started by hand had no time, so one nobody sent waited for good (product owner, 28 Dec 2026). Gives the ones
 * still waiting theirs: 30 minutes from their start, or now when that has passed. Not those whose photos were deleted.
 * Run by Deploy (scripts/check-times.cjs); safe to run again. Returns how many got a time.
 */
export async function timeWaitingChecks(org: DocumentReference): Promise<number> {
  const db = getFirestore();
  let timed = 0;
  for (const d of (await org.collection('checks').where('status', '==', 'checking').get()).docs) {
    const k = d.data() as { createdAt?: number; closeupBy?: number | null; mediaDeletedAt?: number | null };
    if (k.closeupBy || k.mediaDeletedAt) continue;
    const at = Math.max(Date.now(), (k.createdAt || 0) + CLOSEUP_MS);
    const b = db.batch();
    b.update(d.ref, { closeupBy: at });
    b.set(db.doc(`closeupDue/${org.id}__${d.id}`), { orgId: org.id, checkId: d.id, at });
    await b.commit();
    timed++;
  }
  return timed;
}
