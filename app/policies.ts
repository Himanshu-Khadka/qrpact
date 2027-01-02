export const policies: Record<
  string,
  { title: string; summary: string; sections: [string, string][] }
> = {
  privacy: {
    title: "Privacy policy",
    summary:
      "A scan adds to a count. We don’t create visitor profiles or sell personal information.",
    sections: [
      [
        "When you scan a code",
        "Static codes open the destination directly, so the scan does not reach QRpact. For an editable code, Cloudflare processes the request, including the IP address, to deliver the redirect and estimate the country. Our analytics keep only the code ID, UTC date, country and number of requests. We do not use tracking cookies on redirects or store IP addresses, browser details or unique visitor IDs in scan analytics. The destination website has its own privacy practices.",
      ],
      [
        "Creating and managing codes",
        "For a free download, QRpact validates the destination and checks it as described below. We do not save it as a code in our database. The static design and logo are rendered in your browser. Static Wi-Fi, contact, phone, message, email, location, event and text codes are made entirely in your browser, and we never receive what you type into them. The one exception is a website address on a contact card, which gets the same safety check as a link. A changeable Wi-Fi code works differently: we store the network name, password and security type in encrypted form, and show them to anyone who opens the code. Use a guest network, and change the password if you stop trusting who has seen it. For editable codes we store your email, printed URL, destination, design, optional name and folder, timestamps, safety status, scan totals and any custom hostname and verification details. Avoid putting secrets, personal records or access tokens in links or designs. Anyone with a printed code can discover its destination.",
      ],
      [
        "History of link changes",
        "When you create an editable code or change its destination, we save a signed entry with the time, your account ID, the code, and the old and new destination. For a Wi-Fi code the entry names the network but never includes the password. An entry is also added if we block or unblock a code. We keep this to settle disputes about where a code pointed and to investigate abuse. Entries are designed so that they cannot be edited. Alongside each entry we store, in encrypted form, the email, IP address, country, browser details and sign-in session behind the change. Only the operator can open those details, to investigate a dispute, abuse or a security problem or to answer a lawful request, and each time is logged. They are erased after about one year. You can see and save the history of your own codes in My codes. A saved file contains destinations and your account ID, but not your email or network details. Entries can be kept after a code or account is deleted where we need them for a dispute, security or a legal obligation.",
      ],
      [
        "Accounts, payments and support",
        "We use Clerk for account registration, email verification and sign-in. Clerk may process your email address, profile details, device and network information, and information from a sign-in provider you choose. We link your Clerk user ID to your QRpact account and retain the original account email to keep code ownership and purchase history connected. We also process session identifiers, plan details, the date you agreed to our terms, order references, receipt links, amounts and payment status. Stripe handles checkout and card information. We also process messages, contact details, reported links and moderation actions. We use this information to operate the service, protect users, resolve problems and meet legal obligations.",
      ],
      [
        "Cookies and storage",
        "Clerk uses cookies and browser storage to maintain sign-in and protect against fraud. Session duration depends on our authentication settings. Your browser can retain a plan selection, remember that you saw the terms notice, and temporarily keep an unfinished design during sign-in or checkout. Clearing browser data removes these local items and can sign you out. QRpact does not use advertising trackers. The checkout provider may use its own cookies.",
      ],
      [
        "Safety and fraud prevention",
        "During the free launch, when Google Web Risk is unconfigured, we send only the hostname to Cloudflare’s malware and phishing DNS filter for static downloads. This check cannot detect unsafe pages on an otherwise legitimate domain. When enabled, Google Web Risk receives the full destination URL for static downloads. Editable links always require Google Web Risk checks on creation, changes and periodic review. For creator and support rate limits, we derive short-lived identifiers from your network address or email using a secret and a time window. These identifiers are separate from scan analytics. Automated safety decisions can be appealed.",
      ],
      [
        "Providers and international processing",
        "Cloudflare hosts the site, redirects and database, Clerk manages authentication, Resend may deliver operational alerts, Google checks editable links and may check static destinations, and Stripe processes orders. They may process data outside your country and retain operational records under their own policies. We use service agreements and transfer safeguards where required. We may disclose information to comply with a warrant, court order or other lawful request, or to prevent serious harm. We check the authority behind a request, give only what it covers, and keep a record of it. We do not sell data or share it for targeted advertising.",
      ],
      [
        "Why and how long we keep information",
        "Where a legal basis is required, we rely on performance of our agreement for account features, legitimate interests in security and reliability, compliance with legal obligations and consent where required. Clerk manages the expiration of sign-in challenges and sessions. Rate-limit windows last up to a day. Expired counters are periodically cleared. Closed support and abuse cases are scheduled for removal after 90 days. Code data and aggregate counts stay while we provide your links. We retain transaction, audit and dispute records as necessary for legal, accounting and security purposes. Backup copies may persist for the provider’s recovery period.",
      ],
      [
        "Your choices",
        "Use My codes to export links and destinations. Contact support to request access, correction, deletion, portability or restriction, to object to processing, or to withdraw consent where applicable. We may verify your identity first. Deleting an account can permanently break printed links. Move any custom links and save your data first. You may also contact your local data protection authority. The service is not directed at children. Please contact us about any unintended collection.",
      ],
      [
        "Updates",
        "We update this notice when our practices change. We will give additional notice for material changes where required. Contact the independent operator of QRpact using the support form below.",
      ],
    ],
  },
  terms: {
    title: "Terms of service",
    summary:
      "These terms cover the QRpact generator, dashboard, redirect service and downloads. Please read them before creating an account or buying a plan.",
    sections: [
      [
        "Your agreement",
        "QRpact is independently operated. By accepting these terms you agree to them and the Acceptable Use Policy. You must have legal capacity to enter this agreement. If you use QRpact for an organization you must be authorized to act for it. Keep control of your sign-in email and do not share access codes.",
      ],
      [
        "What you buy",
        "Static codes are free and fixed. Starter includes up to 10 editable codes for US$19 once. Pro includes up to 100 editable codes and one custom subdomain for US$49 once. A Starter customer may upgrade to 100 total codes for US$30 once. Archived codes continue to redirect and count toward your plan. There is no subscription or per-scan fee. Reasonable creation, editing and security limits apply.",
      ],
      [
        "Checkout and delivery",
        "Purchases are sold through Link, a Stripe service that acts as the merchant of record. Your statement shows LINK.COM. The checkout shows the final amount, any applicable taxes and payment terms. Access starts after payment confirmation. By buying, you request that digital access begin upon confirmation. A delay in confirmation does not require another purchase. Check your receipt or contact support. The refund policy and any mandatory rights in your country apply.",
      ],
      [
        "What lifetime means",
        "Paid links have no scheduled expiry while QRpact operates. This applies while your purchase stands. After a full refund, links pause as the Refund Policy describes. They do not expire because of inactivity or scan volume. Service availability depends on hosting, DNS, security, legal requirements and continued operation. We cannot guarantee uninterrupted access. See the Lifetime Policy for export, shutdown, suspension and transfer details.",
      ],
      [
        "Your links and artwork",
        "We keep a signed history of each editable code’s destinations, as the Privacy Policy describes, and may rely on it when a change is disputed. You are responsible for changes made through your account, so tell us promptly if you think someone else has used it. You keep the rights to your designs and content. You grant us the limited permission to store, process, reproduce and display them to run the service. You must have permission to use them and to direct people to the destination. QRpact retains its rights in the software and branding. You can use downloaded codes commercially. Test the exact exported artwork and destination on real devices before printing or distributing it.",
      ],
      [
        "Service changes and enforcement",
        "We may improve the service, apply safety limits, or restrict links and accounts for abuse, unlawful activity, invalid payments or security risks. Where appropriate we will explain decisions and offer a review. You may stop using the service at any time. Request account closure through support. Closure can interrupt all associated printed codes.",
      ],
      [
        "Responsibilities and disputes",
        "Third-party destinations and networks are outside our control. Scan counts include repeats and may include bots or omit requests. To the extent permitted by law, we exclude implied warranties and liability for indirect losses. Nothing in these terms limits liability or consumer rights that cannot legally be excluded. Contact support first so we can try to resolve a problem. You retain access to courts and remedies available under applicable law.",
      ],
      [
        "Updates to these terms",
        "The date above identifies the current version. We will give notice of material changes where required and request renewed agreement when necessary. Changes to published prices for future purchases do not create a renewal fee for an existing paid plan.",
      ],
    ],
  },
  refunds: {
    title: "Refund policy",
    summary:
      "If you were charged twice, cannot access your purchase or believe something went wrong, contact us before paying again.",
    sections: [
      [
        "How to request a refund",
        "Select Billing or refund in the support form. Include the checkout email, order number, purchase date and a short explanation. Never include card numbers, passwords or sign-in codes. You can also use the support options on your receipt from Link.",
      ],
      [
        "How requests are assessed",
        "We review duplicate charges, unauthorized orders, undelivered access and material faults. We may offer a fix or a refund depending on the issue and your rights. We review change-of-mind requests individually. This policy does not limit mandatory cancellation, cooling-off, refund or other consumer rights. Contact us promptly if you wish to exercise those rights.",
      ],
      [
        "Processing and timing",
        "Stripe processes approved refunds to the original payment method. Bank processing times and currency conversions vary. Partial refunds may require a manual review. If a payment is disputed, provide the order reference so we can investigate with the payment provider.",
      ],
      [
        "What happens to codes",
        "A full refund reverses the corresponding paid entitlement. Access may fall back to an earlier paid plan. If no paid plan remains, your editable codes lock on their last saved links and keep working for 14 days, so you can replace printed copies. After that, scans show a page saying the code is paused. Each account gets these 14 days once. Buying a plan again turns your codes back on. A payment dispute that is decided in your favor counts as a full refund. Export your mappings before requesting a cancellation. We do not automatically erase your artwork or code records when a refund arrives. Contact support before relying on any refunded service for a print run.",
      ],
    ],
  },
  lifetime: {
    title: "Lifetime policy",
    summary:
      "Pay once for editable codes. No renewal dates, trial cutoffs or scan-count expiry.",
    sections: [
      [
        "Static codes",
        "The destination is inside the artwork. QRpact does not participate when someone scans it. A downloaded static code can keep working if QRpact closes, as long as your destination remains available. Changing a static URL requires fresh artwork.",
      ],
      [
        "Editable codes",
        "A dynamic code contains a permanent short path. You can update its destination in My codes. Lifetime means the operating lifetime of QRpact’s redirect service for a valid purchase. It does not guarantee perpetual operation, zero outages, continued control of your own domain or availability of third-party websites.",
      ],
      [
        "Protect your print run",
        "Pro lets you connect a subdomain you control. Verify it before creating your code and confirm the exact printed URL before ordering prints. A code already printed with a QRpact hostname cannot be changed into a customer-owned hostname. Keep your domain registration, DNS and HTTPS certificate current.",
      ],
      [
        "How to move away",
        "After every edit, export the CSV and save a private copy of the recovery server for your custom host. Recreate the same paths and redirects on another HTTPS host. Test them before changing DNS. Changing DNS alone is insufficient. The recovery server is a snapshot without ongoing analytics or safety checks.",
      ],
      [
        "Interruptions and shutdown",
        "We may block unsafe or unlawful links, respond to security incidents or restrict invalid purchases. Contact support to request a review. If we plan to wind down, we will aim to notify account holders in advance and provide an export window where practical. Keep independent backups because sudden outages can happen.",
      ],
    ],
  },
  "acceptable-use": {
    title: "Acceptable use",
    summary:
      "People should be able to scan a code without being deceived, tracked unlawfully or put at risk.",
    sections: [
      [
        "Use honest destinations",
        "Never use QRpact for phishing, credential collection by deception, payment diversion, malware, impersonation, fraudulent promotions or misleading redirects. Do not conceal unsafe destinations behind intermediate links or switch a printed code to an unrelated deceptive use.",
      ],
      [
        "Protect people and their rights",
        "Do not direct users to unlawful material, exploitation, harassment, threats or nonconsensual intimate content. Respect copyright, trademarks, privacy, local law and any rules governing regulated products. Do not publish private records or access credentials.",
      ],
      [
        "Respect the service",
        "Do not evade safety checks, abuse the free generator, send unsolicited bulk messages, interfere with availability or access other users’ accounts. Use the service only with domains, content and artwork you are authorized to control.",
      ],
      [
        "Reporting and review",
        "Use Report a link on the homepage or contact support. Include the printed URL and what you saw. Do not revisit a suspicious site to gather evidence. We may investigate, block links, suspend access, preserve evidence or make legally required reports. Use Appeal a block in the support form if you believe a mistake occurred.",
      ],
    ],
  },
};
