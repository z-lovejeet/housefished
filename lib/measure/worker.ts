/**
 * Measures one photo on the visitor's own device. The photo never leaves it: only the models are downloaded, once.
 * It runs beside the page, so the page stays smooth while it works.
 */
import * as ort from "onnxruntime-web/webgpu";
import { colours, EXTRA, mix, modelSize, PATCH, skyToFar, toRaw } from "./depth.ts";
import large from "./large.json" with { type: "json" };
import type { FromWorker, LensFrom, Measured, Model, ToWorker } from "./messages.ts";
import { FILM_DIAGONAL, readLens } from "./lens.ts";
import { seenWalls } from "./walls.ts";

const FILES: Record<Model, { parts: string[]; bytes: number }> = {
  quick: { parts: ["/models/small-depth.onnx"], bytes: 27_057_914 },
  careful: { parts: Array.from({ length: large.parts }, (_, i) => `/models/large-depth/${i + 1}.bin?v=${large.version}`), bytes: large.bytes },
};
/** Whatever lens a photo was taken with, the quick model draws the room as if it was about this one, in millimetres. See engine/small_depth.py. */
const SEES_THROUGH = 26;
const scope = self as unknown as { onmessage: ((event: MessageEvent<ToWorker>) => void) | null; postMessage(message: FromWorker, move?: Transferable[]): void };
const sessions = new Map<Model, Promise<ort.InferenceSession>>();

/** Fetches all parts side by side. A part that breaks off gets a second try. */
async function download(id: number, { parts, bytes }: { parts: string[]; bytes: number }): Promise<Uint8Array> {
  const loaded = parts.map(() => 0);
  const get = async (url: string, i: number): Promise<Uint8Array[]> => {
    const reply = await fetch(url);
    if (!reply.ok || !reply.body) throw new Error(`the depth model didn't download (${reply.status})`);
    const reader = reply.body.getReader(), chunks: Uint8Array[] = [];
    loaded[i] = 0;
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      chunks.push(chunk.value);
      loaded[i]! += chunk.value.length;
      scope.postMessage({ id, kind: "downloading", share: Math.min(1, loaded.reduce((a, b) => a + b) / bytes) });
    }
    return chunks;
  };
  const chunks = (await Promise.all(parts.map((url, i) => get(url, i).catch(() => get(url, i))))).flat(), whole = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const chunk of chunks) { whole.set(chunk, at); at += chunk.length; }
  return whole;
}

async function start(id: number, model: Model): Promise<ort.InferenceSession> {
  const file = await download(id, FILES[model]);
  scope.postMessage({ id, kind: "measuring" });
  ort.env.logLevel = "error";
  const graphics = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (await graphics?.requestAdapter().catch(() => null)) {
    try {
      return await ort.InferenceSession.create(file, { executionProviders: ["webgpu"] });
    } catch (error) {
      console.warn("The graphics chip can't run the model, so the processor will.", error);
    }
  }
  return ort.InferenceSession.create(file, { executionProviders: ["wasm"] });
}

async function measure({ id, model, photo, lens: known }: ToWorker): Promise<void> {
  if (!sessions.has(model)) sessions.set(model, start(id, model).catch((error: unknown) => { sessions.delete(model); throw error; }));
  const session = await sessions.get(model)!, [w, h] = modelSize(photo.width, photo.height), extra = EXTRA[model];
  if (model === "careful") { // from now on nobody needs the quick one
    void sessions.get("quick")?.then((quick) => quick.release()).catch(() => {});
    sessions.delete("quick");
  }
  scope.postMessage({ id, kind: "measuring" });
  const canvas = new OffscreenCanvas(w, h), c = canvas.getContext("2d", { willReadFrequently: true })!;
  c.imageSmoothingQuality = "high";
  c.drawImage(photo, 0, 0, w, h);
  photo.close();
  const [rows, columns] = [h / PATCH, w / PATCH], [forRows, forColumns] = [mix(rows, extra), mix(columns, extra)], input = colours(c.getImageData(0, 0, w, h).data, w, h);
  const answer = await session.run({
    photo: new ort.Tensor("float32", input, [1, 3, h, w]),
    rows: new ort.Tensor("float32", forRows, [rows, forRows.length / rows]),
    columns: new ort.Tensor("float32", forColumns, [columns, forColumns.length / columns]),
  });
  const read = async (name: string) => (await answer[name]!.getData()) as Float32Array;
  const { raw, sky } = model === "careful" ? skyToFar(await read("raw"), await read("sky")) : { raw: toRaw(await read("metres"), w, h), sky: null };
  const measured = read3D(model, raw, w, h, known);
  scope.postMessage({ id, kind: "done", measured: { ...measured, sky } }, [raw.buffer as ArrayBuffer]);
}

function read3D(model: Model, raw: Float32Array, width: number, height: number, known: number | null): Omit<Measured, "sky"> {
  const [focal, lensFrom] = lensOf(model, raw, width, height, known);
  return { model, raw, width, height, focal, lensFrom, walls: seenWalls(raw, focal, width, height) };
}

function lensOf(model: Model, raw: Float32Array, width: number, height: number, known: number | null): [number, LensFrom] {
  const diagonal = Math.hypot(width, height);
  if (model === "quick") return [(SEES_THROUGH / FILM_DIAGONAL) * diagonal, "guess"];
  if (known !== null) return [known * diagonal, "file"];
  const { focal, sure } = readLens(raw, width, height);
  return [focal, sure ? "corners" : "guess"];
}

scope.onmessage = ({ data }) => {
  measure(data).catch((error: unknown) => scope.postMessage({ id: data.id, kind: "failed", why: error instanceof Error ? error.message : String(error) }));
};
