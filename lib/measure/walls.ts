/**
 * Finds the lens and the walls in one depth map. The same rules as engine/rooms.py and engine/walls.py, so a photo measured in a visitor's
 * browser is treated exactly like the photos we tested on. tests/web/walls.test.ts compares the two.
 * Camera axes: x right, y down, z forward. `raw` follows the rule: metres = focal length in pixels * raw / 300.
 */
export type Turn = [number, number, number, number, number, number, number, number, number];

export interface Walls {
  /** Camera axes to room axes, row by row: across, down, into the room. */
  turn: Turn;
  /** Metres from the camera outwards. Null where the photo doesn't show that wall. */
  left: number | null;
  right: number | null;
  ceiling: number | null;
  floor: number | null;
  far: number | null;
  /** How far left and right the far wall can be seen. */
  reach: [number, number] | null;
}

/** For photos that don't show both side walls: the room is at least as wide as the part of the far wall we can see. */
export function widthAtLeast({ left, right, reach }: Walls): number | null {
  return reach && (left ?? Math.max(0, reach[0])) + (right ?? Math.max(0, reach[1]));
}

type Vec = [number, number, number];

/** Below this trust the lens from the corners isn't used, and we take this many degrees instead. */
export const LENS_TRUST = 0.05, FIXED_LENS = 75;

const SQUARE_ON = 0.85, CLOSE = 0.03, FEWEST = 0.01, EDGE = 0.04, ON_EDGE = 0.15, BEYOND_EDGE = 0.12, BEYOND = 0.35, TALL = 1.2;

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a: Vec): Vec => scale(a, 1 / Math.sqrt(dot(a, a)));

/** Surface directions, not yet of length 1, for a lens with a focal length of 1. Another lens only stretches x and y by its focal length. */
function directions(raw: ArrayLike<number>, w: number, h: number, step: number): Float64Array {
  const rows = Math.ceil((h - 2) / step), columns = Math.ceil((w - 2) / step), out = new Float64Array(rows * columns * 3);
  const cx = w / 2, cy = h / 2;
  let k = 0;
  for (let v = 1; v < h - 1; v += step) for (let u = 1; u < w - 1; u += step) {
    const r = raw[v * w + u + 1]! / 300, l = raw[v * w + u - 1]! / 300, d = raw[(v + 1) * w + u]! / 300, t = raw[(v - 1) * w + u]! / 300;
    const ax = (u + 1 - cx) * r - (u - 1 - cx) * l, ay = (v - cy) * (r - l), az = r - l;
    const bx = (u - cx) * (d - t), by = (v + 1 - cy) * d - (v - 1 - cy) * t, bz = d - t;
    out[k++] = ay * bz - az * by;
    out[k++] = az * bx - ax * bz;
    out[k++] = ax * by - ay * bx;
  }
  return out;
}

function withLens(base: Float64Array, focal: number): Float64Array {
  const n = new Float64Array(base.length);
  for (let i = 0; i < n.length; i += 3) {
    const x = base[i]! * focal, y = base[i + 1]! * focal, z = base[i + 2]!, length = Math.sqrt(x * x + y * y + z * z) + 1e-300;
    n[i] = x / length;
    n[i + 1] = y / length;
    n[i + 2] = z / length;
  }
  return n;
}

/** Which way is down, from floor and ceiling. Assumes the camera is held within about 30 degrees of level. */
function downwards(n: Float64Array): Vec {
  let d: Vec = [0, 1, 0];
  for (const limit of [0.85, 0.93, 0.97]) {
    let count = 0;
    const sum: Vec = [0, 0, 0];
    for (let i = 0; i < n.length; i += 3) {
      const c = n[i]! * d[0] + n[i + 1]! * d[1] + n[i + 2]! * d[2];
      if (Math.abs(c) <= limit) continue;
      const sign = Math.sign(c);
      count++;
      sum[0] += n[i]! * sign;
      sum[1] += n[i + 1]! * sign;
      sum[2] += n[i + 2]! * sign;
    }
    if (count < 50) return d;
    d = unit(sum);
  }
  return d;
}

/** Room axes with walls along x and z, and how square the walls look, 0 to 1. */
function roomAxes(n: Float64Array, d: Vec): { rows: [Vec, Vec, Vec]; square: number } {
  const x = unit([1 - d[0] * d[0], -d[0] * d[1], -d[0] * d[2]]), z = cross(x, d);
  let re = 0, im = 0, count = 0;
  for (let i = 0; i < n.length; i += 3) {
    const v: Vec = [n[i]!, n[i + 1]!, n[i + 2]!];
    if (Math.abs(dot(v, d)) >= 0.25) continue;
    const s = dot(v, x), c = dot(v, z), m = s * s + c * c, c2 = (c * c - s * s) / m, s2 = (2 * s * c) / m; // twice the angle, then twice again
    re += c2 * c2 - s2 * s2;
    im += 2 * c2 * s2;
    count++;
  }
  if (count) [re, im] = [re / count, im / count];
  const t = Math.atan2(im, re) / 4, [cos, sin] = [Math.cos(t), Math.sin(t)];
  return { rows: [[cos * x[0] - sin * z[0], cos * x[1] - sin * z[1], cos * x[2] - sin * z[2]], d, [sin * x[0] + cos * z[0], sin * x[1] + cos * z[1], sin * x[2] + cos * z[2]]], square: Math.hypot(re, im) };
}

