/**
 * Uses the site the way a visitor would, in the installed Chrome, at desktop and phone size.
 * Run: npm run test:site                                  checks http://localhost:3210
 *      npm run test:site -- http://localhost:3000 shots   checks another address and saves screenshots in the folder "shots"
 */
import { once } from "node:events";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { chromium, devices } from "playwright-core";

const [url = "http://localhost:3210", shots] = process.argv.slice(2);
const root = resolve(import.meta.dirname, "../.."), saved = (name) => JSON.parse(readFileSync(join(root, "eval", `${name}.json`), "utf8"));
if (shots) mkdirSync(shots, { recursive: true });

const results = [];
const check = (name, ok, extra = "") => { results.push(ok); console.log(ok ? "PASS" : "FAIL", name, ok ? "" : extra); };
const picture = (target, name, options) => shots && target.screenshot({ path: join(shots, `${name}.png`), ...options });
const DESKTOP = { viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] };
const { defaultBrowserType: _, ...PHONE } = devices["iPhone 15"];

async function open(browser, options, state = "ready") {
  const page = await (await browser.newContext(options)).newPage(), problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text().slice(0, 200)));
  await page.goto(url);
  await page.waitForSelector(`.stage[data-state="${state}"]`, { timeout: 30_000 });
  return { page, problems };
}

/** The three measurements drawn over the room: its width, and the gap on each side of the bed. */
const label = (page, name) => page.locator(".label").nth(["width", "left", "right"].indexOf(name))
  .evaluate((e) => ({ text: e.textContent, on: e.style.visibility === "visible", x: e.getBoundingClientRect().x }));
const bedLanded = (page) => page.waitForFunction(() => [...document.querySelectorAll(".label")].slice(1).some((e) => e.style.visibility === "visible"), null, { timeout: 15_000 });
/** The mouse can only reach what's inside the window, and using the controls may have scrolled the page. */
const showStage = (page) => page.locator(".stage").evaluate((e) => e.scrollIntoView({ block: "start", behavior: "instant" }));
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

async function room(browser) {
  const { page, problems } = await open(browser, DESKTOP);
  await picture(page, "desktop-photo");
  await bedLanded(page);
  await picture(page, "desktop-bed");
  check("the room opens up and the bed lands by itself", (await label(page, "width")).on);

  await page.locator(".slide input").focus();
  await page.keyboard.press("Home");
  await page.waitForTimeout(300);
  check("the keyboard slides the bed to the left wall", !(await label(page, "left")).on && (await label(page, "right")).on);

  const verdict = page.locator(".verdict"), before = await verdict.textContent();
  await page.getByRole("button", { name: /US queen/ }).click();
  check("a bigger bed changes the answer", (await verdict.textContent()) !== before && /about \d+ cm on each side/.test(await verdict.textContent()));

  await showStage(page);
  const box = await page.locator(".stage canvas").boundingBox(), start = await label(page, "width"), [x, y] = [box.x + box.width / 2, box.y + 200];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 160, y, { steps: 8 });
  await page.mouse.up();
  let moved = 0;
  for (let tries = 0; tries < 20 && moved <= 15; tries++) {
    await page.waitForTimeout(250);
    moved = Math.abs((await label(page, "width")).x - start.x);
  }
  check("dragging turns the room", moved > 15, `${moved} px`);

  await page.getByRole("button", { name: "What you’d see" }).click();
  await page.waitForTimeout(1900);
  await picture(page, "desktop-eyes");
  const chosen = page.getByRole("button", { name: "The photo" });
  await chosen.click();
  await page.waitForTimeout(2200);
  const [text, back] = await chosen.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
  check("the chosen button stays readable under the pointer", text === "rgb(253, 253, 250)" && back === "rgb(29, 43, 51)", `${text} on ${back}`);
  check("the plain photo shows no measurements", !(await label(page, "width")).on && !(await label(page, "right")).on);
  await tapeMeasure(page);
  await listingSize(page);
  check("desktop: nothing sticks out sideways", (await sideways(page)) <= 0);
  check("desktop: no errors", !problems.length, problems.join(" | "));
}

