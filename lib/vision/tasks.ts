import type { JsonSchema, Task } from "./types.ts";

/** Things built into a room. Furniture moves between photos, so it is never compared. */
export const FIXED_THINGS = ["window", "door", "radiator", "fireplace", "socket", "built-in unit"] as const;
export type FixedThing = (typeof FIXED_THINGS)[number];

export interface SameThing {
  answer: "yes" | "no" | "cant_tell";
  whatYouSee: string;
}

function object(properties: Record<string, JsonSchema>): JsonSchema {
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}

/** Is a thing seen in photo 1 also in photo 2? Used only where the geometry says it should be visible. */
export function sameThing(thing: FixedThing): Task<SameThing> {
  return {
    prompt: [
      `Image 1 shows part of a wall with a ${thing} marked by a box.`,
      `Image 2 shows the area of the same wall where that ${thing} should appear, seen from another place in the room.`,
      `Is the same ${thing} present in image 2? Curtains, blinds, light and reflections may hide or change it.`,
      `Answer "no" only if you can clearly see plain wall or something else built in at that spot.`,
      `If anything is unclear, answer "cant_tell". Describe what you see at that spot in at most 15 words.`,
    ].join("\n"),
    schema: object({
      what_you_see: { type: "string" },
      answer: { type: "string", enum: ["yes", "no", "cant_tell"] },
    }),
    parse(answer) {
      const a = answer as { answer?: unknown; what_you_see?: unknown } | null;
      if ((a?.answer !== "yes" && a?.answer !== "no" && a?.answer !== "cant_tell") || typeof a.what_you_see !== "string") {
        throw new Error("unexpected answer");
      }
      return { answer: a.answer, whatYouSee: a.what_you_see };
    },
  };
}
