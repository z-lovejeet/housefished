import type { LensFrom } from "../measure/messages.ts";
import type { Range } from "./types.ts";

/** Errors in percent, one per room, from real rooms. Kept apart by how we knew the photo's lens. `length`: somebody told us one true length. */
export type PastErrors = Record<LensFrom | "length", number[]>;

/**
 * Turns one size into a range, from how wrong we were on real rooms: nine times out of ten a new room should fall inside it.
 * The same rule as `honest_range` in engine/rooms.py. It needs at least 9 rooms.
 */
export function honestRange(size: number, errorsPct: number[], cover = 0.9): Range {
  const past = errorsPct.map((e) => Math.abs(Math.log1p(e / 100))).sort((a, b) => a - b), place = Math.ceil((past.length + 1) * cover);
  if (place > past.length) throw new Error("measure more rooms first");
  return within(size, past[place - 1]!);
}

/** `reach` is a logarithm: the range runs from size / e^reach to size * e^reach. */
export const within = (size: number, reach: number): Range => ({ low: size / Math.exp(reach), high: size * Math.exp(reach) });

interface TestedPhoto { room: string; trusted: boolean; error_pct: number | null; error_with_true_lens_pct: number | null; error_with_known_length_pct: number | null }

const middle = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b), half = s.length >> 1;
  return s.length % 2 ? s[half]! : (s[half - 1]! + s[half]!) / 2;
};

/** One error per room: the middle one of its photos. With fewer than 9 rooms of one kind no range can be made, so then all rooms are used. */
export function errorsByRoom(photos: TestedPhoto[]): PastErrors {
  const pick = (error: (photo: TestedPhoto) => number | null) => {
    const rooms = new Map<string, number[]>();
    for (const p of photos) { const e = error(p); if (e !== null) rooms.set(p.room, [...(rooms.get(p.room) ?? []), e]); }
    return [...rooms.values()].map(middle);
  };
  const all = pick((p) => p.error_pct), some = (sure: boolean) => { const errors = pick((p) => (p.trusted === sure ? p.error_pct : null)); return errors.length < 9 ? all : errors; };
  return { file: pick((p) => p.error_with_true_lens_pct), corners: some(true), guess: some(false), length: pick((p) => p.error_with_known_length_pct) };
}
