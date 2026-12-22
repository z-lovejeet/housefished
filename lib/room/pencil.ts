import type { Point } from "./types.ts";

/**
 * A loose pencil ring around a spot, as an SVG path. Units are photo pixels. It goes round a little more than once and drifts outwards,
 * the way a hand does. The same spot always gives the same ring.
 */
export function pencilRing(corners: Point[], width: number, height: number): string {
  const xs = corners.map(([x]) => x * width), ys = corners.map(([, y]) => y * height);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2], [rx, ry] = [((x1 - x0) / 2) * 1.28, ((y1 - y0) / 2) * 1.28];
  const points: string[] = [], turns = 1.12, steps = 64;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, angle = -2.3 + t * turns * 2 * Math.PI, drift = 1 + 0.07 * t + 0.012 * Math.sin(angle * 3);
    points.push(`${(cx + Math.cos(angle) * rx * drift).toFixed(1)} ${(cy + Math.sin(angle) * ry * drift).toFixed(1)}`);
  }
  return `M${points.join("L")}`;
}
