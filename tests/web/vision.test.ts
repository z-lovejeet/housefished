/** The fallback chain, with fake Groq and Gemini servers. No key and no network needed. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { VisionChain } from "../../lib/vision/chain.ts";
import { gemini } from "../../lib/vision/gemini.ts";
import { groq } from "../../lib/vision/groq.ts";
import { chainFromEnv } from "../../lib/vision/index.ts";
import { sameThing } from "../../lib/vision/tasks.ts";
import type { Photo } from "../../lib/vision/types.ts";

const PHOTO: Photo = { mime: "image/jpeg", base64: "UEhPVE8=" };
const PAIR = [PHOTO, PHOTO];
const TASK = sameThing("window");
const NO = JSON.stringify({ what_you_see: "plain wall", answer: "no" });
const VISITOR = { visitorPhotos: true };

const groqSays = (text: string) => Response.json({ choices: [{ message: { content: text } }] });
const geminiSays = (text: string) => Response.json({
  steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text }] }],
});

/** A fake server that counts its calls and keeps the last request. */
function server(reply: (signal: AbortSignal) => Response | Promise<Response>) {
  const log = { calls: 0, body: {} as Record<string, unknown>, headers: {} as Record<string, string> };
  const doFetch = (async (_url: unknown, init: RequestInit) => {
    log.calls += 1;
    log.body = JSON.parse(String(init.body));
    log.headers = init.headers as Record<string, string>;
    return reply(init.signal!);
  }) as typeof fetch;
  return { log, doFetch };
}

function setup(first: Parameters<typeof server>[0], second: Parameters<typeof server>[0], paid = true) {
  const a = server(first), b = server(second);
  return { chain: new VisionChain([groq("k1", a.doFetch), gemini("k2", paid, b.doFetch)]), a: a.log, b: b.log };
}

test("uses Groq when it works and leaves Gemini alone", async () => {
  const { chain, a, b } = setup(() => groqSays(NO), () => geminiSays(NO));
  const out = await chain.ask(PAIR, TASK, VISITOR);
  assert.deepEqual(out, { state: "answered", value: { answer: "no", whatYouSee: "plain wall" }, by: "Groq", attempts: [] });
  assert.deepEqual([a.calls, b.calls], [1, 0]);
});

const hang = (signal: AbortSignal) => new Promise<Response>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
const failures: [string, Parameters<typeof server>[0], string][] = [
  ["free limit reached", () => new Response("", { status: 429, headers: { "retry-after": "30" } }), "quota"],
  ["server error", () => new Response("", { status: 503 }), "down"],
  ["no connection", () => { throw new TypeError("fetch failed"); }, "down"],
  ["wrong key", () => new Response("", { status: 401 }), "key"],
  ["too slow", hang, "timeout"],
  ["broken JSON", () => groqSays('{"answer": "n'), "bad_answer"],
  ["empty answer", () => groqSays(""), "bad_answer"],
  ["JSON null", () => Response.json(null), "bad_answer"],
  ["answer outside the allowed words", () => groqSays('{"answer":"maybe","what_you_see":"x"}'), "bad_answer"],
];
for (const [name, reply, kind] of failures) {
  test(`moves on to Gemini: ${name}`, async () => {
    const { chain } = setup(reply, () => geminiSays(NO));
    // Keeps Node running while the timeout signal, which doesn't do so by itself, counts down.
    const alive = setInterval(() => {}, 1000);
    const out = await chain.ask(PAIR, TASK, { ...VISITOR, timeoutMs: 100 });
    clearInterval(alive);
    assert.equal(out.state, "answered");
    assert.equal(out.state === "answered" && out.by, "Gemini");
    assert.deepEqual(out.attempts, [{ provider: "Groq", failed: kind }]);
  });
}

test("keeps \"can't tell\" and never shops around for another answer", async () => {
  const { chain, b } = setup(() => groqSays('{"answer":"cant_tell","what_you_see":"curtain"}'), () => geminiSays(NO));
  const out = await chain.ask(PAIR, TASK, VISITOR);
  assert.equal(out.state === "answered" && out.value.answer, "cant_tell");
  assert.equal(b.calls, 0);
});

test("a free Gemini key never receives a visitor's photo, even when Groq is down", async () => {
  const { chain, b } = setup(() => new Response("", { status: 503 }), () => geminiSays(NO), false);
  const out = await chain.ask(PAIR, TASK, VISITOR);
  assert.deepEqual(out, { state: "unavailable", attempts: [{ provider: "Groq", failed: "down" }, { provider: "Gemini", failed: "private_photo" }] });
  assert.equal(b.calls, 0);
  const ours = await chain.ask(PAIR, TASK, { visitorPhotos: false });
  assert.equal(ours.state === "answered" && ours.by, "Gemini");
});

test("says unavailable when everything fails", async () => {
  const { chain } = setup(() => new Response("", { status: 503 }), () => new Response("", { status: 500 }));
  assert.equal((await chain.ask(PAIR, TASK, VISITOR)).state, "unavailable");
});

test("rests a provider after its limit, then tries it again", async () => {
  let full = true;
  const { chain, a } = setup(() => (full ? new Response("", { status: 429, headers: { "retry-after": "30" } }) : groqSays(NO)), () => geminiSays(NO));
  let clock = 0;
  const ask = () => chain.ask(PAIR, TASK, { ...VISITOR, now: () => clock });
  await ask();
  clock = 29_000;
  assert.deepEqual((await ask()).attempts, [{ provider: "Groq", failed: "resting" }]);
  assert.equal(a.calls, 1);
  full = false;
  clock = 31_000;
  const out = await ask();
  assert.equal(out.state === "answered" && out.by, "Groq");
});

test("sends more photos than Groq allows to Gemini", async () => {
  const { chain, a } = setup(() => groqSays(NO), () => geminiSays(NO));
  const out = await chain.ask([...PAIR, ...PAIR], TASK, VISITOR);
  assert.equal(out.state === "answered" && out.by, "Gemini");
  assert.equal(a.calls, 0);
});

test("requests carry the photos, the strict format and the privacy setting", async () => {
  const { chain, a, b } = setup(() => new Response("", { status: 503 }), () => geminiSays(NO));
  await chain.ask(PAIR, TASK, VISITOR);
  const groqBody = JSON.stringify(a.body), geminiBody = JSON.stringify(b.body);
  assert.equal(groqBody.split(PHOTO.base64).length - 1, 2);
  assert.equal(geminiBody.split(PHOTO.base64).length - 1, 2);
  assert.match(groqBody, /"strict":true/);
  assert.equal(b.body.store, false);
  assert.equal(a.headers.Authorization, "Bearer k1");
  assert.equal(b.headers["x-goog-api-key"], "k2");
});

test("with no keys the chain is simply unavailable, and a Gemini key counts as free unless marked paid", async () => {
  assert.deepEqual(await chainFromEnv({}).ask(PAIR, TASK, VISITOR), { state: "unavailable", attempts: [] });
  const out = await chainFromEnv({ GEMINI_API_KEY: "k" }).ask(PAIR, TASK, VISITOR);
  assert.deepEqual(out.attempts, [{ provider: "Gemini", failed: "private_photo" }]);
});
