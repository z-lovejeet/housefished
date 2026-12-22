/** Draws the photos of a prepared sample. Run: node tools/draw/draw_sample.mjs [name]   Writes samples/<name>/ for engine.build_sample */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openDrawPage } from "./browser.mjs";

const SAMPLES = {
  "small-double": {
    name: "“Spacious double bedroom”", rooms: "Bedroom",
    spec: {
      seed: 7, width: 2.3, length: 3.25, height: 2.4, paint: "warm", floor: "oak", wood: "pale", curtains: 0x8fa3b3, lamp: 11, daylight: 18,
      window: { wall: "far", u: 0.55, v: 0.92, w: 1.2, h: 1.15 }, door: { wall: "right", u: 2.2 }, socket: "left", picture: "left", things: [], rug: null,
    },
    view: { eye: [0.3, 1.45, 3.0], look: [2.1, 1.1, 0.6], degrees: 100, size: [1512, 1134], samples: 160 },
  },
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
for (const id of process.argv[2] ? [process.argv[2]] : Object.keys(SAMPLES)) {
  const { spec, view, ...rest } = SAMPLES[id], folder = join(root, "samples", id);
  const { page, close } = await openDrawPage(root);
  const { image } = await page.evaluate(([s, v]) => window.draw(s, v), [spec, view]);
  await close();
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "1.jpg"), Buffer.from(image.split(",")[1], "base64"));
  writeFileSync(join(folder, "about.json"), JSON.stringify({ id, ...rest, drawn: true, truth: { width: spec.width, ceiling: spec.height }, lens_degrees: view.degrees }, null, 2) + "\n");
}
