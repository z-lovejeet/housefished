/**
 * Draws photo pairs for the "do these photos agree?" test. Run: node tools/draw/draw_pairs.mjs 201 212
 * Each room gets: a.jpg, b.jpg (another spot, nothing changed) and b-edited.jpg (same as b, but the window is gone).
 * Writes eval/pairs/<seed>-<photo>.jpg and rooms_<first>_<last>.json with the true camera positions.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openDrawPage } from "./browser.mjs";
import { random } from "./random.js";
import { randomRoom } from "./random_room.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../.."), folder = join(root, "eval/pairs");
const [first, last] = process.argv.slice(2).map(Number), size = [1008, 756], samples = 40;

function pair(seed) {
  const { spec } = randomRoom(seed), r = random(seed + 5000), { width, length } = spec;
  const spot = (left) => {
    const eye = r.between(1.2, 1.55), x = r.between(0.25, 0.32 * width);
    return {
      eye: [left ? x : width - x, eye, length - r.between(0.25, 0.9)], look: [width * (left ? r.between(0.55, 0.85) : r.between(0.15, 0.45)), eye - r.between(0.05, 0.3), 0],
      degrees: r.between(75, 100), size, samples,
    };
  };
  const leftFirst = r.next() > 0.5, a = spot(leftFirst), b = spot(!leftFirst);
  return [{ name: "a", spec, view: a }, { name: "b", spec, view: b }, { name: "b-edited", spec: { ...spec, without: ["window"] }, view: b }].map((p) => ({ ...p, photo: `${seed}-${p.name}.jpg` }));
}

const jobs = Array.from({ length: last - first + 1 }, (_, i) => pair(first + i)).flat();
mkdirSync(folder, { recursive: true });
writeFileSync(join(folder, `rooms_${first}_${last}.json`), JSON.stringify(jobs.map(({ spec, view, name, photo }) => ({
  room: spec.seed, name, photo, width: spec.width, length: spec.length, height: spec.height, window: spec.without ? null : spec.window, eye: view.eye, look: view.look, lens_degrees: view.degrees,
})), null, 1) + "\n");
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
