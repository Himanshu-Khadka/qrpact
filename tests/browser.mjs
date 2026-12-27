import { chromium } from "playwright";
import { PNG } from "pngjs";
import jsQR from "jsqr";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const base = process.env.TEST_URL || "http://localhost:3000";
const out = "test-results/";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.setDefaultTimeout(30000);
const errors = [];
page.on("pageerror", (e) => errors.push(e));
page.on("response", async (r) => {
  if (r.status() >= 400) console.log(r.url(), r.status());
});
const button = (name) => page.getByRole("button", { name, exact: true });
const click = (name) => button(name).click();
const input = (name) => page.getByLabel(name, { exact: true });
const text = (s) => page.getByText(s, { exact: true }).waitFor();
const download = async (name, filename) => {
  const [d] = await Promise.all([page.waitForEvent("download"), click(name)]);
  assert.match(d.suggestedFilename(), /^qrpact-/);
  await d.saveAs(out + filename);
};
const decode = (path, url) => {
  const png = PNG.sync.read(readFileSync(out + path));
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  assert.equal(code?.data, url);
  console.log("Decoded", path);
};
try {
  await page.goto(base);
  await page.waitForLoadState("networkidle");
  assert.match(await page.title(), /^QRpact /);
  assert.deepEqual(await page.locator(".brand").allTextContents(), [
    "QRpact",
    "QRpact",
  ]);
  assert.equal(
    (await (await page.request.get(base + "/api/state")).json()).demo,
    true,
  );
  const target = "https://example.org/menu?table=42&lang=en";
  await click("Download QR code");
  await text("Enter a valid website URL first.");
  await input("Destination URL").fill(target);
  await click("Purple");
  const logo = await page.locator(".brand img").first().screenshot();
  await input("Upload logo").setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: logo,
  });
  await text("Logo added");
  await download("Download QR code", "static.png");
  decode("static.png", target);
  await click("File format: PNG");
  await page.locator(".menu button").nth(1).click();
  await download("Download QR code", "static.svg");
  const svg = readFileSync(out + "static.svg", "utf8");
  assert.match(svg, /data:image\/png/);
  const png = await page.evaluate(async (svg) => {
    const i = new Image();
    i.src = "data:image/svg+xml," + encodeURIComponent(svg);
    await i.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 768;
    c.getContext("2d").drawImage(i, 0, 0, 768, 768);
    return c.toDataURL().split(",")[1];
  }, svg);
  const im = PNG.sync.read(Buffer.from(png, "base64"));
  assert.equal(
    jsQR(new Uint8ClampedArray(im.data), im.width, im.height)?.data,
    target,
  );
  console.log("Decoded static.svg");
  await click("File format: SVG");
  await page.locator(".menu button").nth(2).click();
  await download("Download QR code", "static.pdf");
  execFileSync("pdftoppm", [
    "-singlefile",
    "-png",
    out + "static.pdf",
    out + "pdf",
  ]);
  decode("pdf.png", target);
  await click("Dynamic QR");
  await click("See plans");
  await click("Get Pro");
  await input("Email address").fill("test-" + Date.now() + "@example.com");
  await click("Continue");
  await page.getByText(/Use demo code/).click();
  await click("Verify and sign in");
  await page.locator("dialog input[type=checkbox]").check();
  await click("Simulate purchase");
  await click("Create editable QR");
  await text("Your editable QR");
  const link = await page.locator("dialog small").innerText();
  await download("Download QR code", "dynamic.png");
  decode("dynamic.png", link);
  await click("Close");
  async function scan(url) {
    const r = await page.request.get(link, { maxRedirects: 0 });
    assert.equal(r.status(), 302);
    assert.equal(r.headers().location, url);
  }
  await scan(target);
  await click("Edit");
  await page.locator("dialog input").first().fill("example.org/specials");
  await click("Save changes");
  await text("https://example.org/specials");
  await scan("https://example.org/specials");
  await page.reload();
  await button("2 scans").waitFor();
  await page.screenshot({ path: out + "dashboard.png" });
  await click("2 scans");
  await text("2 total scans");
  await click("Close");
  await download("Export CSV", "backup.csv");
  const csv = readFileSync(out + "backup.csv", "utf8");
  assert.ok(csv.includes(link) && csv.includes("https://example.org/specials"));
  await click("Connect domain");
  await input("Subdomain").fill("qr.cafe.example.com");
  await click("Get DNS instructions");
  await page.getByText(/Demo only/).waitFor();
  await click("Close");
  await click("Sign out");
  await click("Report a link");
  await input("Suspicious URL").fill("https://unsafe.example.com");
  await input("What happened?").fill("Test report");
  await click("Submit report");
  await text("Report received");
  await click("Close");
  await page.setViewportSize({ width: 375, height: 812 });
  await input("Destination URL").fill("https://unsafe.example.com");
  await click("Download QR code");
  await text("This link was flagged as unsafe. Use another destination.");
  assert.deepEqual(errors, []);
  console.log("Browser flow passed");
} catch (e) {
  console.log(await page.locator("body").innerText());
  await page.screenshot({ path: out + "error.png" });
  throw e;
} finally {
  await browser.close();
}
