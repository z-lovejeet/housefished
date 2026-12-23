/** Makes every picture in docs/: how.jpg and thumbnail.jpg are drawn from the real samples, and the others are pictures of the site itself.
 * First: python -m tools.pictures.steps   Then, with the site open on port 3210: node tools/pictures/make.mjs */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";

const root = resolve(import.meta.dirname, "../.."), url = process.argv[2] ?? "http://localhost:3210";
const data = (file, type = "image/jpeg") => `data:${type};base64,${readFileSync(join(root, file)).toString("base64")}`;
const font = data("node_modules/@fontsource-variable/national-park/files/national-park-latin-wght-normal.woff2", "font/woff2");

const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 2 })).newPage();
await page.goto(url);
await page.waitForSelector('.stage[data-state="ready"]');
await page.waitForTimeout(6000);
const stage = await page.locator(".stage").boundingBox(); // only its middle, where the room is
const room = `data:image/png;base64,${(await page.screenshot({ clip: { x: stage.x + stage.width * 0.2, y: stage.y + 4, width: stage.width * 0.6, height: stage.height - 8 } })).toString("base64")}`;

/** The site as it is, in the README and the submission. */
const photograph = async (name, target) => { writeFileSync(join(root, "docs", name), await target.screenshot({ type: "jpeg", quality: 85, scale: "css" })); console.log(name); };
await photograph("bed.jpg", page.locator(".test"));
await page.locator("#photos").scrollIntoViewIfNeeded();
await page.waitForTimeout(3000);
await photograph("photos.jpg", page.locator("#photos"));
await photograph("accuracy.jpg", page.locator("#accuracy"));
await page.getByRole("button", { name: "Check your own photo" }).click();
await page.getByRole("button", { name: "Try a picture made by AI" }).click();
await page.waitForFunction(() => document.querySelector('.stage[data-state="ready"]') && !document.querySelector(".better"), null, { timeout: 240_000 });
await page.locator("#claim").fill("3.5 x 4.2 m");
await page.waitForTimeout(6000);
await photograph("own.jpg", page.locator(".test"));

const style = `@font-face { font-family: Park; src: url(${font}) format("woff2"); font-weight: 100 900; }
  * { box-sizing: border-box; margin: 0; } body { background: #d3ddd0; color: #1d2b33; font: 400 25px/1.35 Park; }
  h1 { font-size: 46px; font-weight: 700; letter-spacing: -0.02em; } h2 { font-size: 29px; font-weight: 700; line-height: 1.15; } img { display: block; object-fit: cover; }`;
const sofa = (name) => data(`public/samples/green-sofa/${name}`);
const step = (pictures, title, words) => `<section><div class="pics">${pictures.map((p) => `<img src="${p}">`).join("")}</div><h2>${title}</h2><p>${words}</p></section>`;
const spots = JSON.parse(readFileSync(join(root, "public/samples/green-sofa/listing.json"), "utf8")).pairs[0].findings.find((f) => f.state === "disagree").straight;

async function draw(name, width, height, html) {
  const sheet = await (await browser.newContext({ viewport: { width, height } })).newPage();
  await sheet.setContent(html);
  await sheet.evaluate(() => document.fonts.ready);
  await sheet.waitForTimeout(300);
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "docs", name), await sheet.screenshot({ type: "jpeg", quality: 88 }));
  console.log(name);
}

await draw("how.jpg", 1800, 1290, `<style>${style}
  main { padding: 46px 50px; } .row { display: grid; grid-template-columns: repeat(4, 1fr); border: 3px solid #1d2b33; background: #fdfdfa; margin: 18px 0 44px; }
  section { padding: 22px 22px 26px; border-left: 3px solid #1d2b33; } section:first-child { border: 0; } p { margin-top: 8px; }
  .pics { display: flex; gap: 10px; height: 255px; margin-bottom: 18px; } .pics img { flex: 1; min-width: 0; height: 100%; border: 2px solid #1d2b33; } .room img { border: 0; }</style>
  <main><h1>One photo: how big is the room?</h1><div class="row">
  ${step([data("public/samples/empty-bedroom/1.jpg")], "A listing photo", "It has no sizes in it, and doesn’t say which lens was used.")}
  ${step([data("public/how/depth.jpg")], "How far is every point?", "A depth model works it out. Yellow is near, dark is far.")}
  ${step([data("public/how/walls.jpg")], "Which lens, which walls?", "Only the right lens makes everything square. Cupboards and door frames don’t count as walls.")}
  ${step([room], "A size and a real bed", "With a range as wide as the mistakes we made on real rooms with known sizes.").replace("<section>", '<section class="room">')}
  </div><h1>Two photos: do they agree?</h1><div class="row">
  ${step([sofa("1.jpg"), sofa("2.jpg")], "Two photos of one room", "We painted over the door in the second one ourselves, to test it.")}
  ${step([data("public/how/cameras.jpg")], "Where did both cameras stand?", "Three methods each propose an answer. At least two must agree, or nothing is compared.")}
  ${step(spots.map(sofa), "The same spot, straight on", "If one shows a door and the other has hardly any edges left, something is missing.")}
  <section><h2 style="margin-top:8px">Three possible answers</h2><p style="margin-top:22px"><b style="color:#c4301c">These photos don’t agree.</b> With the evidence, and a question to ask.</p><p style="margin-top:22px"><b>Nothing here contradicts.</b> That doesn’t prove the photos are unedited.</p><p style="margin-top:22px"><b>Can’t tell.</b> If any step is unsure, it says so.</p></section>
  </div></main>`);

await draw("thumbnail.jpg", 1500, 1000, `<style>${style}
  main { height: 100%; display: grid; grid-template-columns: 610px 1fr; } .words { padding: 70px 0 60px 70px; display: flex; flex-direction: column; justify-content: space-between; }
  h1 { font-size: 118px; line-height: 0.96; letter-spacing: -0.03em; } b { font-size: 50px; } .sheet { margin: 60px 60px 60px 0; border: 5px solid #1d2b33; background: #fdfdfa; overflow: hidden; display: grid; place-items: center; }
  .sheet img { height: 104%; object-fit: cover; object-position: 53% 50%; width: 100%; }</style>
  <main><div class="words"><h1>The flat looked huge online.</h1><b>HouseFished</b></div><div class="sheet"><img src="${room}"></div></main>`);
await browser.close();
