/**
 * Measures one photo on the visitor's own device. The photo never leaves it: only the model is downloaded, once.
 * It runs beside the page, so the page stays smooth while it works.
 */
import * as ort from "onnxruntime-web/webgpu";
import { colours, mix, modelSize, PATCH, toRaw } from "./depth.ts";
import type { FromWorker, ToWorker } from "./messages.ts";
import { FIXED_LENS, findLens, LENS_TRUST, seenWalls } from "./walls.ts";

const MODEL = "/models/small-depth.onnx", MODEL_BYTES = 27e6;
const scope = self as unknown as { onmessage: ((event: MessageEvent<ToWorker>) => void) | null; postMessage(message: FromWorker, move?: Transferable[]): void };

let session: Promise<ort.InferenceSession> | null = null;

async function download(id: number): Promise<Uint8Array> {
  const reply = await fetch(MODEL);
  if (!reply.ok || !reply.body) throw new Error(`the depth model didn't download (${reply.status})`);
  const total = Number(reply.headers.get("content-length")) || MODEL_BYTES, reader = reply.body.getReader(), parts: Uint8Array[] = [];
  let loaded = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    parts.push(part.value);
    loaded += part.value.length;
    scope.postMessage({ id, kind: "downloading", share: Math.min(1, loaded / total) });
  }
  const whole = new Uint8Array(loaded);
  let at = 0;
  for (const part of parts) { whole.set(part, at); at += part.length; }
  return whole;
}

async function start(id: number): Promise<ort.InferenceSession> {
  const model = await download(id);
  ort.env.logLevel = "error";
  const graphics = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (await graphics?.requestAdapter().catch(() => null)) {
    try {
      return await ort.InferenceSession.create(model, { executionProviders: ["webgpu"] });
    } catch (error) {
      console.warn("The graphics chip can't run the model, so the processor will.", error);
    }
  }
  return ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
}

async function measure({ id, photo }: ToWorker): Promise<void> {
  session ??= start(id).catch((error: unknown) => { session = null; throw error; });
  const model = await session, [w, h] = modelSize(photo.width, photo.height);
  scope.postMessage({ id, kind: "measuring" });
  const canvas = new OffscreenCanvas(w, h), c = canvas.getContext("2d", { willReadFrequently: true })!;
  c.imageSmoothingQuality = "high";
  c.drawImage(photo, 0, 0, w, h);
  photo.close();
  const [rows, columns] = [h / PATCH, w / PATCH], input = colours(c.getImageData(0, 0, w, h).data, w, h);
  const answer = await model.run({
    photo: new ort.Tensor("float32", input, [1, 3, h, w]),
    rows: new ort.Tensor("float32", mix(rows), [rows, mix(rows).length / rows]),
    columns: new ort.Tensor("float32", mix(columns), [columns, mix(columns).length / columns]),
  });
  const raw = toRaw(await answer.metres!.getData() as Float32Array, w, h), lens = findLens(raw, w, h), squareCorners = lens.trust >= LENS_TRUST;
  const focal = squareCorners ? lens.focal : w / 2 / Math.tan((FIXED_LENS * Math.PI) / 360);
  scope.postMessage({ id, kind: "done", measured: { raw, width: w, height: h, focal, squareCorners, walls: seenWalls(raw, focal, w, h) } }, [raw.buffer as ArrayBuffer]);
}

scope.onmessage = ({ data }) => {
  measure(data).catch((error: unknown) => scope.postMessage({ id: data.id, kind: "failed", why: error instanceof Error ? error.message : String(error) }));
};
