import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const site = JSON.parse(readFileSync("site.json", "utf8"));
const base = process.env.TEST_URL || "http://localhost:3000";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
page.setDefaultTimeout(6000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const btn = (name) => page.getByRole("button", { name, exact: true });
const click = (name) => btn(name).click();
const input = (name) => page.getByLabel(name, { exact: true });
const text = (t) => page.getByText(t, { exact: true }).first().waitFor();
const capture = async (name) => {
  await page.evaluate(() => document.fonts.ready);
  assert.ok(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth + 1),
    name + " overflow",
  );
  await page.screenshot({ path: "test-results/" + name + ".png" });
};
const login = async (email) => {
  await click("Sign in");
  await input("Email address").fill(email);
  await click("Continue");
  await page.getByText(/Use demo code/).click();
  await click("Verify and sign in");
  // An account that already agreed isn't asked again.
  await btn("Account").waitFor();
  const agreed = (await (await page.request.get(base + "/api/state")).json())
    .account.accepted;
  if (agreed === site.policyDate) return;
  await text("Terms and privacy");
  assert.ok(await btn("Agree and continue").isDisabled());
  await capture("agreement");
  await page.getByRole("dialog").getByRole("checkbox").check();
  await click("Agree and continue");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await btn("Account").waitFor();
};
mkdirSync("test-results", { recursive: true });
try {
  const r = await (await page.request.get(base + "/api/health")).json();
  assert.equal(r.demo, true);
  for (const p of [
    "privacy",
    "terms",
    "refunds",
    "lifetime",
    "acceptable-use",
    "status",
    "support",
  ]) {
    const r = await page.goto(base + "/" + p + "/");
    assert.equal(r.status(), 200);
    await page.waitForLoadState("networkidle");
    await capture(p);
    await page.setViewportSize({ width: 375, height: 810 });
    await capture(p + "-mobile");
    await page.setViewportSize({ width: 1280, height: 820 });
  }
  const msg = "Help with sample order " + Date.now();
  await page.getByRole("combobox").selectOption("Privacy request");
  await input("Reply email").fill("student@example.com");
  await input("Message").fill(msg);
  await click("Send request");
  await text("Request received");
  await page.goto(base);
  await page.waitForLoadState("networkidle");
  await text("Got it");
  await page.setViewportSize({ width: 375, height: 812 });
  await capture("notice-mobile");
  await page.setViewportSize({ width: 1280, height: 820 });
  await click("Got it");
  await page.reload();
  await page.waitForLoadState("networkidle");
  assert.equal(await btn("Got it").count(), 0);
  await login("admin@example.com");
  await page.getByText("Admin panel", { exact: true }).click();
  await text(msg);
  await capture("ops");
  await page
    .getByRole("row")
    .filter({ hasText: msg })
    .getByText("Resolve")
    .click();
  await text("Change saved.");
  await page.getByText("My codes", { exact: true }).first().click();
  await click("Sign out");
  const customer = "customer-" + Date.now() + "@example.com";
  await login(customer);
  await page.getByText("View plans").first().click();
  await click("Get Starter");
  assert.ok(await btn("Simulate purchase").isDisabled());
  await page.getByRole("checkbox").check();
  await click("Simulate purchase");
  await page.getByText("New code", { exact: true }).click();
  await input("Destination URL").fill("example.net/menu");
  await input("Code name").fill("Lunch specials");
  await input("Folder").fill("Cafe");
  await click("Create editable QR");
  await text("Your editable QR");
  const printed = await page.locator("dialog small").innerText();
  const [png] = await Promise.all([
    page.waitForEvent("download"),
    btn("Download QR code").last().click(),
  ]);
  await png.saveAs("test-results/printed.png");
  await click("Close");
  await text("Lunch specials");
  await capture("owner");
  await page.setViewportSize({ width: 375, height: 812 });
  await capture("owner-mobile");
  await click("Archive code");
  await click("Archived");
  await text("Lunch specials");
  await click("Restore code");
  await click("Show current");
  await input("Search codes").fill("missing");
  await text("No matching codes.");
  await input("Search codes").fill("specials");
  await click("Duplicate code");
  assert.equal(await input("Code name").inputValue(), "Lunch specials copy");
  await page.locator(".navEnd a").click();
  await click("Account");
  await text("Purchases");
  await click("Close");
  await page.getByText("View plans").first().click();
  await click("Upgrade to Pro");
  await text("US$30 once");
  await page.getByRole("checkbox").check();
  await click("Simulate purchase");
  await text("Create editable QR");
  // The admin looks up that customer and saves a case file.
  await page.getByText("My codes", { exact: true }).first().click();
  await click("Sign out");
  await login("admin@example.com");
  await page.getByText("Admin panel", { exact: true }).click();
  await input("Find a person or code").fill(customer);
  await click("Search");
  await click(customer);
  const box = page.getByRole("checkbox", { name: /Lunch specials/ });
  assert.equal(await box.isChecked(), false);
  await click("Back to people");
  // A tilted phone photo of the printed code finds the same account.
  const shot = await browser.newPage({
    viewport: { width: 2400, height: 1800 },
  });
  const photo = async (src, name) => {
    await shot.setContent(
      `<body style="margin:0;background:linear-gradient(120deg,#8d7a63,#4b4238)"><div style="position:absolute;left:900px;top:600px;padding:50px;background:#f4efe4;transform:perspective(1400px) rotateY(18deg) rotate(11deg);box-shadow:0 30px 80px #000"><img width="420" src="${src}"><p style="font:30px serif">Menu</p></div></body>`,
    );
    await shot.waitForTimeout(200);
    await shot.screenshot({ path: name, type: "jpeg", quality: 60 });
  };
  const data = (file) =>
    "data:image/png;base64," + readFileSync(file).toString("base64");
  await photo(data("test-results/printed.png"), "test-results/photo.jpg");
  await photo("", "test-results/nocode.jpg");
  await shot.close();
  const picture = input("Find with a QR picture");
  await picture.setInputFiles("test-results/nocode.jpg");
  await page.getByText(/No QR code found in this picture/).waitFor();
  await picture.setInputFiles("test-results/photo.jpg");
  await box.waitFor();
  assert.equal(await box.isChecked(), true);
  assert.equal(await input("Find a person or code").inputValue(), printed);
  await input("Fill in the link from a QR picture").setInputFiles(
    "test-results/photo.jpg",
  );
  await page.waitForFunction(
    (link) => document.getElementById("moderation").value === link,
    printed,
  );
  await page.getByRole("button", { name: /Show history of Lunch/ }).click();
  await page
    .getByRole("region", { name: "Change history" })
    .getByText("Created", { exact: true })
    .waitFor();
  await input("Case or warrant number, or the reason").fill("TEST 27-1");
  await capture("people-mobile");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator(".people").screenshot({ path: "test-results/people.png" });
  await page.locator(".ops").screenshot({ path: "test-results/panel.png" });
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    click("Save case file (1 code)"),
  ]);
  assert.equal(file.suggestedFilename(), "qrpact-case-TEST-27-1.html");
  await file.saveAs("test-results/case.html");
  const saved = await browser.newPage({
    viewport: { width: 900, height: 1200 },
  });
  await saved.goto("file://" + process.cwd() + "/test-results/case.html");
  await saved.getByText(customer).first().waitFor();
  await saved.screenshot({ path: "test-results/case.png", fullPage: true });
  await saved.close();
  await page.reload();
  await page.getByText("saved case file: TEST 27-1").first().waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Policies, support, operator access, dashboard, archives, search, duplication, upgrade and mobile widths passed.",
  );
} catch (e) {
  console.log((await page.locator("body").innerText()).slice(0, 1300));
  throw e;
} finally {
  await browser.close();
}
