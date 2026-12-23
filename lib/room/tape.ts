import { NO_READING } from "./shell.ts";
import type { RoomView } from "./types.ts";

/** A spot in the photo, as shares of its width and height. */
export interface Spot { x: number; y: number }

export interface Taped {
  metres: number;
  /** From one end to the other, in camera axes. */
  line: [number, number, number];
  /** An end lies on the rim of something, where near and far meet. Then a small slip changes the answer a lot. */
  onRim: boolean;
}

/** More than this between neighbours and the spot lies on a rim. A floor that runs away from you stays below it. */
const RIM = 1.15;

/** The straight line between two spots in the photo, in metres. Null if one of them is sky. */
export function tape({ depthSize: [w, h], focal, scale = 1 }: Pick<RoomView, "depthSize" | "focal" | "scale">, millimetres: Uint16Array, from: Spot, to: Spot): Taped | null {
  const read = ({ x, y }: Spot) => {
    const column = Math.min(w - 3, Math.max(2, Math.floor(x * w))), row = Math.min(h - 3, Math.max(2, Math.floor(y * h))), around: number[] = [], wider: number[] = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const depth = millimetres[(row + dy) * w + column + dx]!;
      wider.push(depth);
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) around.push(depth);
    }
    const middle = around.sort((a, b) => a - b)[4]!, z = (middle / 1000) * scale;
    return { x: ((column + 0.5 - w / 2) / focal) * z, y: ((row + 0.5 - h / 2) / focal) * z, z, sky: middle === NO_READING, rim: Math.max(...wider) > RIM * Math.min(...wider) };
  };
  const [a, b] = [read(from), read(to)], line: Taped["line"] = [b.x - a.x, b.y - a.y, b.z - a.z];
  return a.sky || b.sky ? null : { metres: Math.hypot(...line), line, onRim: a.rim || b.rim };
}
