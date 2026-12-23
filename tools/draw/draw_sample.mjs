/** Draws the photos of a prepared sample. Run: node tools/draw/draw_sample.mjs [name]   Writes samples/<name>/ for engine.build_sample */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { drawPhoto, editWindowOut, openDrawPage } from "./browser.mjs";

const SAMPLES = {
  "small-double": {
    name: "“Spacious double bedroom”", rooms: "Bedroom",
    spec: {
      seed: 7, width: 2.3, length: 3.25, height: 2.4, paint: "warm", floor: "oak", wood: "pale", curtains: 0x8fa3b3, lamp: 11, daylight: 18,
      window: { wall: "far", u: 0.55, v: 0.92, w: 1.2, h: 1.15 }, door: { wall: "right", u: 2.2 }, socket: "left", picture: "left", things: [], rug: null,
    },
    views: [
      { eye: [0.3, 1.45, 3.0], look: [2.1, 1.1, 0.6], degrees: 100 },
      { eye: [2.05, 1.4, 3.0], look: [0.35, 1.1, 0.3], degrees: 95, edited: true }, // the window is edited out of photo 2
      { eye: [2.0, 1.45, 0.35], look: [0.9, 1.1, 3.25], degrees: 90 }, // looks the other way, so there is little to compare
    ],
  },
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
for (const id of process.argv[2] ? [process.argv[2]] : Object.keys(SAMPLES)) {
  const { spec, views, ...words } = SAMPLES[id], folder = join(root, "samples", id);
  const { page, close } = await openDrawPage(root);
  mkdirSync(folder, { recursive: true });
  for (const [i, { edited, ...rest }] of views.entries()) {
    const view = { ...rest, size: [1512, 1134], samples: 96 }, honest = await drawPhoto(page, spec, view);
    writeFileSync(join(folder, `${i + 1}.jpg`), edited ? await editWindowOut(page, spec, view, honest) : honest);
  }
  await close();
  const about = { id, ...words, drawn: true, note: "A computer-drawn room, not a real listing.", truth: { width: spec.width, ceiling: spec.height }, lens_degrees: views[0].degrees, edited: views.map((v) => Boolean(v.edited)) };
  writeFileSync(join(folder, "about.json"), JSON.stringify(about, null, 2) + "\n");
}
