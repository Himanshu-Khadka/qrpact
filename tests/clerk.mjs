// Run against a local Worker. Exercise the actual React SDK and QRpact UI,
// replacing Clerk's hosted script and the API responses with offline fixtures.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = new URL(process.env.TEST_URL || "http://localhost:8787");
assert.equal(base.hostname, "localhost");
const host = "clerk.qrpact.khadkahimanshu.com.np";
const pk = "pk_live_" + Buffer.from(host + "$").toString("base64url");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 810 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.hostname === host && url.pathname.endsWith("/clerk.browser.js")) {
      return route.fulfill({
        contentType: "application/javascript",
        headers: { "access-control-allow-origin": "*" },
        body: `
        const user = localStorage.fixture ? {id:"user_test"} : null;
        const session = user ? {id:"sess_test",user,status:"active",getToken:async()=>"test-bearer",lastActiveToken:{jwt:{claims:{sub:user.id,sid:"sess_test",sts:"active"}}}} : null;
        const state = {client:{sessions:session?[session]:[]},session,user,organization:null};
        window.Clerk = {
          ...state,loaded:true,status:"ready",isSignedIn:!!user,__internal_lastEmittedResources:state,
          addListener(cb,options){if(!options?.skipInitialEmit)cb(state); return ()=>{}},
          on(evt,cb,options){if(evt==="status" && options?.notify)cb("ready")},off(){},
          mountSignIn(el){el.textContent="Sign in fixture"},unmountSignIn(){},
          mountSignUp(el){el.textContent="Sign up fixture"},unmountSignUp(){},
          mountUserButton(el){el.textContent="Profile"},unmountUserButton(){},
          async signOut(){localStorage.removeItem("fixture")}
        };`,
      });
    }
    if (url.origin !== base.origin) return route.abort();
    if (url.pathname === "/api/auth")
      return route.fulfill({ json: { publishableKey: pk, demo: false } });
    if (url.pathname === "/api/state") {
      const account =
        req.headers().authorization === "Bearer test-bearer"
          ? { email: "owner@example.org", plan: 0 }
          : null;
      return route.fulfill({
        json: { account, codes: [], orders: [], demo: false, sales: 10 },
      });
    }
    return route.continue();
  });
  await page.goto(new URL("/sign-up/", base).href);
  await page.getByText("Sign up fixture").waitFor();
  await page.goto(base.href);
  await page.getByRole("button", { name: "Dynamic QR" }).click();
  await page.getByLabel("Destination URL").fill("https://example.org/menu");
  await page.getByRole("button", { name: "Get Starter" }).click();
  await page.getByText("Sign in fixture").waitFor();
  await page.evaluate(() => localStorage.setItem("fixture", "1"));
  await page.goto(new URL("/?signed-in=1", base).href);
  await page.getByText("Starter plan", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  assert.equal(
    await page.getByLabel("Destination URL").inputValue(),
    "https://example.org/menu",
  );
  await page.getByRole("link", { name: "My codes" }).first().click();
  await page.getByText(/owner@example.org/).waitFor();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.getByRole("button", { name: "Get Starter" }).waitFor();
  assert.equal(
    await page.evaluate(() => localStorage.getItem("fixture")),
    null,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Clerk UI fixture passed with draft and plan restoration, authenticated dashboard and sign-out.",
  );
} finally {
  await browser.close();
}
