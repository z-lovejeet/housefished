/** What a lens does to a room. Lenses are given in millimetres on 35 mm film, the way phones print them. */
const FILM_DIAGONAL = 43.27;
/** The main camera of most phones is about 26 mm, and its "0.5×" camera about 13 mm. */
const NORMAL = 26;

export function millimetresOf(focal: number, width: number, height: number): number {
  return (focal / Math.hypot(width, height)) * FILM_DIAGONAL;
}

/** Through this lens, things look this many times further away than through a phone's normal camera. */
export const looksFurther = (millimetres: number) => NORMAL / millimetres;

export type LensKind = "very_wide" | "wide" | "normal" | "long";

export function lensKind(millimetres: number): LensKind {
  return millimetres < 18 ? "very_wide" : millimetres < 22 ? "wide" : millimetres < 36 ? "normal" : "long";
}
