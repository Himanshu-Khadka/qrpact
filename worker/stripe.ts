import Stripe from "stripe";
import type { Account } from "../lib/shared";
import { digest, expect, Failure, grant, type Env } from "./services";

const prices = {
  starter: { cents: 1900, name: "Starter", plan: 10 },
  pro: { cents: 4900, name: "Pro", plan: 100 },
  upgrade: { cents: 3000, name: "Starter to Pro upgrade", plan: 100 },
} as const;

function live(e: Env) {
  return new URL(e.APP_ORIGIN).hostname !== "localhost";
}

function configured(e: Env) {
  const key = e.STRIPE_SECRET_KEY || "";
  return (
    key.startsWith(live(e) ? "sk_live_" : "sk_test_") &&
    !!e.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_")
  );
}

function stripe(e: Env) {
  expect(configured(e), "Payments are not configured.", 503);
  return new Stripe(e.STRIPE_SECRET_KEY!, {
    httpClient: Stripe.createFetchHttpClient(),
    timeout: 10000,
    maxNetworkRetries: 1,
  });
}

export function sales(e: Env, demo = false): number {
  if (demo) return 100;
  if (
    !["starter", "pro"].includes(e.SALES || "") ||
    !configured(e) ||
    ![
      e.SERVICE_KEY,
      e.WEB_RISK_KEY,
      e.CLERK_PUBLISHABLE_KEY,
      e.CLERK_SECRET_KEY,
    ].every(Boolean)
  )
    return 0;
  return e.SALES === "pro" && [e.CF_TOKEN, e.ZONE_ID, e.CNAME].every(Boolean)
    ? 100
    : 10;
}

export async function checkout(
  e: Env,
  a: Account,
  plan: number,
  email: string,
  userId: string,
) {
  const offer = plan === 10 ? "starter" : a.plan === 10 ? "upgrade" : "pro";
  const item = prices[offer];
  const metadata = { product: "qrpact", owner: userId, offer };
  // PaymentIntent metadata is copied to the Charge. Never grant access
  // from a browser redirect, the payer's email, or client-supplied pricing.
  const session = await stripe(e).checkout.sessions.create(
    {
      mode: "payment",
      allowed_payment_method_types: ["card"],
      adaptive_pricing: { enabled: false },
      customer_email: email,
      client_reference_id: userId,
      metadata,
      payment_intent_data: { metadata },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: item.cents,
            product_data: { name: "QRpact " + item.name },
          },
        },
      ],
      success_url: e.APP_ORIGIN + "/?paid=1",
      cancel_url: e.APP_ORIGIN + "/#pricing",
    },
    {
      idempotencyKey: await digest(
        JSON.stringify([
          e.APP_ORIGIN,
          userId,
          email,
          offer,
          Math.floor(Date.now() / 300000),
        ]),
      ),
    },
  );
  expect(
    session.livemode === live(e) &&
      session.url?.startsWith("https://checkout.stripe.com/"),
    "Checkout unavailable.",
    503,
  );
  return { url: session.url };
}

export async function webhook(e: Env, body: string, signature: string) {
  const api = stripe(e);
  let event: Stripe.Event;
  try {
    event = await api.webhooks.constructEventAsync(
      body,
      signature,
      e.STRIPE_WEBHOOK_SECRET!,
      300,
      Stripe.createSubtleCryptoProvider(),
    );
  } catch {
    throw new Failure("Invalid Stripe signature.", 401);
  }
  if (event.type !== "charge.succeeded" && event.type !== "charge.refunded")
    return;
  const charge = event.data.object;
  if (charge.metadata?.product !== "qrpact") return;
  const { owner, offer } = charge.metadata;
  expect(
    offer && Object.hasOwn(prices, offer) && owner?.startsWith("user_"),
    "Invalid QRpact purchase.",
  );
  const item = prices[offer as keyof typeof prices];
  expect(
    event.livemode === live(e) &&
      charge.livemode === live(e) &&
      charge.object === "charge" &&
      charge.status === "succeeded" &&
      charge.paid &&
      charge.captured &&
      typeof charge.payment_intent === "string" &&
      charge.payment_intent.startsWith("pi_") &&
      charge.currency === "usd" &&
      charge.amount === item.cents &&
      charge.amount_captured === item.cents &&
      Number.isInteger(charge.amount_refunded) &&
      charge.amount_refunded >= 0 &&
      charge.amount_refunded <= item.cents &&
      (event.type !== "charge.refunded" || charge.amount_refunded > 0),
    "Unrecognized payment.",
  );
  const account = await e.DB.prepare(
    "SELECT email FROM accounts WHERE clerk_id=?",
  )
    .bind(owner)
    .first<{ email: string }>();
  expect(account, "The payment owner needs review.", 409);
  await grant(e, account.email, charge.payment_intent, item.plan, {
    amount: item.cents,
    currency: "USD",
    upgrade: offer === "upgrade",
    status:
      charge.amount_refunded === item.cents
        ? "refunded"
        : charge.amount_refunded
          ? "partial_refund"
          : "paid",
    receipt: charge.receipt_url?.startsWith("https://pay.stripe.com/receipts/")
      ? charge.receipt_url
      : null,
  });
}
