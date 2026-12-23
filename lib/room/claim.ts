import type { Range } from "./types.ts";

/** What a listing says about a room's size. Metres and square metres. */
export interface Claim {
  sides: [number, number] | null;
  area: number | null;
}

const FOOT = 0.3048, NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;
const METRES = String.raw`${NUMBER}\s*(?:m|mtr|mtrs|metres?|meters?)?(?![a-z²])`, FEET = String.raw`(\d+(?:\.\d+)?)\s*(?:'|’|′|ft|feet)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|”|″|''|in|inches)?)?`;
const BY = String.raw`\s*(?:x|×|by|\*)\s*`;
const number = (text: string | undefined) => (text ? Number(text.replace(",", ".")) : 0);
/** Rooms people sleep in. Anything outside this isn't a room size but a price, a date or a typo. */
const LIKELY = (side: number) => side >= 1 && side <= 15;

/** Reads sizes the way listings write them: "3.5m x 4.2m", "11'6\" x 13'9\"", "12 ft by 14 ft", "14 m²", "150 sq ft". Null if there is none. */
export function readClaim(text: string): Claim | null {
  const plain = text.toLowerCase(), feet = plain.match(new RegExp(FEET + BY + FEET)), metres = plain.match(new RegExp(METRES + BY + METRES));
  const inFeet = feet && ([number(feet[1]) * FOOT + number(feet[2]) * (FOOT / 12), number(feet[3]) * FOOT + number(feet[4]) * (FOOT / 12)] as [number, number]);
  const inMetres = metres && ([number(metres[1]), number(metres[2])] as [number, number]);
  const sides = [inMetres, inFeet].find((pair) => pair?.every(LIKELY)) ?? null;
  const squareFeet = plain.match(new RegExp(`${NUMBER}\\s*(?:sq\\.?\\s*(?:ft|feet)|square feet|ft²|ft2|sqft)`)), squareMetres = plain.match(new RegExp(`${NUMBER}\\s*(?:m²|m2|sq\\.?\\s*m\\b|sqm|square met(?:re|er)s)`));
  const area = squareMetres ? number(squareMetres[1]) : squareFeet ? number(squareFeet[1]) * FOOT ** 2 : null, likely = area !== null && area >= 3 && area <= 120 ? area : null;
  return sides || likely ? { sides, area: likely } : null;
}

export type Verdict =
  /** One of the sides fits what we measured across the photo. */
  | { fits: "yes" }
  /** Neither does. `widest` is true if we measured less than the listing says, the case that costs people money. */
  | { fits: "no"; smaller: boolean }
  /** Only an area: how long the room must be if it's as wide as we measured. */
  | { fits: "depends"; length: Range }
  | { fits: "cant_tell" };

/** Compares the listing's words with what one photo shows from wall to wall. */
export function checkClaim({ sides, area }: Claim, width: Range | null): Verdict {
  if (!width) return { fits: "cant_tell" };
  if (sides) {
    if (sides.some((side) => side >= width.low && side <= width.high)) return { fits: "yes" };
    return { fits: "no", smaller: Math.min(...sides) > width.high };
  }
  return { fits: "depends", length: { low: area! / width.high, high: area! / width.low } };
}
