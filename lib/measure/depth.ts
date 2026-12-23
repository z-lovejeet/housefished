/** Everything around the depth model that runs in the browser: the size it wants the photo in, its position tables, and the scale of its answer. */
import scale from "../../engine/small_scale.json" with { type: "json" };

/** The model works in squares of 14 x 14 pixels. */
export const PATCH = 14;
/** It learned where things are on a grid of 37 x 37 places. */
const GRID = 37;

/** The size to shrink a photo to: the longest side becomes `longSide`, and both sides a multiple of 14. The same as engine/depth.py. */
export function modelSize(width: number, height: number, longSide = 504): [number, number] {
  const longest = Math.max(width, height), fit = (n: number) => Math.max(PATCH, Math.floor(Math.round((n * longSide) / longest) / PATCH + 0.5) * PATCH);
  return [fit(width), fit(height)];
}

/** For another number of places, each one is a mix of its four nearest on the grid. Same table as `mix` in tools/export_small.py. */
export function mix(places: number): Float32Array {
  const table = new Float32Array(places * GRID), a = -0.75;
  for (let i = 0; i < places; i++) {
    const at = ((i + 0.5) * GRID) / places - 0.5, first = Math.floor(at) - 1;
    for (let k = first; k < first + 4; k++) {
      const d = Math.abs(at - k), share = d <= 1 ? ((a + 2) * d - (a + 3)) * d * d + 1 : d < 2 ? ((d - 5) * d + 8) * d * a - 4 * a : 0;
      table[i * GRID + Math.min(Math.max(k, 0), GRID - 1)]! += share;
    }
  }
  return table;
}

/** Red, green and blue from 0 to 1, one colour after the other, as the model reads them. Input is what a canvas gives: red, green, blue, alpha. */
export function colours(pixels: Uint8ClampedArray, width: number, height: number): Float32Array {
  const size = width * height, out = new Float32Array(size * 3);
  for (let i = 0; i < size; i++) for (let c = 0; c < 3; c++) out[c * size + i] = pixels[i * 4 + c]! / 255;
  return out;
}

/**
 * From the model's metres, which are only right for the lens it has in mind, to the rule the rest of the code uses:
 * metres = focal length in pixels * raw / 300. See engine/small_depth.py.
 */
export function toRaw(metres: Float32Array, width: number, height: number): Float32Array {
  const inMind = (height > width ? scale.upright : scale.wide) * Math.max(width, height);
  return metres.map((m) => (m * 300) / inMind);
}
