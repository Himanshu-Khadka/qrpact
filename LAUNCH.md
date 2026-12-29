# QRpact launch checklist

Start with a personal demo. The first paid customer should receive a real, tested URL on a domain you control. The preview domain is temporary.

## 1. Decide what to publish

- Check domain availability and naming rights before buying a domain. Use a domain you can renew for years, enable renewal and account recovery, and protect accounts with multi-factor authentication.
- Check your payment provider’s rules for individuals, supported countries, age, payout, identification and tax details. A registered company is not assumed by this project. If you do not qualify, keep purchases off. Never misstate your age, legal identity or registration.
- Review the five policies in app/policies.ts for your country, customer locations, statutory cancellation rights, processor disclosures and international transfers. These are working drafts, not a certification of legal compliance. Decide what to publish about your identity and address under applicable law. The current policy reviews change-of-mind refunds individually and preserves mandatory rights.
- Set the public fields in site.json. Blank optional fields stay off the site. Before paid launch, set a monitored support address. Keep private contact information and provider secrets outside this file. Update policyDate when the policies change. Save each previous version. The server checks this version at purchase.
- Keep the independent support inbox accessible even when the website is offline. Use a separate private email for admin access.

## 2. Configure the free stage

**For the existing QRpact subdomain, follow [CLERK.md](CLERK.md) instead of creating new Cloudflare projects.** The separate Pages and Worker instructions below apply to a new deployment on another zone. Update both Clerk hosts in public/_headers to match that deployment’s Clerk Frontend API before building.

Use Node 24, a Cloudflare account, a domain in your Cloudflare zone and the project folder. These deployment commands act on your own account, so check the account and zone first.

```sh
npm ci
npx wrangler login
npx wrangler whoami
npx wrangler d1 create qrpact
cp launch.example.json launch.json
```

Use a **new** database for a new production launch. For an existing installation, reuse its ID, back up before migrating and retain the existing redirect hostname. Edit launch.json with the bare zone, the D1 UUID and the stage free. This version expects the dashboard at the zone apex and printed paths at go.YOURDOMAIN/r/ID. The setup check creates a private wrangler.live.json and never rewrites stored printed URLs.

```sh
npm run build
npm run check:launch
npx wrangler d1 migrations apply qrpact --remote --config wrangler.live.json
npx wrangler pages project create qrpact --production-branch main
npm run pages -- --branch main
```

Choose another unique Pages project name if necessary and update the pages command in package.json. Connect the apex domain under Cloudflare Pages → Custom domains. Wait for HTTPS and proxied DNS to work. Pages hosts only the out/ folder. The pages.dev address has no same-origin Worker API, so share the custom address only. Redirect the production pages.dev hostname to your apex in Cloudflare.

