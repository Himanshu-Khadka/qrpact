import test from "node:test";
import assert from "node:assert/strict";
import { createPublicKey, verify } from "node:crypto";
import site from "../site.json";
import { sqlite } from "../lib/local";
import { handle } from "../worker";
import { eraseOldDetails } from "../worker/history";
import { colors, type HistoryData } from "../lib/shared";
import type { Env } from "../worker/services";

const app = "https://example.com",
  short = "https://go.example.com";
const first = "https://shop.example.org/menu",
  second = "https://shop.example.org/new";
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
          "user-agent": "Test Browser",
        },
        body: body && JSON.stringify(body),
      }),
      env,
      true,
    );
  async function login(email: string) {
    const { otp } = await (await call("otp", { email })).json();
    const res = await call("verify", { email, otp });
    const cookie = res.headers.get("set-cookie")!.split(";")[0];
    await call("checkout", { plan: 10, accept: site.policyDate }, cookie);
    return cookie;
  }
  const create = async (cookie: string, target = first) =>
    (
      await (
        await call("create", { target, color: colors[0], logo: "" }, cookie)
      ).json()
    ).id as string;
  const read = async (cookie: string, id: string): Promise<HistoryData> =>
    (await call("history", { id }, cookie)).json();
  return { env, call, login, create, read };
}
const records = (h: HistoryData) => h.entries.map((e) => JSON.parse(e.record));

