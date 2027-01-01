import test from "node:test";
import assert from "node:assert/strict";
import site from "../site.json";
import { caseFile } from "../lib/casefile";
import { sqlite } from "../lib/local";
import { colors, type HistoryData, type Person } from "../lib/shared";
import { handle } from "../worker";
import type { Env } from "../worker/services";

const app = "https://example.com",
  short = "https://go.example.com";
const wifi = {
  ssid: "Café Guest",
  password: "first-pass",
  security: "WPA",
  hidden: false,
};
function setup() {
  const env: Env = {
    DB: sqlite(),
    APP_ORIGIN: app,
    SHORT_ORIGIN: short,
    SERVICE_KEY: "test",
    ADMIN_EMAIL: "admin@example.org",
  };
  const call = (action: string, body?: object, cookie = "") =>
    handle(
      new Request(app + "/api/" + action, {
        method: body ? "POST" : "GET",
        headers: {
          origin: app,
          cookie,
          "content-type": "application/json",
          "cf-connecting-ip": "203.0.113.9",
          "user-agent": "<b>Browser</b>",
        },
        body: body && JSON.stringify(body),
      }),
      env,
      true,
    );
  async function login(email: string, buy = true) {
    const { otp } = await (await call("otp", { email })).json();
    const res = await call("verify", { email, otp });
    const cookie = res.headers.get("set-cookie")!.split(";")[0];
    if (buy)
      await call("checkout", { plan: 10, accept: site.policyDate }, cookie);
    return cookie;
  }
  const create = async (cookie: string, body: object): Promise<string> => {
    const r = await (
      await call("create", { color: colors[0], logo: "", ...body }, cookie)
    ).json();
    assert.ok(r.id, r.error);
    return r.id;
  };
  const ops = (cookie: string, body: object) => call("ops", body, cookie);
  const scan = (id: string) =>
    handle(new Request(short + "/r/" + id), env, true);
  const shown = (id: string) => call("wifi?c=" + id);
  return { env, call, login, create, ops, scan, shown };
}

test("a printed Wi-Fi code shows the new password after a change", async () => {
  const { env, call, login, create, scan, shown } = setup();
  const cookie = await login("owner@example.org");
  const id = await create(cookie, { kind: "wifi", wifi });
  const opened = await scan(id);
  assert.equal(opened.status, 302);
  assert.equal(opened.headers.get("location"), app + "/wifi/?c=" + id);
  const before = await shown(id);
  assert.match(before.headers.get("cache-control")!, /no-store/);
  assert.equal((await before.json()).password, "first-pass");

  const edit = { id, wifi: { ...wifi, password: "second-pass" } };
  assert.equal((await call("edit", edit, cookie)).status, 200);
  assert.equal((await (await shown(id)).json()).password, "second-pass");
  assert.equal(
    (await scan(id)).headers.get("location"),
    app + "/wifi/?c=" + id,
  );

  // The log shows that something changed without giving the password away.
  const history: HistoryData = await (
    await call("history", { id }, cookie)
  ).json();
  const [last] = history.entries.map((e) => JSON.parse(e.record));
  assert.equal(history.intact, true);
  assert.equal(last.event, "changed");
  assert.match(last.to, /Café Guest/);
  assert.notEqual(last.from, last.to);
  const stored = JSON.stringify([
    history,
    (await env.DB.prepare("SELECT * FROM wifi").all()).results,
    (await env.DB.prepare("SELECT * FROM changes").all()).results,
    (await env.DB.prepare("SELECT * FROM codes").all()).results,
  ]);
  assert.ok(!stored.includes("first-pass") && !stored.includes("second-pass"));
});

test("only the owner can open or change a Wi-Fi code for editing", async () => {
  const { call, login, create, shown } = setup();
  const owner = await login("owner@example.org");
  const other = await login("other@example.org");
  const id = await create(owner, { kind: "wifi", wifi });
  assert.equal((await call("wifi", { id }, other)).status, 404);
  assert.equal(
    (await call("edit", { id, wifi: { ...wifi, ssid: "Evil" } }, other)).status,
    404,
  );
  assert.equal((await call("wifi", { id }, owner)).status, 200);
  assert.equal((await (await shown(id)).json()).ssid, "Café Guest");
  // A website code can't be pointed at the page, or turned into a Wi-Fi code.
  const link = await create(owner, { target: "https://shop.example.org" });
  assert.equal(
    (await call("edit", { id: link, target: app + "/wifi/?c=" + id }, owner))
      .status,
    400,
  );
  assert.notEqual((await call("edit", { id: link, wifi }, owner)).status, 200);
});

test("a blocked Wi-Fi code stops showing its password", async () => {
  const { login, create, ops, shown, scan } = setup();
  const owner = await login("owner@example.org");
  const admin = await login("admin@example.org", false);
  const id = await create(owner, { kind: "wifi", wifi });
  const link = short + "/r/" + id;
  assert.equal((await ops(admin, { action: "block", link })).status, 200);
  assert.equal((await shown(id)).status, 403);
  assert.notEqual((await scan(id)).status, 302);
  assert.equal((await shown("000000000000")).status, 404);
});

