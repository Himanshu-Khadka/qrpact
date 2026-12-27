import type { D1Database } from "@cloudflare/workers-types";
import { hostOK, type Account } from "../lib/shared";
export type Env = {
  DB: D1Database;
  APP_ORIGIN: string;
  SHORT_ORIGIN: string;
  SERVICE_KEY: string;
  WEB_RISK_KEY?: string;
  RESEND_KEY?: string;
  EMAIL_FROM?: string;
  LEMON_KEY?: string;
  STORE_ID?: string;
  STARTER_ID?: string;
  PRO_ID?: string;
  WEBHOOK_SECRET?: string;
  CF_TOKEN?: string;
  ZONE_ID?: string;
  CNAME?: string;
  ADMIN_EMAIL?: string;
  ALERT_EMAIL?: string;
  SALES?: "free" | "starter" | "pro";
  UPGRADE_ID?: string;
};
export class Failure extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function expect(
  condition: unknown,
  message: string,
  status = 400,
): asserts condition {
  if (!condition) throw new Failure(message, status);
}
export function needed(...values: unknown[]) {
  expect(values.every(Boolean), "This service is not configured yet.", 503);
}
const enc = new TextEncoder();
export function hex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export async function digest(s: string) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}
export async function validSignature(
  key: string,
  text: string,
  signature: string,
) {
  if (!/^[a-f0-9]{64}$/.test(signature)) return false;
  const k = await crypto.subtle.importKey(
    "raw",
    enc.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    "HMAC",
    k,
    Uint8Array.from(signature.match(/../g)!, (x) => parseInt(x, 16)),
    enc.encode(text),
  );
}
export async function risk(e: Env, target: string, demo = false) {
  if (demo) return new URL(target).hostname === "unsafe.example.com";
  needed(e.WEB_RISK_KEY);
  const url = new URL("https://webrisk.googleapis.com/v1/uris:search");
  for (const threat of ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"])
    url.searchParams.append("threatTypes", threat);
  url.searchParams.set("uri", target);
  const res = await fetch(url, {
    headers: { "X-Goog-Api-Key": e.WEB_RISK_KEY! },
    signal: AbortSignal.timeout(8000),
  });
  expect(res.ok, "Link safety check unavailable. Please try again later.", 503);
  const result = await res.json();
  expect(
    result &&
      typeof result === "object" &&
      !Array.isArray(result) &&
      !("error" in result),
    "Link safety check failed.",
    503,
  );
  return Boolean(result.threat);
}
export async function emailCode(e: Env, email: string, otp: string) {
  needed(e.RESEND_KEY, e.EMAIL_FROM);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + e.RESEND_KEY,
    },
    body: JSON.stringify({
      from: e.EMAIL_FROM,
      to: [email],
      subject: "Your QRpact sign-in code",
      text:
        "Your code is " +
        otp +
        ". It expires in 10 minutes. If you didn't request this, ignore this message.",
    }),
  });
  expect(res.ok, "We couldn't send the sign-in code. Try again later.", 503);
}
export function sales(e: Env, demo = false): number {
  if (demo) return 100;
  if (
    !["starter", "pro"].includes(e.SALES || "") ||
    ![
      e.STARTER_ID,
      e.LEMON_KEY,
      e.STORE_ID,
      e.WEBHOOK_SECRET,
      e.WEB_RISK_KEY,
      e.RESEND_KEY,
      e.EMAIL_FROM,
    ].every(Boolean)
  )
    return 0;
  if (
    e.SALES === "pro" &&
    [e.PRO_ID, e.UPGRADE_ID, e.CF_TOKEN, e.ZONE_ID, e.CNAME].every(Boolean) &&
    new Set([e.PRO_ID, e.UPGRADE_ID, e.STARTER_ID]).size === 3
  )
    return 100;
  return 10;
}
export async function checkout(e: Env, a: Account, plan: number) {
  const variant =
    plan === 10 ? e.STARTER_ID : a.plan === 10 ? e.UPGRADE_ID : e.PRO_ID;
  needed(e.LEMON_KEY, e.STORE_ID, variant);
  const res = await fetch("https://api.lemonsqueezy.com/v1/checkouts", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + e.LEMON_KEY,
      Accept: "application/vnd.api+json",
      "Content-Type": "application/vnd.api+json",
    },
    body: JSON.stringify({
      data: {
        type: "checkouts",
        attributes: {
          checkout_data: { email: a.email, custom: { account: a.email } },
          product_options: {
            enabled_variants: [Number(variant)],
            redirect_url: e.APP_ORIGIN + "/?paid=1",
          },
        },
        relationships: {
          store: { data: { type: "stores", id: e.STORE_ID } },
          variant: { data: { type: "variants", id: variant } },
        },
      },
    }),
  });
  expect(res.ok, "Checkout unavailable. Please try again.", 503);
  const url = (await res.json()).data?.attributes?.url;
  expect(
    url && new URL(url).protocol === "https:",
    "Checkout unavailable.",
    503,
  );
  return { url };
}
export async function grant(
  e: Env,
  email: string,
  id: string,
  plan: number,
  details?: {
    amount: number | null;
    currency: string | null;
    receipt: string | null;
    upgrade: boolean;
    status: string;
  },
) {
  const sql = (s: string) => e.DB.prepare(s);
  const info = details ?? {
    amount: plan === 10 ? 1900 : 4900,
    currency: "USD",
    receipt: null,
    upgrade: false,
    status: "paid",
  };
  // A late order_created must never resurrect a refunded order. An upgrade requires a paid base order.
  await e.DB.batch([
    sql(
      "INSERT INTO orders(id,email,plan,paid_at,amount,currency,status,upgrade,receipt) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=CASE WHEN orders.status='refunded' OR excluded.status='refunded' THEN 'refunded' WHEN orders.status='partial_refund' THEN orders.status ELSE excluded.status END WHERE orders.email=excluded.email",
    ).bind(
      id,
      email,
      plan,
      Math.floor(Date.now() / 1000),
      info.amount,
      info.currency,
      info.status,
      Number(info.upgrade),
      info.receipt,
    ),
    sql(`UPDATE accounts SET plan=coalesce((
      SELECT max(plan) FROM orders WHERE email=? AND status!='refunded'
      AND (upgrade=0 OR EXISTS(SELECT 1 FROM orders WHERE email=? AND plan=10 AND status!='refunded'))
    ),0) WHERE email=?`).bind(email, email, email),
  ]);
}
export async function webhook(e: Env, body: string, signature: string) {
  needed(e.WEBHOOK_SECRET, e.STORE_ID, e.STARTER_ID);
  expect(
    await validSignature(e.WEBHOOK_SECRET!, body, signature),
    "Invalid signature.",
    401,
  );
  const { meta, data } = JSON.parse(body);
  if (!["order_created", "order_refunded"].includes(meta?.event_name)) return;
  const attrs = data?.attributes;
  const variant = String(attrs?.first_order_item?.variant_id);
  const upgrade = variant === e.UPGRADE_ID;
  const plan =
    variant === e.STARTER_ID ? 10 : variant === e.PRO_ID || upgrade ? 100 : 0;
  const refund = meta.event_name === "order_refunded";
  const status = refund ? attrs?.status : "paid";
  const prior = refund
    ? await e.DB.prepare("SELECT email FROM orders WHERE id=?")
        .bind(String(data.id))
        .first<{ email: string }>()
    : null;
  const email = prior?.email || meta.custom_data?.account;
  expect(
    data?.type === "orders" &&
      data.id &&
      String(attrs?.store_id) === e.STORE_ID &&
      attrs?.test_mode === false &&
      (refund
        ? ["refunded", "partial_refund"].includes(status)
        : attrs?.status === "paid") &&
      plan &&
      typeof email === "string",
    "Unrecognized order.",
  );
  const receipt = attrs?.urls?.receipt;
  await grant(e, email, String(data.id), plan, {
    upgrade,
    status,
    amount: Number.isSafeInteger(attrs.total) ? attrs.total : null,
    currency: /^[A-Z]{3}$/.test(attrs.currency) ? attrs.currency : null,
    receipt:
      typeof receipt === "string" &&
      /^https:\/\/([a-z0-9-]+\.)*lemonsqueezy\.com\//i.test(receipt)
        ? receipt
        : null,
  });
}
export async function domain(
  e: Env,
  a: Account,
  input: unknown,
  demo: boolean,
) {
  expect(a.plan === 100, "Custom subdomains require Pro.", 403);
  const host = String(input || "")
    .toLowerCase()
    .trim();
  expect(
    hostOK(host) &&
      host.split(".").length >= 3 &&
      ![
        new URL(e.SHORT_ORIGIN).hostname,
        new URL(e.APP_ORIGIN).hostname,
      ].includes(host),
    "Enter a subdomain like qr.yourshop.com.",
  );
  expect(
    !a.verified || host === a.domain,
    "This account already has a connected domain.",
  );
  const endpoint =
    "https://api.cloudflare.com/client/v4/zones/" +
    e.ZONE_ID +
    "/custom_hostnames";
  const existing = host === a.domain && a.domain_id;
  const cname = e.CNAME || new URL(e.SHORT_ORIGIN).hostname;
  if (demo) return { cname, active: false, demo: true };
  needed(e.ZONE_ID, e.CF_TOKEN);
  // Require a per-account proof before registering the hostname with Cloudflare.
  const proof =
    "qrpact=" + (await digest(e.SERVICE_KEY + "|" + a.email + "|" + host));
  const record = "_qrpact." + host;
  const dns = await fetch(
    "https://cloudflare-dns.com/dns-query?type=TXT&name=" + record,
    { headers: { Accept: "application/dns-json" } },
  );
  expect(dns.ok, "DNS lookup failed. Please retry.", 503);
  if (
    !(await dns.json()).Answer?.some(
      (x: { type: number; data: string }) =>
        x.type === 16 && x.data === '"' + proof + '"',
    )
  )
    return { cname, active: false, record, proof };
  const res = await fetch(endpoint + (existing ? "/" + existing : ""), {
    headers: {
      Authorization: "Bearer " + e.CF_TOKEN,
      "Content-Type": "application/json",
    },
    method: existing ? "GET" : "POST",
    body: existing
      ? undefined
      : JSON.stringify({ hostname: host, ssl: { method: "http", type: "dv" } }),
  });
  const data = (await res.json()).result;
  expect(
    res.ok && data?.hostname === host && data?.id,
    "Could not register that subdomain. Check your DNS and retry.",
    409,
  );
  const active = data.status === "active" && data.ssl?.status === "active";
  const saved = await e.DB.prepare(
    "UPDATE accounts SET domain=?,domain_id=?,verified=? WHERE email=? AND (verified=0 OR domain=?)",
  )
    .bind(host, data.id, Number(active), a.email, host)
    .run();
  expect(saved.meta.changes, "Another domain is connected.", 409);
  return { cname, active, record, proof };
}
