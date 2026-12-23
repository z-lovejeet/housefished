/** Every prepared sample must be complete and honest about itself, because the site shows it with no server behind it. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { pencilRing } from "../../lib/room/pencil.ts";
import { buildShell } from "../../lib/room/shell.ts";
import type { Listing } from "../../lib/room/types.ts";

const FOLDER = join(import.meta.dirname, "../../public/samples");
const BANNED = /\b(fake|fraud|lied|lying|scam)\b/i;

for (const id of readdirSync(FOLDER).filter((name) => existsSync(join(FOLDER, name, "listing.json")))) {
  const folder = join(FOLDER, id), text = readFileSync(join(folder, "listing.json"), "utf8"), listing = JSON.parse(text) as Listing;

  test(`${id}: every file it names is there`, () => {
    assert.equal(listing.id, id);
    const exhibits = listing.pairs.flatMap((p) => p.findings.flatMap((f) => f.straight ?? []));
    for (const name of [...listing.photos, ...exhibits, ...listing.rooms.flatMap((r) => [r.view.photo, r.view.depth])]) assert.ok(existsSync(join(folder, name)), name);
  });

  test(`${id}: says where its photos come from and accuses nobody`, () => {
    assert.ok(listing.source.note.length > 10);
    if (listing.source.kind === "drawn") assert.match(listing.source.note, /computer-drawn/);
    else assert.match(listing.source.credit!.link, /^https:/); // other people's photos need their credit
    assert.doesNotMatch(text, BANNED);
  });

  test(`${id}: sizes are ranges, and the true size is inside them`, () => {
    for (const room of listing.rooms) for (const range of [room.width, room.ceiling]) if (range) assert.ok(range.low < range.high && range.low > 1 && range.high < 12);
    if (listing.truth) assert.ok(listing.rooms[0]!.width!.low <= listing.truth.width && listing.truth.width <= listing.rooms[0]!.width!.high);
  });

  test(`${id}: the 3D room can be built and stays inside its walls`, () => {
    for (const { view } of listing.rooms) {
      const bytes = readFileSync(join(folder, view.depth));
      assert.equal(statSync(join(folder, view.depth)).size, view.depthSize[0] * view.depthSize[1] * 2);
      const shell = buildShell(view, new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2));
      assert.ok(shell.indices.length / 3 > view.depthSize[0] * view.depthSize[1]); // most of the surface is there
      for (let i = 0; i < shell.positions.length; i += 3) {
        if (view.walls.right !== null) assert.ok(shell.positions[i]! < view.walls.right + 0.01);
        assert.ok(shell.positions[i + 1]! > -0.01);
      }
    }
  });

  test(`${id}: every pair of photos has an answer, and disagreements point at a real spot`, () => {
    const n = listing.photos.length;
    assert.equal(listing.pairs.length, (n * (n - 1)) / 2);
    for (const pair of listing.pairs) {
      if (!pair.compared) assert.equal(pair.findings.length, 0);
      for (const f of pair.findings) {
        assert.deepEqual([f.shownIn, f.other].sort(), [...pair.photos].sort());
        if (f.state === "disagree") assert.equal(f.straight?.length, 2);
        if (f.state === "disagree") for (const [x, y] of [...f.here, ...f.there!]) assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1);
      }
    }
  });
}

test("every file the site loads is in the repo", () => {
  const root = join(import.meta.dirname, "../.."), saved = new Set(execFileSync("git", ["ls-files", "public"], { cwd: root, encoding: "utf8" }).split("\n"));
  const folder = join(root, "public"), files = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((f) => statSync(join(folder, f)).isFile() && !f.includes(".DS_Store"));
  assert.ok(files.includes("models/small-depth.onnx") && files.includes("samples/hotel-room.jpg"));
  for (const file of files) assert.ok(saved.has(`public/${file}`), `${file} isn't saved in git, so a deployed site wouldn't have it`);
});

test("the pencil ring goes all the way round the spot", () => {
  const path = pencilRing([[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]], 1000, 1000);
  const points = path.slice(1).split("L").map((p) => p.split(" ").map(Number) as [number, number]);
  for (const [x, y] of points) assert.ok(Math.hypot((x - 500) / 128, (y - 500) / 128) > 0.97);
  assert.ok(points.some(([x]) => x < 380) && points.some(([x]) => x > 620) && points.some(([, y]) => y < 380) && points.some(([, y]) => y > 620));
});