test("bad Wi-Fi details are refused", async () => {
  const { call, login } = setup();
  const cookie = await login("owner@example.org");
  for (const bad of [
    { ...wifi, ssid: "" },
    { ...wifi, ssid: "x".repeat(40) },
    { ...wifi, password: "short" },
  ])
    assert.equal(
      (
        await call(
          "create",
          { color: colors[0], logo: "", kind: "wifi", wifi: bad },
          cookie,
        )
      ).status,
      400,
      JSON.stringify(bad),
    );
});

test("codes need an agreement to the current policies", async () => {
  const { env, call, login } = setup();
  const cookie = await login("owner@example.org");
  const create = () =>
    call(
      "create",
      { target: "https://shop.example.org", color: colors[0], logo: "" },
      cookie,
    );
  await env.DB.prepare("UPDATE accounts SET accepted='2026-01-01'").run();
  const refused = await create();
  assert.equal(refused.status, 403);
  assert.match((await refused.json()).error, /terms/);
  assert.equal(
    (await call("accept", { accept: "2026-01-01" }, cookie)).status,
    400,
  );
  assert.equal(
    (await call("accept", { accept: site.policyDate }, cookie)).status,
    200,
  );
  const { account } = await (await call("state", undefined, cookie)).json();
  assert.equal(account.accepted, site.policyDate);
  assert.ok(account.accepted_at > 0);
  assert.equal((await create()).status, 200);
  assert.equal((await call("accept", { accept: site.policyDate })).status, 401);
});

test("the admin panel is closed to everyone else", async () => {
  const { login, ops } = setup();
  const owner = await login("owner@example.org");
  for (const action of ["people", "person", "casefile", "history"])
    assert.equal(
      (
        await ops(owner, {
          action,
          owner: "admin@example.org",
          reference: "abc",
        })
      ).status,
      403,
      action,
    );
});

test("the admin finds people by email, ID and printed link", async () => {
  const { env, login, create, ops } = setup();
  const owner = await login("owner@example.org");
  const admin = await login("admin@example.org", false);
  await login("other%one@example.org");
  const id = await create(owner, { target: "https://shop.example.org" });
  await env.DB.prepare("UPDATE accounts SET clerk_id=? WHERE email=?")
    .bind("user_abc", "owner@example.org")
    .run();
  const find = async (query: string) => {
    const r = await (await ops(admin, { action: "people", query })).json();
    return r.people.map((p: { email: string }) => p.email);
  };
  assert.equal((await find("")).length, 3);
  assert.deepEqual(await find("OWNER@"), ["owner@example.org"]);
  assert.deepEqual(await find("%"), ["other%one@example.org"]);
  assert.deepEqual(await find("user_abc"), ["owner@example.org"]);
  assert.deepEqual(await find(short + "/r/" + id), ["owner@example.org"]);
  assert.deepEqual(await find("nobody"), []);
  // D1 refuses long LIKE patterns, so a long search must still work.
  assert.deepEqual(await find("x".repeat(200)), []);
  const person: Person = await (
    await ops(admin, { action: "person", owner: "owner@example.org" })
  ).json();
  assert.equal(person.account.plan, 10);
  assert.equal(person.codes.length, 1);
  assert.equal(person.codes[0].link, short + "/r/" + id);
  assert.equal(
    (await ops(admin, { action: "person", owner: "none@example.org" })).status,
    404,
  );
});

test("a case file holds only the picked codes, and saving it is logged", async () => {
  const { login, create, ops } = setup();
  const owner = await login("owner@example.org");
  const admin = await login("admin@example.org", false);
  const id = await create(owner, {
    target: "https://shop.example.org/a",
    name: "<script>alert(1)</script>",
  });
  const secret = await create(owner, { target: "https://shop.example.org/b" });
  const net = await create(owner, { kind: "wifi", wifi });
  const body = { action: "casefile", owner: "owner@example.org" };
  assert.equal((await ops(admin, { ...body, reference: " " })).status, 400);
  const made = await (
    await ops(admin, { ...body, reference: "EPS 27-001" })
  ).json();
  const person: Person = await (
    await ops(admin, { action: "person", owner: "owner@example.org" })
  ).json();
  const histories: HistoryData[] = [];
  for (const c of [id, net])
    histories.push(
      await (
        await ops(admin, { action: "history", link: short + "/r/" + c })
      ).json(),
    );
  const html = caseFile({
    reference: "EPS 27-001",
    at: made.at,
    by: made.by,
    origin: app,
    person,
    histories,
  });
  for (const part of [
    "EPS 27-001",
    "owner@example.org",
    "203.0.113.9",
    "https://shop.example.org/a",
    "admin@example.org",
    "2 of 3 on the account",
    histories[0].entries[0].signature,
  ])
    assert.ok(html.includes(part), part);
  assert.ok(!html.includes("<script>") && !html.includes("<b>Browser"));
  assert.ok(!html.includes(secret) && !html.includes("shop.example.org/b"));
  assert.ok(!html.includes("first-pass"));
  const { access } = await (await ops(admin, {})).json();
  const log = access.map((x: { event: string }) => x.event);
  assert.ok(log.includes("saved case file: EPS 27-001"));
  assert.ok(log.includes("opened account"));
});
