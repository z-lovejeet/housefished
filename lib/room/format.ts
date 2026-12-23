import type { Range } from "./types.ts";

const FEET = 3.28084;

function pair(low: string, high: string, unit: string): string {
  return low === high ? `${low} ${unit}` : `${low} to ${high} ${unit}`;
}

/** Rounded outwards, so rounding never makes a range look surer than it is. */
export const smallest = ({ low }: Range): string => (Math.floor(low * 10 + 1e-9) / 10).toFixed(1);
export const largest = ({ high }: Range): string => (Math.ceil(high * 10 - 1e-9) / 10).toFixed(1);

export const metres = (range: Range): string => pair(smallest(range), largest(range), "m");

/** The single best guess behind a range. A range reaches as far down as up, counted as a share of the size. */
export const best = ({ low, high }: Range): number => Math.sqrt(low * high);

/** Never finer than we can know: whole centimetres would look surer than they are. */
export const about = (size: number): string => (size < 0.95 ? `about ${Math.max(0, Math.round(size * 20) * 5)} cm` : `about ${size.toFixed(1)} m`);

export const inFeet = (size: number): string => `${(size * FEET).toFixed(1)} ft`;

/** Gaps are shown to the nearest 5 cm, outwards. */
export function centimetres({ low, high }: Range): string {
  return pair(String(Math.max(0, Math.floor(low * 20 + 1e-9) * 5)), String(Math.max(0, Math.ceil(high * 20 - 1e-9) * 5)), "cm");
}

/** Short things in centimetres, long ones in metres: "between 2.2 and 3.7 m". */
export const between = (range: Range): string => `between ${(range.high < 1 ? centimetres(range) : metres(range)).replace(" to ", " and ")}`;