test("each change is recorded with what it replaced, and nothing else is", async () => {
  const { call, login, create, read, env } = setup();
  const cookie = await login("a@example.org");
  const id = await create(cookie);
  await call("edit", { id, target: second }, cookie);
  // A new name, a refused link and an archive do not change where it points.
  await call("edit", { id, target: second, name: "Menu" }, cookie);
  await call("edit", { id, target: "unsafe.example.com" }, cookie);
  await call("archive", { id, archived: true }, cookie);
  const h = await read(cookie, id);
  assert.equal(h.intact, true);
  assert.deepEqual(
    records(h).map((r) => [r.event, r.from, r.to, r.by]),
    [
      ["changed", first, second, "owner"],
      ["created", "", first, "owner"],
    ],
  );
  assert.ok(records(h).every((r) => r.link === short + "/r/" + id));
  // Owners and their saved files never see the network details or the email.
  const sent = JSON.stringify(h);
  assert.ok(!sent.includes("203.0.113.9") && !sent.includes("a@example.org"));
  const stored = JSON.stringify(
    (await env.DB.prepare("SELECT * FROM changes").all()).results,
  );
  assert.ok(
    !stored.includes("203.0.113.9") && !stored.includes("Test Browser"),
  );
  const other = await login("b@example.org");
  assert.equal((await call("history", { id }, other)).status, 404);
  assert.equal((await call("history", { id })).status, 401);
});
test("anyone can check a record with the public key, and edits show", async () => {
  const { call, login, create, read } = setup();
  const cookie = await login("a@example.org");
  const id = await create(cookie);
  await call("edit", { id, target: second }, cookie);
  const h = await read(cookie, id);
  const { keys } = await (await call("keys")).json();
  assert.equal(keys.length, 1);
  const key = createPublicKey({
    format: "jwk",
    key: {
      kty: "OKP",
      crv: "Ed25519",
      x: Buffer.from(keys[0].public, "base64").toString("base64url"),
    },
  });
  for (const r of [...h.entries, h.summary])
    assert.ok(
      verify(
        null,
        Buffer.from(r.record),
        key,
        Buffer.from(r.signature, "base64"),
      ),
    );
  const [latest] = h.entries;
  const forged = { ...latest, record: latest.record.replace("/new", "/evil") };
  const { results } = await (
    await call("proof", { records: [latest, forged, { ...latest, key: "no" }] })
  ).json();
  assert.deepEqual(
    results.map((r: { valid: boolean }) => r.valid),
    [true, false, false],
  );
  assert.equal(JSON.parse(h.summary.record).latest, results[0].hash);
  assert.equal((await call("proof", { records: [] })).status, 400);
  assert.equal((await call("proof", { records: [{ record: 1 }] })).status, 400);
});
test("the database refuses edits, and forced edits break the check", async () => {
  const { env, call, login, create, read } = setup();
  const cookie = await login("a@example.org");
  const id = await create(cookie);
  await create(cookie);
  await call("edit", { id, target: second }, cookie);
  const sql = (q: string) => env.DB.prepare(q).run();
  for (const q of [
    "DELETE FROM changes",
    "UPDATE changes SET record='x'",
    "UPDATE changes SET created=1,sealed=''",
    "UPDATE changes SET sealed='x'",
  ])
    await assert.rejects(async () => sql(q), /append-only/);
  await sql("DROP TRIGGER changes_fixed");
  await sql("DROP TRIGGER changes_keep");
  const copy = (
    await env.DB.prepare("SELECT * FROM changes ORDER BY seq").all()
  ).results;
  // An entry for a different code is removed. The account's chain shows it.
  await sql("DELETE FROM changes WHERE seq=2");
  assert.equal((await read(cookie, id)).intact, false);
  await env.DB.prepare("INSERT INTO changes VALUES(?,?,?,?,?,?,?,?,?)")
    .bind(...(Object.values(copy[1]) as string[]))
    .run();
  assert.equal((await read(cookie, id)).intact, true);
  await sql(
    "UPDATE changes SET record=replace(record,'/new','/evil') WHERE seq=3",
  );
  const bad = await read(cookie, id);
  assert.equal(bad.intact, false);
  assert.equal(bad.entries[0].valid, false);
});
test("the change and its entry are saved together or not at all", async () => {
  const { env, call, login, create, read } = setup();
  const cookie = await login("a@example.org");
  const id = await create(cookie);
  await env.DB.prepare(
    "CREATE TRIGGER broken BEFORE INSERT ON changes BEGIN SELECT RAISE(ABORT,'disk'); END",
  ).run();
  assert.equal(
    (await call("edit", { id, target: second }, cookie)).status,
    503,
  );
  const { codes } = await (await call("state", undefined, cookie)).json();
  assert.equal(codes[0].target, first);
  await env.DB.prepare("DROP TRIGGER broken").run();
  const targets = Array.from({ length: 8 }, (_, i) => second + i);
  const statuses = await Promise.all(
    targets.map(
      async (target) => (await call("edit", { id, target }, cookie)).status,
    ),
  );
  const h = await read(cookie, id);
  assert.equal(h.intact, true);
  // Every edit that was accepted is in the record, and each follows the last.
  assert.equal(
    records(h).filter((r) => r.event === "changed").length,
    statuses.filter((s) => s === 200).length,
  );
  records(h).forEach((r, i, all) => {
    if (all[i + 1]) assert.equal(r.from, all[i + 1].to);
  });
});
test("only the operator can open the details, and each look is logged", async () => {
  const { env, call, login, create, read } = setup();
  const cookie = await login("a@example.org");
  const id = await create(cookie);
  const link = short + "/r/" + id;
  assert.equal(
    (await call("ops", { action: "history", link }, cookie)).status,
    403,
  );
  const admin = await login("admin@example.org");
  await call("ops", { action: "block", link }, admin);
  await call("ops", { action: "block", link }, admin);
  await call("ops", { action: "unblock", link }, admin);
  const h = await (
    await call("ops", { action: "history", link }, admin)
  ).json();
  assert.equal(h.owner, "a@example.org");
  assert.deepEqual(
    records(h).map((r) => [r.event, r.by]),
    [
      ["unblocked", "operator"],
      ["blocked", "operator"],
      ["created", "owner"],
    ],
  );
  assert.equal(h.entries[2].actor.ip, "203.0.113.9");
  assert.equal(h.entries[2].actor.email, "a@example.org");
  assert.equal(h.entries[2].actor.browser, "Test Browser");
  assert.equal(
    (await env.DB.prepare(
      "SELECT count(*) n FROM audit WHERE event='history'",
    ).first<{ n: number }>())!.n,
    1,
  );
  await eraseOldDetails(env, Math.floor(Date.now() / 1000) + 366 * 86400);
  const later = await (
    await call("ops", { action: "history", link }, admin)
  ).json();
  assert.equal(later.intact, true);
  assert.equal(later.entries[2].actor, undefined);
  assert.equal((await read(cookie, id)).intact, true);
});
test("records still check after SERVICE_KEY changes, and older codes work", async () => {
  const { env, call, login, create, read } = setup();
  const cookie = await login("a@example.org");
  const id = await create(cookie);
  env.SERVICE_KEY = "another";
  await call("edit", { id, target: second }, cookie);
  const h = await read(cookie, id);
  assert.equal(h.intact, true);
  assert.equal(new Set(h.entries.map((e) => e.key)).size, 2);
  // A code from before the history: its first entry says what it replaced.
  await env.DB.prepare(
    "INSERT INTO codes(id,owner,origin,target,color,logo,created,checked) VALUES('aaaaaaaaaaaa','a@example.org',?,?,?,'',1,1)",
  )
    .bind(short, first, colors[0])
    .run();
  assert.deepEqual((await read(cookie, "aaaaaaaaaaaa")).entries, []);
  await call("edit", { id: "aaaaaaaaaaaa", target: second }, cookie);
  const old = await read(cookie, "aaaaaaaaaaaa");
  assert.deepEqual(
    records(old).map((r) => [r.event, r.from, r.to]),
    [["changed", first, second]],
  );
  assert.equal(old.intact, true);
});
