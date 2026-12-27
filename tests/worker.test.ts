import site from "../site.json";
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { sqlite } from "../lib/local";
import { handle, recheck } from "../worker";
import { type Env } from "../worker/services";
import { normalize, colors, darkEnough } from "../lib/shared";
const origin = "https://go.example.com";
const target = "https://shop.example.org/menu";
const design = { target, color: colors[0], logo: "" };
function setup() {
  const env: Env = {
    DB: sqlite(),
    APP_ORIGIN: "https://example.com",
    SHORT_ORIGIN: origin,
    SERVICE_KEY: "test",
  };
  function call(action: string, body?: object, cookie = "", demo = true) {
    const headers = {
      origin: env.APP_ORIGIN,
      "content-type": "application/json",
      cookie,
    };
    return handle(
      new Request(env.APP_ORIGIN + "/api/" + action, {
        method: body ? "POST" : "GET",
        headers,
        body: body
          ? JSON.stringify(
              action === "checkout"
                ? { accept: site.policyDate, ...body }
                : body,
            )
          : undefined,
      }),
      env,
      demo,
    );
  }
  async function login(email = "a@example.org", plan = 10) {
    const { otp } = await (await call("otp", { email })).json();
    const res = await call("verify", { email, otp });
    assert.equal(res.status, 200);
    assert.equal((await call("verify", { email, otp })).status, 401);
    const cookie = res.headers.get("set-cookie")!.split(";")[0];
    if (plan)
      assert.equal((await call("checkout", { plan }, cookie)).status, 200);
    return cookie;
  }
  async function scan(
    id: string,
    country = "CA",
    host = origin,
    method = "GET",
  ) {
    return handle(
      Object.assign(new Request(host + "/r/" + id, { method }), {
        cf: { country },
      }),
      env,
    );
  }
  return { env, call, login, scan };
}
test("public URLs and scannable colors", () => {
  for (const input of [
    "file:///a",
    "javascript:alert(1)",
    "http://user@www.example.org",
    "http://127.0.0.1",
    "not a link",
    "http://localhost",
  ])
    assert.equal(normalize(input), "");
  assert.equal(normalize("www.example.org"), "https://www.example.org/");
  assert.ok(colors.every(darkEnough));
  assert.equal(darkEnough("#ffffff"), false);
});
test("anonymous download quota, risk and report", async () => {
  const { call, env } = setup();
  assert.equal((await call("static", { target }, "", false)).status, 503);
  assert.equal(
    (await call("static", { target: "https://unsafe.example.com" })).status,
    422,
  );
  for (let i = 0; i < 23; i++)
    assert.equal((await call("static", design)).status, 200);
  assert.equal((await call("static", design)).status, 429);
  assert.equal(
    (await call("report", { link: target, reason: "test" })).status,
    200,
  );
  assert.equal(
    (await env.DB.prepare("SELECT count(*) n FROM reports").first<{
      n: number;
    }>())!.n,
    1,
  );
});
test("verified sessions, account isolation and atomic lifetime cap", async () => {
  const { call, login } = setup();
  assert.equal((await call("create", design)).status, 401);
  const free = await login("new@example.org", 0);
  assert.equal((await call("create", design, free)).status, 403);
  const cookie = await login();
  assert.equal(
    (await call("domain", { host: "qr.myshop.com" }, cookie)).status,
    403,
  );
  const rs = await Promise.all(
    Array.from({ length: 12 }, () => call("create", design, cookie)),
  );
  assert.equal(rs.filter((r) => r.status === 200).length, 10);
  assert.equal(rs.filter((r) => r.status === 409).length, 2);
  const { id } = await rs[0].json();
  const other = await login("b@example.org");
  assert.equal((await call("edit", { target, id }, other)).status, 404);
  assert.deepEqual(
    (await (await call("state", undefined, other)).json()).codes,
    [],
  );
  await call("logout", {}, cookie);
  assert.equal((await call("create", design, cookie)).status, 401);
});
test("printed link follows safe edits, counts only GETs by country and day", async () => {
  const { call, login, scan, env } = setup();
  const cookie = await login();
  const { id } = await (await call("create", design, cookie)).json();
  assert.equal((await scan(id, "US", "https://fake.example.org")).status, 404);
  assert.equal((await scan(id, "US", origin, "HEAD")).status, 302);
  const r = await scan(id);
  assert.equal(r.headers.get("Location"), target);
  assert.match(r.headers.get("cache-control")!, /no-store/);
  assert.equal(
    (await call("edit", { id, target: "unsafe.example.com" }, cookie)).status,
    422,
  );
  assert.equal((await scan(id)).headers.get("Location"), target);
  const next = "https://example.org/changed";
  await call("edit", { id, target: next }, cookie);
  assert.equal((await scan(id, "GB")).headers.get("location"), next);
  const scans = await (await call("stats", { id }, cookie)).json();
  assert.deepEqual(
    scans.map((s: { country: string; hits: number }) => [s.country, s.hits]),
    [
      ["CA", 2],
      ["GB", 1],
    ],
  );
  assert.equal(scans[0].day, new Date().toISOString().slice(0, 10));
  assert.deepEqual(Object.keys(scans[0]), ["code", "day", "country", "hits"]);
  await env.DB.prepare("DROP TABLE scans").run();
  assert.equal((await scan(id)).status, 302);
});
test("daily risk flags and clears a destination, provider failures retry", async (t) => {
  const { env, login, call, scan } = setup();
  const cookie = await login();
  const { id } = await (await call("create", design, cookie)).json();
  env.WEB_RISK_KEY = "test";
  let unsafe = true,
    fail = false;
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    assert.equal(url.searchParams.get("uri"), target);
    return fail
      ? new Response("", { status: 500 })
      : Response.json(unsafe ? { threat: { threatTypes: ["MALWARE"] } } : {});
  });
  const age = () => env.DB.prepare("UPDATE codes SET checked=0").run();
  await age();
  await recheck(env);
  assert.equal((await scan(id)).status, 403);
  fail = true;
  await age();
  await assert.rejects(recheck(env));
  assert.equal((await scan(id)).status, 403);
  fail = false;
  unsafe = false;
  await recheck(env);
  assert.equal((await scan(id)).status, 302);
});
test("signed live orders only, replays are idempotent", async () => {
  const { env, call, login } = setup();
  const email = "owner@example.org",
    cookie = await login(email, 0);
  Object.assign(env, {
    WEBHOOK_SECRET: "secret",
    STORE_ID: "1",
    STARTER_ID: "2",
    PRO_ID: "3",
  });
  const order = {
    meta: { event_name: "order_created", custom_data: { account: email } },
    data: {
      id: "42",
      type: "orders",
      attributes: {
        status: "paid",
        test_mode: true,
        store_id: 1,
        first_order_item: { variant_id: 3 },
      },
    },
  };
  function send(valid = true) {
    const body = JSON.stringify(order);
    const signature = createHmac("sha256", valid ? "secret" : "wrong")
      .update(body)
      .digest("hex");
    return handle(
      new Request(origin + "/api/webhook", {
        method: "POST",
        headers: { "x-signature": signature },
        body,
      }),
      env,
    );
  }
  assert.equal((await send(false)).status, 401);
  assert.equal((await send()).status, 400);
  order.data.attributes.test_mode = false;
  assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 200);
  assert.equal(
    (await (await call("state", undefined, cookie)).json()).account.plan,
    100,
  );
  assert.equal(
    (await env.DB.prepare("SELECT count(*) n FROM orders").first<{
      n: number;
    }>())!.n,
    1,
  );
});
test("custom paths require TXT proof and active TLS before printing", async (t) => {
  const { env, login, call, scan } = setup();
  const cookie = await login("p@example.org", 100),
    host = "qr.shop.example.org";
  Object.assign(env, { CF_TOKEN: "test", ZONE_ID: "test" });
  let proof = "",
    active = false;
  t.mock.method(globalThis, "fetch", async (url: string) =>
    url.includes("dns-query")
      ? Response.json({ Answer: [{ type: 16, data: JSON.stringify(proof) }] })
      : Response.json({
          result: {
            id: "id",
            hostname: host,
            status: "active",
            ssl: { status: active ? "active" : "pending" },
          },
        }),
  );
  const check = async () =>
    (await call("domain", { host }, cookie, false)).json();
  const dns = await check();
  proof = dns.proof;
  assert.equal(dns.record, "_qrpact." + host);
  assert.match(proof, /^qrpact=/);
  assert.ok(proof);
  assert.equal((await check()).active, false);
  const create = () => call("create", { ...design, custom: true }, cookie);
  assert.equal((await create()).status, 400);
  active = true;
  assert.equal((await check()).active, true);
  const { id } = await (await create()).json();
  assert.equal((await scan(id)).status, 404);
  assert.equal((await scan(id, "FR", "https://" + host)).status, 302);
});
test("production OTP delivery and checkout use the confirmed account, not client prices", async (t) => {
  const { env, call } = setup();
  Object.assign(env, {
    SALES: "starter",
    WEBHOOK_SECRET: "test",
    WEB_RISK_KEY: "test",
    RESEND_KEY: "email",
    EMAIL_FROM: "team@example.com",
    LEMON_KEY: "pay",
    STORE_ID: "5",
    STARTER_ID: "12",
    PRO_ID: "13",
  });
  const email = "owner@example.org";
  let secret = "";
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    const body = JSON.parse(String(opts.body));
    if (url.includes("resend.com")) {
      assert.deepEqual(body.to, [email]);
      assert.equal(body.subject, "Your QRpact sign-in code");
      secret = body.text.match(/\d{6}/)[0];
      return Response.json({ id: 1 });
    }
    assert.equal(url, "https://api.lemonsqueezy.com/v1/checkouts");
    assert.equal(body.data.attributes.checkout_data.custom.account, email);
    assert.equal(body.data.relationships.variant.data.id, "12");
    assert.equal(body.data.attributes.custom_price, undefined);
    return Response.json({
      data: { attributes: { url: "https://store.example.com/pay" } },
    });
  });
  const otp = await call("otp", { email }, "", false);
  assert.deepEqual(await otp.json(), { ok: true });
  const verify = await call("verify", { email, otp: secret }, "", false);
  const cookie = verify.headers.get("set-cookie")!;
  assert.match(cookie, /Secure/);
  const result = await call(
    "checkout",
    { plan: 10, price: 0, email: "random@example.com" },
    cookie,
    false,
  );
  assert.equal((await result.json()).url, "https://store.example.com/pay");
  assert.equal((await call("create", design, cookie, false)).status, 403);
});

