import type { RoomView } from "./types.ts";

/**
 * Turns a photo and its depth map into a 3D surface. Output axes are three.js style, in metres:
 * x right, y up with the floor at 0, z towards the viewer, and the camera at (0, eyeHeight, 0).
 */
export interface Shell {
  positions: Float32Array;
  uvs: Float32Array;
  /** Triangles of the room itself first. From `looseFrom` on, what can be taken out: low furniture, and things that hang from the ceiling. */
  indices: Uint32Array;
  looseFrom: number;
  eyeHeight: number;
}

/** Used only when the photo doesn't show the floor. */
const USUAL_EYE_HEIGHT = 1.4;
/** Two neighbours this different in distance are different things, not one surface. */
const JUMP = 1.08;
/**
 * Points this close to a wall belong to it: within 10 cm, or within 10% of the distance to it. The depth map ripples by a few
 * centimetres and rounds off corners. From there to twice as far, the pull fades out, so nothing tears.
 */
const NEAR_METRES = 0.1, NEAR_SHARE = 0.1;
/** Only what faces the way a wall does can belong to it (cosine). Otherwise the foot of one wall would be smeared over the floor. */
const FACES = 0.5;
/**
 * The surface falls apart where near things stand in front of far ones. Scraps smaller than this share of the photo are left out, and so are
 * pieces less than a metre ahead: that is the frame of the door you are looking through, not a part of the room.
 */
const SCRAP = 0.005, DOORWAY = 1;
/**
 * A point stands free if it's further than this from every wall, the floor and the ceiling: in metres, or as a share of the distance to the wall.
 * What doesn't even face the same way, like the side of a beam that runs into the wall, must be closer to belong to it.
 */
const FREE_METRES = 0.12, FREE_SHARE = 0.04, TIGHT_METRES = 0.03, TIGHT_SHARE = 0.01;
/**
 * Free things that end below this height are furniture, and those that start above the other one hang from the ceiling, like beams and lamps.
 * Everything taller stays, because it could be a wall that we didn't recognise. In metres above the floor.
 */
const LOW = 1.5, HANGING = 1.7;
/** Along the rim of a thing its colours and distances mix with the wall behind it. So this many points around it go with it, counted for a photo 500 points wide. */
const RIM = 3;
/** Once those things are gone, islands smaller than this share of the photo are what's left of them, so they go too. */
const ISLAND = 0.015;
/** Marks sky, or anything too far to read. */
export const NO_READING = 65535;

export function buildShell(view: RoomView, millimetres: Uint16Array): Shell {
  const [w, h] = view.depthSize, { focal, rotation: r, scale: corrected = 1 } = view, size = w * h;
  if (millimetres.length !== size) throw new Error("depth map has the wrong size");
  const eyeHeight = view.walls.floor ?? USUAL_EYE_HEIGHT, { left, right, ceiling, floor, far } = view.walls;
  const walls = ([[0, left], [0, right], [1, ceiling], [1, floor], [2, far]] as const).filter((wall): wall is readonly [0 | 1 | 2, number] => wall[1] !== null);

  // Where every point is in the room, seen from the camera: across, down, into.
  const room = new Float32Array(size * 3);
  for (let i = 0; i < size; i++) {
    const z = (millimetres[i]! / 1000) * corrected, x = (((i % w) + 0.5 - w / 2) / focal) * z, y = ((Math.floor(i / w) + 0.5 - h / 2) / focal) * z;
    for (let axis = 0; axis < 3; axis++) room[i * 3 + axis] = r[axis * 3]! * x + r[axis * 3 + 1]! * y + r[axis * 3 + 2]! * z;
  }
  const facing = directions(room, w, h);

  const positions = new Float32Array(size * 3), uvs = new Float32Array(size * 2), distance = new Float32Array(size), free = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    /**
     * How far along its line of sight a point should move: 1 is nowhere. Points on a wall go onto it, and points beyond it, such as
     * the view through a window, are pulled back to it. Moving along the line of sight keeps the photo looking exactly like the photo.
     */
    let scale = 1, reach = 0, furthest = 0; // the point's distance as a share of the distance to a wall: to the one it belongs to, and to the first one behind it
    free[i] = 1;
    for (const [axis, at] of walls) {
      const share = room[i * 3 + axis]! / at, gap = Math.max(0, 1 - share), metres = gap * Math.abs(at);
      furthest = Math.max(furthest, share);
      if (share > 0 && (metres <= TIGHT_METRES || gap <= TIGHT_SHARE)) free[i] = 0;
      if (share <= 0 || (share < 1 && facing[i * 3 + axis]! < FACES)) continue;
      if (metres <= FREE_METRES || gap <= FREE_SHARE) free[i] = 0;
      if (share <= reach) continue;
      const pull = Math.min(1, Math.max(0, 2 - Math.min(metres / NEAR_METRES, gap / NEAR_SHARE)));
      [reach, scale] = [share, 1 + pull * (1 / share - 1)];
    }
    if (furthest > 0) scale = Math.min(scale, 1 / furthest); // never through another wall
    distance[i] = millimetres[i] === NO_READING && scale === 1 ? 0 : (millimetres[i]! / 1000) * corrected * scale;
    positions[i * 3] = room[i * 3]! * scale;
    positions[i * 3 + 1] = eyeHeight - room[i * 3 + 1]! * scale;
    positions[i * 3 + 2] = -room[i * 3 + 2]! * scale;
    uvs[i * 2] = ((i % w) + 0.5) / w;
    uvs[i * 2 + 1] = 1 - (Math.floor(i / w) + 0.5) / h;
  }

  const joined = (...points: number[]) => {
    const all = points.map((i) => distance[i]!), least = Math.min(...all);
    return least > 0 && Math.max(...all) < JUMP * least;
  };
  const triangles: number[] = [], pieces = new Pieces(size), things = new Pieces(size);
  for (let v = 0; v < h - 1; v++) for (let u = 0; u < w - 1; u++) {
    const a = v * w + u, b = a + 1, c = a + w, d = c + 1;
    for (const [p, q, s] of [[a, c, b], [b, c, d]] as const) {
      if (!joined(p, q, s)) continue;
      triangles.push(p, q, s);
      for (const [one, other] of [[p, q], [p, s]] as const) {
        pieces.join(one, other);
        if (free[one] && free[other]) things.join(one, other);
      }
    }
  }
  const stays = pieces.measure((i) => -positions[i * 3 + 2]!), loose = things.measure((i) => positions[i * 3 + 1]!), biggest = [...stays.values()].reduce((a, b) => (b.count > a.count ? b : a));
  const movable = spread(Uint8Array.from({ length: size }, (_, i) => {
    if (!free[i]) return 0;
    const thing = loose.get(things.top(i))!;
    return thing.most < LOW || thing.least > HANGING ? 1 : 0;
  }), w, h, Math.round((RIM * Math.max(w, h)) / 500));
  const solid: number[] = [], removable: number[] = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = triangles.slice(t, t + 3), piece = stays.get(pieces.top(corners[0]!))!;
    if (piece !== biggest && (piece.count < SCRAP * size || piece.sum / piece.count < DOORWAY)) continue;
    (corners.some((i) => movable[i]) ? removable : solid).push(...corners);
  }
  const islands = new Pieces(size), rest: number[] = [];
  for (let t = 0; t < solid.length; t += 3) { islands.join(solid[t]!, solid[t + 1]!); islands.join(solid[t]!, solid[t + 2]!); }
  const lands = islands.measure(() => 1);
  for (let t = 0; t < solid.length; t += 3) (lands.get(islands.top(solid[t]!))!.count < ISLAND * size ? removable : rest).push(solid[t]!, solid[t + 1]!, solid[t + 2]!);
  return { positions, uvs, indices: Uint32Array.from([...rest, ...removable]), looseFrom: rest.length, eyeHeight };
}

