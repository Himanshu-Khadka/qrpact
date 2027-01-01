import {
  Check,
  ArrowUpRight,
  Link2,
  Palette,
  Printer,
  ShieldCheck,
  Infinity as Forever,
  UserRoundCheck,
} from "lucide-react";
export function Pricing({
  buy,
  plan = 0,
  sales,
  busy,
}: {
  buy: (plan: number) => void;
  plan?: number;
  sales: number;
  busy: boolean;
}) {
  return (
    <section id="pricing" className="info">
      <h2>Pay once. Keep your codes.</h2>
      <p>No subscriptions, trial deadlines or scan caps. Prices in USD.</p>
      <div className="three">
        {["Static", "Starter", "Pro"].map((name, i) => {
          const count = [0, 10, 100][i];
          return (
            <div className="plan boxed" key={name}>
              <h3>{name}</h3>
              <strong>{["Free", "$19", plan === 10 ? "$30" : "$49"][i]}</strong>
              {i !== 0 && " once"}
              {[
                [
                  "Links, Wi-Fi, contacts and 7 more",
                  "Custom colors and logo",
                  "PNG, SVG and PDF",
                ],
                [
                  "10 editable codes",
                  "Daily and country scan counts",
                  "Signed history of link changes",
                ],
                [
                  "100 editable codes",
                  "All Starter features",
                  "Connect your own subdomain",
                ],
              ][i].map((line) => (
                <p key={line}>
                  <Check size={17} />
                  {line}
                </p>
              ))}
              {i === 0 ? (
                <a className="btn" href="#static">
                  Create for free
                </a>
              ) : (
                <button
                  className={i === 2 ? "btn lime" : "btn dark"}
                  disabled={busy || plan >= count || sales < count}
                  onClick={() => buy(count)}
                >
                  {plan >= count
                    ? plan === count
                      ? "Current plan"
                      : "Included"
                    : sales < count
                      ? "Coming soon"
                      : plan === 10
                        ? "Upgrade to Pro"
                        : "Get " + name}
                  <ArrowUpRight size={18} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <p className="fine">
        Editable links last while QRpact operates. Only codes printed on your
        own subdomain can be moved elsewhere.{" "}
        <a href="/lifetime/">Read the lifetime policy</a>
      </p>
    </section>
  );
}
export function Trust() {
  return (
    <div className="trust">
      <span>
        <UserRoundCheck />
        No sign-up for static codes
      </span>
      <i />
      <span>
        <Forever />
        No renewal fees
      </span>
      <i />
      <span>
        <ShieldCheck />
        Privacy friendly
      </span>
    </div>
  );
}
export function How() {
  return (
    <section id="how" className="info">
      <h2>How it works</h2>
      <div className="three">
        {[Link2, Palette, Printer].map((Icon, i) => (
          <article key={i}>
            <Icon />
            <h3>
              {
                ["Choose what it does", "Make it yours", "Download and print"][
                  i
                ]
              }
            </h3>
            <p>
              {
                [
                  "Open a website, join Wi-Fi, save a contact and more. Static codes hold the details themselves. Dynamic codes use a short link you can change after printing.",
                  "Set a color and add your logo. We keep a clear border around your code so cameras can read it.",
                  "Choose PNG, SVG or PDF. Test the code with a phone before printing. For dynamic codes, track scans in My codes.",
                ][i]
              }
            </p>
          </article>
        ))}
      </div>
      <details>
        <summary>Which codes can I change after printing?</summary>
        <p>
          Websites, WhatsApp chats and locations, because those are web links,
          and Wi-Fi details on a page that guests open. For a menu, form, file,
          review page or social profile, use its web address. Free Wi-Fi codes,
          and contact, call, SMS, email, event and text codes hold their details
          in the picture, so they work without QRpact and can’t be changed.
        </p>
      </details>
      <details>
        <summary>Can someone deny changing a link?</summary>
        <p>
          Each time an editable code’s address changes, we save the old address,
          the new one, the time and the account that did it. The entry is
          signed, so nobody can edit it later without it showing. Owners can
          save the record from My codes, and anyone can{" "}
          <a href="/verify/">check that file</a>.
        </p>
      </details>
      <details>
        <summary>What does lifetime mean?</summary>
        <p>
          There’s no renewal date. Static codes keep working as long as the
          destination does. Editable links depend on the redirect service. We
          never expire them for inactivity or scan volume. Unsafe links may be
          blocked.
        </p>
      </details>
      <details>
        <summary>What if QRpact shuts down?</summary>
        <p>
          Export your links and destinations from My codes whenever you like.
          With Pro, connect your own subdomain before you print. Keep a current
          export, recreate those paths on another host and point your DNS there.
          Links printed with a QRpact domain can’t be moved.
        </p>
      </details>
      <details>
        <summary>What information is collected?</summary>
        <p>
          Dynamic scans are counted by UTC day and approximate country. We don’t
          store scanner IP addresses, cookies or device information in
          analytics. When an owner changes a link, we keep the time and
          encrypted network details of that change. During the free launch,
          Cloudflare can check the domain of a static link for malware and
          phishing. When Google Web Risk is enabled, it checks the full
          destination URL. Editable codes require Google Web Risk. Static
          destinations aren’t saved, so we can’t recheck them after download.
          The details in static Wi-Fi, contact and message codes never leave
          your browser. A Wi-Fi code you can change later stores them encrypted.
          Free downloads are limited to 25 per network per UTC day.
        </p>
      </details>
    </section>
  );
}
