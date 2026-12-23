import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button, ConfirmButton, F, MARKER, Row, T, fmtWhen, useColors } from '@/components/ui';
import { again, t, tp, type Source } from '@/lib/i18n';
import { looksOnline, useWaitingCount } from '@/lib/net';
import { jobTitle, outbox, pendingHandover, useOutbox, type Job } from '@/lib/outbox';
import type { Live } from '@/lib/outboxcore';
import { useSession } from '@/lib/session';
import { mb } from '@/lib/videos';
import { vanName } from '@/lib/vans';

/**
 * What the outbox (lib/outbox.ts) is doing, for the person who took the photos or video: a strip above the tab bar,
 * a row per upload (on the van page, in the video button, on the Uploads page) with Try again for one that stopped.
 */

/** Is an earlier upload of this person still to go first (they go one at a time, oldest first)? */
export function isBehind(jobs: Job[], j: Job) {
  const i = jobs.findIndex((x) => x.id === j.id);
  return jobs.slice(0, Math.max(0, i)).some((x) => x.uid === j.uid && x.status === 'queued');
}

/** One line: uploading, waiting for the connection, sending, or why it stopped. */
export function stateText(j: Job, l: Live | undefined, behind = false) {
  if (j.status === 'failed') return j.error ? again(j.error, j.errorSrc as Source | null) : t('Something went wrong. Try again.');
  if (j.type === 'change') {
    if (!l || !l.step) return behind ? t('Saved on this phone. It goes through after the one before it.') : t('Waiting to be sent. It goes through by itself, you don\'t need to do it again.');
    if (l.waiting) return t('No connection. It\'s saved on this phone and goes through by itself when there\'s a connection.');
    if (l.step === 'upload') return t('Uploading the photo…');
    return t('Sending…');
  }
  if (!l || !l.step) return behind ? t('Saved on this phone. It uploads after the one before it.') : t('Waiting to upload.');
  if (l.waiting) {
    return j.type === 'video' ? t('No connection. The video is saved on this phone and uploads by itself when there\'s a connection.')
      : t('No connection. The photos are saved on this phone and upload by themselves when there\'s a connection.');
  }
  if (l.step === 'upload') {
    if (j.type === 'video') return t('Uploading {pct}% of {size}', { pct: Math.round((l.sent / Math.max(1, l.total)) * 100), size: mb(l.total) });
    return t('Uploading {done} of {total}', { done: j.files.filter((f) => f.done).length, total: j.files.length });
  }
  if (l.step === 'save') return t('Saving the walk-around…');
  const fn = j.then?.fn;
  if (j.type === 'video') return t('Checking the video…');
  if (fn === 'pickUpVan') return t('Picking up {van}', { van: vanName({ plate: (j as { plate?: string }).plate, name: j.vehicleName }) });
  if (fn === 'dropOffVan') return t('Dropping off {van}', { van: vanName({ plate: (j as { plate?: string }).plate, name: j.vehicleName }) });
  return t('Saving the pick-up photos');
}

/** How far a job is; while the app knows there's no connection it waits, also in the seconds before a try has given up. */
function useLive(j: Job): Live | undefined {
  const s = useSession();
  const l = useOutbox().live.get(j.id);
  return l?.step && !l.waiting && (!!s.offlineAt || !looksOnline()) ? { ...l, waiting: true } : l;
}