/** The tape: both ends can be dragged, tapped and moved with the keyboard, and the distance follows. */
async function tapeMeasure(page) {
  await page.getByRole("button", { name: "Tape measure" }).click();
  await showStage(page);
  const read = () => page.locator(".tape output").textContent(), first = await read(), end = page.getByRole("button", { name: "First end of the tape" }), box = await end.boundingBox();
  check("the tape starts with a length", /^about (\d\.\d m|\d+ cm)$/.test(first), first);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 180, box.y - 40, { steps: 5 });
  const magnified = await page.locator(".magnifier").isVisible();
  await page.mouse.up();
  const dragged = await read();
  check("dragging an end changes the length, with a magnifier while you drag", dragged !== first && magnified && !(await page.locator(".magnifier").count()), `${first} then ${dragged}`);
  await end.focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press("Shift+ArrowLeft");
  check("the keyboard moves an end too", (await read()) !== dragged && /Nine times out of ten/.test(await page.locator(".caption").textContent()));
  await picture(page, "desktop-tape");
  await knownLength(page);
}

/** Tell it that the door is 2.03 m high, and the whole room changes. */
async function knownLength(page) {
  const box = await page.locator(".tape").boundingBox(), size = () => page.locator(".size").textContent(), use = page.getByRole("button", { name: "Use this length" }), field = page.locator(".known-length input");
  const put = async (name, x, y) => {
    const end = await page.getByRole("button", { name }).boundingBox();
    await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + x * box.width, box.y + y * box.height, { steps: 5 });
    await page.mouse.up();
  };
  await field.fill("2.03");
  await use.click();
  check("a known length that isn't upright is turned down", /upright/.test(await page.locator("#known-problem").textContent()), await page.locator("#known-problem").textContent());
  await put("First end of the tape", 0.775, 0.305);
  await put("Second end of the tape", 0.765, 0.842);
  const before = await size();
  await use.click();
  check("a known door height corrects the room", (await size()) !== before && (await page.locator(".tape output").textContent()) === "2.03 m" && /measured against your 2\.03 m/.test(await page.locator(".known-length").textContent()), `${before} then ${await size()}`);
  await page.getByRole("button", { name: "Undo" }).click();
  check("and it can be undone", (await size()) === before);
}

/** What the listing says, against what the photo shows, and the message that follows from it. */
async function listingSize(page) {
  const say = async (words) => { await page.locator("#claim").fill(words); return page.locator(".checks [role=status]").first().textContent(); };
  check("a listing that promises too much is called out", /doesn’t fit/.test(await say("6.5m x 7.0m")) && /The listing says 6\.5 × 7\.0 m, but/.test(await page.locator(".checks blockquote").textContent()));
  check("a size that fits is accepted, in feet too", /One side fits/.test(await say("9'6\" x 12'0\"")));
  check("words without a size get a hint", /can’t find a size/.test(await say("lovely sunny room")));
}

