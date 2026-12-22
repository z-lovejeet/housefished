import type { Range } from "./types.ts";

const FEET = 3.28084;

function pair(low: string, high: string, unit: string): string {
  return low === high ? `${low} ${unit}` : `${low} to ${high} ${unit}`;
}

/** Rounds outwards, so rounding never makes a range look surer than it is. */
export function metres({ low, high }: Range): string {
  return pair((Math.floor(low * 10 + 1e-9) / 10).toFixed(1), (Math.ceil(high * 10 - 1e-9) / 10).toFixed(1), "m");
}

export function feet({ low, high }: Range): string {
  return pair((Math.floor(low * FEET * 10 + 1e-9) / 10).toFixed(1), (Math.ceil(high * FEET * 10 - 1e-9) / 10).toFixed(1), "ft");
}

/** Gaps are shown to the nearest 5 cm, outwards. */
export function centimetres({ low, high }: Range): string {
  return pair(String(Math.max(0, Math.floor(low * 20 + 1e-9) * 5)), String(Math.max(0, Math.ceil(high * 20 - 1e-9) * 5)), "cm");
}

export function inches({ low, high }: Range): string {
  return pair(String(Math.max(0, Math.floor(low * FEET * 12 + 1e-9))), String(Math.max(0, Math.ceil(high * FEET * 12 - 1e-9))), "in");
}
