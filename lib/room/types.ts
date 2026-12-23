/** What the measuring step hands to the site. Prepared samples and live uploads use exactly this shape. Metres throughout. */

export interface Range {
  low: number;
  high: number;
}

/**
 * One photo turned into 3D. Room axes, measured from the camera: x to the right, y down, z into the room.
 * `rotation` takes camera axes to room axes, row by row. A wall is null when the photo doesn't show it.
 */
export interface RoomView {
  photo: string;
  /** Little-endian 16-bit depths in millimetres, row by row. 65535 means sky, or too far to read. */
  depth: string;
  /** What to multiply the depths by, once the visitor has told us a true length. The walls below are already corrected. */
  scale?: number;
  depthSize: [number, number];
  /** Focal length in pixels of the depth map. */
  focal: number;
  /** Trusted if the photo file or the room itself told us the lens. Otherwise it's a guess, and the page doesn't claim to know it. */
  lens: { degrees: number; trusted: boolean };
  rotation: [number, number, number, number, number, number, number, number, number];
  walls: { left: number | null; right: number | null; ceiling: number | null; floor: number | null; far: number | null };
}

export interface Room {
  id: string;
  name: string;
  /** Null when the photos don't show both side walls: then we can't tell. */
  width: Range | null;
  /** For photos that don't show both side walls: the room is at least this wide. Null when even that can't be said. */
  widthAtLeast: number | null;
  /** Null when the photos don't show both the floor and the ceiling. */
  ceiling: Range | null;
  /** From the camera to the far wall. Null when the photo doesn't show that wall, or doesn't tell us its lens. */
  toFarWall: Range | null;
  /** How far off the tape measure can be in this photo, as a logarithm. See `within` in doubt.ts. */
  tapeReach: number;
  view: RoomView;
}

/** What a photo says about how it was made. All of it is optional, so finding nothing proves nothing. */
export interface Marks {
  /** The four-point star that Google's Gemini app puts on its pictures. Shares of the photo's width, height and shorter side. */
  star: { x: number; y: number; size: number } | null;
  /** The standard label for pictures that AI made or changed. */
  ai: "made" | "changed" | null;
  /** The program that saved the file. */
  software: string | null;
}

/** A place in a photo, as shares of its width and height: top left is [0, 0], bottom right is [1, 1]. */
export type Point = [number, number];

/** One fixed thing, such as a window, looked for in two photos of the same room. */
export interface Finding {
  state: "agree" | "disagree" | "cant_tell";
  thing: string;
  /** Position in `Listing.photos` of the photo that shows it, and of the other one. */
  shownIn: number;
  other: number;
  /** Its four corners in the photo that shows it, and where they should be in the other. */
  here: Point[];
  there: Point[] | null;
  /** For disagreements: the spot cut out of both photos and seen straight on. First the photo that shows it, then the other one. */
  straight: [string, string] | null;
  why: string;
}

export interface PhotoPair {
  photos: [number, number];
  /** False when the two photos don't show enough of the same place. Then nothing was compared. */
  compared: boolean;
  /** Small details that line up between the photos, and how many still do when one photo is slid a little. */
  linedUp: number;
  slid: number;
  findings: Finding[];
}

export interface Listing {
  id: string;
  /** What the listing calls the place. */
  name: string;
  /** Says where the photos come from. Shown on screen whenever they aren't photos of a real home. */
  source: { kind: "drawn" | "real"; note: string; credit?: { text: string; link: string } };
  /** How wide the lens really was, in degrees, when we know it. */
  trueLens?: number;
  /** Photos we changed ourselves to show what the check finds, as positions in `photos`. Always said on screen. */
  editedByUs: number[];
  /** What we painted over in them. */
  editedThing: string;
  /** The true sizes, when we know them, so visitors can check us. */
  truth?: { width: number; ceiling: number };
  photos: string[];
  /** Width and height of the photos in pixels. All photos of one listing have the same shape. */
  shape: [number, number];
  /** What the first photo says about how it was made. */
  marks: Marks;
  rooms: Room[];
  pairs: PhotoPair[];
}
