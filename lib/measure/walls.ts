/**
 * Finds the walls in one depth map. The same rules as engine/walls.py, so a photo measured in a visitor's browser is treated exactly like the
 * photos we tested on. tests/web/walls.test.ts compares the two.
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
  /**
   * For drawing only, never for sizes: the same walls, and where a photo doesn't show one clearly enough, the biggest of the outer surfaces on that side.
   * The Python code doesn't draw, so it doesn't have this.
   */
  drawn: Record<"left" | "right" | "ceiling" | "floor" | "far", number | null>;
}

/** For photos that don't show both side walls: the room is at least as wide as the part of the far wall we can see. */
export function widthAtLeast({ left, right, reach }: Walls): number | null {
  return reach && (left ?? Math.max(0, reach[0])) + (right ?? Math.max(0, reach[1]));
}

type Vec = [number, number, number];

const SQUARE_ON = 0.85, CLOSE = 0.03, FEWEST = 0.01, EDGE = 0.04, ON_EDGE = 0.15, BEYOND_EDGE = 0.12, BEYOND = 0.35, TALL = 1.2, SPAN = [0.03, 0.97] as const;
const DOORWAY = 1, BESIDE = 0.3, DOOR = 0.8, LONG = 0.4, BEGINS = 0.05, OTHER_WALL = 0.3, BOTH_SIDES = 3, NICHE = 0.6, OUTER = 0.7;

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a: Vec): Vec => scale(a, 1 / Math.sqrt(dot(a, a)));

