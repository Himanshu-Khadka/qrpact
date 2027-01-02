# Running QRpact on a small budget

## Daily checks

- Sign in with the Clerk user configured as CLERK_ADMIN_USER_ID. Under My codes → Admin panel, review the number of overdue safety checks, support requests, abuse reports and recent orders. The inbox displays up to 100 items per queue with open items first. Resolve items as you handle them.
- Click the customer email to reply through your mail client. Resolving a request records its status. It does not send a message, transfer ownership, issue a refund or delete an account. Never request a login code or card details by email.
- Optional ALERT_EMAIL receives counts of new requests, reports and overdue scans through Resend during hourly checks. This requires a working scheduler and email provider. Use separate external uptime monitoring for outages. The status page only tests the API and D1 connection.
- Monitor Cloudflare usage and scheduled-job failures. Disable verbose logging of URLs, credentials, request bodies, cookies and visitor identifiers. Check provider retention settings. Application scan totals contain UTC date, approximate country, code ID and count. Repeat visits and bots count. HEAD requests and blocked links do not count.

## Free-tier limits

Static Pages assets avoid Worker invocations. Redirects, account requests and API calls consume Worker requests. Each counted scan costs a lookup and a database write, with additional quota costs for indexes. Free usage is shared across your account. Free limits may interrupt service. The recommended launch threshold is based on actual usage and headroom, not your customer count. Configure alerts before approaching limits. Budget for paid capacity before running out.

With SALES set to free and STATIC_DOMAIN_SCREENING on, an absent WEB_RISK_KEY selects Cloudflare malware and phishing DNS screening for static downloads only. If SERVICE_KEY is absent in that mode, D1 creates quota_salts on first use. Each UTC day gets a new salt and the next active day clears expired salts. Set both secrets before enabling paid sales. Configured Web Risk failures block downloads.

When enabled, Google Web Risk Lookup receives one check per anonymous download attempt with a valid target, creation or edit, plus roughly one per stored dynamic destination per day. Identical due destinations share a lookup. The minute cron processes up to 20 due records in a batch, so bursts or API outages can cause a backlog. Archived codes still work and need checks. At 100,000 free checks per month, about 3,300 distinct daily targets would consume nearly all of that before new downloads and edits. Monitor this separately from hosting and set billing alerts. Provider fees and quotas may change.

- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [D1 limits and pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- [Google Web Risk pricing](https://cloud.google.com/web-risk/pricing)
- [Cloudflare for SaaS](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/)
- [Resend pricing](https://resend.com/pricing)

## Abuse and safety

Review reported links as text. Avoid visiting a suspected malicious destination. Use a full printed URL in the admin panel to block or unblock a redirect. The owner cannot override an operator block by editing a destination. Safety checks can also independently block a URL. Resolve the report separately and provide an appeal route. A static QR bypasses the service after download, so QRpact cannot remotely disable one. Refer malicious destinations to the appropriate hosting provider.

For abuse spikes, rate-limit only affected dashboard API paths. Do not place an interactive challenge on printed redirects or payment webhooks. Preserve the Cloudflare-provided IP header. The anonymous quota is per network, not a verified person. The QR is rendered in the browser, so a determined person can save a preview outside the download flow.

## Customer care and privacy

1. For a missed purchase, confirm the account used to start checkout. Look up its payment in Stripe by the order reference, which is the payment ID. Verify payment status, the app and item metadata, webhook signature configuration and the order reference. Retry delivery through the provider if needed. No one should pay twice for delayed activation.
2. Process approved refunds in Stripe. A signed charge.refunded event recomputes plan access. Full refunds remove that grant, partial refunds are marked for review, and refunds never automatically destroy code data. If no paid plan is left, the codes lock and keep working for 14 days, once per account, then scans open /paused/. The start time is in the `ended` table, which is created on first use. Buying again turns the codes back on. A lost dispute also removes the grant. Handle exceptions manually. Confirm the customer’s new plan and offer a data export.
3. For ownership changes, verify the current inbox or use independent proof of payment and control of a previously verified domain. Avoid taking a support message as proof. Escalate unresolved ownership questions and never reveal another user’s account details.
4. For privacy requests, verify control of the account, document the scope and respond within applicable legal deadlines. Supply the owner’s data over a private channel. For deletion, explain that printed links will stop working. Provide an export window, confirm cancellation separately and remove any custom hostname from Cloudflare after migration. Use a reviewed D1 transaction scoped to the verified owner. Revoke sessions and remove the matching user in Clerk. Remove legacy sessions, OTPs, scan rows, codes, the `ended` row and account details in foreign-key order. Retain only legally required order, dispute or audit records separately as necessary. Remove corresponding provider data where appropriate. Do not perform this irreversible action based on an unverified form.
5. Closed tickets and reports are scheduled for deletion after 90 days. Review open requests, order history, audit history and backups periodically for retention and any required legal holds.

## Backup and incident procedure

- D1 includes a limited [Time Travel recovery window](https://developers.cloudflare.com/d1/reference/time-travel/). Check the current window on your plan. D1 recovery is separate from an independent backup.
- After configuring a live deployment, use the export command in [CLERK.md](CLERK.md) for the current single Worker or run `npm run backup` for the separate Pages setup from a private, authorized machine. It writes a restricted SQL file to .local/backups. It contains customer data and authentication records. Encrypt and store it separately under access control. Keep it out of public repositories, support attachments and website assets. Set a rotation and deletion schedule.
- Test imports into a fresh, isolated D1 database with no external traffic. Verify sampled printed paths, account counts and custom hostnames. Before a production restoration, preserve the current state and evaluate changes since the snapshot. Ensure every previously linked account retains its Clerk ID before restoring traffic. Invalidate restored legacy sessions and challenges and reapply any privacy deletions, security blocks and payment updates.
- During an outage, check domain renewal, DNS, TLS, Worker routes, quota errors, the D1 binding and the last deployment. Keep the original hostname and /r/ path intact. Roll back a bad release before changing data. Use a real device and a HEAD request to confirm recovery.
- If the service must close, notify customers as early as practical. Pro users must already have printed links on their own hostname. Their CSV contains every printed URL and destination. The recovery server snapshot includes active custom paths only. Run it on a Node host behind TLS, preserve the Host header, check representative paths, then move DNS. The snapshot does not perform ongoing safety checks or analytics. QRpact-hosted URLs require the original domain to remain in service.

## Link history and disputes

Creating a code, changing its destination, and a manual block or unblock each add one entry to the `changes` table. The entry and the change are written in one D1 transaction. The tables are created on first use, so there is no migration to run.

- **Signed.** Each entry has an Ed25519 signature. The private key is random, stored in `change_keys` and encrypted under SERVICE_KEY, so editing the database cannot produce a valid entry. Public keys are at /api/keys.
- **Chained.** Each entry holds the hash of the account's previous entry. Triggers refuse updates and deletes.
- **Encrypted details.** The email, IP address, country, browser and session behind a change are encrypted. They are erased after 365 days by the daily job. The signed entry stays.

To settle a dispute, sign in as the operator, open the admin panel, paste the printed link under Link moderation and press **Link history**. Each look is added to `audit`. Press **Save signed record** for a file that anyone can check at /verify/. The file leaves out the owner's email and the encrypted details. Share those only when the law requires it.

The history shows which account made a change, not which person was using it. Compare the session with the sign-in activity in Clerk. Codes made before the history started have no entry until their next change, and that entry includes the address it replaced. The history cannot prove anything against whoever controls both SERVICE_KEY and the Worker, so keep saved records outside the system for serious cases.

**Do not change SERVICE_KEY.** Old entries would still verify and new ones would use a new key, but the encrypted details of old entries could no longer be opened. Back up SERVICE_KEY in a password manager. When deleting an account, decide first whether its entries are needed for a dispute. Removing them requires dropping the `changes_keep` trigger and creating it again afterwards.

## Wi-Fi codes that can change

An editable Wi-Fi code prints a normal /r/ link. Scanning it opens /wifi/, which shows the network name and password with a copy button. A phone can only join a network straight from a static Wi-Fi code, because that code holds the password itself. The details are stored in `wifi`, encrypted under SERVICE_KEY, and the page shows them to anyone who has the code. The signed history names the network and a version, never the password. If SERVICE_KEY changes, every stored Wi-Fi password is lost and owners must type it again.

## Admin panel

Open it from My codes → Admin panel. Only the account in CLERK_ADMIN_USER_ID can. Your account ID is shown in the Account window, ready to copy. Turn on two-step verification for that account, since the panel shows customer data.

**People and codes** finds an account by email, account ID, printed link or a photo of the code, and lists its plan, payments, codes, scan totals, reports and full change history. **Access log** shows the newest 25 actions. Opening an account, opening a history, blocking a code and saving a case file are all logged.

### Answering a legal request

1. Ask for the request in writing with the officer's name, agency, file number and the warrant, production order, subpoena or other legal authority. Confirm it by calling the agency on a number you looked up yourself.
2. An informal request does not force you to hand anything over. In Canada, *R v Spencer* (2014) held that police need more than a bare request for data that identifies an internet user. Alberta's Personal Information Protection Act allows disclosure for a warrant or order, and for an investigation by a Canadian law enforcement agency. Ask a lawyer when there is no order, when it comes from another country, or when it looks too broad.
3. Look up the printed link or a photo of the code, tick only the codes the request covers, enter the file number and save the case file. Open it in a browser and print to PDF if needed.
4. Send it through the channel the agency gives you. Keep the request and a copy of the file. Do not tell the customer if the order forbids it.

The case file shows which account made each change, from which IP address, and when. It does not prove who was using the account. Network details are erased after 365 days, so export them before then if you receive a preservation request. Static codes are never stored, so nothing can be provided about them.
