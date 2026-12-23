import type { Range } from "./types.ts";

/** Errors in percent, one per room, from photos where the corners gave the lens away and from photos where it had to be guessed. */
export interface PastErrors {
  lensFound: number[];
  lensGuessed: number[];
}

/**
 * Turns one size into a range, from how wrong we were on real rooms: nine times out of ten a new room should fall inside it.
 * The same rule as `honest_range` in engine/rooms.py. It needs at least 9 rooms.
 */
export function honestRange(size: number, errorsPct: number[], cover = 0.9): Range {
  const past = errorsPct.map((e) => Math.abs(Math.log1p(e / 100))).sort((a, b) => a - b), place = Math.ceil((past.length + 1) * cover);
  if (place > past.length) throw new Error("measure more rooms first");
  const reach = Math.exp(past[place - 1]!);
  return { low: size / reach, high: size * reach };
}

interface TestedPhoto { room: string; trusted: boolean }

const middle = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b), half = s.length >> 1;
  return s.length % 2 ? s[half]! : (s[half - 1]! + s[half]!) / 2;
};

/** One error per room: the middle one of its photos. With fewer than 9 rooms of one kind no range can be made, so both kinds are used together. */
export function errorsByRoom<P extends TestedPhoto>(photos: P[], error: (photo: P) => number | null): PastErrors {
  const pick = (kind: (photo: P) => boolean) => {
    const rooms = new Map<string, number[]>();
    for (const p of photos) if (kind(p) && error(p) !== null) rooms.set(p.room, [...(rooms.get(p.room) ?? []), error(p)!]);
    return [...rooms.values()].map(middle);
  };
  const all = pick(() => true), some = (trusted: boolean) => { const errors = pick((p) => p.trusted === trusted); return errors.length < 9 ? all : errors; };
  return { lensFound: some(true), lensGuessed: some(false) };
}