/** Marks everything within `reach` points of a marked one, first along the rows and then along the columns. */
function spread(marks: Uint8Array, w: number, h: number, reach: number): Uint8Array {
  let from = marks;
  for (const [step, length, lines, next] of [[1, w, h, w], [w, h, w, 1]] as const) {
    const to = new Uint8Array(marks.length);
    for (let line = 0; line < lines; line++) for (let k = 0; k < length; k++) if (from[line * next + k * step]) for (let j = Math.max(0, k - reach); j <= Math.min(length - 1, k + reach); j++) to[line * next + j * step] = 1;
    from = to;
  }
  return from;
}

/** Which way the surface faces at every point: how directly along each of the room's axes, 0 to 1. Read over a few pixels, because depth maps are noisy. */
function directions(room: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(room.length), reach = Math.max(1, Math.round(Math.max(w, h) / 200));
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
    const l = (v * w + Math.max(0, u - reach)) * 3, r = (v * w + Math.min(w - 1, u + reach)) * 3, t = (Math.max(0, v - reach) * w + u) * 3, b = (Math.min(h - 1, v + reach) * w + u) * 3;
    const [ax, ay, az] = [room[r]! - room[l]!, room[r + 1]! - room[l + 1]!, room[r + 2]! - room[l + 2]!], [bx, by, bz] = [room[b]! - room[t]!, room[b + 1]! - room[t + 1]!, room[b + 2]! - room[t + 2]!];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, length = Math.hypot(x, y, z) || 1;
    out.set([Math.abs(x) / length, Math.abs(y) / length, Math.abs(z) / length], (v * w + u) * 3);
  }
  return out;
}

interface Piece { count: number; sum: number; least: number; most: number }

/** Points that hang together. */
class Pieces {
  private readonly parent: Int32Array;

  constructor(size: number) {
    this.parent = Int32Array.from({ length: size }, (_, i) => i);
  }

  top(i: number): number {
    while (this.parent[i] !== i) i = this.parent[i] = this.parent[this.parent[i]!]!;
    return i;
  }

  join(a: number, b: number): void {
    this.parent[this.top(b)] = this.top(a);
  }

  /** For every piece: how many points it has, and what `value` adds up to and lies between. */
  measure(value: (i: number) => number): Map<number, Piece> {
    const pieces = new Map<number, Piece>();
    for (let i = 0; i < this.parent.length; i++) {
      const top = this.top(i), v = value(i), piece = pieces.get(top);
      if (!piece) pieces.set(top, { count: 1, sum: v, least: v, most: v });
      else { piece.count++; piece.sum += v; piece.least = Math.min(piece.least, v); piece.most = Math.max(piece.most, v); }
    }
    return pieces;
  }
}
