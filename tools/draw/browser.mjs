/** Serves this repo on a free local port and opens it in the installed Chrome. */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright-core";

const bytes = (url) => Buffer.from(url.split(",")[1], "base64");

/** Draws one photo and returns the JPEG. */
export const drawPhoto = async (page, spec, view) => bytes(await page.evaluate(([s, v]) => window.draw(s, v), [spec, view]));

/** The same photo with the window edited out. Needs the honest JPEG. */
export const editWindowOut = async (page, spec, view, honest) =>
  bytes(await page.evaluate(([s, v, h]) => window.removeWindow(s, v, h), [spec, view, `data:image/jpeg;base64,${honest.toString("base64")}`]));

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json" };

export async function openDrawPage(root) {
  const server = createServer((req, res) => {
    const file = join(root, normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
    if (req.url === "/favicon.ico") return res.writeHead(204).end();
    if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--enable-unsafe-webgpu", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error("page error:", e.message));
  page.on("console", (m) => m.type() === "error" && console.error("console:", m.text()));
  await page.goto(`http://127.0.0.1:${server.address().port}/tools/draw/index.html`);
  await page.waitForFunction(() => window.ready, null, { timeout: 20000 });
  return { page, close: async () => { await browser.close(); server.close(); } };
}
