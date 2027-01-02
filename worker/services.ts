import { stopsAt } from "./ended";
import type { D1Database } from "@cloudflare/workers-types";
import { hostOK, type Account } from "../lib/shared";
export type Env = {
  DB: D1Database;
  APP_ORIGIN: string;
  SHORT_ORIGIN: string;
  SERVICE_KEY?: string;
  STATIC_DOMAIN_SCREENING?: "on" | "off";
  WEB_RISK_KEY?: string;
  RESEND_KEY?: string;
  EMAIL_FROM?: string;
  STRIPE_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  CF_TOKEN?: string;
  ZONE_ID?: string;
  CNAME?: string;
  ADMIN_EMAIL?: string; // private demo only
  CLERK_ADMIN_USER_ID?: string;
  CLERK_PUBLISHABLE_KEY?: string;
  CLERK_SECRET_KEY?: string;
  ALERT_EMAIL?: string;
  SALES?: "free" | "starter" | "pro";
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
  expect(
    e.WEB_RISK_KEY,
    "Google Web Risk is not configured for this link yet.",
    503,
  );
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
// One-time prices in US cents. The product IDs must exist in the Stripe account.
export const items = {
  starter: { product: "qrpact_starter", plan: 10, amount: 1900 },
  pro: { product: "qrpact_pro", plan: 100, amount: 4900 },
  upgrade: { product: "qrpact_upgrade", plan: 100, amount: 3000 },
};
const liveKey = (e: Env) => /^(sk|rk)_live_/.test(e.STRIPE_KEY || "");
const isLocal = (e: Env) =>
  ["localhost", "127.0.0.1"].includes(new URL(e.APP_ORIGIN).hostname);
async function stripe(
  e: Env,
  path: string,
  body?: URLSearchParams,
  idempotencyKey?: string,
) {
  const res = await fetch("https://api.stripe.com/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + e.STRIPE_KEY,
      "Stripe-Version": "2026-12-16.endive",
      ...(body && { "Content-Type": "application/x-www-form-urlencoded" }),
      ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
    },
    body: body?.toString(),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({ error: null }));
    console.error("Stripe", path.split("/")[0], res.status, error?.code);
    throw new Failure("Payment service unavailable. Please try again.", 503);
  }
  return res.json();
}
export function sales(e: Env, demo = false): number {
  if (demo) return 100;
  if (
    !["starter", "pro"].includes(e.SALES || "") ||
    !(liveKey(e) || isLocal(e)) ||
    ![
      e.SERVICE_KEY,
      e.STRIPE_KEY,
      e.STRIPE_WEBHOOK_SECRET,
      e.WEB_RISK_KEY,
      e.CLERK_PUBLISHABLE_KEY,
      e.CLERK_SECRET_KEY,
    ].every(Boolean)
  )
    return 0;
  if (e.SALES === "pro" && [e.CF_TOKEN, e.ZONE_ID, e.CNAME].every(Boolean))
    return 100;
  return 10;
}
export async function checkout(
  e: Env,
  a: Account,
  plan: number,
  email: string,
) {
  needed(e.STRIPE_KEY);
  const name = plan === 10 ? "starter" : a.plan === 10 ? "upgrade" : "pro";
  const item = items[name];
  const body = new URLSearchParams({
    mode: "payment",
    // Stripe sells as merchant of record and handles sales tax, VAT and GST.
    "managed_payments[enabled]": "true",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][product]": item.product,
    "line_items[0][price_data][unit_amount]": String(item.amount),
    customer_email: email,
    // Invite codes are managed in Stripe and limited to one product there.
    allow_promotion_codes: "true",
    success_url: e.APP_ORIGIN + "/?paid=1",
    cancel_url: e.APP_ORIGIN + "/",
    // Other apps share this Stripe account. The app tag keeps their orders apart.
    "metadata[app]": "qrpact",
    "metadata[item]": name,
    "metadata[account]": a.email,
    "payment_intent_data[metadata][app]": "qrpact",
  });
  // Reopening checkout within the hour returns the same page, so nobody pays twice.
  const orders = await e.DB.prepare(
    "SELECT count(*) n FROM orders WHERE email=?",
  )
    .bind(a.email)
    .first<{ n: number }>();
  const key = await digest(
    [body, orders?.n, Math.floor(Date.now() / 3600000)].join("|"),
  );
  const { url } = await stripe(e, "checkout/sessions", body, "qrpact-" + key);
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
  // A late payment event must never resurrect a refunded order. An upgrade requires a paid base order.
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
async function signedByStripe(key: string, body: string, header: string) {
  const parts = header.split(",").map((x) => x.trim().split("="));
  const at = parts.find(([k]) => k === "t")?.[1] || "";
  if (!/^\d+$/.test(at) || Math.abs(Date.now() / 1000 - Number(at)) > 300)
    return false;
  for (const [k, value] of parts)
    if (k === "v1" && (await validSignature(key, at + "." + body, value)))
      return true;
  return false;
}
export async function webhook(e: Env, body: string, signature: string) {
  needed(e.STRIPE_KEY, e.STRIPE_WEBHOOK_SECRET);
  expect(
    await signedByStripe(e.STRIPE_WEBHOOK_SECRET!, body, signature),
    "Invalid signature.",
    401,
  );
  const event = JSON.parse(body);
  const object = event.data?.object;
  if (
    [
      "checkout.session.completed",
      "checkout.session.async_payment_succeeded",
    ].includes(event.type)
  ) {
    // Sales from other apps and unfinished bank payments are acknowledged and ignored.
    if (object?.metadata?.app !== "qrpact" || object.payment_status !== "paid")
      return;
    const name = object.metadata.item as keyof typeof items;
    const { account } = object.metadata;
    expect(
      event.livemode === liveKey(e) &&
        Object.hasOwn(items, name) &&
        account &&
        typeof object.payment_intent === "string",
      "Unrecognized order.",
    );
    // Read the charge now, because a refund event can arrive before this one.
    const { latest_charge: charge } = await stripe(
      e,
      "payment_intents/" + object.payment_intent + "?expand[]=latest_charge",
    );
    await grant(e, account, object.payment_intent, items[name].plan, {
      upgrade: name === "upgrade",
      status: refundStatus(charge) || "paid",
      amount: Number.isSafeInteger(object.amount_total)
        ? object.amount_total
        : null,
      currency: /^[a-z]{3}$/.test(object.currency)
        ? object.currency.toUpperCase()
        : null,
      receipt: /^https:\/\/([a-z0-9-]+\.)*(stripe|link)\.com\//i.test(
        charge?.receipt_url || "",
      )
        ? charge.receipt_url
        : null,
    });
    return;
  }
  const status =
    event.type === "charge.refunded"
      ? refundStatus(object)
      : event.type === "charge.dispute.closed" && object?.status === "lost"
        ? "refunded"
        : null;
  if (!status || typeof object.payment_intent !== "string") return;
  // Refunds for other apps have no matching order here.
  const order = await e.DB.prepare(
    "SELECT email,plan,upgrade FROM orders WHERE id=?",
  )
    .bind(object.payment_intent)
    .first<{ email: string; plan: number; upgrade: number }>();
  if (!order) return;
  expect(event.livemode === liveKey(e), "Unrecognized order.");
  await grant(e, order.email, object.payment_intent, order.plan, {
    upgrade: Boolean(order.upgrade),
    status,
    amount: null,
    currency: null,
    receipt: null,
  });
  // Starts the 14 days now if that was the last plan.
  await stopsAt(e, order.email);
}
function refundStatus(charge?: { refunded: boolean; amount_refunded: number }) {
  if (charge?.refunded) return "refunded";
  return charge?.amount_refunded ? "partial_refund" : null;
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
  needed(e.ZONE_ID, e.CF_TOKEN, e.SERVICE_KEY);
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