async function photoCheck(browser) {
  const { page, problems } = await open(browser, DESKTOP), section = page.locator("#photos");
  await page.getByRole("link", { name: "Photo check" }).click();
  await page.waitForFunction(() => document.querySelectorAll('.ring[data-seen="true"]').length === 2, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1800);
  await picture(section, "desktop-photos");
  check("both spots get circled", (await page.locator('.ring[data-seen="true"]').count()) === 2);
  check("the page says we made the edit ourselves", /We painted over the door in photo 2 ourselves/.test(await section.textContent()));
  check("the spot is shown straight on from both photos", (await page.locator(".straight img").evaluateAll((all) => all.filter((i) => i.naturalWidth > 100).length)) === 2);
  check("the photographers are credited", (await page.locator('a[href*="polyhaven.com"]').count()) > 0 && (await page.locator('a[href*="MuSHRoom"]').count()) > 0);
  check("the photo that can't be compared is shown, with the reason", /couldn’t compare photo 3/.test(await section.textContent()) && await page.locator(".skipped img").isVisible());
  await section.getByRole("button", { name: "Copy" }).click();
  check("the question is copied", (await page.evaluate(() => navigator.clipboard.readText())) === (await section.locator("blockquote").textContent()));
  check("nobody is accused", !/\b(fake|fraud|lied|lying|scam)\b/i.test(await page.locator("body").innerText()));

  // The numbers on the page must be the ones the tests saved. An old copy once slipped through on the preview server.
  const words = (await page.locator("#accuracy").innerText()).replace(/\s+/g, " "), real = saved("real_pairs"), drawn = saved("agree"), sizes = saved("real_sizes_browser"), small = saved("real_sizes_small"), star = saved("marks"), tape = sizes.tape.corners;
  const pairs = [...real.pairs, ...drawn.pairs], untouched = pairs.filter((p) => p.kind !== "edited"), alarms = untouched.filter((p) => p.false_alarms > 0).length;
  const caught = (d) => `${d.pairs.filter((p) => p.kind === "edited" && p.caught).length} of ${d.pairs.filter((p) => p.kind === "edited").length}`;
  const expected = [`tested ${real.pairs.length} pairs of photos from ${real.rooms.length} real rooms and ${drawn.pairs.length} pairs from 12 drawn rooms`, alarms ? `${alarms} false alarm` : "no false alarms", `on ${untouched.length} untouched pairs`,
    `caught ${caught(real)} doors`, `${caught(drawn)} windows`, `half of the ${Object.keys(sizes.side.room_errors_pct).length} rooms`, `within ${sizes.side.gate.median_error_pct}% of the truth. The worst was ${sizes.side.gate.worst_error_pct}% off`,
    `within ${sizes.height.gate.median_error_pct}%, the worst ${sizes.height.gate.worst_error_pct}% off`, `in ${sizes.side.range.truth_inside_range} of ${sizes.side.range.photos} photos`, `typically ${small.side.gate.median_error_pct}% off, and ${small.side.gate.worst_error_pct}% in the worst room`,
    `${sizes.far.gate.median_error_pct}% for half of ${Object.keys(sizes.far.room_errors_pct).length} rooms, and ${sizes.far.gate.worst_error_pct}% off in the worst`, `typically ${tape.median_error_pct}% off over ${tape.tapes.toLocaleString("en")} random distances in ${tape.rooms} real rooms`,
    `from ${sizes.side.with_known_length.same_photos_without.median_error_pct}% to ${sizes.side.with_known_length.all.median_error_pct}% for side walls`, `it found ${star.stars_found.toLocaleString("en")} of ${star.stars_pasted.toLocaleString("en")}`];
  check("the numbers match the saved test results", expected.every((e) => words.includes(e)), `missing: ${expected.filter((e) => !words.includes(e)).join(", ")}`);
  await picture(page.locator("#accuracy"), "desktop-accuracy");
  check("photo check: no errors", !problems.length, problems.join(" | "));
}

