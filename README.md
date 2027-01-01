# QRpact

A low-cost QR generator for an independent operator. The Next.js app exports static HTML, CSS and browser code as **Cloudflare Worker static assets**. A **Cloudflare Worker** runs the account API, link redirects and safety checks. **D1** stores codes, orders and daily country totals. Production has no Node server or local SQLite dependency.

## Production sign-in

Follow [CLERK.md](CLERK.md) for the current GitHub and Cloudflare deployment. Clerk manages identity. D1 still controls QR ownership and paid plans. The public generator, scan redirects, support and abuse reports work independently of sign-in. Resend is optional for operator alerts.

## Try it privately

Use Node 24 and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. This builds the static app and starts a private demo. After a build you can use `npm run preview` to start it again. Rebuild after changing the UI. **Never expose the demo to customers.** It simulates email and payment, displays a temporary login code and flags only unsafe.example.com. Local state is in .local/qrpact.sqlite. Never print demo links for real use.

- Create a static code for example.org/menu and download all three formats.
- Select Dynamic QR, pick a plan, and enter a fictional email. Click the demo verification code, read and accept the terms, then simulate a purchase.
- Name a code, put it in a folder and download it. Visit the printed URL, edit its target, then revisit that same printed URL. Check My codes, scan totals and Export CSV.
- Open Account for receipts, help, privacy requests and signing out everywhere. Archiving keeps printed links active and uses the same plan slot. Duplicating creates a draft for a new slot.
- Sign in with **admin@example.com** in the demo and open My codes → Admin panel. This demo identity has no production privileges. Submit a fictitious request at /support/ to try the inbox. Replies use the operator's mail client.
- Change a code's destination, open its history, save the signed record and check the file at /verify/. Wi-Fi, contact and the other fixed types are built in lib/content.ts and never reach the server.
- The pages /privacy/, /terms/, /refunds/, /lifetime/, /acceptable-use/, /support/ and /status/ are built into the site. /api/health checks API and database availability.

## Start small

1. Read [LAUNCH.md](LAUNCH.md). Check the age, payout, identity, country, tax and seller requirements that apply to you before accepting any money. Use accurate personal or business information with providers. Do not put a home address or identity documents in the code unless you have determined what must lawfully be public.
2. Use the free stage for a pilot. Feedback and testing do not require a live checkout. Move to Starter after confirming live orders and email delivery. Keep Pro closed until custom domains work end to end.
3. See [OPERATIONS.md](OPERATIONS.md) for backups, moderation, refunds, outages and costs. No domain or hosting has been purchased. No vendor keys are included.

## Verification

```sh
npm run check
npm test
npm run build
npx wrangler d1 migrations apply qrpact --local
npx wrangler deploy --dry-run
```

With a private demo running, use the following browser tests. They require Chromium and Poppler's pdftoppm. Set CHROMIUM for another Chromium executable, or TEST_URL to target another private demo. They add fictional accounts and consume demo quotas. Tests intentionally simulate a failed analytics write and an unsafe URL.

```sh
npm run test:browser
npm run test:launch
```

Use the local Worker instructions in [CLERK.md](CLERK.md) for development with real Clerk sessions. `npm run check:launch` intentionally reports missing configuration in a fresh download. It never buys a domain, handles a payment, publishes code or verifies a live account.
