import { categories, normalize, type PersonRow } from "../lib/shared";
import { history, logged, type Actor } from "./history";
import { digest, expect, type Env } from "./services";

const now = () => Math.floor(Date.now() / 1000);
export function isAdmin(
  e: Env,
  email: string | undefined,
  demo: boolean,
  id?: string,
) {
  if (!demo) return !!id && id === e.CLERK_ADMIN_USER_ID;
  return (
    !!email && !!e.ADMIN_EMAIL && email === e.ADMIN_EMAIL.toLowerCase().trim()
  );
}
export async function support(e: Env, b: Record<string, unknown>) {
  const category = String(b.category),
    email = String(b.email || "")
      .trim()
      .toLowerCase();
  const message = String(b.message || "").trim();
  expect(
    categories.includes(category) &&
      email.length <= 254 &&
      /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(email),
    "Choose a topic and enter a valid email.",
  );
  expect(
    message.length >= 5 && message.length <= 2000,
    "Enter a message between 5 and 2,000 characters.",
  );
  const id = crypto.randomUUID().slice(0, 13).toUpperCase();
  await e.DB.prepare(
    "INSERT INTO tickets(id,email,category,message,created) VALUES(?,?,?,?,?)",
  )
    .bind(id, email, category, message, now())
    .run();
  return { id };
}
export async function operations(
  e: Env,
  email: string,
  b: Record<string, unknown>,
  demo: boolean,
  id: string | undefined,
  actor: Actor,
) {
  expect(isAdmin(e, email, demo, id), "Access denied.", 403);
  const db = e.DB,
    action = b.action;
  if (action === "resolve" || action === "reopen") {
    expect(["reports", "tickets"].includes(String(b.queue)), "Invalid queue.");
    const table = b.queue === "reports" ? "reports" : "tickets";
    await db.batch([
      db
        .prepare("UPDATE " + table + " SET resolved=? WHERE id=?")
        .bind(action === "resolve" ? now() : 0, String(b.id)),
      db
        .prepare("INSERT INTO audit(actor,event,item,created) VALUES(?,?,?,?)")
        .bind(email, action, table + "/" + String(b.id), now()),
    ]);
  } else if (action === "people") {
    // An email, part of one, an account ID or a printed link.
    const query = String(b.query || "")
      .trim()
      .slice(0, 300);
    const code = query.match(/\/r\/([a-f0-9]{12})\/?$/)?.[1];
    const [where, value] = code
      ? ["a.email=(SELECT owner FROM codes WHERE id=?)", code]
      : query.startsWith("user_")
        ? ["a.clerk_id=?", query]
        : ["instr(lower(a.email),?)>0", query.toLowerCase()];
    const { results } = await db
      .prepare(
        "SELECT a.email,a.clerk_id,a.plan,a.accepted_at,(SELECT count(*) FROM codes WHERE owner=a.email) codes FROM accounts a WHERE " +
          where +
          " ORDER BY a.rowid DESC LIMIT 25",
      )
      .bind(value)
      .all<PersonRow>();
    return { people: results, code: code || "" };
  } else if (action === "person") {
    const owner = String(b.owner);
    const [account, orders, codes] = await db.batch([
      db
        .prepare(
          "SELECT a.email,a.clerk_id,a.plan,a.domain,a.accepted,a.accepted_at,(SELECT count(*) FROM codes WHERE owner=a.email) codes FROM accounts a WHERE a.email=?",
        )
        .bind(owner),
      db
        .prepare(
          "SELECT id,plan,paid_at,amount,currency,status,upgrade,receipt FROM orders WHERE email=? ORDER BY rowid DESC",
        )
        .bind(owner),
      db
        .prepare(
          "SELECT c.id,c.origin||'/r/'||c.id link,c.target,c.name,c.created,c.archived,c.unsafe,c.suspended,coalesce((SELECT sum(hits) FROM scans WHERE code=c.id),0) hits,(SELECT count(*) FROM reports WHERE link=c.origin||'/r/'||c.id) reports FROM codes c WHERE c.owner=? ORDER BY c.created DESC LIMIT 200",
        )
        .bind(owner),
      db
        .prepare("INSERT INTO audit(actor,event,item,created) VALUES(?,?,?,?)")
        .bind(email, "opened account", owner, now()),
    ]);
    expect(account.results[0], "No matching account.", 404);
    return {
      account: account.results[0],
      orders: orders.results,
      codes: codes.results,
    };
  } else if (action === "casefile") {
    // The reference is required, so every file that leaves has a reason on record.
    const reference = String(b.reference || "").trim();
    expect(
      reference.length >= 3 && reference.length <= 120,
      "Enter the case or warrant number, or the reason.",
    );
    await db
      .prepare("INSERT INTO audit(actor,event,item,created) VALUES(?,?,?,?)")
      .bind(
        email,
        "saved case file: " + reference,
        String(b.owner).slice(0, 254),
        now(),
      )
      .run();
    return { ok: true, at: new Date().toISOString(), by: email };
  } else if (["block", "unblock", "history"].includes(String(action))) {
    const raw =
      normalize(b.link) ||
      (typeof b.link === "string" && b.link.startsWith(e.SHORT_ORIGIN + "/r/")
        ? b.link
        : "");
    expect(raw, "Use the full printed link.");
    const u = new URL(raw);
    const id = u.pathname.match(/^\/r\/([a-f0-9]{12})$/)?.[1];
    expect(id, "Enter a QRpact short link.");
    const code = await db
      .prepare(
        "SELECT c.id,c.owner,c.target,c.suspended,a.clerk_id FROM codes c JOIN accounts a ON a.email=c.owner WHERE c.id=? AND c.origin=?",
      )
      .bind(id, u.origin)
      .first<{
        id: string;
        owner: string;
        target: string;
        suspended: number;
        clerk_id: string | null;
      }>();
    expect(code, "No matching code on that hostname.", 404);
    const link = u.origin + "/r/" + id;
    const audit = db
      .prepare("INSERT INTO audit(actor,event,item,created) VALUES(?,?,?,?)")
      .bind(email, String(action), id, now());
    if (action === "history") {
      // Opening someone's encrypted details leaves its own trace.
      await audit.run();
      return {
        ...(await history(e, { ...code, link }, true)),
        owner: code.owner,
        link,
      };
    }
    const next = Number(action === "block");
    if (code.suspended === next) await audit.run();
    else
      await logged(
        e,
        {
          owner: code.owner,
          account: code.clerk_id ?? (await digest(code.owner)).slice(0, 16),
          by: "operator",
          event: next ? "blocked" : "unblocked",
          code: id,
          link,
          from: code.target,
          to: next ? "" : code.target,
          actor,
        },
        (log) => [
          log(
            "EXISTS(SELECT 1 FROM codes WHERE id=? AND suspended!=?)",
            id,
            next,
          ),
          db
            .prepare("UPDATE codes SET suspended=? WHERE id=? AND origin=?")
            .bind(next, id, u.origin),
          audit,
        ],
      );
  } else expect(!action, "Unknown action.");
  const [total, tickets, reports, recent, revenue, access] = await db.batch([
    db
      .prepare(
        "SELECT (SELECT count(*) FROM accounts) customers,(SELECT count(*) FROM accounts WHERE plan>0) paid,(SELECT count(*) FROM codes) codes,(SELECT coalesce(sum(hits),0) FROM scans) scans,(SELECT count(*) FROM codes WHERE checked<?) overdue,(SELECT last_ok FROM jobs WHERE name='safety') lastCheck",
      )
      .bind(now() - 86400),
    db.prepare(
      "SELECT * FROM tickets ORDER BY resolved>0,created DESC LIMIT 100",
    ),
    db.prepare(
      "SELECT * FROM reports ORDER BY resolved>0,created DESC LIMIT 100",
    ),
    db.prepare(
      "SELECT id,email,plan,status,paid_at,amount,currency,upgrade FROM orders ORDER BY rowid DESC LIMIT 25",
    ),
    db.prepare(
      "SELECT currency,sum(amount) amount FROM orders WHERE status='paid' AND currency IS NOT NULL GROUP BY currency",
    ),
    db.prepare(
      "SELECT id,actor,event,item,created FROM audit ORDER BY id DESC LIMIT 25",
    ),
  ]);
  return {
    totals: total.results[0],
    tickets: tickets.results,
    reports: reports.results,
    recent: recent.results,
    revenue: revenue.results,
    access: access.results,
  };
}

