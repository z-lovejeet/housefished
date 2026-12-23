import { NO_READING } from "./shell.ts";
import type { RoomView } from "./types.ts";

/** A spot in the photo, as shares of its width and height. */
export interface Spot { x: number; y: number }

export interface Taped {
  metres: number;
  /** An end lies on the rim of something, where near and far meet. Then a small slip changes the answer a lot. */
  onRim: boolean;
}

/** More than this between neighbours and the spot lies on a rim. The same limit as in eval/real_sizes.py. */
const RIM = 1.05;

/** The straight line between two spots in the photo, in metres. Null if one of them is sky. */
export function tape({ depthSize: [w, h], focal }: Pick<RoomView, "depthSize" | "focal">, millimetres: Uint16Array, from: Spot, to: Spot): Taped | null {
  const read = ({ x, y }: Spot) => {
    const column = Math.min(w - 3, Math.max(2, Math.floor(x * w))), row = Math.min(h - 3, Math.max(2, Math.floor(y * h))), around: number[] = [], wider: number[] = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const depth = millimetres[(row + dy) * w + column + dx]!;
      wider.push(depth);
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) around.push(depth);
    }
    const z = around.sort((a, b) => a - b)[4]!;
    return { z: z / 1000, x: ((column + 0.5 - w / 2) / focal) * (z / 1000), y: ((row + 0.5 - h / 2) / focal) * (z / 1000), sky: z === NO_READING, rim: Math.max(...wider) > RIM * Math.min(...wider) };
  };
  const [a, b] = [read(from), read(to)];
  return a.sky || b.sky ? null : { metres: Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), onRim: a.rim || b.rim };
}
