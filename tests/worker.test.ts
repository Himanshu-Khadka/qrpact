import site from "../site.json";
import test from "node:test";
import assert from "node:assert/strict";
import { checkout, domain } from "../worker/services";
import { createHmac, generateKeyPairSync, sign } from "node:crypto";
import { sqlite } from "../lib/local";
import { handle, recheck } from "../worker";
import { type Env } from "../worker/services";
import { normalize, colors, darkEnough } from "../lib/shared";
const pk = "pk_live_" + Buffer.from("clerk.example.com$").toString("base64url");
const origin = "https://go.example.com";
const target = "https://shop.example.org/menu";
const design = { target, color: colors[0], logo: "" };
const stripeKeys = {
  STRIPE_KEY: "rk_live_fixture",
  STRIPE_WEBHOOK_SECRET: "whsec_fixture",
};
function stripeEvent(
  env: Env,
  type: string,
  object: object,
  { secret = "whsec_fixture", livemode = true, age = 0 } = {},
) {
  const body = JSON.stringify({ type, livemode, data: { object } });
  const at = Math.floor(Date.now() / 1000) - age;
  const v1 = createHmac("sha256", secret).update(`${at}.${body}`).digest("hex");
  return handle(
    new Request(origin + "/api/webhook", {
      method: "POST",
      headers: { "stripe-signature": `t=${at},v1=${"0".repeat(64)},v1=${v1}` },
      body,
    }),
    env,
  );
}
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
test("signed live QRpact orders only, replays are idempotent", async (t) => {
  const { env, call, login } = setup();
  const email = "owner@example.org",
    cookie = await login(email, 0);
  Object.assign(env, stripeKeys);
  const charge = {
    refunded: false,
    amount_refunded: 0,
    receipt_url: "https://pay.stripe.com/receipts/1",
  };
  let down = false;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.match(
      url,
      /^https:\/\/api\.stripe\.com\/v1\/payment_intents\/pi_\d/,
    );
    return down
      ? Response.json({ error: { code: "api_error" } }, { status: 500 })
      : Response.json({ latest_charge: charge });
  });
  const session = (id = "pi_1", change: object = {}) => ({
    payment_status: "paid",
    payment_intent: id,
    amount_total: 5145,
    currency: "usd",
    metadata: { app: "qrpact", item: "pro", account: email },
    ...change,
  });
  const done = "checkout.session.completed";
  const send = async (object: object, options = {}, type = done) =>
    (await stripeEvent(env, type, object, options)).status;
  const state = async () => (await call("state", undefined, cookie)).json();
  assert.equal(await send(session(), { secret: "wrong" }), 401);
  assert.equal(await send(session(), { age: 301 }), 401);
  assert.equal(await send(session(), { livemode: false }), 400);
  assert.equal(
    await send(
      session("pi_1", {
        metadata: { app: "qrpact", item: "toString", account: email },
      }),
    ),
    400,
  );
  // Other apps, the store and unfinished payments change nothing.
  assert.equal(await send(session("pi_1", { metadata: {} })), 200);
  assert.equal(
    await send(session("pi_1", { metadata: { app: "other", item: "pro" } })),
    200,
  );
  assert.equal(await send(session("pi_1", { payment_status: "unpaid" })), 200);
  assert.equal(
    await send(
      { payment_intent: "pi_9", refunded: true, amount_refunded: 100 },
      {},
      "charge.refunded",
    ),
    200,
  );
  assert.equal((await state()).account.plan, 0);
  // A Stripe outage makes the event fail, so Stripe sends it again.
  down = true;
  assert.equal(await send(session()), 503);
  assert.equal((await state()).account.plan, 0);
  down = false;
  assert.equal(await send(session()), 200);
  assert.equal(await send(session()), 200);
  const { account, orders } = await state();
  assert.equal(account.plan, 100);
  assert.equal(orders.length, 1);
  assert.equal(orders[0].amount, 5145);
  assert.equal(orders[0].currency, "USD");
  assert.equal(orders[0].receipt, charge.receipt_url);
  assert.equal(
    await send(
      { payment_intent: "pi_1", refunded: false, amount_refunded: 100 },
      {},
      "charge.refunded",
    ),
    200,
  );
  assert.equal((await state()).orders[0].status, "partial_refund");
  assert.equal((await state()).account.plan, 100);
  await send(
    { payment_intent: "pi_1", status: "won" },
    {},
    "charge.dispute.closed",
  );
  assert.equal((await state()).account.plan, 100);
  await send(
    { payment_intent: "pi_1", status: "lost" },
    {},
    "charge.dispute.closed",
  );
  assert.equal((await state()).account.plan, 0);
  // The refund arrived before the order itself.
  charge.refunded = true;
  assert.equal(
    await send(session("pi_2"), {}, "checkout.session.async_payment_succeeded"),
    200,
  );
  assert.equal((await state()).account.plan, 0);
});
test("checkout sends the fixed price for each plan and reuses an open page", async (t) => {
  const { env, login } = setup();
  await login("buyer@example.org", 0);
  Object.assign(env, stripeKeys);
  const sent: { key: string; body: URLSearchParams }[] = [];
  let ok = true;
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    assert.equal(url, "https://api.stripe.com/v1/checkout/sessions");
    const headers = opts.headers as Record<string, string>;
    assert.equal(headers.Authorization, "Bearer rk_live_fixture");
    sent.push({
      key: headers["Idempotency-Key"],
      body: new URLSearchParams(String(opts.body)),
    });
    return ok
      ? Response.json({ url: "https://checkout.stripe.com/c/pay/1" })
      : Response.json({ error: { code: "resource_missing" } }, { status: 400 });
  });
  const buy = (owned: number, plan: number) =>
    checkout(
      env,
      { email: "buyer@example.org", plan: owned } as Parameters<
        typeof checkout
      >[1],
      plan,
      "pay@example.org",
    );
  await buy(0, 10);
  await buy(0, 10);
  await buy(0, 100);
  await buy(10, 100);
  assert.deepEqual(
    sent.map(({ body }) => [
      body.get("metadata[item]"),
      body.get("line_items[0][price_data][product]"),
      body.get("line_items[0][price_data][unit_amount]"),
    ]),
    [
      ["starter", "qrpact_starter", "1900"],
      ["starter", "qrpact_starter", "1900"],
      ["pro", "qrpact_pro", "4900"],
      ["upgrade", "qrpact_upgrade", "3000"],
    ],
  );
  const { body } = sent[0];
  assert.equal(body.get("mode"), "payment");
  assert.equal(body.get("managed_payments[enabled]"), "true");
  assert.equal(body.get("allow_promotion_codes"), "true");
  assert.equal(body.get("line_items[0][price_data][currency]"), "usd");
  assert.equal(body.get("customer_email"), "pay@example.org");
  assert.equal(body.get("metadata[account]"), "buyer@example.org");
  assert.equal(new Set(sent.map(({ key }) => key)).size, 3);
  ok = false;
  await assert.rejects(buy(0, 10), { status: 503 });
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
  const account = (await (await call("state", undefined, cookie)).json())
    .account;
  const check = () => domain(env, account, host, false);
  const dns = await check();
  proof = dns.proof!;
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
test("production Clerk sessions bind owners once, protect operations and secure checkout without Resend", async (t) => {
  const { env, call, login } = setup();
  const original = "owner@example.org";
  const legacy = await login(original, 10);
  const { id } = await (await call("create", design, legacy)).json();
  assert.equal((await call("edit", { id, target }, legacy, false)).status, 401);
  assert.equal(
    (await call("verify", { email: original }, legacy, false)).status,
    404,
  );
  Object.assign(env, {
    SALES: "pro",
    ...stripeKeys,
    WEB_RISK_KEY: "test",
    CLERK_PUBLISHABLE_KEY: pk,
    CLERK_SECRET_KEY: "sk_live_fixture",
    ADMIN_EMAIL: original,
    CLERK_ADMIN_USER_ID: "user_operator",
    CF_TOKEN: "cf",
    ZONE_ID: "z",
    CNAME: "example.com",
  });
  assert.deepEqual(await (await call("auth", undefined, "", false)).json(), {
    demo: false,
    publishableKey: pk,
  });
  let email = original,
    verified = false,
    active = true;
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const jwk = {
    ...publicKey.export({ format: "jwk" }),
    kid: "fixture",
    alg: "RS256",
    use: "sig",
  };
  const encode = (obj: object) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const token = (sub: string, azp = env.APP_ORIGIN) => {
    const now = Math.floor(Date.now() / 1000);
    const data =
      encode({
        alg: "RS256",
        typ: "JWT",
        cat: "cl_B7d4PD111AAA",
        kid: "fixture",
      }) +
      "." +
      encode({
        sub,
        sid: "sess_" + sub,
        azp,
        iss: "https://clerk.example.com",
        iat: now,
        nbf: now - 1,
        exp: now + 60,
        sts: "active",
      });
    return (
      data +
      "." +
      sign("RSA-SHA256", Buffer.from(data), privateKey).toString("base64url")
    );
  };
  const request = (jwt: string, action = "state", body?: object) =>
    handle(
      new Request(env.APP_ORIGIN + "/api/" + action, {
        headers: {
          authorization: "Bearer " + jwt,
          origin: env.APP_ORIGIN,
          "content-type": "application/json",
        },
        method: body ? "POST" : "GET",
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
  // Clerk's SDK uses the live fetch binding in test mode.
  const previous = process.env.NODE_ENV;
  Object.assign(process.env, { NODE_ENV: "test" });
  t.after(() => {
    if (previous) Object.assign(process.env, { NODE_ENV: previous });
    else Reflect.deleteProperty(process.env, "NODE_ENV");
  });
  const revoked: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, opts?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const path = url.pathname;
      if (path === "/v1/jwks") return Response.json({ keys: [jwk] });
      if (path.startsWith("/v1/users/"))
        return Response.json({
          object: "user",
          id: path.split("/").pop(),
          primary_email_address_id: "id",
          email_addresses: [
            {
              object: "email_address",
              id: "id",
              email_address: email,
              linked_to: [],
              verification: {
                status: verified ? "verified" : "unverified",
                strategy: "email_code",
              },
            },
          ],
        });
      const session = (id: string) => ({
        object: "session",
        id,
        user_id: id.slice(5),
        status: active ? "active" : "revoked",
      });
      if (path === "/v1/sessions")
        return Response.json({
          data: revoked.length
            ? [session("sess_user_owner")]
            : [session("sess_user_owner"), session("sess_other")],
          total_count: revoked.length ? 1 : 2,
        });
      if (path.startsWith("/v1/sessions/")) {
        const sid = path.split("/")[3];
        if (path.endsWith("/revoke")) revoked.push(sid);
        return Response.json(session(sid));
      }
      assert.equal(url.href, "https://api.stripe.com/v1/checkout/sessions");
      const body = new URLSearchParams(String(opts?.body));
      assert.equal(body.get("metadata[account]"), original);
      assert.equal(body.get("customer_email"), email);
      assert.equal(body.get("metadata[item]"), "upgrade");
      assert.equal(body.get("line_items[0][price_data][unit_amount]"), "3000");
      return Response.json({ url: "https://checkout.stripe.com/c/pay/1" });
    },
  );
  const jwt = token("user_owner");
  assert.equal((await request("invalid")).status, 401);
  assert.equal(
    (await request(token("user_owner", "https://other.example.org"))).status,
    401,
  );
  assert.equal((await request(jwt)).status, 403);
  verified = true;
  const data = await (await request(jwt)).json();
  assert.equal(data.account?.plan, 10, JSON.stringify(data));
  assert.equal(data.admin, false);
  assert.equal(data.codes[0].id, id);
  assert.equal(data.orders.length, 1);
  assert.equal((await request(jwt, "ops", {})).status, 403);
  assert.equal((await request(token("user_other"))).status, 409);
  email = "changed@example.org";
  assert.equal((await (await request(jwt)).json()).codes[0].id, id);
  const result = await request(jwt, "checkout", {
    plan: 100,
    price: 0,
    email: "spoof@example.com",
    accept: site.policyDate,
  });
  assert.equal(
    (await result.json()).url,
    "https://checkout.stripe.com/c/pay/1",
  );
  email = "operator@example.org";
  assert.equal((await request(token("user_operator"), "ops", {})).status, 200);
  assert.equal((await request(jwt, "logoutall", {})).status, 200);
  assert.deepEqual(revoked, ["sess_other", "sess_user_owner"]);
  active = false;
  assert.equal((await request(jwt)).status, 401);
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
test("purchase consent, upgrade credit, refund and sign out everywhere", async (t) => {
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
  Object.assign(env, stripeKeys);
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ latest_charge: { refunded: false, amount_refunded: 0 } }),
  );
  const refund = await stripeEvent(env, "charge.refunded", {
    payment_intent: order.id,
    refunded: true,
    amount_refunded: 3000,
  });
  assert.equal(refund.status, 200);
  assert.equal((await state()).account.plan, 10);
  const late = await stripeEvent(env, "checkout.session.completed", {
    payment_status: "paid",
    payment_intent: order.id,
    metadata: { app: "qrpact", item: "upgrade", account: email },
  });
  assert.equal(late.status, 200);
  assert.equal((await state()).account.plan, 10);
  await call("logoutall", {}, first);
  assert.equal((await state()).account, null);
});
test("after a full refund, codes lock, stop 14 days later and return with a plan", async () => {
  const { call, env, login, scan } = setup(),
    email = "refunded@example.org",
    cookie = await login(email, 10);
  const { id } = await (await call("create", design, cookie)).json();
  const wifi = {
    ssid: "Cafe",
    password: "espresso1",
    security: "WPA",
  };
  const network = (
    await (
      await call("create", { ...design, kind: "wifi", wifi }, cookie)
    ).json()
  ).id;
  const edit = (target: string) => call("edit", { id, target }, cookie);
  const state = async () => (await call("state", undefined, cookie)).json();
  const opens = async () => (await scan(id)).headers.get("location");
  const readWifi = async () =>
    (
      await handle(
        new Request(env.APP_ORIGIN + "/api/wifi?c=" + network),
        env,
        true,
      )
    ).status;
  const refund = async () =>
    stripeEvent(env, "charge.refunded", {
      payment_intent: (await state()).orders[0].id,
      refunded: true,
      amount_refunded: 1900,
    });
  assert.equal((await edit("https://example.org/new")).status, 200);
  assert.equal((await state()).stopsAt, null);
  Object.assign(env, stripeKeys);
  await refund();

  const locked = await state();
  assert.equal(locked.account.plan, 0);
  const days = (locked.stopsAt - Date.now() / 1000) / 86400;
  assert.ok(days > 13.9 && days <= 14);
  const refused = await edit("https://example.org/later");
  assert.equal(refused.status, 403);
  assert.match((await refused.json()).error, /locked/);
  assert.equal(await opens(), "https://example.org/new");
  assert.equal(await readWifi(), 200);

  await env.DB.prepare("UPDATE ended SET at=at-14*86400").run();
  assert.equal(await opens(), env.APP_ORIGIN + "/paused/");
  assert.equal(await readWifi(), 403);
  assert.equal((await state()).codes.at(-1).hits, 1);

  await call("checkout", { plan: 10 }, cookie);
  assert.equal((await state()).stopsAt, null);
  assert.equal(await opens(), "https://example.org/new");
  assert.equal(await readWifi(), 200);
  assert.equal((await edit("https://example.org/later")).status, 200);

  // The 14 days are given once, so a second refund stops the codes at once.
  await refund();
  assert.equal(await opens(), env.APP_ORIGIN + "/paused/");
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
  assert.equal(r.status, 404);
  assert.equal((await r.json()).otp, undefined);
});

