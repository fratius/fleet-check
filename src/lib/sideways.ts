// No imports: used by the camera (app/scan/[id].tsx), the one-off repair (scripts/turn-sideways.mjs) and Node tests
// (tests/sideways.test.mjs).
//
// Frames taken with the phone held sideways (Frame.orient 'landscape', version 4 outlines) are stored the right way
// up, so wider than tall. Until 8 Dec 2026 the camera decided whether to turn such a photo from the width and height
// the camera reported. On Android (a Samsung, 8 Dec 2026) the camera writes the photo with a note saying how to turn
// it, which every viewer and the image tools follow, but reports its size before turning: the photo was turned twice
// and stored lying on its side, taller than wide (and the review showed it upright under a sideways outline). An
// iPhone's photo really lies on its side, and was right. Now the decision is made on the photo as it opens.

export type Box = [number, number, number, number];

/** A photo of a sideways frame, as it opens (`w` × `h`), lies on its side and must be turned a quarter anticlockwise. */
export const liesOnSide = (landscape: boolean, w: number, h: number) => landscape && w > 0 && h > 0 && w < h;

/**
 * A box (fractions of the width and height, origin top left) on a photo, moved to where it is once the photo is
 * turned a quarter clockwise: a point (x, y) goes to (1 − y, x).
 */
export function turnBox(b: Box): Box {
  const [x0, y0, x1, y1] = b;
  return [round(1 - y1), round(x0), round(1 - y0), round(x1)];
}
const round = (v: number) => Math.round(v * 1e6) / 1e6;

/**
 * The photos of a walk-around (version 4 outlines) stored lying on their side by that Android bug: a sideways frame's
 * photo that is taller than wide. `landscape` is the frame names taken sideways for this van.
 */
export function sidewaysPhotos<P extends { n: number; label: string; w?: number; h?: number; path?: string }>(photos: P[], landscape: Set<string>): P[] {
  return photos.filter((p) => !!p.path && landscape.has(p.label) && liesOnSide(true, p.w || 0, p.h || 0));
}
