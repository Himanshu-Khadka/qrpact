import { chromium } from "playwright";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log(e));
page.on("console", (e) => {
  if (e.type() === "error") console.log(e.text());
});
await page.goto(process.env.TEST_URL || "http://localhost:3000");
await page.waitForLoadState("networkidle");
for (const [width, height] of [
  [1440, 960],
  [390, 1000],
  [1280, 800],
  [820, 920],
  [320, 900],
]) {
  await page.setViewportSize({ width, height });
  console.log(width, await page.evaluate(() => document.body.scrollWidth));
  await page.screenshot({ path: "test-results/" + width + ".png" });
}
await browser.close();
