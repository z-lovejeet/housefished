import type { LensFrom, Measured, Model } from "../measure/messages.ts";
import { widthAtLeast } from "../measure/walls.ts";
import { honestRange, type PastErrors } from "./doubt.ts";
import { NO_READING } from "./shell.ts";
import type { Listing, Marks } from "./types.ts";

/** How wrong one model was on real rooms: percent per room, and for the tape measure one number for each way of knowing the lens. */
export interface Doubt {
  width: PastErrors;
  ceiling: PastErrors;
  toFarWall: PastErrors;
  tape: Record<LensFrom | "length", number>;
}

/** Depths in millimetres, the way the prepared samples store them. */
export function millimetres({ raw, sky, focal }: Measured): Uint16Array {
  return Uint16Array.from(raw, (r, i) => (sky?.[i] ? NO_READING : Math.min(NO_READING - 1, Math.max(0, Math.round((focal * r * 1000) / 300)))));
}

/** A visitor's own photo in the same shape as a prepared sample, so the page treats both alike. */
export function asListing(id: string, m: Measured, photo: string, depth: string, marks: Marks, doubts: Record<Model, Doubt>): Listing {
  const { left, right, ceiling, floor, far, turn, drawn } = m.walls, doubt = doubts[m.model], kind = m.lensFrom;
  const outwards = (at: number | null) => (at === null ? null : -at), width = left === null || right === null ? null : left + right, least = width === null ? widthAtLeast(m.walls) : null;
  // The quick model can't tell how wide a lens is, so with it the page never claims to know.
  const knowsLens = m.model === "careful" && kind !== "guess";
  return {
    id,
    name: "Your photo",
    source: { kind: "real", note: "Measured on your own device. This photo wasn’t sent anywhere." },
    editedByUs: [],
    editedThing: "",
    photos: [photo],
    shape: [m.width, m.height],
    marks,
    pairs: [],
    rooms: [{
      id: "1",
      name: "Your room",
      width: width === null ? null : honestRange(width, doubt.width[kind]),
      widthAtLeast: least === null ? null : honestRange(least, doubt.width[kind]).low,
      ceiling: ceiling === null || floor === null ? null : honestRange(ceiling + floor, doubt.ceiling[kind]),
      toFarWall: far === null || !knowsLens ? null : honestRange(far, doubt.toFarWall[kind]),
      tapeReach: doubt.tape[kind],
      view: {
        photo, depth, depthSize: [m.width, m.height], focal: m.focal,
        lens: { degrees: (Math.atan(m.width / 2 / m.focal) * 360) / Math.PI, trusted: knowsLens },
        rotation: turn,
        walls: { left: outwards(drawn.left), right: drawn.right, ceiling: outwards(drawn.ceiling), floor: drawn.floor, far: drawn.far },
      },
    }],
  };
}
