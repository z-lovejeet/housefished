import type { Walls } from "./walls.ts";

/** What the page and the measuring worker say to each other. */
export interface ToWorker {
  id: number;
  photo: ImageBitmap;
}

export interface Measured {
  /** Metres = focal length in pixels * raw / 300. */
  raw: Float32Array;
  width: number;
  height: number;
  /** The lens that makes the room's corners square in this model's eyes. It isn't the photo's real lens: the small model always sees about 60 degrees. */
  focal: number;
  /** False if the photo looks straight at a wall, so its corners say little and the lens is a fixed guess. */
  squareCorners: boolean;
  walls: Walls;
}

export type FromWorker = { id: number } & (
  | { kind: "downloading"; share: number }
  | { kind: "measuring" }
  | { kind: "done"; measured: Measured }
  | { kind: "failed"; why: string }
);
