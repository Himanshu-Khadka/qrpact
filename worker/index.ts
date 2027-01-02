import { authenticate, publicKey } from "./clerk";
import { operations, isAdmin, support, notifyOperator } from "./operations";
import {
  eraseOldDetails,
  history,
  logged,
  prove,
  publicKeys,
  type Change,
} from "./history";
import {
  describe,
  neverDue,
  openDetails,
  readDetails,
  sealDetails,
  showWifi,
  storedDetails,
  wifiPage,
} from "./wifi";
import { stopped, stopsAt } from "./ended";
import { blockedDomain, domainScreening, quotaSeed } from "./static";
import site from "../site.json";
import production from "./production.json";
import {
  checkout,
  sales,
  digest,
  domain,
  expect,
  Failure,
  grant,
  hex,
  risk,
  webhook,
  type Env,
} from "./services";
import { darkEnough, normalize, type Account, type Code } from "../lib/shared";
import type {
  ExecutionContext,
  ScheduledController,
} from "@cloudflare/workers-types";
const day = 86400;
const time = () => Math.floor(Date.now() / 1000);
const random = (length: number) =>
  hex(crypto.getRandomValues(new Uint8Array(length)).buffer);
const json = (
  data: unknown,
  status = 200,
  headers: Record<string, string> = {},
) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
async function quota(e: Env, key: string, max: number, period = day) {
  const window = Math.floor(time() / period);
  const seed = await quotaSeed(e, (window + 1) * period);
  const bucket = await digest(seed + "|" + window + "|" + key);
  const row = await e.DB.prepare(
    "INSERT INTO quotas VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count",
  )
    .bind(bucket, (window + 1) * period)
    .first<{ count: number }>();
  expect(
    row && row.count <= max,
    "Limit reached. Please try again later.",
    429,
  );
}
async function api(req: Request, e: Env, action: string, demo: boolean) {
  // Only the public key is bundled. A Worker binding takes precedence.
  if (!demo && e.APP_ORIGIN === production.origin && !e.CLERK_PUBLISHABLE_KEY)
    e = { ...e, CLERK_PUBLISHABLE_KEY: production.clerkPublishableKey };
  const db = e.DB;
  const stmt = (q: string, ...args: (string | number)[]) =>
    db.prepare(q).bind(...args);
  const read = async () => {
    expect(req.method === "POST", "POST required.", 405);
    expect(
      Number(req.headers.get("Content-Length")) <= 110000,
      "Request too large.",
      413,
    );
    const reader = req.body?.getReader();
    const decode = new TextDecoder();
    let raw = "",
      bytes = 0;
    while (reader) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.length;
      expect(bytes <= 110000, "Request too large.", 413);
      raw += decode.decode(part.value, { stream: true });
    }
    raw += decode.decode();
    expect(raw.length <= 110000, "Request too large.", 413);
    return raw;
  };
  if (action === "health" && req.method === "GET") {
    await e.DB.prepare("SELECT id FROM codes LIMIT 1").first();
    // Test the schema without reading any customer data.
    let clerkSchema = false;
    try {
      await e.DB.prepare(
        "SELECT a.clerk_id, a.accepted_at, c.archived, o.receipt FROM accounts a INDEXED BY accounts_clerk_id, codes c, orders o LIMIT 0",
      ).all();
      clerkSchema = true;
    } catch {
      // The redirect database can be online while account migrations are pending.
    }
    return json({ ok: true, demo, clerkSchema });
  }
  if (action === "webhook") {
    await webhook(e, await read(), req.headers.get("stripe-signature") || "");
    return json({ ok: true });
  }
  if (action === "auth" && req.method === "GET")
    return json({ demo, publishableKey: demo ? null : publicKey(e) });
  if (action === "wifi" && req.method === "GET")
    return json(
      await showWifi(e, new URL(req.url).searchParams.get("c") || ""),
      200,
      { "X-Robots-Tag": "noindex" },
    );
  // The public half of each signing key, so records can be checked elsewhere.
  if (action === "keys" && req.method === "GET")
    return json({ algorithm: "Ed25519", keys: await publicKeys(e) });
  if (req.method === "POST") {
    expect(
      (demo || req.headers.get("origin") === e.APP_ORIGIN) &&
        req.headers.get("content-type")?.split(";")[0] === "application/json",
      "Invalid request origin or content type.",
      403,
    );
  }
  const client = req.headers.get("cf-connecting-ip") || "local";
  const session = demo
    ? await digest(
        req.headers
          .get("cookie")
          ?.match(/(?:^|;\s*)qrpact=([a-f0-9]{64})(?:;|$)/)?.[1] || "",
      )
    : "";
  const cookie = (token = "") => ({
    "Set-Cookie":
      "qrpact=" +
      token +
      "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
      (token ? 30 * day : 0) +
      (demo ? "" : "; Secure"),
  });
  if (action === "state" && req.method !== "GET")
    throw new Failure("GET required.", 405);
  let b;
  try {
    b = action === "state" ? {} : JSON.parse(await read());
  } catch (error) {
    if (error instanceof Failure) throw error;
    throw new Failure("Invalid JSON.");
  }
  expect(b && typeof b === "object", "Invalid request.");
  if (!demo && ["otp", "verify", "logout"].includes(action))
    throw new Failure("Not found.", 404);
  if (demo && (action === "otp" || action === "verify")) {
    const email = String(b.email || "")
      .trim()
      .toLowerCase();
    expect(
      email.length <= 254 && /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(email),
      "Enter a valid email address.",
    );
    await quota(e, action + "-ip" + client, 30, 600);
    await quota(e, action + "-email" + email, action === "otp" ? 4 : 8, 600);
    const key = (otp: string) =>
      digest(e.SERVICE_KEY + "|" + email + "|" + otp);
    if (action === "otp") {
      const otp = String(
        crypto.getRandomValues(new Uint32Array(1))[0] % 1000000,
      ).padStart(6, "0");
      await stmt(
        "INSERT OR REPLACE INTO otp VALUES(?,?,?)",
        email,
        await key(otp),
        time() + 600,
      ).run();
      return json({ otp });
    }
    const result = await stmt(
      "DELETE FROM otp WHERE email=? AND digest=? AND expires>?",
      email,
      await key(String(b.otp)),
      time(),
    ).run();
    expect(result.meta.changes, "Invalid or expired code.", 401);
    const token = random(32);
    await db.batch([
      stmt("INSERT OR IGNORE INTO accounts(email) VALUES(?)", email),
      stmt(
        "INSERT INTO sessions VALUES(?,?,?)",
        await digest(token),
        email,
        time() + 30 * day,
      ),
    ]);
    return json({ ok: true }, 200, cookie(token));
  }
  if (demo && action === "logout") {
    await stmt("DELETE FROM sessions WHERE digest=?", session).run();
    return json({ ok: true }, 200, cookie());
  }
  if (action === "support") {
    await quota(e, "help" + client, 8);
    return json(await support(e, b));
  }
  if (action === "report") {
    await quota(e, "report" + client, 10);
    const link =
      normalize(b.link) ||
      (demo &&
      typeof b.link === "string" &&
      b.link.startsWith(e.SHORT_ORIGIN + "/r/")
        ? b.link
        : "");
    expect(
      link &&
        typeof b.reason === "string" &&
        b.reason.trim() &&
        b.reason.length <= 500,
      "Include a valid link and a brief explanation.",
    );
    await stmt(
      "INSERT INTO reports(link,reason,created) VALUES(?,?,?)",
      link,
      b.reason.trim(),
      time(),
    ).run();
    return json({ ok: true });
  }
  if (action === "proof") {
    await quota(e, "proof" + client, 200);
    return json({ results: await prove(e, b.records) });
  }
  const check = async () => {
    const target = normalize(b.target);
    expect(
      target && !target.startsWith(e.APP_ORIGIN + "/wifi/"),
      "Enter a valid public website URL.",
    );
    expect(
      !(action === "static" && !demo && domainScreening(e)
        ? await blockedDomain(target)
        : await risk(e, target, demo)),
      "This link was flagged as unsafe. Use another destination.",
      422,
    );
    return target;
  };
  if (action === "static") {
    await quota(e, "free" + client, 25);
    return json({ target: await check() });
  }
  const identity = demo ? null : await authenticate(req, e);
  const a = demo
    ? await stmt(
        "SELECT a.* FROM accounts a JOIN sessions s ON s.email=a.email WHERE s.digest=? AND s.expires>?",
        session,
        time(),
      ).first<Account>()
    : (identity?.account ?? null);
  if (action === "state") {
    const codes = a
      ? (
          await stmt(
            "SELECT c.id,c.origin,c.target,c.color,c.logo,c.created,c.unsafe,c.suspended,c.archived,c.name,c.folder,coalesce((SELECT sum(hits) FROM scans WHERE code=c.id),0) hits FROM codes c WHERE owner=? ORDER BY created DESC,rowid DESC",
            a.email,
          ).all<Code>()
        ).results.map((c) => ({ ...c, wifi: c.target === wifiPage(e, c.id) }))
      : [];
    const orders = a
      ? (
          await stmt(
            "SELECT id,plan,paid_at,amount,currency,status,upgrade,receipt FROM orders WHERE email=? ORDER BY rowid DESC",
            a.email,
          ).all()
        ).results
      : [];
    return json({
      account: a && {
        ...a,
        email: identity?.email ?? a.email,
        id: identity?.id ?? "",
      },
      codes,
      stopsAt: a && !a.plan && codes.length ? await stopsAt(e, a.email) : null,
      demo,
      orders,
      domainScreening: !demo && domainScreening(e),
      sales: demo || publicKey(e) ? sales(e, demo) : 0,
      admin: isAdmin(e, a?.email, demo, identity?.id),
    });
  }
  expect(a, "Please sign in to continue.", 401);
  const actor = {
    ip: client,
    browser: (req.headers.get("user-agent") || "").slice(0, 300),
    country: (req as Request & { cf?: { country?: string } }).cf?.country || "",
    session: identity?.session ?? session.slice(0, 16),
    email: identity?.email ?? a.email,
  };
  if (action === "ops")
    return json(await operations(e, a.email, b, demo, identity?.id, actor));
  if (action === "accept") {
    expect(
      b.accept === site.policyDate,
      "Our policies changed. Refresh the page to read the current ones.",
    );
    await stmt(
      "UPDATE accounts SET accepted=?,accepted_at=? WHERE email=?",
      site.policyDate,
      time(),
      a.email,
    ).run();
    return json({ ok: true });
  }
  if (action === "logoutall") {
    if (identity) {
      await identity.revokeAll();
      return json({ ok: true });
    }
    await stmt("DELETE FROM sessions WHERE email=?", a.email).run();
    return json({ ok: true }, 200, cookie());
  }
  if (action === "checkout") {
    expect(sales(e, demo) >= b.plan, "This plan is not available yet.", 503);
    expect(
      b.accept === site.policyDate,
      "Read and accept the current terms before checkout.",
    );
    await stmt(
      "UPDATE accounts SET accepted=?,accepted_at=? WHERE email=?",
      site.policyDate,
      time(),
      a.email,
    ).run();
    expect(
      [10, 100].includes(b.plan) && b.plan > a.plan,
      "Choose an available plan.",
    );
    if (!demo) return json(await checkout(e, a, b.plan, identity!.email));
    await grant(e, a.email, random(12), b.plan, {
      amount: a.plan === 10 ? 3000 : b.plan === 100 ? 4900 : 1900,
      currency: "USD",
      status: "paid",
      upgrade: a.plan === 10,
      receipt: null,
    });
    return json({ demo: true });
  }
  if (action === "domain") {
    await quota(e, "domain" + a.email, 25);
    return json(await domain(e, a, b.host, demo));
  }
  if (action === "stats") {
    const scans = await stmt(
      "SELECT code,day,country,hits FROM scans JOIN codes ON codes.id=scans.code WHERE owner=? AND code=? ORDER BY day DESC,hits DESC",
      a.email,
      String(b.id),
    ).all();
    return json(scans.results);
  }
  if (action === "history") {
    const code = await stmt(
      "SELECT id,owner,origin,target FROM codes WHERE id=? AND owner=?",
      String(b.id),
      a.email,
    ).first<{ id: string; owner: string; origin: string; target: string }>();
    expect(code, "QR code not found.", 404);
    return json(
      await history(e, { ...code, link: code.origin + "/r/" + code.id }),
    );
  }
  if (action === "wifi") {
    const code = await stmt(
      "SELECT id FROM codes WHERE id=? AND owner=? AND target=?",
      String(b.id),
      a.email,
      wifiPage(e, String(b.id)),
    ).first<{ id: string }>();
    expect(code, "QR code not found.", 404);
    return json(await openDetails(e, code.id));
  }
  expect(
    a.plan,
    action === "create"
      ? "Choose a plan to make editable codes."
      : "Your plan has ended, so this code is locked. Get a plan to change it.",
    403,
  );
  await quota(e, "changes" + a.email, 500);
  if (action === "archive") {
    const result = await stmt(
      "UPDATE codes SET archived=? WHERE id=? AND owner=?",
      Number(!!b.archived),
      String(b.id),
      a.email,
    ).run();
    expect(result.meta.changes, "QR code not found.", 404);
    return json({ ok: true });
  }
  expect(
    a.accepted === site.policyDate,
    "Agree to the current terms and privacy policy first. Refresh the page to see them.",
    403,
  );
  const entry = async (
    event: Change["event"],
    code: string,
    origin: string,
    from: string,
    to: string,
  ): Promise<Change> => ({
    owner: a.email,
    account: identity?.id ?? (await digest(a.email)).slice(0, 16),
    by: "owner",
    event,
    code,
    link: origin + "/r/" + code,
    from,
    to,
    actor,
  });
  const name = String(b.name || "").trim(),
    folder = String(b.folder || "").trim();
  expect(
    name.length <= 80 && folder.length <= 48,
    "Shorten the name or folder.",
  );
  if (action === "create" || (action === "edit" && b.color !== undefined)) {
    expect(
      darkEnough(b.color) &&
        typeof b.logo === "string" &&
        b.logo.length < 95000 &&
        (!b.logo || /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(b.logo)),
      "Choose a darker color or a smaller logo.",
    );
  }
  if (action === "create") {
    expect(
      !b.custom || (a.verified && a.plan === 100 && a.domain),
      "Verify your domain first.",
    );
    const origin = b.custom ? "https://" + a.domain : e.SHORT_ORIGIN;
    const id = random(6);
    const details = b.kind === "wifi" ? readDetails(b.wifi) : null;
    const sealed = details ? await sealDetails(e, id, details) : "";
    const target = details ? wifiPage(e, id) : await check();
    // The quota check and insert are a single D1 statement, even for concurrent requests.
    const [result] = await logged(
      e,
      await entry(
        "created",
        id,
        origin,
        "",
        details ? await describe(details, sealed) : target,
      ),
      (log) => [
        stmt(
          "INSERT INTO codes(id,owner,origin,target,color,logo,created,checked,name,folder) SELECT ?,?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM codes WHERE owner=?) < (SELECT plan FROM accounts WHERE email=?)",
          id,
          a.email,
          origin,
          target,
          b.color,
          b.logo,
          time(),
          details ? neverDue : time(),
          name,
          folder,
          a.email,
          a.email,
        ),
        ...(details
          ? [
              stmt(
                "INSERT INTO wifi(code,sealed) SELECT ?,? WHERE EXISTS(SELECT 1 FROM codes WHERE id=?)",
                id,
                sealed,
                id,
              ),
            ]
          : []),
        log("EXISTS(SELECT 1 FROM codes WHERE id=?)", id),
      ],
    );
    expect(
      result.meta.changes,
      "Your plan's code limit has been reached.",
      409,
    );
    return json({ id });
  }
  if (action === "edit") {
    const prior = await stmt(
      "SELECT target,color,logo,name,folder,origin FROM codes WHERE id=? AND owner=?",
      String(b.id),
      a.email,
    ).first<{
      target: string;
      color: string;
      logo: string;
      name: string;
      folder: string;
      origin: string;
    }>();
    expect(prior, "QR code not found.", 404);
    const wifi = prior.target === wifiPage(e, String(b.id));
    const target = wifi ? prior.target : await check();
    expect(
      !target.startsWith(prior.origin + "/r/" + b.id),
      "A link cannot point back to itself.",
    );
    // The update applies only to the destination we read, so the record of what
    // it replaced is always right.
    const update = stmt(
      "UPDATE codes SET target=?,checked=?,unsafe=0,color=?,logo=?,name=?,folder=? WHERE id=? AND owner=? AND target=?",
      target,
      wifi ? neverDue : time(),
      b.color ?? prior.color,
      b.color === undefined ? prior.logo : b.logo,
      b.name === undefined ? prior.name : name,
      b.folder === undefined ? prior.folder : folder,
      String(b.id),
      a.email,
      prior.target,
    );
    const before =
      wifi && b.wifi !== undefined
        ? await storedDetails(e, String(b.id))
        : null;
    const details = before && readDetails(b.wifi);
    if (
      before &&
      details &&
      JSON.stringify(details) !== JSON.stringify(before.details)
    ) {
      const sealed = await sealDetails(e, String(b.id), details);
      const [, saved] = await logged(
        e,
        await entry(
          "changed",
          String(b.id),
          prior.origin,
          await describe(before.details, before.sealed),
          await describe(details, sealed),
        ),
        (log) => [
          log(
            "EXISTS(SELECT 1 FROM wifi WHERE code=? AND sealed=?)",
            String(b.id),
            before.sealed,
          ),
          stmt(
            "UPDATE wifi SET sealed=? WHERE code=? AND sealed=?",
            sealed,
            String(b.id),
            before.sealed,
          ),
          update,
        ],
      );
      expect(
        saved.meta.changes,
        "This code just changed in another window. Refresh and try again.",
        409,
      );
      return json({ ok: true });
    }
    const result =
      target === prior.target
        ? await update.run()
        : (
            await logged(
              e,
              await entry(
                "changed",
                String(b.id),
                prior.origin,
                prior.target,
                target,
              ),
              (log) => [
                log(
                  "EXISTS(SELECT 1 FROM codes WHERE id=? AND owner=? AND target=?)",
                  String(b.id),
                  a.email,
                  prior.target,
                ),
                update,
              ],
            )
          )[1];
    expect(
      result.meta.changes,
      "This code just changed in another window. Refresh and try again.",
      409,
    );
    return json({ ok: true });
  }
  throw new Failure("Not found.", 404);
}
export async function handle(
  req: Request,
  e: Env,
  demo = false,
  ctx?: Pick<ExecutionContext, "waitUntil">,
) {
  try {
    const u = new URL(req.url);
    const id = u.pathname.match(/^\/r\/([a-f0-9]{12})$/)?.[1];
    if (id) {
      expect(["GET", "HEAD"].includes(req.method), "Method not allowed.", 405);
      const code = await e.DB.prepare(
        "SELECT target,unsafe,suspended,owner,plan FROM codes JOIN accounts ON email=owner WHERE id=? AND origin=?",
      )
        .bind(id, u.origin)
        .first<{
          target: string;
          unsafe: number;
          suspended: number;
          owner: string;
          plan: number;
        }>();
      expect(code, "Unknown QR code.", 404);
      if (code.unsafe || code.suspended)
        return new Response(
          "This destination has been blocked for safety. Contact QRpact support to request a review.",
          { status: 403, headers: { "Cache-Control": "no-store" } },
        );
      const paused = !code.plan && (await stopped(e, code.owner));
      if (req.method === "GET" && !paused) {
        const country =
          (req as Request & { cf?: { country?: string } }).cf?.country || "XX";
        const count = Promise.resolve()
          .then(() =>
            e.DB.prepare(
              "INSERT INTO scans VALUES(?,?,?,1) ON CONFLICT(code,day,country) DO UPDATE SET hits=hits+1",
            )
              .bind(
                id,
                new Date().toISOString().slice(0, 10),
                /^[A-Z]{2}$/.test(country) ? country : "XX",
              )
              .run(),
          )
          .catch(() => console.error("Scan count write failed"));
        if (ctx) ctx.waitUntil(count);
        else await count;
      }
      return new Response(null, {
        status: 302,
        headers: {
          Location: paused ? e.APP_ORIGIN + "/paused/" : code.target,
          "Cache-Control": "private, no-store",
          "Referrer-Policy": "no-referrer",
          "X-Robots-Tag": "noindex",
        },
      });
    }
    expect(
      (u.origin === e.APP_ORIGIN ||
        (u.origin === e.SHORT_ORIGIN && u.pathname === "/api/webhook")) &&
        /^\/api\/[a-z]+$/.test(u.pathname),
      "Not found.",
      404,
    );
    return await api(req, e, u.pathname.slice(5), demo);
  } catch (err) {
    if (err instanceof Failure) return json({ error: err.message }, err.status);
    return json({ error: "Service unavailable. Please try again." }, 503);
  }
}
export async function recheck(e: Env) {
  const now = time();
  await e.DB.batch(
    ["sessions", "otp", "quotas"].map((table) =>
      e.DB.prepare("DELETE FROM " + table + " WHERE expires<=?").bind(now),
    ),
  );
  const cutoff = now - day + 300;
  const due = await e.DB.prepare(
    "SELECT target FROM codes WHERE checked<=? ORDER BY checked LIMIT 20",
  )
    .bind(cutoff)
    .all<{ target: string }>();
  const targets = [...new Set(due.results.map((c) => c.target))];
  const results = await Promise.allSettled(
    targets.map(async (target) => {
      const unsafe = await risk(e, target);
      await e.DB.prepare(
        "UPDATE codes SET checked=?,unsafe=? WHERE target=? AND checked<=?",
      )
        .bind(now, Number(unsafe), target, cutoff)
        .run();
    }),
  );
  if (now % 3600 < 60) await notifyOperator(e);
  if (results.some((r) => r.status === "rejected"))
    throw Error("Safety checks failed. Unchecked destinations will retry.");
  if (now % 3600 < 60 || targets.length)
    await e.DB.prepare("INSERT OR REPLACE INTO jobs VALUES('safety',?)")
      .bind(now)
      .run();
  if (now % 86400 < 60) {
    await eraseOldDetails(e, now);
    await e.DB.batch(
      ["reports", "tickets"].map((table) =>
        e.DB.prepare(
          "DELETE FROM " + table + " WHERE resolved>0 AND resolved<?",
        ).bind(now - day * 90),
      ),
    );
  }
}
export default {
  fetch: (r: Request, e: Env, ctx: ExecutionContext) =>
    handle(r, e, false, ctx),
  scheduled: (_event: ScheduledController, e: Env, ctx: ExecutionContext) =>
    ctx.waitUntil(recheck(e)),
};
