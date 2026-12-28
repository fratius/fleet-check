/**
 * What the app knows of a vehicle whose real shape was measured (AGENTS.md, "Exact frames and 3D models"): every
 * walk-around frame drawn from its 3D model, the surface of its body to place damage on, and the model's files.
 *
 * Coordinates as in lib/outline.ts: metres, x from the front bumper back, y up, z across (+ = the left side).
 */
export interface ExactFrame {
  /** The phone is held sideways; how far the driver stands from the nearest part framed (a mirror: from its middle). */
  land: boolean; dist: number;
  /** The camera: where it is, where it looks, and the shift that centres the part in the picture. */
  eye: number[]; fwd: number[]; du: number; dv: number;
  /** The lines: what they are (body = the line round the part) and their SVG path, 300 x 400 or 400 x 300 units. */
  lines: [string, string][];
}
export interface MirrorBox { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
/** The views with a picture of the model: the one the van's page starts with, and the five view buttons. */
export type StillView = 'home' | 'front' | 'left' | 'rear' | 'right' | 'top';
/**
 * How a vehicle looks on its page (lib/looks): its 3D model, the surface of its body to place damage on, and pictures
 * of the model for the moment it takes to load and for a phone that can't show it. Every vehicle has one.
 */
export interface Look {
  id: string;
  /** Make and model (a name: not translated). */
  name: string;
  L: number; W: number; H: number;
  /** The middle of the front and the rear wheels, back from the front bumper (not on the Vito and the Q3 Sportback: their frames have the same). */
  axles?: number[];
  /** The left mirror, folded out (the right one is its mirror image). */
  mirror: MirrorBox;
  model: {
    /** The model (GLB) and its soft shadow on the ground, under the web app's address. */
    file: string; bytes: number; shadow: string;
    /** The shadow picture's size on the ground, the height the camera looks at, and the light. */
    ground: number[]; mid: number; light: { top: number; amb: number; key: number };
    /**
     * Its number plates, front and rear, as measured: the middle of the plate, the way it faces, and its holder: how
     * far it shows round the plate (below 0: hidden behind it) and how deep it is, so there's no gap to the body.
     */
    plates: { at: number[]; n: number[]; rim: number; back: number }[];
  };
  /** What each picture shows, as the camera sees it: from (across, up) to (across, up), measured from the middle of its view. */
  still: Record<StillView, number[]>;
  /**
   * The outermost surface seen from the left, the front, the rear and above (left and right are the same), as bytes in
   * base64: one value every `step` metres, row by row, 0 = nothing there, else 1 to 255 from 0 to the full depth
   * (side: halfW; front and rear: depth, from that end; top: H). `cols`: values per row along the length (side, top)
   * and from the middle out (front, rear).
   */
  skin: { step: number; cols: number[]; halfW: number; depth: number; side: string; front: string; rear: string; top: string };
}
/** A vehicle whose walk-around frames were drawn from its model too. */
export interface Exact extends Look {
  /** The gap behind the front door, and what the side photos show (from, to). */
  gap: number;
  sections: number[][];
  /** By place: front, fl, left-0 (the cab), left-cover, left-glass, left-1, …, rl, rear, rr, …, right-0, fr. */
  frames: Record<string, ExactFrame>;
  /**
   * The app's 3D model (lib/looks) its frames were drawn from. What a photo shows is found on it and then carried over to
   * the shape the app has for the van by itself (Spec.b), as for every other vehicle, so damage from its older photos
   * stays where it was. Not on the Vito and the Q3 Sportback: their shape is the measured one.
   */
  from?: Look;
  /** The van's roof is lower than its model's: what the model has above the first height is pressed together, up to the second. */
  roof?: number[];
}
/**
 * The frames of a vehicle as they come from its 3D model (one file each in this folder, written by a program), to be
 * read by drawn.ts: the left side and the middle; the right side is its mirror image.
 */
export interface Drawn {
  gap: number;
  sections: number[][];
  /**
   * By place, left side only. `door`: a mid-size van's `left-1` where it has a sliding door. The lines, one after the
   * other with a bar between: what it is, `<` or `>` when only the left or the right photo has it, `*` and where its two
   * ends go on to when the lights are left out, `!` closed or `:` open, and its points in tenths of a unit, each from the
   * one before (a start, then three per curve), as numbers in base64 (drawn.ts).
   */
  frames: Record<string, Omit<ExactFrame, 'lines'> & { lines: string }>;
  roof?: number[];
}
