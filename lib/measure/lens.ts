/**
 * Which lens was the photo taken with? Rooms are square, so the right lens is the one that makes floor, ceiling and walls square to each other.
 * The same rules as engine/lens.py. tests/web/walls.test.ts compares the two.
 */
import { directions, downwards, roomAxes, withLens } from "./walls.ts";

/** Lenses are given in millimetres on 35 mm film, the way phones print them. This is that film's diagonal. */
export const FILM_DIAGONAL = 43.27;

const LENSES = Array.from({ length: Math.ceil(Math.log(4.6) / 0.03) }, (_, i) => Math.log(10) + i * 0.03);
const SQUARE = 9, SMALLEST = 0.02, USUAL = 20, SPREAD = 0.45, STRICT = 0.01, SURE = 0.04, GUESS = 22, STEP = 3;

export interface Lens {
  /** In pixels of the depth map. */
  focal: number;
  trust: number;
  sure: boolean;
}

export function readLens(raw: ArrayLike<number>, w: number, h: number): Lens {
  const base = directions(raw, w, h, STEP), pixels = Math.hypot(w, h) / FILM_DIAGONAL;
  const fits = LENSES.map((log) => {
    const n = withLens(base, Math.exp(log) * pixels);
    return squareness(n, roomAxes(n, downwards(n)).rows);
  });
  const best = Math.max(...fits), trust = best - Math.max(fits[0]!, fits.at(-1)!);
  if (trust < SURE) return { focal: GUESS * pixels, trust, sure: false };
  const likely = fits.map((fit, i) => fit / STRICT - (LENSES[i]! - Math.log(USUAL)) ** 2 / (2 * SPREAD ** 2)), most = Math.max(...likely);
  let sum = 0, whole = 0;
  likely.forEach((l, i) => { const share = Math.exp(l - most); sum += share * LENSES[i]!; whole += share; });
  return { focal: Math.exp(sum / whole) * pixels, trust, sure: true };
}

/** How squarely the surfaces face along the room's three axes, 0 to 1. Each axis counts by the root of its size, so thin side walls have a say. */
function squareness(n: Float64Array, rows: readonly (readonly [number, number, number])[]): number {
  const count = [0, 0, 0], close = [0, 0, 0], all = n.length / 3;
  for (let i = 0; i < n.length; i += 3) {
    let axis = 0, most = -1;
    for (let k = 0; k < 3; k++) {
      const facing = Math.abs(n[i]! * rows[k]![0] + n[i + 1]! * rows[k]![1] + n[i + 2]! * rows[k]![2]);
      if (facing > most) [axis, most] = [k, facing];
    }
    const off = (Math.acos(Math.min(1, most)) * 180) / Math.PI;
    count[axis]!++;
    close[axis]! += Math.exp(-((off / SQUARE) ** 2) / 2);
  }
  let sum = 0, weights = 0;
  for (let k = 0; k < 3; k++) {
    const share = count[k]! / all;
    if (share <= SMALLEST) continue;
    sum += (close[k]! / count[k]!) * Math.sqrt(share);
    weights += Math.sqrt(share);
  }
  return sum / weights;
}
