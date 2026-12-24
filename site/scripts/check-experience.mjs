import puppeteer from "puppeteer";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { readFile } from "node:fs/promises";
import { preview } from "vite";
import { fileURLToPath } from "node:url";
const publicFile = (file) =>
  fileURLToPath(new URL("../public/" + file, import.meta.url));
const entries = JSON.parse(await readFile(publicFile("traces/index.json")));
const server = process.env.VESTIGO_URL
  ? null
  : await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url =
  process.env.VESTIGO_URL ||
  "http://127.0.0.1:" + server.httpServer.address().port;
let browser;
try {
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME || undefined,
    args: ["--disable-sync", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (req) => {
    if (
      req.method() !== "GET" ||
      (req.url().startsWith("http") &&
        new URL(req.url()).origin !== new URL(url).origin)
    )
      errors.push(req.method() + " " + req.url().split("?")[0]);
  });
  page.setDefaultTimeout(process.env.VESTIGO_URL ? 120000 : 15000);
  const shot = async (name) => {
    if (process.env.SHOTS)
      await page.screenshot({
        path: process.env.SHOTS + "/" + name + ".jpg",
        quality: 94,
      });
  };
  if (!process.env.VESTIGO_URL || process.env.COMPACT)
    await page.evaluateOnNewDocument((compact) => {
      Object.defineProperty(navigator, "connection", {
        value: { saveData: compact, downlink: 20 },
      });
    }, Boolean(process.env.COMPACT));
  await page.setViewport({ width: 1280, height: 760 });
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector(".decoded", {
    timeout: process.env.VESTIGO_URL ? 150000 : 30000,
  });
  if (process.env.COMPACT)
    assert(await page.$eval("video", (v) => v.src.startsWith("blob:")));
  if (!process.env.VESTIGO_URL)
    assert.equal(
      await page.$eval("video", (v) => v.videoWidth),
      process.env.COMPACT ? 768 : 1280,
    );
  await sleep(1100);
  await shot("welcome");
  await page.click(".enter");
  for (const time of [1, 4.4, 8, 14, 16.95, 18.85, 20.5, 21.65, 22.12, 22.38]) {
    await page.waitForFunction(
      (t) => document.querySelector("video")?.currentTime >= t,
      { timeout: process.env.VESTIGO_URL ? 150000 : 30000 },
      time,
    );
    if (time >= 18) assert(await page.$(".opening-live-stage"));
    await shot("flight" + time);
  }
  await page.waitForSelector(".opening", { hidden: true });
  await page.waitForSelector("#stage.ready");
  await shot("arrival");
  assert.equal(
    await page.$$eval(
      ".field-layer",
      (layers) =>
        layers.filter((layer) =>
          getComputedStyle(layer).backgroundImage.startsWith("url("),
        ).length,
    ),
    4,
  );
  assert.equal(await page.$$eval(".typed", (lines) => lines.length), 9);
  assert.equal(await page.$(".opening-live-stage"), null);
  assert.equal(await page.$eval("#ui", (ui) => ui.inert), false);
  assert.equal(await page.$$eval(".photo", (els) => els.length), 24);
  await page.click("#replay");
  await page.waitForSelector(".playing");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".opening", { hidden: true });
  await page.click("#replay");
  await page.waitForSelector(".skip");
  await page.click(".skip");
  await page.waitForSelector(".opening", { hidden: true });
  await page.click("#gallery button");
  await page.click("#gallery button:nth-child(2)");
  await page.waitForSelector("#details progress");
  await page.click("#details button");
  await page.waitForSelector("#details summary");
  assert.equal(
    await page.$eval("#answer", (el) => el.textContent),
    entries[1].value,
  );
  await page.click("#enlarge");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#viewer:not([open])");
  await page.emulateMediaFeatures([
    { name: "prefers-reduced-motion", value: "reduce" },
  ]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".photo");
  assert.equal(await page.$(".opening"), null);
  assert.equal(await page.$(".typed"), null);
  assert.equal(
    await page.$eval(
      ".field-layer",
      (layer) => getComputedStyle(layer).animationName,
    ),
    "none",
  );
  for (const [i, entry] of entries.entries()) {
    await page.evaluate(
      (i) => document.querySelectorAll(".photo")[i].click(),
      i,
    );
    await page.waitForSelector("#details summary");
    assert.equal(
      await page.$eval("#answer", (el) => el.textContent),
      entry.value || "No location claimed",
    );
    assert.equal(
      await page.$$eval("#details li", (els) => els.length),
      entry.steps,
    );
  }
  await page.setViewport({ width: 390, height: 844 });
  await page.click("#back");
  await page.click("#about");
  await page.waitForFunction(() =>
    document.querySelector("#metrics").textContent.includes("held-out"),
  );
  await page.keyboard.press("Escape");
  const input = await page.$("#file");
  await input.uploadFile(publicFile("regions.json"));
  await page.waitForSelector("#enlarge[hidden]");
  await input.uploadFile(publicFile(entries[0].photo.slice(1)));
  await page.waitForSelector(".region", { timeout: 190000 });
  await shot("model");
  console.log(
    "Device result",
    await page.$eval("#details", (el) => el.innerText),
  );
  await input.uploadFile(publicFile(entries[1].photo.slice(1)));
  await page.click("#back");
  await sleep(800);
  assert.equal(await page.$eval("#case", (e) => e.hidden), true);
  assert.deepEqual(errors, []);
  console.log(
    "Full playback, portal, replay, keyboard, rapid selection, 24 recordings, local model and cancellation passed.",
  );
} finally {
  await browser?.close();
  server?.httpServer.closeAllConnections();
  await server?.close();
}