/** The right lens is the one that makes the room's corners square. Low trust means the photo looks straight at a wall, so its corners say little. */
export function findLens(raw: ArrayLike<number>, w: number, h: number): { focal: number; trust: number } {
  const base = directions(raw, w, h, 2), tried: { focal: number; square: number }[] = [];
  for (let degrees = 50; degrees < 111; degrees += 2.5) {
    const focal = w / 2 / Math.tan((degrees * Math.PI) / 360), n = withLens(base, focal);
    tried.push({ focal, square: roomAxes(n, downwards(n)).square });
  }
  const best = tried.reduce((a, b) => (b.square > a.square ? b : a));
  return { focal: best.focal, trust: best.square - quantile(tried.map((t) => t.square), 0.5) };
}

/** Which walls does the photo really show? See engine/walls.py for the reasons behind each test. */
export function seenWalls(raw: ArrayLike<number>, focal: number, w: number, h: number): Walls {
  const n = withLens(directions(raw, w, h, 1), focal);
  let { rows } = roomAxes(n, downwards(n));
  if (Math.abs(rows[0][0]) < Math.abs(rows[2][0])) {
    const x = scale(rows[2], Math.sign(rows[2][0]));
    rows = [x, rows[1], cross(x, rows[1])];
  }
  const width = w - 2, height = h - 2, size = width * height;
  const at = rows.map(() => new Float64Array(size)), facing = rows.map(() => new Uint8Array(size));
  for (let i = 0; i < size; i++) {
    const u = (i % width) + 1, v = Math.floor(i / width) + 1, r = raw[v * w + u]! / 300;
    const p: Vec = [(u - w / 2) * r, (v - h / 2) * r, focal * r], q: Vec = [n[i * 3]!, n[i * 3 + 1]!, n[i * 3 + 2]!];
    rows.forEach((axis, k) => {
      at[k]![i] = dot(p, axis);
      facing[k]![i] = Math.abs(dot(q, axis)) > SQUARE_ON ? 1 : 0;
    });
  }
  const stripX = Math.max(2, Math.round(EDGE * width)), stripY = Math.max(2, Math.round(EDGE * height));
  const find = (axis: number, sign: number, edge?: (column: number, row: number) => boolean) => outermost(at[axis]!, sign, facing[axis]!, width, edge, axis === 0 ? at[1]! : undefined);
  const far = find(2, 1), seen: number[] = [];
  if (far !== null) for (let i = 0; i < size; i++) if (facing[2]![i] && Math.abs(at[2]![i]! - far) < Math.max(0.03, CLOSE * far)) seen.push(at[0]![i]!);
  return {
    turn: rows.flat() as Turn,
    left: find(0, -1, (column) => column < stripX),
    right: find(0, 1, (column) => column >= width - stripX),
    ceiling: find(1, -1, (_, row) => row < stripY),
    floor: find(1, 1, (_, row) => row >= height - stripY),
    far,
    reach: far === null ? null : [-quantile(seen, 0.01), quantile(seen, 0.99)],
  };
}

/** The furthest flat surface on one side that passes every test. */
function outermost(along: Float64Array, sign: number, facing: Uint8Array, width: number, edge?: (column: number, row: number) => boolean, down?: Float64Array): number | null {
  const size = along.length, few = FEWEST * size, flat: number[] = [];
  for (let i = 0; i < size; i++) if (facing[i] && sign * along[i]! > 0.05) flat.push(sign * along[i]!);
  if (flat.length < few) return null;
  // Look for surfaces from the outside in. Steps grow with distance, because far points are less exact.
  const [least, most] = flat.reduce(([a, b], x) => [Math.min(a, x), Math.max(b, x)], [Infinity, 0]);
  const start = Math.log(least) - 0.05, steps = Array.from({ length: Math.ceil((Math.log(most) + 0.05 - start) / 0.01) }, (_, i) => Math.exp(start + i * 0.01));
  const single = new Float64Array(steps.length - 1);
  for (const x of flat) {
    let bin = Math.min(steps.length - 1, Math.max(0, Math.floor((Math.log(x) - start) / 0.01)));
    while (bin > 0 && x < steps[bin]!) bin--;
    while (bin < steps.length - 1 && x >= steps[bin + 1]!) bin++;
    if (bin < single.length) single[bin]!++;
  }
  const count = single.map((_, i) => single[i - 2]! || 0).map((v, i) => v + (single[i - 1] ?? 0) + single[i]! + (single[i + 1] ?? 0) + (single[i + 2] ?? 0));
  for (let i = count.length - 1; i >= 0; i--) {
    if (count[i]! < few || count[i]! !== Math.max(...count.subarray(Math.max(0, i - 5), i + 6))) continue;
    const here = quantile(flat.filter((x) => Math.abs(x / steps[i]! - 1) < 0.03), 0.5), near = Math.max(0.03, CLOSE * here);
    let on = 0, beyond = 0, strip = 0, onStrip = 0, beyondStrip = 0;
    const heights: number[] = [];
    for (let k = 0; k < size; k++) {
      const x = sign * along[k]!, isOn = facing[k] === 1 && Math.abs(x - here) < near, isBeyond = x > here + 3 * near;
      if (isOn) { on++; if (down) heights.push(down[k]!); }
      if (isBeyond) beyond++;
      if (edge?.(k % width, Math.floor(k / width))) { strip++; if (isOn) onStrip++; if (isBeyond) beyondStrip++; }
    }
    if (beyond > BEYOND * on) continue;
    if (edge && (onStrip / strip < ON_EDGE || beyondStrip / strip > BEYOND_EDGE)) continue;
    if (down && quantile(heights, 0.97) - quantile(heights, 0.03) < TALL) continue;
    return here;
  }
  return null;
}

/** Same as numpy: in between two values, it takes the matching share of each. */
export function quantile(values: number[], share: number): number {
  const sorted = Float64Array.from(values).sort(), at = (sorted.length - 1) * share, low = Math.floor(at);
  return sorted[low]! + ((sorted[low + 1] ?? sorted[low]!) - sorted[low]!) * (at - low);
}