/** A visitor's own photo. The models run in the page, and the photo must never be sent anywhere. A quick look comes first, then the accurate model. */
async function ownPhoto(browser, how) {
  const { page, problems } = await open(browser, DESKTOP), sent = [], graphics = how === "graphics chip", accurate = 240_000;
  page.on("request", (r) => { if (r.method() !== "GET" || (new URL(r.url()).origin !== new URL(url).origin && !/^(blob|data):/.test(r.url()))) sent.push(`${r.method()} ${r.url().slice(0, 80)}`); });
  await page.getByRole("button", { name: "Check your own photo" }).click();
  const tab = await page.getByRole("button", { name: "Check your own photo" }).evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
  check(`own photo (${how}): the chosen tab stays readable under the pointer`, tab.join() === "rgb(29, 43, 51),rgb(253, 253, 250)", tab.join(" on "));
  await page.locator("input.file").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a photo") });
  check(`own photo (${how}): a file that isn't a photo gets a helpful message`, /isn’t a photo/.test(await page.locator('.own [role="alert"]').textContent()));
  let start = Date.now();
  const took = (what) => console.log(`     own photo (${how}): ${((Date.now() - start) / 1000).toFixed(1)} s from click to ${what}`);
  await page.getByRole("button", { name: "Try a picture made by AI" }).click();
  await page.waitForSelector('.stage[data-state="ready"]', { timeout: 120_000 });
  took("the quick look");
  check(`own photo (${how}): no empty labels in the 3D room`, await page.locator(".label").evaluateAll((all) => all.every((e) => e.style.visibility !== "visible" || e.textContent.length > 3)));
  check(`own photo (${how}): says that this is only a quick look`, /quick look/i.test(await page.locator(".better").textContent()));
  check(`own photo (${how}): the browser really has ${graphics ? "a" : "no"} graphics chip to offer`, (await page.evaluate(async () => Boolean(await navigator.gpu?.requestAdapter().catch(() => null)))) === graphics);
  if (!graphics) {
    check("without a graphics chip the big download waits for a click", await page.locator(".better button").isVisible());
    await page.locator(".better button").click();
  }
  await page.waitForFunction(() => !document.querySelector(".better") && document.querySelector('.stage[data-state="ready"]'), null, { timeout: accurate });
  took("the accurate result");
  const words = await page.locator(".test").innerText();
  check(`own photo (${how}): a photo from the doorway gets a width, a ceiling and a length`, /About \d\.\d m[\s\S]*Nine times out of ten/.test(words) && (words.match(/about \d\.\d m \(/g) ?? []).length >= 2, words.slice(0, 500));
  check(`own photo (${how}): the AI star is pointed out, and the message asks about it`, /looks like the mark that Google’s Gemini app/.test(words) && /mark that AI tools put on pictures/.test(words));
  check(`own photo (${how}): the page says the room isn't real`, /made this picture for us/.test(words));
  await page.waitForTimeout(5000);
  await picture(page.locator(".test"), `desktop-own-${how}`);
  start = Date.now();
  const before = await page.locator(".size").textContent();
  await page.locator("input.file").setInputFiles(join(root, "samples/empty-bedroom/1.jpg"));
  await page.waitForFunction(() => /wasn’t sent anywhere/.test(document.querySelector(".block")?.textContent ?? ""), null, { timeout: 60_000 });
  took("the result for a second photo");
  check(`own photo (${how}): a second photo goes straight to the accurate model`, !(await page.locator(".better").count()) && (await page.locator(".size").textContent().catch(() => "")) !== before);
  check(`own photo (${how}): an ordinary photo has no AI mark, and the page says what that means`, /That proves nothing/.test(await page.locator(".checks").innerText()));
  check(`own photo (${how}): nothing was sent anywhere`, !sent.length, sent.join(", "));
  check(`own photo (${how}): no errors`, !problems.filter((p) => !/onnxruntime|execution provider|node assignments|WebGPU Context Provider/i.test(p)).length, problems.join(" | "));
}

/**
 * Bad Wi-Fi. A stand-in for the site cuts the line every few megabytes, then it's dead for a while, then it comes back.
 * The big download has to survive that without fetching anything twice, and the page has to say what is going on.
 */
async function badLine(browser) {
  let line = "shaky", big = 0;
  const all = JSON.parse(readFileSync(join(root, "lib/measure/large.json"), "utf8")).bytes;
  const middle = createServer(async (ask, reply) => {
    const heavy = ask.url.includes("/large-depth/"), cut = () => reply.socket?.resetAndDestroy();
    if (heavy && line === "dead") return cut();
    const answer = await fetch(new URL(ask.url, url), { headers: { "accept-encoding": "identity", ...(ask.headers.range && { range: ask.headers.range }) } });
    reply.writeHead(answer.status, Object.fromEntries([...answer.headers].filter(([name]) => !/^(connection|keep-alive|transfer-encoding)$/.test(name))));
    reply.setMaxListeners(0); // the pauses below add one each
    let left = heavy ? 9_000_000 : Infinity;
    for await (const chunk of answer.body ?? []) {
      if (heavy && line === "dead") return cut();
      const bit = chunk.subarray(0, left);
      left -= bit.length;
      if (heavy) big += bit.length;
      if (!reply.write(bit)) await Promise.race([once(reply, "drain"), once(reply, "close")]);
      if (left <= 0) return setTimeout(cut, 30);
      if (reply.destroyed) return;
    }
    reply.end();
  });
  middle.listen(0);
  await once(middle, "listening");
  const page = await (await browser.newContext(DESKTOP)).newPage(), share = () => page.evaluate(() => document.querySelector(".better progress")?.value ?? 0);
  const reaches = (value) => page.waitForFunction((v) => (document.querySelector(".better progress")?.value ?? 0) >= v, value, { timeout: 60_000 });
  await page.goto(`http://localhost:${middle.address().port}`);
  await page.getByRole("button", { name: "Check your own photo" }).click();
  await page.getByRole("button", { name: "Try a picture made by AI" }).click();
  await reaches(0.1);
  await page.locator("input.file").setInputFiles(join(root, "samples/empty-bedroom/1.jpg"));
  await page.waitForFunction(() => document.querySelector('.stage[data-state="ready"]') && document.querySelector(".better progress") && !/made this picture/.test(document.querySelector(".test").textContent), null, { timeout: 60_000 });
  await reaches(0.1).catch(() => {});
  check("bad line: a second photo doesn't start the big download again", (await share()) >= 0.1, String(await share()));
  await reaches(0.4);
  line = "dead";
  await page.waitForFunction(() => /broke off/.test(document.querySelector(".better")?.textContent ?? ""), null, { timeout: 90_000 }).catch(() => {});
  const said = await page.locator(".better").innerText();
  check("bad line: the page says that the download broke off, not that the device can't do it", /download of the accurate model broke off/.test(said) && !/device/.test(said), said);
  await picture(page.locator(".test"), "desktop-own-broken");
  line = "shaky";
  await page.getByRole("button", { name: "Carry on where it stopped" }).click();
  await reaches(0.3).catch(() => {});
  check("bad line: it carries on where it stopped", (await share()) >= 0.3, String(await share()));
  await page.waitForFunction(() => !document.querySelector(".better") && document.querySelector('.stage[data-state="ready"]'), null, { timeout: 120_000 });
  check("bad line: the accurate result still arrives", /About \d\.\d m/.test(await page.locator(".test").innerText()));
  check("bad line: almost nothing is downloaded twice", big < all * 1.3, `${Math.round(big / 1e6)} MB sent for ${Math.round(all / 1e6)} MB`);
  console.log(`     bad line: ${Math.round(big / 1e6)} MB sent for a model of ${Math.round(all / 1e6)} MB`);
  await page.context().close();
  middle.close();
  middle.closeAllConnections();
}

async function phone(browser) {
  const { page, problems } = await open(browser, PHONE);
  await bedLanded(page);
  await picture(page, "phone-bed");
  const box = await page.locator(".stage").boundingBox(), touch = await page.context().newCDPSession(page);
  await picture(page.locator(".test"), "phone-test");
  await touch.send("Input.synthesizeScrollGesture", { x: box.x + 150, y: box.y + 250, yDistance: -260, gestureSourceType: "touch", speed: 900 });
  check("phone: swiping up on the room scrolls the page", (await page.evaluate(() => scrollY)) > 150);
  check("phone: nothing sticks out sideways", (await sideways(page)) <= 0, `${await sideways(page)} px`);
  const small = await page.evaluate(() => [...document.querySelectorAll("button, input, nav a")].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 24).map((e) => e.textContent || e.type));
  check("phone: every control is big enough to tap", !small.length, small.join(", "));
  await page.locator("#accuracy").evaluate((e) => e.scrollIntoView({ behavior: "instant" }));
  await page.waitForTimeout(2500);
  check("phone: photos you jump past still get their circles", (await page.locator('.ring[data-seen="true"]').count()) === 2);
  await picture(page, "phone-full", { fullPage: true });
  check("phone: no errors", !problems.length, problems.join(" | "));
}