Deploy the Worker to handle /api/* on the apex and all traffic on go.YOURDOMAIN. Check that go is unused before deployment. Do not replace an existing record hosting another application.

```sh
npx wrangler deploy --dry-run --config wrangler.live.json
npm run worker
```

Add the following bindings as Worker secrets under Workers & Pages → qrpact Worker → Settings → Variables and Secrets, or use the command below for each name. Do not copy private keys into site.json, the preview or a chat.

```sh
npx wrangler secret put SERVICE_KEY --config wrangler.live.json
```

| Secret | What to supply |
| --- | --- |
| SERVICE_KEY | A long random private key from a password manager, used for DNS proofs and rate-limit buckets |
| WEB_RISK_KEY | A Google Cloud API key restricted to Web Risk Lookup. Enable the API, monitor usage and set budget alerts |
| CLERK_PUBLISHABLE_KEY | Production publishable key from the Clerk Dashboard |
| CLERK_SECRET_KEY | Matching production secret for the Worker only |
| CLERK_ADMIN_USER_ID | Your Clerk user ID for Operations. Protect your account with MFA |
| RESEND_KEY, EMAIL_FROM | Optional for operator summaries only. A Resend sending key and an address on a verified sending domain. Complete SPF, DKIM and DMARC setup |
| ALERT_EMAIL | Optional operator address for hourly summaries when there are new reports, requests or overdue checks |

Test /api/health on your own domain. It must return JSON containing ok true and demo false. An HTML response usually means Pages is handling the API. Check the /api/* Worker route, proxied DNS, TLS, the exact dashboard origin and D1 binding. Do not cache /api/* or /r/*. Never use the demo command for public hosting.

Try a real email sign-in, a safe static download, a support ticket, an abuse report and an admin reply. Verify that a different account cannot open Operations. Read the static URL safety disclosure before collecting customer links. Confirm that the status page and contact address work on mobile.

## 3. Sell Starter after provider approval

- Confirm [Stripe availability](https://stripe.com/global), identity, business status, bank account and payout eligibility. Keep SALES set to free until approved. Standard Stripe Checkout makes you responsible for taxes, customer support and refunds. The current integration charges fixed USD prices and does not calculate taxes. Resolve tax obligations and update seller details before launch.
- The Worker creates one-time card payments with inline prices. Starter is $19 for 10 codes. No Stripe product IDs are needed. Enable payment receipts in Stripe.
- First use an isolated local D1 database and development Clerk instance (see CLERK.md). Set SALES to starter locally, supply SERVICE_KEY, WEB_RISK_KEY and the test STRIPE_SECRET_KEY in ignored .dev.vars. Forward charge.succeeded and charge.refunded snapshot events via the Stripe CLI to http://localhost:8787/api/webhook and save the printed signing secret as STRIPE_WEBHOOK_SECRET. Restart the local Worker. Test purchase, cancellation, duplicate delivery, a partial refund and a full refund in the sandbox. The private demo simulates purchases and cannot validate Stripe.
- On the live Stripe account, add a webhook endpoint at https://qrpact.khadkahimanshu.com.np/api/webhook for charge.succeeded and charge.refunded. Use snapshot events. Add STRIPE_SECRET_KEY (sk_live_…) and STRIPE_WEBHOOK_SECRET (whsec_…) to Cloudflare as Worker secrets. Keep all credentials outside GitHub. Verify the endpoint and enable receipts.
- For the existing Worker, after confirming eligibility and configuration, set SALES to starter in wrangler.jsonc and deploy. For a separate Pages deployment, set stage to starter in launch.json and run `npm run worker`. Paid buttons require all integrations. The presence of credentials cannot verify that they are correct.
- Before advertising, verify a permitted purchase and refund using the provider’s approved process. The production endpoint rejects test-mode orders. Confirm a successful payment, correct account and amount, receipt, idempotent delivery, cancellation, delayed notification and a full refund. Do not issue a real payment solely for testing if your provider forbids it. A return to the checkout success page alone never grants a plan.
- Print a sample only after the actual public domain works from a phone on mobile data. Scan the PNG, SVG and PDF. Change the target and verify the exact same printed code now opens it. Try a slow network and a low-light scan.

## 4. Open Pro last

Pro costs US$49 for 100 total codes and one customer-owned subdomain. Starter customers pay US$30 for an upgrade. The Worker calculates upgrade eligibility from the signed-in owner’s current plan. A paid Starter order is required for upgrade access.

Enable Cloudflare for SaaS in your zone. Provision the proxied fallback origin, CNAME target and Worker route for custom hostnames. Route /r/* on customer hosts to the same Worker. Cloudflare for SaaS routing depends on your zone, so the generated config does not install a zone-wide wildcard. If you add routes, preserve them in scripts/preflight.mjs before redeploying. Keep unrelated hostnames out of the fallback. Set CF_TOKEN with the minimum custom-hostname permissions, ZONE_ID and CNAME. Configure HTTP domain validation. Review per-host costs.

Verify this on a subdomain you own before customer sales. Test custom-host onboarding in a controlled environment with the Pro stage, TXT proof, DNS-only CNAME, active TLS and a real scan. Download the recovery server, move a test hostname to an independent HTTPS deployment, then verify the original URL. Only after those checks set production stage to pro and run `npm run worker`.

## 5. Keep it running

Set external uptime checks on /api/health and a permanent test short link using HEAD. Check the expected 302 Location. Configure renewal reminders and Cloudflare/Google usage alerts. Read OPERATIONS.md and complete a backup restoration exercise before printing at scale.
