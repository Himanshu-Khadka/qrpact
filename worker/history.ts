import type { D1PreparedStatement } from "@cloudflare/workers-types";
import { digest, expect, Failure, hex, needed, type Env } from "./services";
import type { HistoryEntry, SignedRecord } from "../lib/shared";

// An append-only record of where each editable code pointed, and when.
//
// 1. Every entry is signed with an Ed25519 key. Anyone can check it with the
//    public key, and nobody can write a valid entry by editing the database.
// 2. Each entry contains the hash of the account's previous one, so removing or
//    rewriting an old entry breaks the chain.
// 3. Database triggers refuse updates and deletes.
// 4. The network address and browser behind a change are encrypted. Only the
//    Worker can open them, and only for a signed-in operator.
//
// The tables are created on first use, so a deployment needs no manual SQL.
const schema = [
  "CREATE TABLE IF NOT EXISTS wifi(code TEXT PRIMARY KEY, sealed TEXT NOT NULL)",
  `CREATE TABLE IF NOT EXISTS change_keys(
    id TEXT PRIMARY KEY, public TEXT NOT NULL, secret TEXT NOT NULL,
    seal TEXT NOT NULL, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS changes(
    owner TEXT NOT NULL, seq INTEGER NOT NULL, code TEXT NOT NULL,
    record TEXT NOT NULL, hash TEXT NOT NULL, signature TEXT NOT NULL,
    key TEXT NOT NULL, sealed TEXT NOT NULL, created INTEGER NOT NULL,
    PRIMARY KEY(owner,seq))`,
  "CREATE INDEX IF NOT EXISTS changes_code ON changes(code)",
  "CREATE INDEX IF NOT EXISTS changes_sealed ON changes(created) WHERE sealed!=''",
  `CREATE TRIGGER IF NOT EXISTS changes_keep BEFORE DELETE ON changes
    BEGIN SELECT RAISE(ABORT,'changes are append-only'); END`,
  // The encrypted details can be erased later. Nothing else can change.
  `CREATE TRIGGER IF NOT EXISTS changes_fixed BEFORE UPDATE ON changes
    WHEN NEW.sealed!='' OR NEW.owner!=OLD.owner OR NEW.seq!=OLD.seq
      OR NEW.code!=OLD.code OR NEW.record!=OLD.record OR NEW.hash!=OLD.hash
      OR NEW.signature!=OLD.signature OR NEW.key!=OLD.key
      OR NEW.created!=OLD.created
    BEGIN SELECT RAISE(ABORT,'changes are append-only'); END`,
];
const ready = new WeakSet<Env["DB"]>();
export async function prepareTables(e: Env) {
  if (ready.has(e.DB)) return;
  const made = await e.DB.prepare(
    "SELECT count(*) n FROM sqlite_master WHERE name IN ('wifi','changes_fixed')",
  ).first<{ n: number }>();
  // The last statement is only reached once all the others exist.
  if (made?.n !== 2) for (const sql of schema) await e.DB.prepare(sql).run();
  ready.add(e.DB);
}

