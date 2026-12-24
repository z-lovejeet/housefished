import assert from "node:assert/strict";
import { test } from "node:test";

import { BEDS, testBed } from "../../lib/room/bed.ts";
import { about, best, centimetres, metres } from "../../lib/room/format.ts";
import { NO_READING, buildShell } from "../../lib/room/shell.ts";
import type { RoomView } from "../../lib/room/types.ts";

const double = BEDS[0]!, queen = BEDS[1]!;

test("beds have the real shop sizes", () => {
  assert.deepEqual([double.width, double.length, queen.width, queen.length], [1.35, 1.9, 1.52, 2.03]);
});

test("bed test: every outcome", () => {
  assert.equal(testBed(double, { low: 2.6, high: 3 }).fit, "walk_both_sides");
  assert.equal(testBed(double, { low: 2.2, high: 2.5 }).fit, "walk_one_side");
  assert.equal(testBed(double, { low: 1.6, high: 1.8 }).fit, "tight");
  assert.equal(testBed(double, { low: 1.3, high: 1.5 }).fit, "maybe_not");
  assert.equal(testBed(double, { low: 1.1, high: 1.3 }).fit, "does_not_fit");
  assert.deepEqual(testBed(double, null), { fit: "cant_tell", left: null, eachSide: null, leftBest: null });
});

test("the gap on each side is half the floor left over, and never negative", () => {
  const { eachSide } = testBed(double, { low: 2.35, high: 2.75 });
  assert.ok(Math.abs(eachSide!.low - 0.5) < 1e-9 && Math.abs(eachSide!.high - 0.7) < 1e-9);
  assert.equal(testBed(double, { low: 1.3, high: 1.5 }).eachSide!.low, 0);
});

test("ranges are rounded outwards", () => {
  assert.equal(metres({ low: 2.29, high: 2.51 }), "2.2 to 2.6 m");
  assert.equal(metres({ low: 2.3, high: 2.5 }), "2.3 to 2.5 m");
  assert.equal(centimetres({ low: 0.43, high: 0.56 }), "40 to 60 cm");
});

test("the best guess sits inside its range, and never looks finer than we can know", () => {
  assert.ok(Math.abs(best({ low: 2 / 1.25, high: 2 * 1.25 }) - 2) < 1e-9);
  assert.deepEqual([2.28, 0.47, 0.96, 0.01].map(about), ["about 2.3 m", "about 45 cm", "about 1.0 m", "about 0 cm"]);
  assert.ok(Math.abs(testBed(double, { low: 1.6, high: 2.5 }).leftBest! - 0.65) < 1e-9);
});

/** A camera looking straight at a wall 2 m away, floor 2 m below: every pixel should land where it really is. */
const VIEW: RoomView = {
  photo: "", depth: "", depthSize: [4, 4], focal: 2, lens: { degrees: 90, trusted: true },
  rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], walls: { left: null, right: null, ceiling: null, floor: 2, far: 2 },
};

test("a flat wall becomes a flat wall at the right place", () => {
  const shell = buildShell(VIEW, new Uint16Array(16).fill(2000));
  for (let i = 0; i < 16; i++) assert.equal(shell.positions[i * 3 + 2], -2);
  assert.deepEqual([...shell.positions.slice(0, 2)], [-1.5, 3.5]); // top left pixel: 1.5 m left, 1.5 m above the camera
  assert.equal(shell.indices.length, 9 * 6);
});

test("ripples are flattened and steps are cut", () => {
  const ripple = new Uint16Array(16).fill(2000);
  ripple[5] = 1950;
  assert.ok(Math.abs(buildShell(VIEW, ripple).positions[5 * 3 + 2]! + 2) < 1e-6);
  const step = new Uint16Array(16).map((_, i) => (i % 4 < 2 ? 2000 : 1500));
  assert.equal(buildShell(VIEW, step).indices.length, 6 * 6);
});

