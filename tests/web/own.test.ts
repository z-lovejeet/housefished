/** A visitor's own photo: from what the models found to what the page shows. */
import assert from "node:assert/strict";
import { test } from "node:test";

import type { Measured } from "../../lib/measure/messages.ts";
import { readNotes } from "../../lib/measure/notes.ts";
import { findStar } from "../../lib/measure/star.ts";
import { errorsByRoom, honestRange } from "../../lib/room/doubt.ts";
import { best } from "../../lib/room/format.ts";
import { correction, isUpright, withKnownLength } from "../../lib/room/known.ts";
import { asListing, millimetres } from "../../lib/room/own.ts";
import { tape } from "../../lib/room/tape.ts";

const measured: Measured = {
  model: "careful", raw: new Float32Array([300, 600]), sky: new Uint8Array(2), width: 2, height: 1, focal: 1, lensFrom: "corners",
  walls: { turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], left: 1, right: 2, ceiling: 1, floor: 1.4, far: 3, reach: [1, 2], drawn: { left: 1, right: 2, ceiling: 1, floor: 1.4, far: 3 } },
};
const twelve = Array.from({ length: 12 }, (_, i) => (i % 2 ? i : -i)), all = { file: twelve, corners: twelve, guess: twelve, length: twelve.map((e) => e / 2) };
const doubt = { width: all, ceiling: all, toFarWall: all, tape: { file: 0.1, corners: 0.2, guess: 0.3, length: 0.05 } }, doubts = { quick: doubt, careful: doubt }, none = { star: null, ai: null, software: null };

test("a range covers nine out of ten past mistakes, and needs at least 9 rooms", () => {
  const { low, high } = honestRange(3, twelve);
  assert.ok(Math.abs(low - 3 * 0.9) < 1e-9 && Math.abs(high - 3 / 0.9) < 1e-9); // the 12th of 12 mistakes is 10% too small
  assert.throws(() => honestRange(3, twelve.slice(0, 8)));
});

test("a room's error is the middle one of its photos, kept apart by how the lens was known", () => {
  const photos = Array.from({ length: 10 }, (_, i) => [1, 5, 30].map((e) => ({ room: `${i}`, trusted: i < 9, error_pct: e, error_with_true_lens_pct: e / 5, error_with_known_length_pct: i < 9 ? e / 10 : null }))).flat();
  const { file, corners, guess, length } = errorsByRoom(photos);
  assert.deepEqual(length, Array(9).fill(0.5));
  assert.deepEqual(file, Array(10).fill(1));
  assert.deepEqual(corners, Array(9).fill(5));
  assert.equal(guess.length, 10); // only one such room, so all rooms are used
});

test("a measured photo becomes a room with ranges", () => {
  const room = asListing("x", measured, "p", "d", none, doubts).rooms[0]!;
  assert.ok(room.width!.low < 3 && 3 < room.width!.high && room.ceiling!.low < 2.4 && 2.4 < room.ceiling!.high && room.toFarWall!.low < 3 && 3 < room.toFarWall!.high);
  assert.equal(room.view.lens.trusted, true);
  assert.equal(room.tapeReach, 0.2);
  assert.deepEqual([room.view.walls.left, room.view.walls.right, room.view.walls.ceiling, room.view.walls.floor], [-1, 2, -1, 1.4]);
  assert.deepEqual([...millimetres(measured)], [1000, 2000]);
  assert.deepEqual([...millimetres({ ...measured, sky: new Uint8Array([0, 1]) })], [1000, 65535]);
});

test("a guessed lens, and the quick model's lens, are never claimed", () => {
  for (const other of [{ lensFrom: "guess" }, { model: "quick" }] as const) {
    const room = asListing("x", { ...measured, ...other }, "p", "d", none, doubts).rooms[0]!;
    assert.equal(room.view.lens.trusted, false);
    assert.equal(room.toFarWall, null);
  }
});

test("a photo without both side walls says at least how wide the room is", () => {
  const room = asListing("x", { ...measured, walls: { ...measured.walls, left: null } }, "p", "d", none, doubts).rooms[0]!;
  assert.equal(room.width, null);
  assert.ok(room.widthAtLeast! < 3 && room.widthAtLeast! > 2.5);
  assert.equal(room.view.walls.left, -1); // not sure enough to measure, but still drawn
});

test("the tape measures a straight line, and says when an end lies on a rim", () => {
  const view = { depthSize: [100, 100] as [number, number], focal: 50 }, wall = new Uint16Array(10_000).fill(2000);
  const across = tape(view, wall, { x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 })!;
  assert.ok(Math.abs(across.metres - 2) < 1e-9 && !across.onRim); // half of a view that is 4 m wide 2 m away
  assert.equal(tape(view, wall.map((d, i) => (i % 100 < 25 ? 1000 : d)), { x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 })!.onRim, true);
  assert.equal(tape(view, wall.map((d, i) => (i % 100 < 30 ? 65535 : d)), { x: 0.2, y: 0.5 }, { x: 0.75, y: 0.5 }), null);
});

