import { honestRange, type PastErrors } from "./doubt.ts";
import { best } from "./format.ts";
import type { Doubt } from "./own.ts";
import type { Listing, Range, RoomView } from "./types.ts";

/** A true length can only help if it's upright and about as long as a door: that's what we tested. In metres. */
export const KNOWN_LENGTH = { shortest: 1, longest: 2.5 };
const UPRIGHT = 0.95;
/** We correct by this share of our mistake on the known length, because a tape is never placed perfectly. See eval/real_sizes.py. */
const TRUSTED = 0.8;
/** If the two differ by more than this, the tape probably isn't on the thing you measured. */
const UNLIKELY = 1.5;

type Vector = readonly [number, number, number];

/** Does this line, in camera axes, run straight up and down in the room? */
export function isUpright({ rotation: r }: Pick<RoomView, "rotation">, [x, y, z]: Vector): boolean {
  return Math.abs(r[3] * x + r[4] * y + r[5] * z) / (Math.hypot(x, y, z) || 1) > UPRIGHT;
}

/** What to multiply every size by, or why this length can't be used. */
export function correction(measured: number, typed: number, upright: boolean): { factor: number } | { problem: string } {
  if (!Number.isFinite(typed) || typed < KNOWN_LENGTH.shortest || typed > KNOWN_LENGTH.longest) return { problem: `Use something between ${KNOWN_LENGTH.shortest} and ${KNOWN_LENGTH.longest} m long, such as a door.` };
  if (!upright) return { problem: "Use something upright, such as a door, and stretch the tape straight up along it." };
  const off = typed / measured;
  if (off > UNLIKELY || off < 1 / UNLIKELY) return { problem: "That’s far from what we measure here. Check that both ends of the tape are in the right place." };
  return { factor: off ** TRUSTED };
}

/** The same room with every size corrected, and the narrower ranges we earned with a known length on real rooms. */
export function withKnownLength(listing: Listing, factor: number, doubt: Doubt): Listing {
  const again = (range: Range | null, errors: PastErrors) => range && honestRange(best(range) * factor, errors.length), times = (at: number | null) => at && at * factor;
  return {
    ...listing,
    rooms: listing.rooms.map((room) => {
      const { left, right, ceiling, floor, far } = room.view.walls;
      return {
        ...room,
        width: again(room.width, doubt.width), widthAtLeast: times(room.widthAtLeast), ceiling: again(room.ceiling, doubt.ceiling), toFarWall: again(room.toFarWall, doubt.toFarWall), tapeReach: doubt.tape.length,
        view: { ...room.view, scale: (room.view.scale ?? 1) * factor, walls: { left: times(left), right: times(right), ceiling: times(ceiling), floor: times(floor), far: times(far) } },
      };
    }),
  };
}
