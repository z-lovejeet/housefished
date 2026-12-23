/** A visitor's own photo: from what the small model found to what the page shows. */
import assert from "node:assert/strict";
import { test } from "node:test";

import type { Measured } from "../../lib/measure/messages.ts";
import { errorsByRoom, honestRange } from "../../lib/room/doubt.ts";
import { asListing, millimetres } from "../../lib/room/own.ts";

const measured: Measured = {
  raw: new Float32Array([300, 600]), width: 2, height: 1, focal: 1, squareCorners: true,
  walls: { turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], left: 1, right: 2, ceiling: 1, floor: 1.4, far: 3, reach: [1, 2] },
};
const twelve = Array.from({ length: 12 }, (_, i) => (i % 2 ? i : -i)), doubt = { width: { lensFound: twelve, lensGuessed: twelve }, ceiling: { lensFound: twelve, lensGuessed: twelve }, widthWithCeiling: { lensFound: twelve.map((e) => e / 4), lensGuessed: twelve } };

test("a range covers nine out of ten past mistakes, and needs at least 9 rooms", () => {
  const { low, high } = honestRange(3, twelve);
  assert.ok(Math.abs(low - 3 * 0.9) < 1e-9 && Math.abs(high - 3 / 0.9) < 1e-9); // the 12th of 12 mistakes is 10% too small
  assert.throws(() => honestRange(3, twelve.slice(0, 8)));
});

test("a room's error is the middle one of its photos", () => {
  const photos = Array.from({ length: 10 }, (_, i) => [1, 5, 30].map((e) => ({ room: `${i}`, trusted: i < 9, error: e }))).flat();
  const { lensFound, lensGuessed } = errorsByRoom(photos, (p) => p.error);
  assert.deepEqual(lensFound, Array(9).fill(5));
  assert.equal(lensGuessed.length, 10); // only one such room, so all rooms are used
});

test("a measured photo becomes a room with ranges, and the lens is never claimed", () => {
  const room = asListing("x", measured, "p", "d", doubt).rooms[0]!;
  assert.ok(room.width!.low < 3 && 3 < room.width!.high && room.ceiling!.low < 2.4 && 2.4 < room.ceiling!.high);
  assert.equal(room.view.lens.trusted, false);
  assert.deepEqual([room.view.walls.left, room.view.walls.right, room.view.walls.ceiling, room.view.walls.floor], [-1, 2, -1, 1.4]);
  assert.deepEqual([...millimetres(measured)], [1000, 2000]);
});

test("a known ceiling height scales everything and narrows the range", () => {
  const before = asListing("x", measured, "p", "d", doubt).rooms[0]!.width!, after = asListing("x", measured, "p", "d", doubt, 3).rooms[0]!;
  assert.deepEqual(after.ceiling, { low: 3, high: 3 });
  assert.ok(Math.abs(Math.sqrt(after.width!.low * after.width!.high) - 3 * 1.25) < 1e-6);
  assert.ok(after.width!.high / after.width!.low < before.high / before.low);
});

test("a photo without both side walls says at least how wide the room is", () => {
  const room = asListing("x", { ...measured, walls: { ...measured.walls, left: null } }, "p", "d", doubt).rooms[0]!;
  assert.equal(room.width, null);
  assert.ok(room.widthAtLeast! < 3 && room.widthAtLeast! > 2.5);
});
