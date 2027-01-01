# Activate Clerk on QRpact

The existing GitHub deployment serves the static Next.js export and the API through one Cloudflare Worker at **qrpact.khadkahimanshu.com.np**. Keep the existing D1 database, redirect hostname, build command (`npm run build`) and deploy command (`npx wrangler deploy`). Leave SALES at free until checkout and other launch checks are complete.

## 1. Prepare your Clerk application

1. In the [Clerk Dashboard](https://dashboard.clerk.com/), select the QRpact application in your student workspace. Create one there if needed. Use the production instance for the live domain.
2. Require email and verification at sign-up. Enable email verification codes for sign-in. You can also enable Google after adding your own production OAuth credentials. Keep email sign-in available for existing customers. Disable self-service account deletion until you have an ownership and link recovery process. Use QRpact support for deletion requests.
3. Set the production domain to `qrpact.khadkahimanshu.com.np`. Copy Clerk’s required records into Cloudflare DNS. Use DNS only for the Clerk verification CNAMEs. Leave the QRpact Worker hostname in place. Wait for Clerk to confirm DNS and HTTPS. Check that the Frontend API host appears in both script-src and connect-src in `public/_headers`. Add the exact host if it differs.
4. In **Cloudflare → Workers & Pages → qrpact → Settings → Variables and Secrets**, add these as encrypted secrets. Using secrets preserves them across Wrangler deployments. Use values from the same [Clerk instance](https://dashboard.clerk.com/~/api-keys).

| Name | Value |
| --- | --- |
| CLERK_PUBLISHABLE_KEY | Optional override. The public production key for the existing QRpact origin is already set in worker/production.json. Other origins require their own publishable key. |
| CLERK_SECRET_KEY | The matching server key starting with sk_live_. Keep it private. |
| SERVICE_KEY | Required before sales or customer DNS proofs. During the free launch QRpact can instead create a random daily salt in D1 for rate limits. |
| WEB_RISK_KEY | Add this to enable full URL checks. The free launch uses Cloudflare domain filtering for static codes until it is set. Editable links always require Web Risk. |

Never put a secret key in GitHub or Next.js build variables. Resend is optional. To receive hourly operational summaries supply ALERT_EMAIL, RESEND_KEY and EMAIL_FROM together. The admin panel works without them.

## 2. Upgrade D1, then release

Before merging into main, back up the existing database. In Cloudflare D1 use the database’s export option or run the following in a private checkout of this branch with Node 24 and Wrangler signed in to the correct Cloudflare account. Store the export securely outside the repo.

```sh
npm ci
npx wrangler d1 export qrpact --remote --output ../qrpact-before-clerk.sql
npx wrangler d1 migrations list qrpact --remote
npx wrangler d1 migrations apply qrpact --remote
```

For a deployment already on migration 0003, only 0004 should be pending. If the original tables were created manually and earlier migrations appear pending, check the schema first. For an existing 0003 schema created manually, run [0004_clerk.sql](migrations/0004_clerk.sql) once in the D1 console instead of replaying table creation. Keep using one migration method. For a blank database apply all migrations in order.

Merge the branch and wait for Cloudflare to finish building and deploying. Old QRpact sessions no longer grant access. No passwords need importing. Customers should create a Clerk account using their original QRpact email and verify it. The first verified sign-in links the existing D1 record, orders and codes to that Clerk ID. Future email changes retain the same owner. A second Clerk ID cannot claim a previously linked account. Handle conflicts through verified support. Avoid switching Clerk applications after the first sign-in.

## 3. Check the live site

- Open [health](https://qrpact.khadkahimanshu.com.np/api/health) and verify ok is true and demo is false. [Auth config](https://qrpact.khadkahimanshu.com.np/api/auth) should show a public key. A null key means sign-in is disabled. Check that clerkSchema is true in the health response before testing accounts. Test keys are accepted only for localhost.
- Open [sign-up](https://qrpact.khadkahimanshu.com.np/sign-up/), verify an email and open My codes. Sign out and sign back in at [sign-in](https://qrpact.khadkahimanshu.com.np/sign-in/). Check existing plans and printed links. Test Google separately if enabled.
- Copy your own production user ID beginning with user_ from the Account window or Clerk → Users. Add it to the Worker as the secret **CLERK_ADMIN_USER_ID**, deploy the setting and refresh. Enable MFA for that owner. Confirm only this account can open the admin panel. ADMIN_EMAIL has no production privileges.
- Try Account → Sign out everywhere on two devices. Test an anonymous static download in a private window. Scan an existing printed code without signing in. Check [LAUNCH.md](LAUNCH.md) before enabling sales.

## Optional local Clerk test

Use a development instance and an ignored `.dev.vars` file containing CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY and a separate SERVICE_KEY. Use development keys only. Add a test WEB_RISK_KEY if testing real downloads. Keep production data out of local tests.

```sh
npm ci
npm run build
npx wrangler d1 migrations apply qrpact --local
npm start -- --port 8787 --var APP_ORIGIN:http://localhost:8787 --var SHORT_ORIGIN:http://localhost:8787
```

Use http://localhost:8787. The separate `npm run dev` demo uses simulated sign-in and payments. Never expose that demo publicly.

To exercise the React integration offline, run `node tests/clerk.mjs` with that local Worker running. This Playwright check supplies simulated Clerk and API responses. Complete a separate live sign-in after configuring the real keys.
