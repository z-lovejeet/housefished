import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readLens } from "../../lib/measure/lens.ts";
import { seenWalls, widthAtLeast } from "../../lib/measure/walls.ts";

interface Case { rows: number; columns: number; raw: string; answers: { focal: number; trust: number; turn: number[]; at_least: number | null } & Record<"left" | "right" | "ceiling" | "floor" | "far", number | null> }
const cases = JSON.parse(readFileSync(new URL("./fixtures/walls.json", import.meta.url), "utf8")) as Case[];
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(b)), `${what}: ${a} is not ${b}`);

test("the browser finds the same lens and walls as the Python code", () => {
  let walls = 0;
  for (const [i, { rows, columns, raw, answers }] of cases.entries()) {
    const bytes = Buffer.from(raw, "base64"), depth = Float32Array.from({ length: rows * columns }, (_, k) => bytes.readFloatLE(k * 4));
    const lens = readLens(depth, columns, rows), found = seenWalls(depth, lens.focal, columns, rows);
    near(lens.focal, answers.focal, `room ${i} lens`);
    near(lens.trust, answers.trust, `room ${i} trust`);
    found.turn.forEach((x, k) => near(x, answers.turn[k]!, `room ${i} turn ${k}`));
    for (const side of ["left", "right", "ceiling", "floor", "far"] as const) {
      const [a, b] = [found[side], answers[side]];
      assert.equal(a === null, b === null, `room ${i} ${side}: ${a} and ${b}`);
      if (a !== null && b !== null) { near(a, b, `room ${i} ${side}`); walls++; }
    }
    assert.equal(widthAtLeast(found) === null, answers.at_least === null);
    if (answers.at_least !== null) near(widthAtLeast(found)!, answers.at_least, `room ${i} at least`);
  }
  assert.ok(walls >= 20, `only ${walls} walls to compare`);
});
