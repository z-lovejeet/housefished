import type { Measured } from "../measure/messages.ts";
import { widthAtLeast } from "../measure/walls.ts";
import { honestRange, type PastErrors } from "./doubt.ts";
import type { Listing } from "./types.ts";

/** How wrong the small model was on real rooms, in percent, one number per room. */
export interface Doubt {
  width: PastErrors;
  ceiling: PastErrors;
}

/** Depths in millimetres, the way the prepared samples store them. */
export function millimetres({ raw, focal }: Measured): Uint16Array {
  return Uint16Array.from(raw, (r) => Math.min(65535, Math.max(0, Math.round((focal * r * 1000) / 300))));
}

/** A visitor's own photo in the same shape as a prepared sample, so the page treats both alike. */
export function asListing(id: string, m: Measured, photo: string, depth: string, doubt: Doubt): Listing {
  const { left, right, ceiling, floor, far, turn } = m.walls, kind = m.squareCorners ? "lensFound" : "lensGuessed";
  const outwards = (at: number | null) => (at === null ? null : -at), errors = doubt.width[kind];
  const width = left === null || right === null ? null : left + right, least = width === null ? widthAtLeast(m.walls) : null;
  return {
    id,
    name: "Your photo",
    source: { kind: "real", note: "Measured on your own device. This photo wasn’t sent anywhere." },
    editedByUs: [],
    editedThing: "",
    photos: [photo],
    shape: [m.width, m.height],
    pairs: [],
    rooms: [{
      id: "1",
      name: "Your room",
      width: width === null ? null : honestRange(width, errors),
      widthAtLeast: least === null ? null : honestRange(least, errors).low,
      ceiling: ceiling === null || floor === null ? null : honestRange(ceiling + floor, doubt.ceiling[kind]),
      view: {
        photo, depth, depthSize: [m.width, m.height], focal: m.focal,
        // The small model can't tell how wide the lens is, so the page never claims to know it.
        lens: { degrees: (Math.atan(m.width / 2 / m.focal) * 360) / Math.PI, trusted: false },
        rotation: turn,
        walls: { left: outwards(left), right, ceiling: outwards(ceiling), floor, far },
      },
    }],
  };
}
