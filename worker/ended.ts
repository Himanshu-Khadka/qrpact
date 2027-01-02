import type { Env } from "./services";

// Codes keep working for 14 days after a full refund, so the owner can replace
// printed ones. Then scans stop until the account has a plan again. Each account
// gets the 14 days once, so buying and refunding again doesn't add more.
const grace = 14 * 86400;
const ready = new WeakSet<Env["DB"]>();

/** When this account's codes stop, or null while it has a plan. */
export async function stopsAt(e: Env, owner: string) {
  if (!ready.has(e.DB)) {
    await e.DB.prepare(
      "CREATE TABLE IF NOT EXISTS ended(owner TEXT PRIMARY KEY, at INTEGER NOT NULL)",
    ).run();
    ready.add(e.DB);
  }
  await e.DB.prepare(
    "INSERT OR IGNORE INTO ended SELECT email,? FROM accounts WHERE email=? AND plan=0",
  )
    .bind(Math.floor(Date.now() / 1000), owner)
    .run();
  const row = await e.DB.prepare(
    "SELECT at FROM ended JOIN accounts ON email=owner WHERE owner=? AND plan=0",
  )
    .bind(owner)
    .first<{ at: number }>();
  return row && row.at + grace;
}
export async function stopped(e: Env, owner: string) {
  const at = await stopsAt(e, owner);
  return at !== null && at <= Date.now() / 1000;
}
