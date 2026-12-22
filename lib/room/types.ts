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
  depthSize: [number, number];
  /** Focal length in pixels of the depth map. */
  focal: number;
  lens: { degrees: number; trusted: boolean };
  rotation: [number, number, number, number, number, number, number, number, number];
  walls: { left: number | null; right: number | null; ceiling: number | null; floor: number | null; far: number | null };
}

export interface Room {
  id: string;
  name: string;
  /** Null when the photos don't show both side walls: then we can't tell. */
  width: Range | null;
  /** Null when the photos don't show both the floor and the ceiling. */
  ceiling: Range | null;
  view: RoomView;
}

export interface Listing {
  id: string;
  /** What the listing calls the place. */
  name: string;
  /** Says where the photos come from. Shown on screen whenever they aren't photos of a real home. */
  source: { kind: "drawn" | "real"; note: string };
  /** The true sizes, when we know them, so visitors can check us. */
  truth?: { width: number; ceiling: number };
  rooms: Room[];
}
