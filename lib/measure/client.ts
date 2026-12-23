import type { FromWorker, Measured, ToWorker } from "./messages.ts";

/** What to tell the visitor while they wait. `share` runs from 0 to 1. */
export type Progress = { step: "downloading"; share: number } | { step: "measuring" };

let worker: Worker | null = null, last = 0;

/** The longest side of the copy we show and turn into the 3D room, in pixels. */
const SHOWN = 1600;

/** Opens a photo the right way up and makes a smaller copy of it, without the hidden data phones add. */
export async function openPhoto(file: Blob): Promise<{ photo: ImageBitmap; picture: Blob }> {
  const photo = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => { throw new Error("Your browser can’t open this file as a photo. Try a JPG or PNG, or a screenshot of it."); });
  if (Math.min(photo.width, photo.height) < 200) throw new Error("This picture is too small to measure. Use one at least 200 pixels wide and high.");
  const k = Math.min(1, SHOWN / Math.max(photo.width, photo.height)), canvas = new OffscreenCanvas(Math.round(photo.width * k), Math.round(photo.height * k)), c = canvas.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  c.drawImage(photo, 0, 0, canvas.width, canvas.height);
  return { photo, picture: await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 }) };
}

/** Measures one photo in the background, on this device. The model is downloaded the first time. */
export async function measurePhoto(photo: ImageBitmap, tell: (progress: Progress) => void): Promise<Measured> {
  worker ??= new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const id = ++last, here = worker;
  return new Promise((done, fail) => {
    const finish = () => { here.removeEventListener("message", hear); here.removeEventListener("error", broke); };
    const broke = () => { finish(); worker = null; fail(new Error("Your browser couldn’t start the depth model.")); };
    const hear = ({ data }: MessageEvent<FromWorker>) => {
      if (data.id !== id) return;
      if (data.kind === "downloading") tell({ step: "downloading", share: data.share });
      else if (data.kind === "measuring") tell({ step: "measuring" });
      else if (data.kind === "done") { finish(); done(data.measured); }
      else { finish(); console.error(data.why); fail(new Error("Your browser couldn’t run the depth model on this photo.")); }
    };
    here.addEventListener("message", hear);
    here.addEventListener("error", broke);
    here.postMessage({ id, photo } satisfies ToWorker, [photo]);
  });
}
