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
  // Wi-Fi and contact codes are made without sending anything.
  const calls = [];
  const watch = (q) => q.url().includes("/api/") && calls.push(q.url());
  page.on("request", watch);
  await click("Remove");
  await click("File format: PDF");
  await page.locator(".menu button").nth(0).click();
  await click("Wi-Fi");
  await click("Download QR code");
  await text("Enter the network name.");
  await input("Network name").fill("Café; Guest");
  await input("Password").fill("pass:word1");
  assert.ok(!(await page.content()).includes("QR code for WIFI"));
  await page.screenshot({ path: out + "wifi.png" });
  await download("Download QR code", "wifi-code.png");
  decode("wifi-code.png", "WIFI:T:WPA;S:Café\\; Guest;P:pass\\:word1;;");
  await click("Contact");
  await input("First name").fill("Ana");
  await input("Phone").fill("+1 780 555 0100");
  await page.screenshot({ path: out + "contact.png", fullPage: true });
  await download("Download QR code", "contact-code.png");
  decode(
    "contact-code.png",
    "BEGIN:VCARD\r\nVERSION:3.0\r\nN:;Ana;;;\r\nFN:Ana\r\nTEL;TYPE=CELL:+17805550100\r\nEND:VCARD",
  );
  assert.deepEqual(calls, []);
  page.off("request", watch);
  await click("Dynamic QR");
  assert.equal(await page.locator(".kinds button").count(), 3);
  await input("Destination URL").fill(target);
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
  await click("Link history");
  await text("Link changed");
  await text("Every signature matches and no entry is missing.");
  await page.screenshot({ path: out + "history.png" });
  await download("Save signed record", "history.json");
  await click("Close");
  const verifyFile = async (content, heading) => {
    await input("Open history file").setInputFiles({
      name: "history.json",
      mimeType: "application/json",
      buffer: Buffer.from(content),
    });
    await page.getByRole("heading", { name: heading }).waitFor();
  };
  await page.goto(base + "/verify/");
  const saved = readFileSync(out + "history.json", "utf8");
  await verifyFile(saved, "Genuine and complete");
  await page.screenshot({ path: out + "verify.png", fullPage: true });
  await verifyFile(
    saved.replace("example.org/specials", "example.org/evil"),
    "Don’t rely on this file",
  );
  const cut = JSON.parse(saved);
  cut.records.shift();
  await verifyFile(JSON.stringify(cut), "Don’t rely on this file");
  await page.goto(base + "/#dashboard");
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
  await click("Wi-Fi");
  await page.screenshot({ path: out + "phone-wifi.png", fullPage: true });
  await click("Website");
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