test("free launch gating stays closed until the selected plan has its integrations", async () => {
  const { env, call } = setup();
  const stage = async () =>
    (await (await call("state", undefined, "", false)).json()).sales;
  assert.equal(await stage(), 0);
  Object.assign(env, {
    SALES: "pro",
    ...stripeKeys,
    WEB_RISK_KEY: "k",
    CLERK_PUBLISHABLE_KEY: pk,
  });
  assert.equal(await stage(), 0);
  env.CLERK_SECRET_KEY = "sk_live_fixture";
  assert.equal(await stage(), 10);
  env.STRIPE_KEY = "rk_test_fixture";
  assert.equal(await stage(), 0);
  env.STRIPE_KEY = stripeKeys.STRIPE_KEY;
  Object.assign(env, {
    CF_TOKEN: "c",
    ZONE_ID: "zone",
    CNAME: "go.example.org",
  });
  assert.equal(await stage(), 100);
  env.SALES = "free";
  assert.equal(await stage(), 0);
});

test("only QRpact inherits its production public key and protected writes still require a service key", async () => {
  const { env, call } = setup();
  const config = async () => (await call("auth", undefined, "", false)).json();
  env.CLERK_SECRET_KEY = "sk_live_fixture";
  assert.equal((await config()).publishableKey, null);
  env.APP_ORIGIN = "https://qrpact.khadkahimanshu.com.np";
  env.SERVICE_KEY = "";
  assert.equal(
    Buffer.from(
      (await config()).publishableKey.slice(8),
      "base64url",
    ).toString(),
    "clerk.khadkahimanshu.com.np$",
  );
  assert.equal((await call("state", undefined, "", false)).status, 200);
  assert.equal((await call("support", {}, "", false)).status, 503);
  assert.equal((await call("static", design, "", false)).status, 503);
  env.CLERK_PUBLISHABLE_KEY = pk;
  assert.equal((await config()).publishableKey, pk);
  env.CLERK_SECRET_KEY = "";
  assert.equal((await config()).publishableKey, null);
});

