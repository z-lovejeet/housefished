import { best } from "./format.ts";
import type { Range } from "./types.ts";

export interface Bed {
  id: string;
  name: string;
  width: number;
  length: number;
}

export const BEDS: readonly Bed[] = [
  { id: "uk-double", name: "UK double", width: 1.35, length: 1.9 },
  { id: "us-queen", name: "US queen", width: 1.52, length: 2.03 },
  { id: "uk-single", name: "UK single", width: 0.9, length: 1.9 },
  { id: "uk-king", name: "UK king", width: 1.5, length: 2 },
];

/** Enough to walk past sideways. Less than this and one side of the bed is out of use. */
export const WALKWAY = 0.6;

export type Fit = "walk_both_sides" | "walk_one_side" | "tight" | "maybe_not" | "does_not_fit" | "cant_tell";

export interface BedTest {
  fit: Fit;
  /** Floor left over across the room, both sides added together. */
  left: Range | null;
  /** The same floor shared equally between the two sides. */
  eachSide: Range | null;
  /** The best single guess for `left`. */
  leftBest: number | null;
}

/** Puts a bed with its headboard on the far wall and works out the floor left beside it. */
export function testBed(bed: Bed, roomWidth: Range | null): BedTest {
  if (!roomWidth) return { fit: "cant_tell", left: null, eachSide: null, leftBest: null };
  const left = { low: roomWidth.low - bed.width, high: roomWidth.high - bed.width };
  if (left.high < 0) return { fit: "does_not_fit", left: null, eachSide: null, leftBest: null };
  const shown = { low: Math.max(0, left.low), high: left.high };
  const fit = left.low < 0 ? "maybe_not" : left.low >= 2 * WALKWAY ? "walk_both_sides" : left.low >= WALKWAY ? "walk_one_side" : "tight";
  return { fit, left: shown, eachSide: { low: shown.low / 2, high: shown.high / 2 }, leftBest: Math.max(0, best(roomWidth) - bed.width) };
}