const enc = new TextEncoder();
const b64 = (data: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(data)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function encrypt(key: CryptoKey, data: Uint8Array, context: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(context) },
    key,
    data as BufferSource,
  );
  return b64(iv) + "." + b64(box);
}
async function decrypt(key: CryptoKey, box: string, context: string) {
  const [iv, data] = box.split(".").map(unb64);
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: enc.encode(context) },
      key,
      data,
    ),
  );
}
type Keys = { id: string; sign: CryptoKey; seal: CryptoKey };
const cache = new WeakMap<Env["DB"], { service: string; keys: Keys }>();
// Random keys are made once and stored encrypted under SERVICE_KEY. Changing
// SERVICE_KEY starts new ones. Old public keys stay, so old records still check.
async function keys(e: Env): Promise<Keys> {
  needed(e.SERVICE_KEY);
  const service = e.SERVICE_KEY!;
  const known = cache.get(e.DB);
  if (known?.service === service) return known.keys;
  await prepareTables(e);
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(service),
    "HKDF",
    false,
    ["deriveKey", "deriveBits"],
  );
  const from = (info: string) => ({
    name: "HKDF",
    hash: "SHA-256",
    salt: enc.encode("qrpact"),
    info: enc.encode(info),
  });
  const wrap = await crypto.subtle.deriveKey(
    from("history-wrap"),
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const id = hex(await crypto.subtle.deriveBits(from("history-id"), base, 64));
  const find = () =>
    e.DB.prepare("SELECT secret,seal FROM change_keys WHERE id=?")
      .bind(id)
      .first<{ secret: string; seal: string }>();
  let row = await find();
  if (!row) {
    const pair = (await crypto.subtle.generateKey("Ed25519", true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    const secret = (await crypto.subtle.exportKey(
      "pkcs8",
      pair.privateKey,
    )) as ArrayBuffer;
    const open = (await crypto.subtle.exportKey(
      "raw",
      pair.publicKey,
    )) as ArrayBuffer;
    await e.DB.prepare("INSERT OR IGNORE INTO change_keys VALUES(?,?,?,?,?)")
      .bind(
        id,
        b64(open),
        await encrypt(wrap, new Uint8Array(secret), id + "|sign"),
        await encrypt(
          wrap,
          crypto.getRandomValues(new Uint8Array(32)),
          id + "|seal",
        ),
        Math.floor(Date.now() / 1000),
      )
      .run();
    // Another request may have stored its pair first. Use the stored one.
    row = await find();
  }
  expect(row, "Link history is unavailable. Please try again.", 503);
  const made = {
    id,
    sign: await crypto.subtle.importKey(
      "pkcs8",
      await decrypt(wrap, row.secret, id + "|sign"),
      "Ed25519",
      false,
      ["sign"],
    ),
    seal: await crypto.subtle.importKey(
      "raw",
      await decrypt(wrap, row.seal, id + "|seal"),
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    ),
  };
  cache.set(e.DB, { service, keys: made });
  return made;
}
export const sealBox = async (e: Env, text: string, context: string) =>
  encrypt((await keys(e)).seal, enc.encode(text), context);
export const openBox = async (e: Env, box: string, context: string) =>
  new TextDecoder().decode(await decrypt((await keys(e)).seal, box, context));
const sign = async (k: Keys, text: string) =>
  b64(await crypto.subtle.sign("Ed25519", k.sign, enc.encode(text)));

export type Actor = {
  ip: string;
  browser: string;
  country: string;
  session: string;
  email: string;
};
export type Change = {
  owner: string; // the account's database key, never part of the signed text
  account: string; // an opaque account ID
  by: "owner" | "operator";
  event: "created" | "changed" | "blocked" | "unblocked";
  code: string;
  link: string;
  from: string;
  to: string;
  actor: Actor;
};
/**
 * Writes the entry and the change itself in one transaction, so neither can
 * exist alone. `write` gets a statement that adds the entry only when its
 * condition holds, and returns the statements to run in order.
 */
export async function logged(
  e: Env,
  change: Change,
  write: (
    entry: (
      condition: string,
      ...args: (string | number)[]
    ) => D1PreparedStatement,
    hash: string,
  ) => D1PreparedStatement[],
) {
  const k = await keys(e);
  await prepareTables(e);
  for (let attempt = 0; attempt < 12; attempt++) {
    const last = await e.DB.prepare(
      "SELECT seq,hash FROM changes WHERE owner=? ORDER BY seq DESC LIMIT 1",
    )
      .bind(change.owner)
      .first<{ seq: number; hash: string }>();
    const now = Math.floor(Date.now() / 1000),
      seq = (last?.seq || 0) + 1,
      at = new Date(now * 1000).toISOString();
    const sealed = await encrypt(
      k.seal,
      enc.encode(JSON.stringify(change.actor)),
      [change.account, seq, change.code, at].join("|"),
    );
    const record = JSON.stringify({
      v: 1,
      service: new URL(e.APP_ORIGIN).host,
      account: change.account,
      seq,
      at,
      event: change.event,
      by: change.by,
      code: change.code,
      link: change.link,
      from: change.from,
      to: change.to,
      details: await digest(sealed),
      previous: last?.hash || "0".repeat(64),
    });
    const hash = await digest(record);
    const signature = await sign(k, record);
    try {
      return await e.DB.batch(
        write(
          (condition, ...args) =>
            e.DB.prepare(
              "INSERT INTO changes(owner,seq,code,record,hash,signature,key,sealed,created) SELECT ?,?,?,?,?,?,?,?,? WHERE " +
                condition,
            ).bind(
              change.owner,
              seq,
              change.code,
              record,
              hash,
              signature,
              k.id,
              sealed,
              now,
              ...args,
            ),
          hash,
        ),
      );
    } catch (error) {
      // Two changes in one account raced for the same number. Sign again.
      if (!/UNIQUE/i.test(String(error))) throw error;
    }
  }
  throw new Failure("Too many changes at once. Please try again.", 503);
}

type Row = {
  seq: number;
  record: string;
  hash: string;
  signature: string;
  key: string;
  sealed: string;
  before: string | null;
};
export async function publicKeys(e: Env) {
  await prepareTables(e);
  const { results } = await e.DB.prepare(
    "SELECT id,public,created FROM change_keys ORDER BY created",
  ).all<{ id: string; public: string; created: number }>();
  return results;
}
async function verifier(e: Env) {
  const all = new Map(
    (await publicKeys(e)).map((k) => [
      k.id,
      crypto.subtle.importKey("raw", unb64(k.public), "Ed25519", false, [
        "verify",
      ]),
    ]),
  );
  return async (r: SignedRecord) => {
    try {
      const key = await all.get(r.key);
      return (
        !!key &&
        (await crypto.subtle.verify(
          "Ed25519",
          key,
          unb64(r.signature),
          enc.encode(r.record),
        ))
      );
    } catch {
      return false;
    }
  };
}
const shown = 50;
/** Everything recorded for one code, newest first, with the newest 50 checked. */
export async function history(
  e: Env,
  code: { id: string; owner: string; link: string; target: string },
  reveal = false,
) {
  await prepareTables(e);
  const [found, chain] = await e.DB.batch([
    e.DB.prepare(
      "SELECT c.seq,c.record,c.hash,c.signature,c.key,c.sealed,p.hash before FROM changes c LEFT JOIN changes p ON p.owner=c.owner AND p.seq=c.seq-1 WHERE c.code=? AND c.owner=? ORDER BY c.seq DESC LIMIT 1000",
    ).bind(code.id, code.owner),
    // Every number is present and every entry names the one before it.
    e.DB.prepare(
      "SELECT count(*) n,coalesce(max(c.seq),0) top,coalesce(sum(json_extract(c.record,'$.previous')=coalesce(p.hash,?)),0) joined FROM changes c LEFT JOIN changes p ON p.owner=c.owner AND p.seq=c.seq-1 WHERE c.owner=?",
    ).bind("0".repeat(64), code.owner),
  ]);
  const rows = found.results as Row[];
  const total = chain.results[0] as { n: number; top: number; joined: number };
  const verify = await verifier(e);
  const k = await keys(e);
  let intact = total.n === total.top && total.n === total.joined;
  const entries: HistoryEntry[] = [];
  for (const [i, r] of rows.entries()) {
    const entry: HistoryEntry = {
      record: r.record,
      signature: r.signature,
      key: r.key,
    };
    if (i < shown) {
      entry.valid =
        (await digest(r.record)) === r.hash &&
        (!r.sealed ||
          (await digest(r.sealed)) === JSON.parse(r.record).details) &&
        (await verify(r));
      intact &&= entry.valid;
      if (reveal && r.sealed) {
        const d = JSON.parse(r.record);
        entry.actor = await decrypt(
          k.seal,
          r.sealed,
          [d.account, d.seq, d.code, d.at].join("|"),
        )
          .then((b) => JSON.parse(new TextDecoder().decode(b)))
          .catch(() => undefined);
      }
    }
    entries.push(entry);
  }
  // Signed too, so leaving the latest change out of a saved file shows.
  const record = JSON.stringify({
    v: 1,
    service: new URL(e.APP_ORIGIN).host,
    type: "summary",
    at: new Date().toISOString(),
    code: code.id,
    link: code.link,
    destination: code.target,
    changes: rows.length,
    latest: rows[0]?.hash || "",
  });
  return {
    intact,
    entries,
    summary: { record, signature: await sign(k, record), key: k.id },
  };
}
/** Checks signatures from a saved file. Needs no account and reads no codes. */
export async function prove(e: Env, input: unknown) {
  expect(
    Array.isArray(input) &&
      input.length > 0 &&
      input.length <= shown &&
      input.every(
        (r) =>
          r &&
          typeof r.record === "string" &&
          r.record.length <= 8000 &&
          typeof r.signature === "string" &&
          r.signature.length <= 100 &&
          typeof r.key === "string",
      ),
    "This isn’t a QRpact history file.",
  );
  await prepareTables(e);
  const verify = await verifier(e);
  return Promise.all(
    input.map(async (r: SignedRecord) => ({
      valid: await verify(r),
      hash: await digest(r.record),
    })),
  );
}
/** The encrypted network details are only kept for a year. */
export async function eraseOldDetails(e: Env, now: number) {
  await prepareTables(e);
  await e.DB.prepare(
    "UPDATE changes SET sealed='' WHERE sealed!='' AND created<?",
  )
    .bind(now - 365 * 86400)
    .run();
}
