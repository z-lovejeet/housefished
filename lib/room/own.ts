import type { Measured } from "../measure/messages.ts";
import { widthAtLeast } from "../measure/walls.ts";
import { honestRange, type PastErrors } from "./doubt.ts";
import type { Listing, Range } from "./types.ts";

/** How wrong the small model was on real rooms, in percent, one number per room. */
export interface Doubt {
  width: PastErrors;
  ceiling: PastErrors;
  /** The same for widths, once the true ceiling height is known and everything is scaled to it. */
  widthWithCeiling: PastErrors;
}

/** Ceiling heights we accept from a visitor, in metres. */
export const CEILINGS: Range = { low: 1.8, high: 6 };

/** Everything in the photo made bigger or smaller together, so that the ceiling gets the height the visitor knows. */
export function scaledTo(ceiling: number, m: Measured): Measured {
  if (m.walls.ceiling === null || m.walls.floor === null) return m;
  const k = ceiling / (m.walls.ceiling + m.walls.floor), times = (x: number | null) => (x === null ? null : x * k), { walls } = m;
  return {
    ...m,
    raw: m.raw.map((r) => r * k),
    walls: { ...walls, left: times(walls.left), right: times(walls.right), ceiling: times(walls.ceiling), floor: times(walls.floor), far: times(walls.far), reach: walls.reach && [walls.reach[0] * k, walls.reach[1] * k] },
  };
}

/** Depths in millimetres, the way the prepared samples store them. */
export function millimetres({ raw, focal }: Measured): Uint16Array {
  return Uint16Array.from(raw, (r) => Math.min(65535, Math.max(0, Math.round((focal * r * 1000) / 300))));
}

/** A visitor's own photo in the same shape as a prepared sample, so the page treats both alike. `ceiling` is set if the visitor knows it. */
export function asListing(id: string, measured: Measured, photo: string, depth: string, doubt: Doubt, ceiling: number | null = null): Listing {
  const m = ceiling ? scaledTo(ceiling, measured) : measured, { left, right, floor, far, turn } = m.walls, top = m.walls.ceiling, kind = m.squareCorners ? "lensFound" : "lensGuessed";
  const outwards = (at: number | null) => (at === null ? null : -at), errors = doubt[ceiling ? "widthWithCeiling" : "width"][kind];
  const width = left === null || right === null ? null : left + right, least = width === null ? widthAtLeast(m.walls) : null;
  return {
    id,
    name: "Your photo",
    source: { kind: "real", note: "Measured on your own device. This photo wasn’t sent anywhere." },
    editedByUs: [],
    photos: [photo],
    shape: [m.width, m.height],
    pairs: [],
    rooms: [{
      id: "1",
      name: "Your room",
      width: width === null ? null : honestRange(width, errors),
      widthAtLeast: least === null ? null : honestRange(least, errors).low,
      ceiling: top === null || floor === null ? null : ceiling ? { low: ceiling, high: ceiling } : honestRange(top + floor, doubt.ceiling[kind]),
      view: {
        photo, depth, depthSize: [m.width, m.height], focal: m.focal,
        // The small model can't tell how wide the lens is, so the page never claims to know it.
        lens: { degrees: (Math.atan(m.width / 2 / m.focal) * 360) / Math.PI, trusted: false },
        rotation: turn,
        walls: { left: outwards(left), right, ceiling: outwards(top), floor, far },
      },
    }],
  };
}