test("one known length corrects the whole room, and earns narrower ranges", () => {
  const before = asListing("x", measured, "p", "d", none, doubts), after = withKnownLength(before, 1.1, doubt).rooms[0]!, room = before.rooms[0]!;
  assert.ok(Math.abs(best(after.width!) - 3.3) < 1e-9 && Math.abs(best(after.ceiling!) - 2.64) < 1e-9);
  assert.ok(after.width!.high / after.width!.low < room.width!.high / room.width!.low);
  assert.ok(Math.abs(after.view.walls.left! + 1.1) < 1e-9 && after.tapeReach === 0.05 && room.view.scale === undefined);
  const wall = new Uint16Array(10_000).fill(2000), line = { depthSize: [100, 100] as [number, number], focal: 50, scale: after.view.scale! };
  assert.ok(Math.abs(tape(line, wall, { x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 })!.metres - 2.2) < 1e-9);
});

test("a known length must be upright, about as long as a door, and near what we measure", () => {
  assert.ok("factor" in correction(2.2, 2, true) && Math.abs((correction(2.2, 2, true) as { factor: number }).factor - (2 / 2.2) ** 0.8) < 1e-12);
  for (const [typed, upright] of [[0.5, true], [3, true], [NaN, true], [2, false]] as const) assert.ok("problem" in correction(2.2, typed, upright));
  assert.ok("problem" in correction(1.2, 2.4, true));
  const view = { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] as [number, number, number, number, number, number, number, number, number] };
  assert.deepEqual([isUpright(view, [0.05, 2, 0.1]), isUpright(view, [1, 1, 0])], [true, false]);
});

/** The start of a photo file with camera notes: a 26 mm lens, and the program that saved it. */
function cameraNotes(little: boolean, focal: number, software: string): Uint8Array {
  const bytes = new Uint8Array(200), view = new DataView(bytes.buffer), at = 20, text = new TextEncoder().encode(`${software}\0`);
  bytes.set(little ? [0x49, 0x49, 0x2a, 0, 8, 0, 0, 0] : [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8], at);
  const entry = (where: number, tag: number, type: number, count: number, value: number, short = false) => {
    view.setUint16(at + where, tag, little); view.setUint16(at + where + 2, type, little); view.setUint32(at + where + 4, count, little);
    if (short) view.setUint16(at + where + 8, value, little); else view.setUint32(at + where + 8, value, little);
  };
  view.setUint16(at + 8, 2, little);
  entry(10, 0x0131, 2, text.length, 100);
  entry(22, 0x8769, 4, 1, 50);
  view.setUint16(at + 50, 1, little);
  entry(52, 0xa405, 3, 1, focal, true);
  bytes.set(text, at + 100);
  return bytes;
}

test("the lens and the program are read from the photo file, in both byte orders", () => {
  for (const little of [true, false]) {
    const { lens, software, ai } = readNotes(cameraNotes(little, 26, "Adobe Photoshop 25.1"));
    assert.ok(Math.abs(lens! - 26 / 43.27) < 1e-9);
    assert.deepEqual([software, ai], ["Adobe Photoshop 25.1", null]);
  }
  assert.deepEqual(readNotes(new Uint8Array(50)), { lens: null, software: null, ai: null });
  assert.equal(readNotes(cameraNotes(true, 0, "x")).lens, null);
});

test("the standard AI labels are recognised", () => {
  const label = (word: string) => readNotes(new TextEncoder().encode(`....http://cv.iptc.org/newscodes/digitalsourcetype/${word}....`)).ai;
  assert.deepEqual([label("trainedAlgorithmicMedia"), label("compositeWithTrainedAlgorithmicMedia"), label("digitalCapture")], ["made", "changed", null]);
});

test("Gemini's star is found in its corner, and a round lamp or an empty corner isn't one", () => {
  const w = 900, h = 700, size = 48, x = w - (7 / 6) * size, y = h - (7 / 6) * size;
  const wall = (paint: (dx: number, dy: number) => boolean) => Float32Array.from({ length: w * h }, (_, i) => {
    const u = i % w, v = Math.floor(i / w), before = 90 + 40 * Math.sin(u / 60) + 20 * Math.sin(v / 23);
    return paint(Math.abs(u + 0.5 - x) / (size / 2), Math.abs(v + 0.5 - y) / (size / 2)) ? before * 0.45 + 255 * 0.55 : before;
  });
  const star = findStar(wall((dx, dy) => dx ** 0.68 + dy ** 0.68 <= 1), w, h)!;
  assert.ok(Math.abs(star.x * w - x) < 4 && Math.abs(star.y * h - y) < 4 && Math.abs(star.size * h - size) < 5);
  assert.equal(findStar(wall(() => false), w, h), null);
  assert.equal(findStar(wall((dx, dy) => Math.hypot(dx, dy) <= 1), w, h), null);
  assert.equal(findStar(wall((dx, dy) => Math.hypot(dx, dy) <= 0.6), w, h), null);
});
