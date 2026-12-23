import assert from "node:assert/strict";
import test from "node:test";
import { checkClaim, readClaim } from "../../lib/room/claim.ts";
import { lensKind, looksFurther, millimetresOf } from "../../lib/room/lens.ts";
import { messageTo } from "../../lib/room/message.ts";

const sides = (text: string) => readClaim(text)?.sides?.map((s) => Math.round(s * 100) / 100) ?? null;

test("sizes are read the way listings write them", () => {
  assert.deepEqual(sides("Bedroom 3.5m x 4.2m"), [3.5, 4.2]);
  assert.deepEqual(sides("3,50 x 4,20 m"), [3.5, 4.2]);
  assert.deepEqual(sides("3.5 by 4.2 metres"), [3.5, 4.2]);
  assert.deepEqual(sides("3 × 4"), [3, 4]);
  assert.deepEqual(sides(`11'6" x 13'9"`), [3.51, 4.19]);
  assert.deepEqual(sides("12ft x 14ft"), [3.66, 4.27]);
  assert.deepEqual(sides("12 feet 3 inches by 10 feet"), [3.73, 3.05]);
  assert.deepEqual(sides(`Bedroom one: 13'2" x 9'8" (4.01m x 2.95m)`), [4.01, 2.95]);
  assert.equal(Math.round(readClaim("a cosy 14 m² room")!.area!), 14);
  assert.equal(Math.round(readClaim("14sqm")!.area!), 14);
  assert.equal(Math.round(readClaim("150 sq ft")!.area!), 14);
});

test("prices, dates and nonsense aren't sizes", () => {
  for (const text of ["", "lovely room", "£1200 a month", "2 bed flat, 12 x 2026", "0 x 0", "available 3.5.2027"]) assert.equal(readClaim(text), null, text);
});

test("a listing that promises more than the photo shows is called out", () => {
  const width = { low: 2.0, high: 2.6 };
  assert.deepEqual(checkClaim({ sides: [2.4, 3.6], area: null }, width), { fits: "yes" });
  assert.deepEqual(checkClaim({ sides: [3.5, 4.2], area: null }, width), { fits: "no", smaller: true });
  assert.deepEqual(checkClaim({ sides: [1.5, 1.9], area: null }, width), { fits: "no", smaller: false });
  assert.deepEqual(checkClaim({ sides: [3.5, 4.2], area: null }, null), { fits: "cant_tell" });
  const area = checkClaim({ sides: null, area: 13 }, width);
  assert.ok(area.fits === "depends" && Math.abs(area.length.low - 5) < 1e-9 && Math.abs(area.length.high - 6.5) < 1e-9);
});

test("lenses are named the way phones do", () => {
  assert.equal(Math.round(millimetresOf(810, 738, 994)), 28);
  assert.deepEqual([13, 20, 26, 50].map(lensKind), ["very_wide", "wide", "normal", "long"]);
  assert.equal(looksFurther(13), 2);
});

test("the message asks and never accuses", () => {
  const all = messageTo({ width: { low: 2, high: 2.6 }, claim: { sides: [3.5, 4.2], area: null }, mismatch: true, wideLens: true, ai: true });
  assert.match(all, /says 3\.5 × 4\.2 m, but from the photo I estimate about 2\.3 m wide \(2\.0 to 2\.6 m\)/);
  assert.match(all, /1\. .*\n2\. .*\n3\. /);
  assert.doesNotMatch(all, /fake|fraud|lie|scam|trick/i);
  assert.match(messageTo({ width: null, claim: null, mismatch: false, wideLens: false, ai: false }), /can’t tell from the photo/);
});
