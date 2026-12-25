import type { Marks } from "../room/types.ts";
import { DownloadBroke } from "./download.ts";
import type { FromWorker, Measured, Model, ToWorker } from "./messages.ts";
import { readNotes } from "./notes.ts";
import { findStar, STAR_SIDE } from "./star.ts";

/** What to tell the visitor while they wait. `share` runs from 0 to 1. */
export type Progress = { step: "downloading"; share: number } | { step: "measuring" };

export interface OpenPhoto {
  photo: ImageBitmap;
  /** A smaller copy to show, without the hidden data phones add. */
  picture: Blob;
  marks: Marks;
  /** Focal length as a share of the photo's diagonal, if the file says so. */
  lens: number | null;
}

let worker: Worker | null = null, last = 0, careful = false;

/** The longest side of the copy we show and turn into the 3D room, in pixels. */
const SHOWN = 1600;

/** The accurate model is loaded, so there is no need for a quick look first. */
export const carefulIsReady = () => careful;

/** Opens a photo the right way up, and reads what the file and the picture say about how it was made. */
export async function openPhoto(file: Blob): Promise<OpenPhoto> {
  const photo = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => { throw new Error("Your browser can’t open this file as a photo. Try a JPG or PNG, or a screenshot of it."); });
  if (Math.min(photo.width, photo.height) < 200) throw new Error("This picture is too small to measure. Use one at least 200 pixels wide and high.");
  const notes = readNotes(new Uint8Array(await file.arrayBuffer()));
  return { photo, picture: await copy(photo, SHOWN).canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 }), marks: { star: lookForStar(photo), ai: notes.ai, software: notes.software }, lens: notes.lens };
}

function copy(photo: ImageBitmap, longSide: number): OffscreenCanvasRenderingContext2D {
  const k = Math.min(1, longSide / Math.max(photo.width, photo.height)), canvas = new OffscreenCanvas(Math.round(photo.width * k), Math.round(photo.height * k)), c = canvas.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  c.drawImage(photo, 0, 0, canvas.width, canvas.height);
  return c;
}

function lookForStar(photo: ImageBitmap): Marks["star"] {
  const c = copy(photo, STAR_SIDE), { width: w, height: h } = c.canvas, { data } = c.getImageData(0, 0, w, h);
  return findStar(Float32Array.from({ length: w * h }, (_, i) => (data[i * 4]! + data[i * 4 + 1]! + data[i * 4 + 2]!) / 3), w, h);
}

/** The accurate model is a big download. It starts by itself only on computers with a graphics chip that can run it, and never if the visitor saves data. */
export async function canStartCareful(): Promise<boolean> {
  const { gpu, connection, deviceMemory = 8 } = navigator as { gpu?: { requestAdapter(): Promise<unknown> }; connection?: { saveData?: boolean }; deviceMemory?: number };
  if (connection?.saveData || deviceMemory < 8 || !matchMedia("(pointer: fine)").matches) return false;
  return Boolean(await gpu?.requestAdapter().catch(() => null));
}

/** Measures one photo in the background, on this device. The model is downloaded the first time. */
export async function measurePhoto({ photo, lens }: OpenPhoto, model: Model, tell: (progress: Progress) => void): Promise<Measured> {
  worker ??= new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const id = ++last, here = worker, mine = await createImageBitmap(photo); // the worker takes its copy with it
  return new Promise((done, fail) => {
    const finish = () => { here.removeEventListener("message", hear); here.removeEventListener("error", broke); };
    const broke = () => { finish(); [worker, careful] = [null, false]; fail(new Error("Your browser couldn’t start the depth model.")); };
    const hear = ({ data }: MessageEvent<FromWorker>) => {
      if (data.id !== id) return;
      if (data.kind === "downloading") tell({ step: "downloading", share: data.share });
      else if (data.kind === "measuring") tell({ step: "measuring" });
      else if (data.kind === "done") { finish(); careful ||= model === "careful"; done(data.measured); }
      else { finish(); console.error(data.why); fail(data.download ? new DownloadBroke("The download broke off. Check your connection and try again. It carries on where it stopped.") : new Error("Your browser couldn’t run the depth model on this photo.")); }
    };
    here.addEventListener("message", hear);
    here.addEventListener("error", broke);
    here.postMessage({ id, model, photo: mine, lens } satisfies ToWorker, [mine]);
  });
}
