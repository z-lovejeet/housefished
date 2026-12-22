/** Draws random rooms for the size test. Run: node tools/draw/draw_rooms.mjs 101 112   Writes eval/drawn/<seed>-<kind>.jpg and rooms.json */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openDrawPage } from "./browser.mjs";
import { randomRoom } from "./random_room.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../.."), folder = join(root, "eval/drawn");
const [first, last] = process.argv.slice(2).map(Number);
const jobs = Array.from({ length: last - first + 1 }, (_, i) => randomRoom(first + i))
  .flatMap(({ spec, views }) => views.map((view) => ({ spec, view, photo: `${spec.seed}-${view.kind}.jpg` })));
mkdirSync(folder, { recursive: true });
writeFileSync(join(folder, "rooms.json"), JSON.stringify(jobs.map(({ spec, view, photo }) => {
  const turned = Math.abs(view.look[0] - view.eye[0]) > Math.abs(view.look[2] - view.eye[2]);
  return { room: spec.seed, photo, kind: view.kind, across: turned ? spec.length : spec.width, other: turned ? spec.width : spec.length, ceiling: spec.height, lens_degrees: view.degrees };
}), null, 1) + "\n");

const missing = jobs.filter(({ photo }) => !existsSync(join(folder, photo)));
if (missing.length) {
  const { page, close } = await openDrawPage(root);
  for (const { spec, view, photo } of missing) {
    const { image } = await page.evaluate(([s, v]) => window.draw(s, v), [spec, view]);
    writeFileSync(join(folder, photo), Buffer.from(image.split(",")[1], "base64"));
    console.log("drew", photo);
  }
  await close();
}
