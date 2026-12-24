// Capture a reference for the native scene. The final film masks this
// texture before the live page is projected onto the moving display.
import fs from "node:fs/promises";
import puppeteer from "puppeteer";

const OUT = "media/ui.png";
// The laptop screen's own proportions, so nothing is stretched onto it.
const W = 1600;
const H = 1000;

const browser = await puppeteer.launch({
  headless: true,
  args: [
    "--use-gl=angle",
    "--use-angle=metal",
    "--enable-gpu",
    "--enable-unsafe-swiftshader",
    "--hide-scrollbars",
  ],
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.log("  page:", String(e).slice(0, 200)));

  await page.goto("http://localhost:5173/", {
    waitUntil: "networkidle2",
    timeout: 60_000,
  });

  await page.click(".skip");
  await page.waitForSelector("#stage.ready");
  await page.click("#pause");
  await page.evaluate(() => document.fonts.ready);
  await fs.mkdir("media", { recursive: true });
  await page.screenshot({ path: OUT });

  const stat = await fs.stat(OUT);
  console.log(`wrote ${OUT}  ${W}x${H}  ${(stat.size / 1e3).toFixed(0)} kB`);
} finally {
  await browser.close();
}
