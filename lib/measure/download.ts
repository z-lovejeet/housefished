/**
 * Fetches the models in a way that survives bad Wi-Fi. The accurate one is 201 MB, and on a shaky line a download that size rarely comes through in one go.
 * So nothing that has arrived is thrown away: after a break, each part carries on where it stopped, even if the visitor has to press the button again.
 */
import large from "./large.json" with { type: "json" };
import type { Model } from "./messages.ts";

export interface Part { url: string; bytes: number }

/** How long to put up with a bad line. */
export interface Patience {
  /** Milliseconds without a single byte before a line counts as broken. */
  quiet: number;
  /** Milliseconds to wait after a break. It doubles with every break in a row, up to eight times as long. */
  pause: number;
  /** This many breaks in a row without anything new, and we stop. */
  tries: number;
}

/** The download failed, not the visitor's device. Trying again carries on from what is already here. */
export class DownloadBroke extends Error {}

/** The big model is cut into parts of this size. See tools/export_large.py. */
const PART = 24_000_000;
export const FILES: Record<Model, Part[]> = {
  quick: [{ url: "/models/small-depth.onnx", bytes: 27_057_914 }],
  careful: Array.from({ length: large.parts }, (_, i) => ({ url: `/models/large-depth/${i + 1}.bin?v=${large.version}`, bytes: Math.min(PART, large.bytes - i * PART) })),
};

const PATIENT: Patience = { quiet: 20_000, pause: 1000, tries: 6 };
/** Parts on their way at the same time. A finished part is safe in the browser's own store, so it's better to finish some than to have all of them half done. */
const TOGETHER = 3;
/** Answers that can be different a moment later: too slow, too early, too many requests. Any other 4xx means that the file isn't there. */
const PASSING = [408, 416, 425, 429];

/** Everything that has arrived so far, by address. */
const here = new Map<string, Uint8Array[]>();
const sizeOf = (chunks: Uint8Array[] = []) => chunks.reduce((n, c) => n + c.length, 0);

/** Fetches all parts and puts them together. `tell` hears how much has arrived, from 0 to 1. */
export async function download(parts: Part[], tell: (share: number) => void, patience: Patience = PATIENT): Promise<Uint8Array> {
  const bytes = parts.reduce((n, p) => n + p.bytes, 0), loaded = parts.map((p) => sizeOf(here.get(p.url)));
  const share = () => tell(Math.min(1, loaded.reduce((a, b) => a + b, 0) / bytes));
  const waiting = [...parts.entries()], enough = new AbortController();
  const lane = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const [i, part] = next;
      await fetchPart(part, patience, enough.signal, (n) => { loaded[i] = n; share(); });
    }
  };
  share();
  const lanes = Array.from({ length: TOGETHER }, lane);
  try {
    await Promise.all(lanes);
  } catch (error) { // one part can't be had, so the others stop too, before anybody tries again
    enough.abort();
    await Promise.allSettled(lanes);
    throw error;
  }
  const whole = new Uint8Array(bytes);
  let at = 0;
  for (const { url } of parts) {
    for (const chunk of here.get(url)!) { whole.set(chunk, at); at += chunk.length; }
    here.delete(url);
  }
  return whole;
}

async function fetchPart({ url, bytes }: Part, { quiet, pause, tries }: Patience, enough: AbortSignal, tell: (loaded: number) => void): Promise<void> {
  const chunks = here.get(url) ?? [];
  here.set(url, chunks);
  let size = sizeOf(chunks), best = size, why: unknown;
  const startOver = () => { chunks.length = 0; size = 0; };
  for (let breaks = 0; size !== bytes;) {
    if (enough.aborted) throw new DownloadBroke("another part couldn't be fetched");
    const line = new AbortController(), hangUp = () => line.abort();
    let clock = setTimeout(hangUp, quiet);
    enough.addEventListener("abort", hangUp);
    try {
      const reply = await fetch(url, { signal: line.signal, ...(size && { headers: { Range: `bytes=${size}-` } }) });
      if (reply.status >= 400 && reply.status < 500 && !PASSING.includes(reply.status)) throw new DownloadBroke(`${url} isn't there (${reply.status})`);
      if (reply.status === 416) startOver();
      if (!reply.ok || !reply.body) throw new Error(`the host answered ${reply.status}`);
      if (size && !carriesOn(reply, size, bytes)) startOver(); // this host only sends whole files
      const reader = reply.body.getReader();
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        clearTimeout(clock);
        clock = setTimeout(hangUp, quiet);
        chunks.push(chunk.value);
        size += chunk.value.length;
        tell(size);
      }
      why = `${size} of ${bytes} bytes arrived`;
    } catch (error) {
      if (error instanceof DownloadBroke) throw error;
      why = error;
    } finally {
      clearTimeout(clock);
      enough.removeEventListener("abort", hangUp);
    }
    if (size === bytes) return;
    if (size > bytes) startOver(); // not our file, for example the log-in page of a hotel's Wi-Fi
    breaks = size > best ? 0 : breaks + 1;
    best = Math.max(best, size);
    if (breaks >= tries) throw new DownloadBroke(`${url} broke off for good at ${size} of ${bytes} bytes: ${why instanceof Error ? why.message : why}`);
    if (!enough.aborted) await new Promise<void>((done) => { setTimeout(done, pause * Math.min(8, 2 ** breaks)); enough.addEventListener("abort", () => done(), { once: true }); });
  }
}

/** Is this answer the rest of the same file, from the right place on? */
function carriesOn(reply: Response, from: number, bytes: number): boolean {
  const [, start, total] = /^bytes (\d+)-\d+\/(\d+|\*)$/.exec(reply.headers.get("content-range") ?? "") ?? [];
  return reply.status === 206 && Number(start) === from && (total === "*" || Number(total) === bytes);
}
