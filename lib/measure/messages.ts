import type { Walls } from "./walls.ts";

/** `quick` is small and downloads in seconds. `careful` is the accurate one, a much bigger download. */
export type Model = "quick" | "careful";

/** How we know the photo's lens: from the photo file, from the room's corners, or not at all, and then it's a fixed guess. */
export type LensFrom = "file" | "corners" | "guess";

/** What the page and the measuring worker say to each other. */
export interface ToWorker {
  id: number;
  model: Model;
  photo: ImageBitmap;
  /** Focal length as a share of the photo's diagonal, if the photo file says so. */
  lens: number | null;
}

export interface Measured {
  model: Model;
  /** Metres = focal length in pixels * raw / 300. */
  raw: Float32Array;
  /** 1 where the photo shows sky. Only the careful model knows. */
  sky: Uint8Array | null;
  width: number;
  height: number;
  /** In pixels. For the quick model this is the lens it always has in mind, not the photo's real one. */
  focal: number;
  lensFrom: LensFrom;
  walls: Walls;
}

export type FromWorker = { id: number } & (
  | { kind: "downloading"; share: number }
  | { kind: "measuring" }
  | { kind: "done"; measured: Measured }
  /** `download`: the model didn't arrive. Otherwise it couldn't run here. */
  | { kind: "failed"; why: string; download: boolean }
);