/** One upload: what, its state, and what can be done. */
export function UploadRow({ j, bare }: { j: Job; bare?: boolean }) {
  const c = useColors();
  const ob = useOutbox();
  const l = useLive(j);
  const failed = j.status === 'failed';
  return (
    <View style={[{ gap: 6 }, bare ? null : { borderWidth: 2, borderColor: failed ? c.alert : c.ink, borderRadius: 4, padding: 12, backgroundColor: c.paper }]}>
      <T v="h3">{jobTitle(j)}</T>
      <T v="small">{j.type === 'change' ? t('Made {when}', { when: fmtWhen(j.createdAt) }) : t('Taken {when}', { when: fmtWhen(j.createdAt) })}</T>
      <T v="medium" color={failed ? c.alert : undefined}>{stateText(j, l, isBehind(ob.jobs, j))}</T>
      {failed && j.walkSaved && j.then ? <T v="small">{t('The photos are saved as a walk-around.')}</T> : null}
      {failed && j.type === 'video' && j.files.every((f) => f.done) && j.then ? <T v="small">{t('The video is uploaded but wasn\'t used.')}</T> : null}
      <Row>
        {/* Another driver has the van now (got it after the photos were taken): the driver says "take it over" (cause 3a). */}
        {failed && j.then?.fn === 'pickUpVan' && /already-exists/.test(j.errorCode || '')
          ? <Button small v="primary" title={t('Take it over')} onPress={() => outbox.takeOver(j.id)} />
          // Someone has the van now (a give that waited, cause 3b): "Try again" would only be asked again.
          : failed && staleGive(j) ? <Button small v="primary" title={j.change?.kind === 'call' && j.change.data.driverId ? t('Give it anyway') : t('Make it free anyway')} onPress={() => outbox.anyway(j.id)} />
            : failed ? <Button small v="primary" title={t('Try again')} onPress={() => outbox.retry(j.id)} /> : null}
        {/* Not while the server is doing it (it would happen anyway), and not for a record write (it shows already). */}
        {/* The question about a give that waited ("… Give it anyway?") is answered with Cancel: nothing changes. */}
        {failed && staleGive(j) ? <Button small v="link" title={t('Cancel')} onPress={() => outbox.remove(j.id)} />
          : (l?.step === 'server' || j.change?.kind === 'write') && !failed ? null : (
            <ConfirmButton small v="link" title={failed ? t('Remove') : t('Cancel')} armedTitle={failed ? t('Tap again to remove it') : t('Tap again: it won\'t be sent')}
              cancelTitle={t('Keep it')} onConfirm={() => outbox.remove(j.id)} />
          )}
      </Row>
    </View>
  );
}

/** A give or make-free refused because someone else has the van now: the server asks "… anyway?" (cause 3b). */
export const staleGive = (j: Job) => j.change?.kind === 'call' && j.change.fn === 'assignVan' && /already-exists/.test(j.errorCode || '') && typeof j.errorVars?.expect === 'string';

/**
 * A change made on this phone that still waits (no connection) or stopped, matching `fn` and `match` on what it sends:
 * the screen shows that in place of the button, so it isn't done twice (blind test, cause 3b; tests/waiting.test.mjs).
 */
export function useWaitingFor(fn: string, match: (data: Record<string, unknown>) => boolean = () => true): Job | null {
  const s = useSession();
  const ob = useOutbox();
  return ob.jobs.find((j) => j.uid === s.user?.uid && j.type === 'change' && j.change?.kind === 'call' && j.change.fn === fn && match(j.change.data)) || null;
}
/**
 * Records of `collection` written on this phone and still waiting (no connection): Firestore shows them at once, so
 * the row says it waits and isn't offered for changing until it's through (blind test, cause 3b, round 2: an incident).
 */
export function useWaitingWrites(collection: string): Set<string> {
  const s = useSession();
  const ob = useOutbox();
  return new Set(ob.jobs.filter((j) => j.uid === s.user?.uid && j.type === 'change' && j.change?.kind === 'write' && j.change.path[2] === collection)
    .map((j) => (j.change?.kind === 'write' ? j.change.path[3] : '')));
}
/**
 * In place of a button whose change waits: says so, or what stopped it, with Try again or Remove (UploadRow).
 * `above`: the page already lists it at the top (PendingChanges), so a stopped one points there.
 */
export function Waiting({ j, above }: { j: Job; above?: boolean }) {
  const l = useLive(j);
  if (j.status === 'failed') return above ? <T v="hint">{t('This change stopped. See above for why.')}</T> : <UploadRow j={j} />;
  // With a connection it's being sent right now (the moment after the tap).
  if (l?.step && !l.waiting) return <T v="hint">{t('Sending…')}</T>;
  return <T v="hint">{t('Waiting to be sent. It goes through by itself, you don\'t need to do it again.')}</T>;
}

/** The photos or video of this van's pick-up or drop-off that are still on their way, in place of the buttons. */
export function HandoverWaiting({ vehicleId, what, assignmentId }: { vehicleId: string; what: 'pickup' | 'dropoff'; assignmentId?: string | null }) {
  const s = useSession();
  const ob = useOutbox();
  const j = pendingHandover(ob.jobs, s.user?.uid, vehicleId, what, assignmentId);
  return j ? <UploadRow j={j} /> : null;
}
/** Is a pick-up or drop-off of this van on its way? */
export function useHandoverWaiting(vehicleId: string, what: 'pickup' | 'dropoff', assignmentId?: string | null) {
  const s = useSession();
  const ob = useOutbox();
  return !!pendingHandover(ob.jobs, s.user?.uid, vehicleId, what, assignmentId);
}

/**
 * Above the tab bar while something is uploading, waiting for the connection, or stopped. Opens the Uploads page. What
 * stopped has its own line: with one of those on the phone nothing said there was no connection, nor that something new
 * waited (blind test, 23 Dec 2026, round 3).
 */
