import type { Claim } from "./claim.ts";
import { about, best, metres } from "./format.ts";
import type { Range } from "./types.ts";

export interface Findings {
  width: Range | null;
  claim: Claim | null;
  /** The size in the listing doesn't fit what the photo shows. */
  mismatch: boolean;
  /** The photo was taken with a very wide lens. */
  wideLens: boolean;
  /** The picture carries a mark or label of AI. */
  ai: boolean;
}

const sidesOf = (claim: Claim) => (claim.sides ? `${claim.sides.map((s) => s.toFixed(1)).join(" × ")} m` : `${Math.round(claim.area!)} m²`);

/** A friendly message to the agent. It asks, and never accuses. */
export function messageTo({ width, claim, mismatch, wideLens, ai }: Findings): string {
  const estimate = width && `${about(best(width))} wide (${metres(width)})`, size = estimate
    ? mismatch && claim
      ? `The listing says ${sidesOf(claim)}, but from the photo I estimate ${estimate}. What are the exact width and length, wall to wall?`
      : `What are the exact width and length of the room, wall to wall? From the photo I estimate ${estimate}.`
    : "What are the exact width and length of the room, wall to wall? I can’t tell from the photo.";
  const asks = [
    size,
    wideLens && "The photo was taken with a very wide lens. Could you send me one taken with a normal lens, from the door?",
    ai && "The picture has a mark that AI tools put on pictures they made or changed. Is this how the room looks today? Could you send me the original, unedited photo?",
    !ai && "Has anything in the photos been edited or added, such as furniture?",
  ].filter((ask) => ask !== false);
  return `Hello, I’m interested in this room. Before I visit, I have ${asks.length === 1 ? "a question" : "a few questions"}:\n${asks.map((ask, i) => `${i + 1}. ${ask}`).join("\n")}\nThank you!`;
}