/** Surface directions, not yet of length 1, for a lens with a focal length of 1. Another lens only stretches x and y by its focal length. */
export function directions(raw: ArrayLike<number>, w: number, h: number, step: number): Float64Array {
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

export function withLens(base: Float64Array, focal: number): Float64Array {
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
export function downwards(n: Float64Array): Vec {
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

/** Room axes, with walls along x and z. */
export function roomAxes(n: Float64Array, d: Vec): { rows: [Vec, Vec, Vec] } {
  const x = unit([1 - d[0] * d[0], -d[0] * d[1], -d[0] * d[2]]), z = cross(x, d);
  let re = 0, im = 0;
  for (let i = 0; i < n.length; i += 3) {
    const v: Vec = [n[i]!, n[i + 1]!, n[i + 2]!];
    if (Math.abs(dot(v, d)) >= 0.25) continue;
    const s = dot(v, x), c = dot(v, z), m = s * s + c * c, c2 = (c * c - s * s) / m, s2 = (2 * s * c) / m; // twice the angle, then twice again
    re += c2 * c2 - s2 * s2;
    im += 2 * c2 * s2;
  }
  const t = Math.atan2(im, re) / 4, [cos, sin] = [Math.cos(t), Math.sin(t)];
  return { rows: [[cos * x[0] - sin * z[0], cos * x[1] - sin * z[1], cos * x[2] - sin * z[2]], d, [sin * x[0] + cos * z[0], sin * x[1] + cos * z[1], sin * x[2] + cos * z[2]]] };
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
  // Each side is a set of lines that run inwards from its edge of the photo, so all four can be treated alike.
  const sides: Record<"left" | "right" | "ceiling" | "floor", Side> = {
    left: { across: width, lines: height, steps: width, strip: stripX, cell: (line, step) => line * width + step },
    right: { across: width, lines: height, steps: width, strip: stripX, cell: (line, step) => line * width + width - 1 - step },
    ceiling: { across: width, lines: width, steps: height, strip: stripY, cell: (line, step) => step * width + line },
    floor: { across: width, lines: width, steps: height, strip: stripY, cell: (line, step) => (height - 1 - step) * width + line },
  };
  const find = (axis: number, sign: number, side: Side) => outermost(at[axis]!, sign, facing[axis]!, at[2]!, side, axis === 0 ? at[1]! : undefined);
  const wholePhoto: Side = { across: width, lines: height, steps: width, strip: 0, cell: (line, step) => line * width + step };
  const far = find(2, 1, wholePhoto), seen: number[] = [];
  if (far !== null) for (let i = 0; i < size; i++) if (facing[2]![i] && Math.abs(at[2]![i]! - far) < Math.max(0.03, CLOSE * far)) seen.push(at[0]![i]!);
  const left = find(0, -1, sides.left), right = find(0, 1, sides.right), ceiling = find(1, -1, sides.ceiling), floor = find(1, 1, sides.floor), outer = (axis: number, sign: number) => outerSurface(at[axis]!, sign, facing[axis]!);
  return {
    turn: rows.flat() as Turn,
    left, right, ceiling, floor, far,
    drawn: { left: left ?? outer(0, -1), right: right ?? outer(0, 1), ceiling: ceiling ?? outer(1, -1), floor: floor ?? outer(1, 1), far: far ?? outer(2, 1) },
    reach: far === null ? null : [-quantile(seen, 0.01), quantile(seen, 0.99)],
  };
}

/** A set of lines that run inwards from one edge of the photo. `strip` is how many steps count as the edge. 0 for the far wall, which has none. */
interface Side { lines: number; steps: number; strip: number; cell: (line: number, step: number) => number; /** Points in one row of the photo. */ across: number }

/** The biggest flat surface among the outer ones on one side. Not the very last one, because that is often the glass of a window, deep in its niche. */
function outerSurface(along: Float64Array, sign: number, facing: Uint8Array): number | null {
  const end = quantile(Array.from(along, (x) => sign * x), 0.995), outer = Array.from(along, (x) => sign * x).filter((x, i) => facing[i] && x > OUTER * end && x > 0.05);
  if (outer.length < FEWEST * along.length) return null;
  const bins = new Map<number, number>(), bin = (x: number) => Math.round(Math.log(x) / 0.03);
  for (const x of outer) bins.set(bin(x), (bins.get(bin(x)) ?? 0) + 1);
  const around = (k: number) => (bins.get(k - 1) ?? 0) + (bins.get(k) ?? 0) + (bins.get(k + 1) ?? 0), biggest = [...bins.keys()].reduce((x, y) => (around(y) > around(x) ? y : x));
  return quantile(outer.filter((x) => Math.abs(bin(x) - biggest) <= 1), 0.5);
}

/** Windows, doors and niches: places that have the wall on both sides, or above and below. */
function openings(on: Uint8Array, width: number): Uint8Array {
  const found = new Uint8Array(on.length), height = on.length / width;
  for (const [lines, steps, cell] of [[height, width, (line: number, step: number) => line * width + step], [width, height, (line: number, step: number) => step * width + line]] as const) {
    for (let line = 0; line < lines; line++) {
      let all = 0, seen = 0;
      for (let step = 0; step < steps; step++) all += on[cell(line, step)]!;
      for (let step = 0; step < steps; step++) {
        const i = cell(line, step);
        seen += on[i]!;
        if (seen >= BOTH_SIDES && all - seen >= BOTH_SIDES) found[i] = 1;
      }
    }
  }
  return found;
}

const span = (values: number[]) => quantile(values, SPAN[1]) - quantile(values, SPAN[0]);

/**
 * Does the wall run off the photo's edge, with almost nothing beyond it? If not, look again without the doorway you may be standing in, and
 * then without whatever stands in front of the end of the wall.
 */
function reachesEdge(on: Uint8Array, beyond: Uint8Array, out: (i: number) => number, facing: Uint8Array, into: Float64Array, here: number, { lines, steps, strip, cell }: Side): boolean {
  const begins = quantile(Array.from(into).filter((_, i) => on[i]), BEGINS);
  let other = 0;
  for (let line = 0; line < lines; line++) for (let step = 0; step < strip; step++) { const i = cell(line, step); if (facing[i] && !on[i]) other++; }
  for (const [nearer, beside] of [[0, 0], [DOORWAY, BESIDE], [other / (lines * strip) > OTHER_WALL ? 0 : begins, 0]] as const) {
    let wall = 0, more = 0, edge = 0, wallOnEdge = 0, moreOnEdge = 0, moreAtStart = 0;
    const depths: number[] = [];
    for (let line = 0; line < lines; line++) {
      let first = 0;
      while (first < steps && into[cell(line, first)]! < nearer) first++;
      for (let step = 0; step < steps; step++) {
        const i = cell(line, step), skipped = step < first, isWall = on[i] === 1 && !skipped, isMore = beyond[i] === 1 && !(skipped && out(i) < here + beside);
        if (isWall) { wall++; if (here < DOOR) depths.push(into[i]!); }
        if (isMore) { more++; if (step < strip) moreAtStart++; }
        if (!skipped && step < first + strip) { edge++; if (isWall) wallOnEdge++; if (isMore) moreOnEdge++; }
      }
    }
    if (!wall || wallOnEdge / edge < ON_EDGE || more > BEYOND * wall) continue;
    if (Math.max(moreOnEdge / edge, moreAtStart / (lines * strip)) > Math.max(BEYOND_EDGE, wallOnEdge / edge / 5)) continue;
    if (here >= DOOR || span(depths) >= LONG) return true;
  }
  return false;
}

/** The furthest flat surface on one side that passes every test. */
function outermost(along: Float64Array, sign: number, facing: Uint8Array, into: Float64Array, side: Side, down?: Float64Array): number | null {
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
  const surfaces: { here: number; near: number; on: Uint8Array; points: number }[] = [];
  for (let i = count.length - 1; i >= 0; i--) {
    if (count[i]! < few || count[i]! !== Math.max(...count.subarray(Math.max(0, i - 5), i + 6))) continue;
    const here = quantile(flat.filter((x) => Math.abs(x / steps[i]! - 1) < 0.03), 0.5), near = Math.max(0.03, CLOSE * here), on = Uint8Array.from({ length: size }, (_, k) => (facing[k] === 1 && Math.abs(sign * along[k]! - here) < near ? 1 : 0)), points = on.reduce((a, b) => a + b, 0);
    if (points) surfaces.push({ here, near, on, points }); // if not, it fell between two surfaces
  }
  const width = side.across;
  for (const [k, { here, near, on, points }] of surfaces.entries()) {
    // The glass of a window, deep in a side wall, isn't that wall.
    const framed = down && surfaces.slice(k + 1).some((other) => {
      if (other.here <= here - NICHE || other.here >= here - 3 * near || other.points < points / 2) return false;
      const frame = openings(other.on, width);
      return on.reduce((sum, is, i) => sum + (is && frame[i]!), 0) >= points / 2;
    });
    if (framed) continue;
    const gaps = openings(on, width), beyond = Uint8Array.from({ length: size }, (_, i) => (sign * along[i]! > here + 3 * near && !gaps[i] ? 1 : 0));
    if (side.strip ? !reachesEdge(on, beyond, (i) => sign * along[i]!, facing, into, here, side) : beyond.reduce((a, b) => a + b, 0) > BEYOND * points) continue;
    if (down && span(Array.from(down).filter((_, i) => on[i])) < TALL) continue;
    return here;
  }
  return null;
}

/** Same as numpy: in between two values, it takes the matching share of each. */
export function quantile(values: number[], share: number): number {
  const sorted = Float64Array.from(values).sort(), at = (sorted.length - 1) * share, low = Math.floor(at);
  return sorted[low]! + ((sorted[low + 1] ?? sorted[low]!) - sorted[low]!) * (at - low);
}