export function UploadsStrip() {
  const s = useSession();
  const c = useColors();
  const ob = useOutbox();
  const others = useWaitingCount();
  const mine = ob.jobs.filter((j) => j.uid === s.user?.uid);
  const failed = mine.filter((j) => j.status === 'failed').length;
  const queued = mine.length - failed;
  // Also when the app knows it's offline: a tab that doesn't send the jobs itself doesn't see their tries.
  const waiting = others > 0 || !!s.offlineAt || !looksOnline() || mine.some((j) => ob.live.get(j.id)?.waiting);
  // With a connection most changes are through in a moment: only what takes longer is said. (The strip came up under the
  // second tap of a double tap on "Save" and opened this list: blind test, 23 Dec 2026, round 3.)
  const sending = queued > 0 && !waiting && !failed;
  const [slow, setSlow] = useState(false);
  useEffect(() => { const h = setTimeout(() => setSlow(sending), sending ? 1500 : 0); return () => clearTimeout(h); }, [sending]);
  if (!mine.length && !waiting) return null;
  // Only photos and videos: "uploads"; with changes among them: "items".
  const media = mine.every((j) => j.type !== 'change');
  const bar = (key: string, text: string, bg: string, fg: string, edge: string) => (
    <Pressable key={key} accessibilityRole={mine.length ? 'link' : undefined} disabled={!mine.length} onPress={() => router.push('/uploads')}
      style={{ backgroundColor: bg, paddingHorizontal: 14, paddingVertical: 7, borderTopWidth: 2, borderColor: edge }}>
      <Text numberOfLines={5} style={{ fontFamily: F.medium, fontSize: 14, lineHeight: 18, color: fg }}>{text}</Text>
    </Pressable>
  );
  return (
    <>
      {waiting ? bar('waiting', queued ? (media ? tp(queued, 'No connection. {n} upload waits on this phone and goes up by itself.', 'No connection. {n} uploads wait on this phone and go up by themselves.')
        : tp(queued, 'No connection. {n} item waits on this phone and goes through by itself.', 'No connection. {n} items wait on this phone and go through by themselves.'))
        // Opened without a connection: the data is what this phone saw last.
        : s.offlineAt ? t('No connection. Showing what this phone last saw ({when}). Changes you make wait here and go through by themselves.', { when: fmtWhen(s.offlineAt) })
          : t('No connection. Trying again by itself…'), MARKER, '#000', '#000')
        : !(sending && slow) ? null : bar('sending', media ? tp(queued, 'Uploading {n} item…', 'Uploading {n} items…') : tp(queued, 'Sending {n} item…', 'Sending {n} items…'), c.paper, c.ink, c.ink)}
      {failed ? bar('stopped', media ? tp(failed, '{n} upload stopped. Tap to see why.', '{n} uploads stopped. Tap to see why.') : tp(failed, '{n} item stopped. Tap to see why.', '{n} items stopped. Tap to see why.'),
        c.alert, c.dark ? '#000' : '#fff', '#000') : null}
    </>
  );
}

/** Everything this person has on its way, on the Uploads page. */
export function UploadList() {
  const s = useSession();
  const ob = useOutbox();
  const mine = ob.jobs.filter((j) => j.uid === s.user?.uid);
  return (
    <View style={{ gap: 10 }}>
      <T v="body">{t('Photos, videos and changes are saved on this phone first, then sent. Without a connection they wait here and go through by themselves, so nothing has to be done twice. Keep the app open, or open it again later.')}</T>
      {mine.length ? mine.map((j) => <UploadRow key={j.id} j={j} />) : <T v="hint">{t('Nothing waiting. Everything is sent.')}</T>}
    </View>
  );
}

/**
 * Changes about this van or person still on their way from this phone (given to a driver, retired, a record edit...),
 * so nobody does them again. Checks for drivers show their own (components/routines.tsx).
 */
export function PendingChanges({ vehicleId, personId }: { vehicleId?: string; personId?: string }) {
  const s = useSession();
  const ob = useOutbox();
  const list = ob.jobs.filter((j) => j.uid === s.user?.uid && j.type === 'change'
    && !(j.change?.kind === 'call' && j.change.fn === 'routineDone')
    && ((vehicleId && j.vehicleId === vehicleId) || (personId && j.personId === personId)));
  if (!list.length) return null;
  return <View style={{ gap: 8 }}>{list.map((j) => <UploadRow key={j.id} j={j} />)}</View>;
}
