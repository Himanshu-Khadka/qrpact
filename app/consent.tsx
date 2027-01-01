import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import site from "../site.json";

const Terms = () => (
  <a href="/terms/" target="_blank">
    terms
  </a>
);
const Privacy = () => (
  <a href="/privacy/" target="_blank">
    privacy policy
  </a>
);
/** Shown once to each visitor, and again when the policies change. */
export function VisitorNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      setShow(localStorage.getItem("policies") !== site.policyDate);
    } catch {
      setShow(true);
    }
  }, []);
  if (!show) return null;
  return (
    <aside className="notice boxed" aria-label="Terms and privacy">
      <p>
        By using QRpact you agree to our <Terms />. Our <Privacy /> explains
        what we keep. We don’t use advertising trackers.
      </p>
      <button
        className="btn dark"
        onClick={() => {
          try {
            localStorage.setItem("policies", site.policyDate);
          } catch {
            // Private browsing can refuse storage. Closing it is still enough.
          }
          setShow(false);
        }}
      >
        Got it
      </button>
    </aside>
  );
}
/** Needed before an account can create or change a code. The date is saved. */
export function Agreement({
  accepted,
  setAccepted,
  busy,
  agree,
}: {
  accepted: boolean;
  setAccepted: (v: boolean) => void;
  busy: boolean;
  agree: () => void;
}) {
  return (
    <>
      <p>The main points before you make or change an editable code:</p>
      <ul className="points">
        <li>
          <b>What we keep:</b> your email, your codes, and scan counts by day
          and country.
        </li>
        <li>
          <b>Changes are recorded:</b> we sign and save what each code opens,
          when it changed and which account did it. Your email, IP address and
          browser are kept encrypted for a year.
        </li>
        <li>
          <b>Sharing:</b> we don’t sell your data. We may give records to
          authorities when the law requires or allows it.
        </li>
        <li>
          <b>Your part:</b> only link to honest, legal places. You’re
          responsible for changes made through your account.
        </li>
      </ul>
      <label className="accept">
        <input
          type="checkbox"
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
        />
        <span>
          I agree to the <Terms /> and have read the <Privacy />.
        </span>
      </label>
      <button className="btn dark" disabled={busy || !accepted} onClick={agree}>
        Agree and continue <ArrowRight />
      </button>
    </>
  );
}
