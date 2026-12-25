import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { download, DownloadBroke, FILES, type Part } from "../../lib/measure/download.ts";

const QUICK = { quiet: 300, pause: 5, tries: 4 };
const made = (bytes: number, seed: number) => Uint8Array.from({ length: bytes }, (_, i) => (i * 31 + (i >> 9) * 7 + seed) & 255);

/** What goes wrong with one request: nothing, the line breaks after some bytes, it goes silent after some bytes, or the host answers with an error. */
type Trouble = null | { cutAfter: number } | { silentAfter: number } | { status: number };

/** A small web host with a bad line. It counts what it sends, and how many requests it serves at the same time. */
async function host(t: TestContext, files: Uint8Array[], trouble: (part: number, nth: number, from: number) => Trouble, pieces = true) {
  const log: { part: number; from: number }[] = [], seen = files.map(() => 0);
  let sent = 0, now = 0, most = 0;
  const server = createServer(async (ask, reply: ServerResponse) => {
    const part = Number(/\d+/.exec(ask.url!)![0]), file = files[part]!, wish = pieces ? /bytes=(\d+)-/.exec(ask.headers.range ?? "") : null, from = wish ? Number(wish[1]) : 0;
    const wrong = trouble(part, seen[part]!++, from), rest = file.subarray(from);
    log.push({ part, from });
    most = Math.max(most, ++now);
    if (wrong && "status" in wrong) { reply.writeHead(wrong.status).end("no"); return; }
    reply.writeHead(wish ? 206 : 200, { "content-length": rest.length, ...(wish && { "content-range": `bytes ${from}-${file.length - 1}/${file.length}` }) });
    const until = wrong ? ("cutAfter" in wrong ? wrong.cutAfter : wrong.silentAfter) : rest.length, piece = 40_000;
    for (let at = 0; at < Math.min(until, rest.length) && !reply.destroyed; at += piece) {
      const bit = rest.subarray(at, Math.min(at + piece, until));
      sent += bit.length;
      if (at + piece >= rest.length) now--; // the last piece: from here on the visitor may ask for the next part
      await new Promise<void>((done) => reply.write(bit, () => setTimeout(done, 1)));
    }
    if (!wrong) reply.end();
    else if ("cutAfter" in wrong) setTimeout(() => reply.socket?.resetAndDestroy(), 10);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => new Promise<void>((done) => { server.close(() => done()); server.closeAllConnections(); }));
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { parts: files.map((file, i): Part => ({ url: `${address}/${i}.bin`, bytes: file.length })), log, sent: () => sent, most: () => most };
}

const whole = (files: Uint8Array[]) => Buffer.concat(files);
const same = (got: Uint8Array, files: Uint8Array[]) => assert.ok(Buffer.from(got).equals(whole(files)), "the file arrived changed");
const size = (files: Uint8Array[]) => files.reduce((n, f) => n + f.length, 0);

test("a line that keeps breaking off loses nothing: every part carries on where it stopped", async (t) => {
  const files = [made(900_000, 1), made(700_000, 2), made(500_000, 3)], site = await host(t, files, () => ({ cutAfter: 200_000 })), shares: number[] = [];
  const got = await download(site.parts, (share) => shares.push(share), QUICK);
  same(got, files);
  assert.ok(site.sent() < size(files) * 1.5, `sent ${site.sent()} bytes for a file of ${size(files)}`);
  assert.ok(shares.every((s, i) => !i || s >= shares[i - 1]!), "the progress went backwards");
  assert.equal(shares.at(-1), 1);
});

test("a line that goes silent is given up, and the rest is asked for again", { timeout: 5000 }, async (t) => {
  const files = [made(400_000, 4)], site = await host(t, files, (_, nth) => (nth < 2 ? { silentAfter: 120_000 } : null));
  same(await download(site.parts, () => {}, QUICK), files);
  assert.deepEqual(site.log.map((l) => l.from), [0, 120_000, 240_000]);
});

test("a host that can't send only the rest still works", async (t) => {
  const files = [made(300_000, 5)], site = await host(t, files, (_, nth) => (nth < 2 ? { cutAfter: 150_000 } : null), false);
  same(await download(site.parts, () => {}, QUICK), files);
});

test("a host that is busy for a moment is asked again, but a missing file fails at once", async (t) => {
  const files = [made(100_000, 6)], busy = await host(t, files, (_, nth) => (nth < 3 ? { status: 503 } : null));
  same(await download(busy.parts, () => {}, QUICK), files);
  const gone = await host(t, files, () => ({ status: 404 }));
  await assert.rejects(download(gone.parts, () => {}, QUICK), DownloadBroke);
  assert.equal(gone.log.length, 1);
});

test("when the line stays dead it says that the download broke off, and the next try carries on from there", async (t) => {
  let fixed = false;
  const files = [made(600_000, 7), made(600_000, 8)], site = await host(t, files, (_, nth) => (fixed ? null : { cutAfter: nth ? 0 : 280_000 }));
  await assert.rejects(download(site.parts, () => {}, QUICK), DownloadBroke);
  const asked = site.log.length, shares: number[] = [];
  await new Promise((done) => setTimeout(done, 400));
  assert.equal(site.log.length, asked, "it still asks for files after giving up");
  fixed = true;
  same(await download(site.parts, (share) => shares.push(share), QUICK), files);
  assert.ok(shares[0]! > 0.1, `started again at ${shares[0]}`);
  assert.ok(site.sent() < size(files) * 1.5, `sent ${site.sent()} bytes for files of ${size(files)}`);
});

test("only a few parts travel at the same time, so that a break costs little", async (t) => {
  const files = Array.from({ length: 9 }, (_, i) => made(120_000, 10 + i)), site = await host(t, files, () => null);
  same(await download(site.parts, () => {}, QUICK), files);
  assert.ok(site.most() <= 3, `${site.most()} at once`);
});

test("the list of model files matches the files that go online", () => {
  const folder = join(import.meta.dirname, "../../public"), sizes = [...FILES.quick, ...FILES.careful].map(({ url, bytes }) => [url, bytes, statSync(join(folder, url.split("?")[0]!)).size]);
  for (const [url, said, real] of sizes) assert.equal(said, real, String(url));
  assert.equal(readdirSync(join(folder, "models/large-depth")).filter((f) => /^\d+\.bin$/.test(f)).length, FILES.careful.length);
});
