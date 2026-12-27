import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { N_ } from './i18n';
import { watchOne } from './people';
import type { Assignment, Station, Vehicle, Video, Walkaround } from './types';

export interface Recorded { uri: string; mime: string; ext: string; size: number | null; file?: File }

/** Opens the camera to record one video (on the web: the phone's camera through the browser). Null if cancelled. */
export async function recordVideo(): Promise<Recorded | null> {
  if (Platform.OS !== 'web') {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) throw new Error('camera');
  }
  const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['videos'], videoMaxDuration: 300, quality: 1 });
  if (r.canceled || !r.assets?.length) return null;
  const a = r.assets[0];
  const name = (a.fileName || a.uri).toLowerCase();
  const mime = a.mimeType && a.mimeType.startsWith('video/') ? a.mimeType
    : name.endsWith('.mp4') || name.endsWith('.m4v') ? 'video/mp4' : name.endsWith('.webm') ? 'video/webm' : 'video/quicktime';
  const ext = mime === 'video/mp4' ? 'mp4' : mime === 'video/webm' ? 'webm' : mime === 'video/quicktime' ? 'mov' : (mime.split('/')[1] || 'mov').replace(/[^a-z0-9]/g, '').slice(0, 5);
  return { uri: a.uri, mime, ext, size: a.fileSize ?? a.file?.size ?? null, file: a.file };
}

/** One video record, live; null when it isn't there or can't be read. */
export function watchVideo(orgId: string, id: string, cb: (v: Video | null) => void) {
  return watchOne<Video>(['orgs', orgId, 'videos', id], cb);
}

export const mb = (bytes: number | null | undefined) => (bytes ? `${(bytes / 1048576).toFixed(bytes > 10 * 1048576 ? 0 : 1)} MB` : '');

/**
 * The photos or video of each end of a handover, including ones added afterwards (they point to the handover):
 * the driver's pick-up photos or video for a van a manager gave them, or a video added later.
 */
export function handoverMedia(a: Assignment, videos: Video[], walks: Walkaround[] = []) {
  const end = (kind: 'pickup' | 'dropoff', walkId: string | null | undefined, videoId: string | null | undefined) => {
    const v = videos.find((x) => x.assignmentId === a.id && x.kind === kind) || null;
    const w = walks.find((x) => x.handover?.assignmentId === a.id && x.handover.kind === kind) || null;
    const added = !walkId && !videoId;
    return {
      walkId: walkId || w?.id || null,
      videoId: videoId || v?.id || null,
      late: added && !!(v?.late || w?.handover?.late),
    };
  };
  return { start: end('pickup', a.startWalkId, a.startVideoId), end: end('dropoff', a.endWalkId, a.endVideoId) };
}

/**
 * A van given by a manager or owner whose driver hasn't taken the pick-up photos or video yet. With `van`, its own note
 * of the pick-up counts too: a manager may have added it, and drivers don't read the manager's photos or videos.
 */
export function needsPickup(a: Assignment, videos: Video[], walks: Walkaround[], van?: Vehicle | null) {
  if (!a.pickupRequested || (van?.assignedTo?.assignmentId === a.id && van.assignedTo.pickup)) return false;
  const m = handoverMedia(a, videos, walks).start;
  return !m.walkId && !m.videoId;
}
/**
 * How the driver picked up the van they have: the drop-off is done the same way (product owner, 2026-12-23). `todo`
 * while the pick-up is still to do, so there's no drop-off yet; `any` for a handover that never asked for one (older
 * records). `sending` is the driver's own pick-up photos or video still on their way from this phone (lib/outbox.ts).
 * The server refuses anything else (needSameWay in functions/src/index.ts).
 */
export function pickupWay(v: Vehicle, a: Assignment | null | undefined, videos: Video[], walks: Walkaround[], sending?: { type: string; status: string } | null): 'photos' | 'video' | 'todo' | 'any' {
  if (v.assignedTo?.pickup) return v.assignedTo.pickup;
  if (a) {
    const m = handoverMedia(a, videos, walks).start;
    if (m.walkId) return 'photos';
    if (m.videoId) return 'video';
  }
  if (sending && sending.status !== 'failed') return sending.type === 'video' ? 'video' : 'photos';
  return a && !a.pickupRequested ? 'any' : 'todo';
}
/** How long the driver has for the pick-up photos or video before the manager is told. */
export const PICKUP_GRACE_MS = 2 * 3600_000;