test("the door frame you look through and loose scraps are left out, furniture stays", () => {
  const view = { ...VIEW, depthSize: [40, 40] as [number, number], focal: 20 }, whole = 39 * 39 * 6, cut = (depth: number, inside: (x: number, y: number) => boolean) =>
    buildShell(view, Uint16Array.from({ length: 1600 }, (_, i) => (inside(i % 40, Math.floor(i / 40)) ? depth : 2000))).indices;
  assert.equal(cut(2000, () => false).length, whole);
  const frame = cut(500, (x) => x < 6), chair = cut(1500, (x, y) => x > 10 && x < 20 && y > 10 && y < 20), scrap = cut(1500, (x, y) => x === 10 && (y === 10 || y === 11));
  assert.ok(!frame.some((i) => i % 40 < 6), "the frame is gone");
  assert.ok(chair.some((i) => i === 15 * 40 + 15), "the chair is still part of the surface");
  assert.ok(!scrap.some((i) => i === 10 * 40 + 10), "the scrap is gone");
});

/** A bigger room in front of the camera: 40 x 40 points, everything 2 m away unless said otherwise. */
const BIG: RoomView = { ...VIEW, depthSize: [40, 40], focal: 20 }, column = (i: number) => i % 40, row = (i: number) => Math.floor(i / 40);
const depths = (at: (column: number, row: number) => number) => Uint16Array.from({ length: 1600 }, (_, i) => at(column(i), row(i)));
const removable = ({ indices, looseFrom }: { indices: Uint32Array; looseFrom: number }, i: number) => indices.subarray(looseFrom).includes(i) && !indices.subarray(0, looseFrom).includes(i);

test("low furniture and things that hang from the ceiling can be taken out", () => {
  const empty = buildShell(BIG, depths(() => 2000));
  assert.equal(empty.looseFrom, empty.indices.length);
  const chair = depths((x, y) => (x > 10 && x < 20 && y > 27 && y < 36 ? 1500 : 2000)), lamp = depths((x, y) => (x > 10 && x < 20 && y > 4 && y < 12 ? 1500 : 2000));
  assert.ok(removable(buildShell(BIG, chair), 31 * 40 + 15));
  assert.ok(removable(buildShell(BIG, lamp), 8 * 40 + 15));
  const picture = depths((x, y) => (x > 10 && x < 20 && y > 10 && y < 20 ? 1930 : 2000));
  assert.ok(!removable(buildShell(BIG, picture), 15 * 40 + 15), "a picture on the wall belongs to the wall");
});

test("a wall that wasn't recognised is never taken out as furniture, and its foot isn't smeared over the floor", () => {
  // The right wall runs away from the camera, 1 m beside it. Nobody told us about it.
  const side = depths((x) => { const across = (x + 0.5 - 20) / 20; return Math.round(1000 * Math.min(2, across > 0.5 ? 1 / across : 2)); });
  const shell = buildShell({ ...BIG, walls: { left: null, right: null, ceiling: null, floor: 1.4, far: 2 } }, side);
  for (let i = 0; i < 1600; i++) {
    if (column(i) < 33 || column(i) > 38 || row(i) < 3 || row(i) > 36) continue;
    assert.ok(!removable(shell, i), `point ${column(i)}, ${row(i)} was taken out`);
    assert.ok(Math.abs(shell.positions[i * 3]! - 1) < 0.06, `point ${column(i)}, ${row(i)} moved to ${shell.positions[i * 3]}`);
  }
});

test("the view through a window is pulled back to the wall, along the camera's line of sight", () => {
  const flat = buildShell(VIEW, new Uint16Array(16).fill(2000)), open = new Uint16Array(16).fill(2000);
  open[5] = 9000;
  open[6] = NO_READING;
  const shell = buildShell(VIEW, open);
  shell.positions.forEach((value, i) => assert.ok(Math.abs(value - flat.positions[i]!) < 1e-5));
  assert.equal(shell.indices.length, flat.indices.length);
});

test("sky with no wall to pull it back to is left out", () => {
  const sky = new Uint16Array(16).fill(1500);
  sky[0] = NO_READING;
  const noWalls = { ...VIEW, walls: { left: null, right: null, ceiling: null, floor: null, far: null } };
  assert.ok(!buildShell(noWalls, sky).indices.includes(0));
});

test("surfaces face the camera, so walls vanish when seen from behind", () => {
  const { positions: p, indices: t } = buildShell(VIEW, new Uint16Array(16).fill(2000));
  const at = (i: number) => [p[t[i]! * 3]!, p[t[i]! * 3 + 1]!] as const;
  const [a, b, c] = [at(0), at(1), at(2)];
  assert.ok((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0);
});