async function lessMotion(browser) {
  const { page } = await open(browser, { viewport: { width: 1100, height: 800 }, reducedMotion: "reduce" }), start = Date.now();
  await bedLanded(page);
  check("less-motion setting: jumps straight to the result", Date.now() - start < 2600, `${Date.now() - start} ms`);
}

async function no3d(browser) {
  const { page } = await open(browser, { viewport: { width: 1100, height: 800 } }, "failed");
  check("without 3D: the photo and the sizes still work", (await page.locator(".stage img").isVisible()) && /about \d\.\d m/.test(await page.locator(".size").textContent()));
}

const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const blind = await chromium.launch({ channel: "chrome", args: ["--disable-gpu", "--disable-3d-apis"] });
const slow = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--disable-features=WebGPU,WebGPUService"] });
try {
  await Promise.all([room(browser), photoCheck(browser), phone(browser), lessMotion(browser), no3d(blind)]);
  await ownPhoto(browser, "graphics chip");
  await ownPhoto(slow, "processor only");
  if (/^https?:\/\/(localhost|127\.)/.test(url)) await badLine(browser);
} finally {
  await browser.close();
  await blind.close();
  await slow.close();
}
console.log(`${results.filter(Boolean).length} of ${results.length} passed`);
process.exit(results.length && results.every(Boolean) ? 0 : 1);
