import { onSnapshot, type DocumentData, type Query } from 'firebase/firestore';

/**
 * A list from Firestore, once there is one: what the server answered, or what this phone has of it. Without a connection
 * Firestore starts with nothing and says "an empty list, from this phone". That isn't an answer, so it isn't told: an app
 * opened in a garage said "No damage on record", "Nobody has had this van" and "0 tours" (blind test, 23 Dec 2026). The
 * page goes on with the copy saved on the phone (lib/offline.ts), or says it comes once back online.
 * `whole`: only what the server answered counts, for numbers added up from the list (part of it would give wrong ones).
 */
export function listen<T extends { id: string }>(q: Query<DocumentData>, cb: (rows: T[]) => void, onError: (e: unknown) => void, whole = false): () => void {
  let told = false;
  // With metadata changes: the server confirming an empty list, or the very one this phone has, comes as one of those only.
  return onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
    if (!told && snap.metadata.fromCache && (whole || snap.empty)) return;
    if (told && !snap.docChanges().length) return;
    told = true;
    cb(snap.docs.map((d) => ({ ...(d.data() as object), id: d.id }) as T));
  }, onError);
}