// Optional digest. Never include message text, destinations or customer addresses.
export async function notifyOperator(e: Env) {
  if (!e.ALERT_EMAIL || !e.RESEND_KEY || !e.EMAIL_FROM) return;
  const last =
    (
      await e.DB.prepare("SELECT last_ok FROM jobs WHERE name='digest'").first<{
        last_ok: number;
      }>()
    )?.last_ok || 0;
  const counts = await e.DB.prepare(
    "SELECT (SELECT count(*) FROM tickets WHERE resolved=0 AND created>?) tickets,(SELECT count(*) FROM reports WHERE resolved=0 AND created>?) reports,(SELECT count(*) FROM codes WHERE checked<?) overdue",
  )
    .bind(last, last, now() - 86400)
    .first<{ tickets: number; reports: number; overdue: number }>();
  if (!counts || !(counts.tickets || counts.reports || counts.overdue)) return;
  const start = now() - 1;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + e.RESEND_KEY,
    },
    body: JSON.stringify({
      from: e.EMAIL_FROM,
      to: [e.ALERT_EMAIL],
      subject: "QRpact needs your attention",
      text: [
        counts.tickets + " new support requests",
        counts.reports + " new reports",
        counts.overdue + " overdue destination checks",
        e.APP_ORIGIN + "/#ops",
      ].join("\n"),
    }),
  });
  if (!r.ok) throw Error("Operator notification failed");
  await e.DB.prepare("INSERT OR REPLACE INTO jobs VALUES('digest',?)")
    .bind(start)
    .run();
}