test("health distinguishes a working redirect database from a missing Clerk migration", async () => {
  const { env, call } = setup();
  const health = async () =>
    (await call("health", undefined, "", false)).json();
  assert.deepEqual(await health(), {
    ok: true,
    demo: false,
    clerkSchema: true,
  });
  await env.DB.prepare("DROP INDEX accounts_clerk_id").run();
  assert.deepEqual(await health(), {
    ok: true,
    demo: false,
    clerkSchema: false,
  });
});

test("free static screening sends only a hostname and enforces the daily quota across isolates", async (t) => {
  const { env, call } = setup();
  env.SALES = "free";
  env.STATIC_DOMAIN_SCREENING = "on";
  delete env.SERVICE_KEY;
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    requests.push(url.href);
    return Response.json({
      Status: 0,
      Answer: [{ type: 1, data: "192.0.2.1" }],
    });
  });
  const download = () =>
    call(
      "static",
      { target: "https://shop.example.org/checkout?secret=abc" },
      "",
      false,
    );
  assert.equal(
    (await (await call("state", undefined, "", false)).json()).domainScreening,
    true,
  );
  assert.equal((await download()).status, 200);
  assert.deepEqual(requests, [
    "https://security.cloudflare-dns.com/dns-query?name=shop.example.org&type=A",
  ]);
  env.DB = new Proxy(env.DB, {});
  const batch = await Promise.all(Array.from({ length: 25 }, download));
  assert.equal(batch.filter((r) => r.status === 200).length, 24);
  assert.equal(batch.filter((r) => r.status === 429).length, 1);
  assert.equal(requests.length, 25);
  assert.equal(
    (
      await env.DB.prepare("SELECT count(*) AS n FROM quota_salts").first<{
        n: number;
      }>()
    )?.n,
    1,
  );
  const row = await env.DB.prepare("SELECT bucket,count FROM quotas").first<{
    bucket: string;
    count: number;
  }>();
  assert.match(row!.bucket, /^[0-9a-f]{64}$/);
  assert.equal(row!.count, 26);
});

