import { expect, Failure, type Env } from "./services";

// This is an explicit free-stage option. Never retry a failed Web Risk
// lookup using the less specific hostname filter.
export function domainScreening(e: Env) {
  return (
    e.SALES === "free" && e.STATIC_DOMAIN_SCREENING === "on" && !e.WEB_RISK_KEY
  );
}

type Answer = { type: number; data: string };
type DNSResult = {
  Status: number;
  TC?: boolean;
  Answer?: Answer[];
  Comment?: string[];
};

export async function blockedDomain(target: string) {
  const host = new URL(target).hostname;
  const lookup = async (type: "A" | "AAAA") => {
    const url = new URL("https://security.cloudflare-dns.com/dns-query");
    url.searchParams.set("name", host);
    url.searchParams.set("type", type);
    const res = await fetch(url, {
      headers: { Accept: "application/dns-json" },
      signal: AbortSignal.timeout(6000),
      redirect: "manual",
    });
    if (!res.ok) throw Error("DNS unavailable");
    return (await res.json()) as DNSResult;
  };
  try {
    for (const type of ["A", "AAAA"] as const) {
      const reply = await lookup(type);
      if (reply.Comment?.some((c) => /EDE\((15|16|17|18)\)/.test(c)))
        return true;
      if (reply.Status === 3) break;
      if (reply.Status !== 0 || reply.TC)
        throw Error("Incomplete DNS response");
      const records = (reply.Answer || []).filter(
        (r) => r.type === (type === "A" ? 1 : 28),
      );
      if (!records.length) continue;
      if (
        records.some(
          (r) =>
            r.data === "0.0.0.0" ||
            r.data === "::" ||
            r.data === "0:0:0:0:0:0:0:0",
        )
      )
        return true;
      if (
        records.every((r) =>
          type === "A"
            ? /^(?:\d{1,3}\.){3}\d{1,3}$/.test(r.data)
            : /^[a-f0-9:]+:[a-f0-9:]+$/i.test(r.data),
        )
      )
        return false;
      throw Error("Invalid DNS answer");
    }
  } catch {
    throw new Failure(
      "We couldn’t check that domain. Please try again shortly.",
      503,
    );
  }
  throw new Failure(
    "We couldn’t find that website. Check the domain and try again.",
    422,
  );
}

// Independent Worker isolates must use the same random salt each UTC day.
// Provision on first use so existing free deployments need no manual SQL.
// No IPs, URLs, provider keys or account information enter this table.
const seeds = new WeakMap<Env["DB"], { expires: number; seed: string }>();
export async function quotaSeed(e: Env, expires: number) {
  if (e.SERVICE_KEY) return e.SERVICE_KEY;
  expect(
    e.SALES === "free" && e.STATIC_DOMAIN_SCREENING === "on",
    "Download limits are not configured yet.",
    503,
  );
  const db = e.DB,
    current = seeds.get(db);
  if (current?.expires === expires) return current.seed;
  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS quota_salts (expires INTEGER PRIMARY KEY, seed TEXT NOT NULL)",
    )
    .run();
  const [, , result] = await db.batch<{ seed: string }>([
    db
      .prepare("DELETE FROM quota_salts WHERE expires <= ?")
      .bind(Math.floor(Date.now() / 1000)),
    db
      .prepare(
        "INSERT OR IGNORE INTO quota_salts(expires,seed) VALUES (?,lower(hex(randomblob(32))))",
      )
      .bind(expires),
    db.prepare("SELECT seed FROM quota_salts WHERE expires=?").bind(expires),
  ]);
  const seed = result.results[0]?.seed;
  expect(seed, "Download limits unavailable. Try again shortly.", 503);
  seeds.set(db, { expires, seed });
  return seed;
}
