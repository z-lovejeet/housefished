import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { colours, mix, modelSize, toRaw } from "../../lib/measure/depth.ts";

test("photos are shrunk to the same size as in the Python code", () => {
  assert.deepEqual(modelSize(4000, 3000), [504, 378]);
  assert.deepEqual(modelSize(738, 994), [378, 504]);
  assert.deepEqual(modelSize(1920, 1080), [504, 280]);
  assert.deepEqual(modelSize(3000, 2000), [504, 336]);
});

test("the position tables match the ones the model was exported with", () => {
  const saved = JSON.parse(readFileSync(new URL("./fixtures/mix.json", import.meta.url), "utf8")) as Record<string, number[]>;
  for (const [places, table] of Object.entries(saved)) mix(Number(places)).forEach((x, i) => assert.ok(Math.abs(x - table[i]!) < 1e-5));
});

test("colours are split up and scaled", () => {
  const [r1, r2, g1, , b1] = colours(new Uint8ClampedArray([255, 0, 51, 255, 0, 255, 0, 255]), 2, 1);
  assert.deepEqual([r1, r2, g1].map((x) => Math.round(x! * 100) / 100), [1, 0, 0]);
  assert.ok(Math.abs(b1! - 0.2) < 1e-6);
});

test("the model's metres become raw numbers by the rule in engine/small_depth.py", () => {
  const { wide, upright } = JSON.parse(readFileSync(new URL("../../engine/small_scale.json", import.meta.url), "utf8")) as { wide: number; upright: number };
  assert.ok(Math.abs(toRaw(new Float32Array([2]), 504, 378)[0]! - 600 / (wide * 504)) < 1e-5);
  assert.ok(Math.abs(toRaw(new Float32Array([2]), 378, 504)[0]! - 600 / (upright * 504)) < 1e-5);
});