/** How long a driver can have a van at a pick-up-yourself station before the missing drop-off is flagged. */
export const OVERDUE_MS = 14 * 3600_000;
/**
 * Ends that are the driver's job to film: they didn't drop it off and another driver took the van over. When a fleet
 * manager ends a handover (makes the van free, gives it to someone else or gives the driver another van), the manager
 * did it, so no drop-off is missing (blind test, fix plan 6.2; tests/other.e2e.mjs).
 */
const DRIVER_MISSED = new Set(['taken over']);

/** Is this ended handover missing the driver's drop-off video or photos (at a pick-up-yourself station)? */
export function noDropoff(a: Assignment, videos: Video[], walks: Walkaround[], stations: Station[]) {
  const st = stations.find((s) => s.id === a.stationId);
  if (!st?.selfAssign || a.end == null || !a.endReason || !DRIVER_MISSED.has(a.endReason)) return false;
  const m = handoverMedia(a, videos, walks);
  return !m.end.walkId && !m.end.videoId;
}
/**
 * Did a picked-up van come back without drop-off photos or video, whoever ended it? The history says so (product
 * owner, 2026-12-24). Only `noDropoff` counts as the driver's miss: the button to add one, Review and Data.
 */
export function endedWithoutDropoff(a: Assignment, videos: Video[], walks: Walkaround[], stations: Station[]) {
  if (a.end == null || !stations.find((s) => s.id === a.stationId)?.selfAssign) return false;
  const m = handoverMedia(a, videos, walks);
  return !!(m.start.walkId || m.start.videoId) && !m.end.walkId && !m.end.videoId;
}
/** Has a driver had this van for longer than a shift without dropping it off (at a pick-up-yourself station)? */
export function stillOut(a: Assignment, stations: Station[]) {
  return a.end == null && Date.now() - a.start > OVERDUE_MS && !!stations.find((s) => s.id === a.stationId)?.selfAssign;
}

export interface Missing { a: Assignment; what: 'no-dropoff' | 'still-out' | 'no-pickup'; at: number }
/**
 * Handovers missing their photos or video, for the manager: a van given to a driver who hasn't taken the pick-up
 * photos or video after 2 hours (any station); and at stations where drivers pick up vans themselves, a van taken
 * over without a drop-off, or a driver who has had it for more than 14 hours.
 */
export function missingHandovers(assignments: Assignment[], videos: Video[], walks: Walkaround[], stations: Station[], since: number): Missing[] {
  const selfStations = new Set(stations.filter((s) => s.selfAssign).map((s) => s.id));
  const out: Missing[] = [];
  for (const a of assignments) {
    if (needsPickup(a, videos, walks) && Date.now() - a.start > PICKUP_GRACE_MS && (a.end == null || a.end >= since)) {
      out.push({ a, what: 'no-pickup', at: a.start });
    }
    if (!a.stationId || !selfStations.has(a.stationId)) continue;
    const m = handoverMedia(a, videos, walks);
    if (a.end == null) {
      if (Date.now() - a.start > OVERDUE_MS) out.push({ a, what: 'still-out', at: a.start });
    } else if (a.end >= since && !m.end.walkId && !m.end.videoId && a.endReason && DRIVER_MISSED.has(a.endReason)) {
      out.push({ a, what: 'no-dropoff', at: a.end });
    }
  }
  return out.sort((x, y) => y.at - x.at);
}

/**
 * How to film the van (English; show it with t(VIDEO_HOW)): the length is what the server takes (VIDEO_MIN_MS,
 * VIDEO_MAX_MS in functions/src/index.ts). It said 20 to 60 seconds (blind test, fix plan 6.6; tests/other.test.mjs).
 */
export const VIDEO_HOW = N_('Film once around the van: start at the front, walk slowly round with the whole side in view, end at the front. 8 seconds to 5 minutes.');
