/**
 * Looks for the four-point star that Google's Gemini app puts in the bottom right corner of pictures its AI made or changed. The same as
 * engine/star.py, which explains how and why. The star can be switched off, cropped or painted over, so finding none proves nothing.
 */
export interface Star {
  /** Its middle, as shares of the photo's width and height. */
  x: number;
  y: number;
  /** From tip to tip, as a share of the photo's shorter side. */
  size: number;
}

/** Photos are shrunk to this many pixels first. */
export const STAR_SIDE = 1200;
const SMALLEST = 0.02, LARGEST = 0.11, SIZES = 90, FROM_EDGE = 7 / 6, CURVE = 0.68, WHITE = 0.55, INSIDE = 0.78, OUTSIDE = 1.28, STEP = 0.4, LEAST = 3, ALL_ROUND = 0.9, DEEP = 0.4, WIDE = 1.65, EVEN = 0.35;

/** Points on the outline, 13 on each of its four curves, without the thin tips. */
const OUTLINE = [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sy]) => Array.from({ length: 13 }, (_, i) => {
  const angle = ((12 + i * 5.5) * Math.PI) / 180;
  return [sx! * Math.cos(angle) ** (2 / CURVE), sy! * Math.sin(angle) ** (2 / CURVE)] as const;
}));

export function findStar(grey: ArrayLike<number>, w: number, h: number): Star | null {
  /** Brightness between pixels, a mix of the four around each point. */
  const read = (x: number, y: number) => {
    const px = Math.min(Math.max(x - 0.5, 0), w - 1.001), py = Math.min(Math.max(y - 0.5, 0), h - 1.001), c = Math.floor(px), r = Math.floor(py), u = px - c, v = py - r, i = r * w + c;
    return (grey[i]! * (1 - u) + grey[i + 1]! * u) * (1 - v) + (grey[i + w]! * (1 - u) + grey[i + w + 1]! * u) * v;
  };
  let best: Star | null = null, most = 0;
  for (let k = 0; k < SIZES; k++) {
    const share = SMALLEST * (LARGEST / SMALLEST) ** (k / (SIZES - 1)), size = share * Math.min(w, h);
    for (const dx of [-0.05, 0, 0.05]) for (const dy of [-0.05, 0, 0.05]) {
      const x = w - size * (FROM_EDGE + dx), y = h - size * (FROM_EDGE + dy);
      let fits = 0, step = 0, further = 0, beyond = 0;
      for (const [ox, oy] of OUTLINE) {
        const at = (reach: number) => read(x + (ox * size * reach) / 2, y + (oy * size * reach) / 2), inside = at(INSIDE), outside = at(OUTSIDE);
        if (inside - outside >= Math.max(LEAST, STEP * WHITE * (255 - outside))) fits++;
        step += inside - outside;
        further += at(DEEP) - inside;
        beyond += outside - at(WIDE);
      }
      // A shiny thing keeps getting brighter towards its middle. The star is even on both sides of its outline.
      if (Math.max(Math.abs(further), Math.abs(beyond)) > EVEN * step) continue;
      if (fits > most) [best, most] = [{ x: x / w, y: y / h, size: share }, fits];
    }
  }
  return most >= ALL_ROUND * OUTLINE.length ? best : null;
}