test("support queue is private and operator suspensions survive edits and automated reviews", async (t) => {
  const { call, env, login, scan } = setup();
  env.ADMIN_EMAIL = "operator@example.org";
  const customer = await login("customer@example.org"),
    admin = await login(env.ADMIN_EMAIL, 0);
  const { id } = await (
    await call("create", { ...design, name: "Lunch", folder: "Cafe" }, customer)
  ).json();
  const link = origin + "/r/" + id;
  const help = await call("support", {
    category: "Account recovery",
    email: "customer@example.org",
    message: "How can I change my email?",
  });
  assert.equal(help.status, 200);
  const ticket = (await help.json()).id;
  await call("report", { link, reason: "Test only" });
  assert.equal((await call("ops", {}, customer)).status, 403);
  assert.equal(
    (await call("ops", { action: "block", link }, customer)).status,
    403,
  );
  const info = await (
    await call("ops", { action: "block", link }, admin)
  ).json();
  assert.equal(info.tickets[0].id, ticket);
  assert.equal(info.totals.codes, 1);
  assert.equal(info.reports[0].link, link);
  assert.equal((await scan(id)).status, 403);
  assert.equal(
    (
      await call(
        "edit",
        { ...design, id, folder: "Store", name: "Saturday", color: colors[1] },
        customer,
      )
    ).status,
    200,
  );
  env.WEB_RISK_KEY = "test";
  t.mock.method(globalThis, "fetch", async () => Response.json({}));
  await env.DB.prepare("UPDATE codes SET checked=0").run();
  await recheck(env);
  assert.equal((await scan(id)).status, 403);
  const resolved = await (
    await call(
      "ops",
      { action: "resolve", queue: "tickets", id: ticket },
      admin,
    )
  ).json();
  assert.ok(resolved.tickets[0].resolved);
  await call("ops", { action: "unblock", link }, admin);
  await call("archive", { id, archived: true }, customer);
  assert.equal((await scan(id)).status, 302);
  const { codes } = await (await call("state", undefined, customer)).json();
  assert.equal(codes[0].archived, 1);
  assert.equal(codes[0].color, colors[1]);
  assert.equal(codes[0].folder, "Store");
  assert.equal(codes[0].name, "Saturday");
  assert.equal(
    (await call("edit", { ...design, id, target: link }, customer)).status,
    400,
  );
});
test("daily lookups reuse a result for matching destinations", async (t) => {
  const { env, login, call } = setup();
  const cookie = await login();
  for (let i = 0; i < 4; i++) await call("create", design, cookie);
  env.WEB_RISK_KEY = "test";
  let count = 0;
  t.mock.method(globalThis, "fetch", async () => {
    count++;
    return Response.json({});
  });
  await env.DB.prepare("UPDATE codes SET checked=0").run();
  await recheck(env);
  assert.equal(count, 1);
  const row = await env.DB.prepare(
    "SELECT count(*) n FROM codes WHERE checked=0",
  ).first<{ n: number }>();
  assert.equal(row?.n, 0);
});
test("purchase consent, upgrade credit, refund and sign out everywhere", async () => {
  const { call, env, login } = setup(),
    email = "owner@example.org";
  const first = await login(email, 0),
    second = await login(email, 0);
  assert.equal(
    (await call("checkout", { plan: 10, accept: "old" }, first)).status,
    400,
  );
  await call("checkout", { plan: 10 }, first);
  await call("checkout", { plan: 100 }, first);
  const state = async () => (await call("state", undefined, second)).json();
  const { orders, account } = await state();
  assert.equal(account.plan, 100);
  const order = orders.find((o: { upgrade: number }) => o.upgrade);
  assert.equal(order.amount, 3000);
  Object.assign(env, {
    WEBHOOK_SECRET: "secret",
    STORE_ID: "1",
    STARTER_ID: "2",
    PRO_ID: "3",
    UPGRADE_ID: "4",
  });
  async function signed(event: string, status: string) {
    const body = JSON.stringify({
      meta: { event_name: event, custom_data: { account: email } },
      data: {
        type: "orders",
        id: order.id,
        attributes: {
          store_id: 1,
          status,
          test_mode: false,
          first_order_item: { variant_id: 4 },
        },
      },
    });
    const signature = createHmac("sha256", "secret").update(body).digest("hex");
    return handle(
      new Request(origin + "/api/webhook", {
        method: "POST",
        headers: { "x-signature": signature },
        body,
      }),
      env,
    );
  }
  assert.equal((await signed("order_refunded", "refunded")).status, 200);
  assert.equal((await state()).account.plan, 10);
  await signed("order_created", "paid");
  assert.equal((await state()).account.plan, 10);
  await call("logoutall", {}, first);
  assert.equal((await state()).account, null);
});
test("production API only accepts the dashboard origin and never returns a demo OTP", async () => {
  const { env } = setup();
  const post = (app: string, from: string) =>
    handle(
      new Request(app + "/api/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: from },
        body: JSON.stringify({ email: "jane@example.org" }),
      }),
      env,
    );
  assert.equal((await post(origin, env.APP_ORIGIN)).status, 404);
  assert.equal((await post(env.APP_ORIGIN, origin)).status, 403);
  const r = await post(env.APP_ORIGIN, env.APP_ORIGIN);
  assert.equal(r.status, 503);
  assert.equal((await r.json()).otp, undefined);
});

test("free launch gating stays closed until the selected plan has its integrations", async () => {
  const { env, call } = setup();
  const stage = async () =>
    (await (await call("state", undefined, "", false)).json()).sales;
  assert.equal(await stage(), 0);
  Object.assign(env, {
    SALES: "pro",
    WEBHOOK_SECRET: "s",
    WEB_RISK_KEY: "k",
    LEMON_KEY: "k",
    STARTER_ID: "1",
    STORE_ID: "1",
    EMAIL_FROM: "ok",
    RESEND_KEY: "k",
  });
  assert.equal(await stage(), 10);
  Object.assign(env, {
    PRO_ID: "2",
    UPGRADE_ID: "3",
    CF_TOKEN: "c",
    ZONE_ID: "zone",
    CNAME: "go.example.org",
  });
  assert.equal(await stage(), 100);
  env.SALES = "free";
  assert.equal(await stage(), 0);
});
