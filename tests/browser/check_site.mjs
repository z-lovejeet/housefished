/**
 * Uses the site the way a visitor would, in the installed Chrome, at desktop and phone size.
 * Run: npm run test:site                                  checks http://localhost:3210
 *      npm run test:site -- http://localhost:3000 shots   checks another address and saves screenshots in the folder "shots"
 */
import { mkdirSync, readFileSync } from "node:fs";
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
  check("a bigger bed changes the answer", (await verdict.textContent()) !== before && /cm on each side/.test(await verdict.textContent()));

  const box = await page.locator(".stage canvas").boundingBox(), start = await label(page, "width"), [x, y] = [box.x + box.width / 2, box.y + 200];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 160, y, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  check("dragging turns the room", Math.abs((await label(page, "width")).x - start.x) > 15);

  await page.getByRole("button", { name: "What your eyes would see" }).click();
  await page.waitForTimeout(1900);
  await picture(page, "desktop-eyes");
  const chosen = page.getByRole("button", { name: "Listing photo" });
  await chosen.click();
  await page.waitForTimeout(2200);
  const [text, back] = await chosen.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
  check("the chosen button stays readable under the pointer", text === "rgb(253, 253, 250)" && back === "rgb(29, 43, 51)", `${text} on ${back}`);
  check("the plain photo shows no measurements", !(await label(page, "width")).on && !(await label(page, "right")).on);
  check("desktop: nothing sticks out sideways", (await sideways(page)) <= 0);
  check("desktop: no errors", !problems.length, problems.join(" | "));
}

async function photoCheck(browser) {
  const { page, problems } = await open(browser, DESKTOP), section = page.locator("#photos");
  await page.locator(".warn").click();
  await page.waitForFunction(() => document.querySelectorAll('.ring[data-seen="true"]').length === 2, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1800);
  await picture(section, "desktop-photos");
  check("both spots get circled", (await page.locator('.ring[data-seen="true"]').count()) === 2);
  check("the page says we made the edit ourselves", /We painted over the window in photo 2 ourselves/.test(await section.textContent()));
  check("the photo that can't be compared is shown, with the reason", /couldn’t compare photo 3/.test(await section.textContent()) && await page.locator(".skipped img").isVisible());
  await page.getByRole("button", { name: "Copy question" }).click();
  check("the question is copied", (await page.evaluate(() => navigator.clipboard.readText())) === (await page.locator("blockquote").textContent()));
  check("nobody is accused", !/\b(fake|fraud|lied|lying|scam)\b/i.test(await page.locator("body").innerText()));

  // The numbers on the page must be the ones the tests saved. An old copy once slipped through on the preview server.
  const words = (await page.locator("#accuracy").innerText()).replace(/\s+/g, " "), { pairs } = saved("agree"), sizes = saved("drawn").facing.width;
  const honest = pairs.filter((p) => ["honest", "other_way"].includes(p.kind)), edited = pairs.filter((p) => p.kind === "edited"), alarms = honest.filter((p) => p.false_alarms > 0).length;
  const expected = [`tested ${pairs.length} pairs`, alarms ? `${alarms} false alarm` : "no false alarms", `on ${honest.length} honest pairs`,
    `caught ${edited.filter((p) => p.caught).length} of ${edited.length} missing windows`, `within ${sizes.median_error_pct}%`, `worst was ${sizes.worst_error_pct}%`];
  check("the numbers match the saved test results", expected.every((e) => words.includes(e)), `missing: ${expected.filter((e) => !words.includes(e)).join(", ")}`);
  await picture(page.locator("#accuracy"), "desktop-accuracy");
  check("photo check: no errors", !problems.length, problems.join(" | "));
}

async function phone(browser) {
  const { page, problems } = await open(browser, PHONE);
  await bedLanded(page);
  await picture(page, "phone-bed");
  const box = await page.locator(".stage").boundingBox(), touch = await page.context().newCDPSession(page);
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
  check("without 3D: the photo and the sizes still work", (await page.locator(".stage img").isVisible()) && /\d to \d\.\d m/.test(await page.locator(".size").textContent()));
}

const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const blind = await chromium.launch({ channel: "chrome", args: ["--disable-gpu", "--disable-3d-apis"] });
try {
  await Promise.all([room(browser), photoCheck(browser), phone(browser), lessMotion(browser), no3d(blind)]);
} finally {
  await browser.close();
  await blind.close();
}
console.log(`${results.filter(Boolean).length} of ${results.length} passed`);
process.exit(results.length && results.every(Boolean) ? 0 : 1);
