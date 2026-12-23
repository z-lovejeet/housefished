import type { RoomView } from "./types.ts";

/**
 * Turns a photo and its depth map into a 3D surface. Output axes are three.js style, in metres:
 * x right, y up with the floor at 0, z towards the viewer, and the camera at (0, eyeHeight, 0).
 */
export interface Shell {
  positions: Float32Array;
  uvs: Float32Array;
  /** Triangles of the room itself first: walls, floor and ceiling. From `furnitureFrom` on, everything that stands in it. */
  indices: Uint32Array;
  furnitureFrom: number;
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
/**
 * The surface falls apart where near things stand in front of far ones. Scraps smaller than this share of the photo are left out, and so are
 * pieces less than a metre ahead: that is the frame of the door you are looking through, not a part of the room.
 */
const SCRAP = 0.005, DOORWAY = 1;
/** Further than this from every wall, the floor and the ceiling, a thing is furniture: in metres, or as a share of the distance to the wall. */
const FURNITURE_METRES = 0.12, FURNITURE_SHARE = 0.04;
/** Marks sky, or anything too far to read. */
export const NO_READING = 65535;

export function buildShell(view: RoomView, millimetres: Uint16Array): Shell {
  const [w, h] = view.depthSize, { focal, rotation: r, walls, scale: corrected = 1 } = view;
  if (millimetres.length !== w * h) throw new Error("depth map has the wrong size");
  const eyeHeight = walls.floor ?? USUAL_EYE_HEIGHT;
  const positions = new Float32Array(w * h * 3), uvs = new Float32Array(w * h * 2), distance = new Float32Array(w * h), standsFree = new Uint8Array(w * h), indices: number[] = [];

  /**
   * How far along its line of sight a point should move: 1 is nowhere. Points near a wall go onto it, and points beyond it, such
   * as the view through a window, are pulled back to it. Moving along the line of sight keeps the photo looking exactly like the photo.
   */
  const onto = (across: number, down: number, into: number): { scale: number; free: boolean } => {
    let reach = 0, wall = 0; // reach: the point's distance as a share of the distance to the first wall behind it
    for (const [value, at] of [[across, walls.left], [across, walls.right], [down, walls.ceiling], [down, walls.floor], [into, walls.far]] as const) {
      if (at !== null && value * at > 0 && value / at > reach) [reach, wall] = [value / at, Math.abs(at)];
    }
    if (!reach) return { scale: 1, free: true };
    const gap = Math.max(0, 1 - reach), free = gap * wall > FURNITURE_METRES && gap > FURNITURE_SHARE, pull = Math.min(1, Math.max(0, 2 - Math.min((gap * wall) / NEAR_METRES, gap / NEAR_SHARE)));
    return { scale: 1 + pull * (1 / reach - 1), free };
  };

  for (let i = 0; i < w * h; i++) {
    const u = i % w, v = Math.floor(i / w), z = (millimetres[i]! / 1000) * corrected;
    const x = ((u + 0.5 - w / 2) / focal) * z, y = ((v + 0.5 - h / 2) / focal) * z;
    const across = r[0] * x + r[1] * y + r[2] * z, down = r[3] * x + r[4] * y + r[5] * z, into = r[6] * x + r[7] * y + r[8] * z;
    const { scale, free } = onto(across, down, into);
    standsFree[i] = free ? 1 : 0;
    distance[i] = millimetres[i] === NO_READING && scale === 1 ? 0 : z * scale;
    positions[i * 3] = across * scale;
    positions[i * 3 + 1] = eyeHeight - down * scale;
    positions[i * 3 + 2] = -into * scale;
    uvs[i * 2] = (u + 0.5) / w;
    uvs[i * 2 + 1] = 1 - (v + 0.5) / h;
  }
  const joined = (a: number, b: number, c: number) => {
    const p = distance[a]!, q = distance[b]!, s = distance[c]!;
    return Math.min(p, q, s) > 0 && Math.max(p, q, s) < JUMP * Math.min(p, q, s);
  };
  for (let v = 0; v < h - 1; v++) for (let u = 0; u < w - 1; u++) {
    const a = v * w + u, b = a + 1, c = a + w, d = c + 1;
    if (joined(a, c, b)) indices.push(a, c, b);
    if (joined(b, c, d)) indices.push(b, c, d);
  }
  const room: number[] = [], furniture: number[] = [], kept = withoutScraps(indices, positions, w * h);
  for (let t = 0; t < kept.length; t += 3) (standsFree[kept[t]!] || standsFree[kept[t + 1]!] || standsFree[kept[t + 2]!] ? furniture : room).push(kept[t]!, kept[t + 1]!, kept[t + 2]!);
  return { positions, uvs, indices: Uint32Array.from([...room, ...furniture]), furnitureFrom: room.length, eyeHeight };
}

function withoutScraps(indices: number[], positions: Float32Array, points: number): number[] {
  const parent = Int32Array.from({ length: points }, (_, i) => i);
  const top = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!; return i; };
  for (let t = 0; t < indices.length; t += 3) {
    const a = top(indices[t]!);
    parent[top(indices[t + 1]!)] = a;
    parent[top(indices[t + 2]!)] = a;
  }
  const size = new Uint32Array(points), ahead = new Float64Array(points);
  for (let i = 0; i < points; i++) { const piece = top(i); size[piece]!++; ahead[piece]! -= positions[i * 3 + 2]!; }
  const biggest = size.reduce((best, n, i) => (n > size[best]! ? i : best), 0);
  const stays = (piece: number) => piece === biggest || (size[piece]! >= SCRAP * points && ahead[piece]! / size[piece]! >= DOORWAY);
  return indices.filter((_, k) => stays(top(indices[k - (k % 3)]!)));
}