test("free screening blocks flagged domains, invalid URLs, and lookup failures. Web Risk failures never downgrade", async (t) => {
  const { env, call } = setup();
  env.SALES = "free";
  env.STATIC_DOMAIN_SCREENING = "on";
  let value: unknown = { Status: 0, Answer: [{ type: 1, data: "0.0.0.0" }] };
  let dnsCalls = 0,
    googleCalls = 0;
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    if (url.hostname === "webrisk.googleapis.com") {
      googleCalls++;
      return value === null
        ? new Response("", { status: 503 })
        : Response.json(value);
    }
    dnsCalls++;
    if (value === null) throw Error("DNS timeout");
    return Response.json(value);
  });
  const download = (url = target) => call("static", { target: url }, "", false);
  assert.equal((await download("javascript:alert(1)")).status, 400);
  assert.equal(dnsCalls, 0);
  assert.equal((await download()).status, 422);
  value = { Status: 3 };
  assert.equal((await download()).status, 422);
  value = null;
  assert.equal((await download()).status, 503);
  const count = dnsCalls;
  env.WEB_RISK_KEY = "test";
  assert.equal((await download()).status, 503);
  value = { threat: { threatTypes: ["MALWARE"] } };
  assert.equal((await download()).status, 422);
  value = {};
  assert.equal((await download()).status, 200);
  assert.equal(googleCalls, 3);
  delete env.WEB_RISK_KEY;
  env.SALES = "starter";
  assert.equal((await download()).status, 503);
  assert.equal(dnsCalls, count);
});

test("editable codes never use the domain-only filter", async () => {
  const { env } = setup();
  env.SALES = "free";
  env.STATIC_DOMAIN_SCREENING = "on";
  const { risk } = await import("../worker/services");
  await assert.rejects(risk(env, target), /Web Risk/);
});
