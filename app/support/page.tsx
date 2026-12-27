import { Footer, SimpleHeader } from "../footer";
import Form from "./form";
import site from "../../site.json";
export const metadata = { title: "Help and support · QRpact" };
export default function Support() {
  return (
    <>
      <SimpleHeader />
      <main className="policy">
        <div className="policyHead">
          <small>QRpact &nbsp; / &nbsp; Support</small>
          <h1>How can we help?</h1>
          <p>Get help with a link, a purchase or your account.</p>
        </div>
        <div className="helpGrid">
          <div>
            <h2>Quick answers</h2>
            {[
              [
                "I paid but my plan is missing",
                "Sign in with the email you used on QRpact before checkout. Refresh My codes after a minute. If access is still missing, send your order number below. Don’t pay twice.",
              ],
              [
                "My printed code stopped working",
                "Try the destination directly and check your domain registration. Include the printed URL in your request. Avoid sharing passwords or secret links.",
              ],
              [
                "I lost access to my email",
                "Select Account recovery. Include your old address and order reference. We’ll verify ownership before changing anything.",
              ],
              [
                "I want to close my account",
                "Export your codes and move any custom links first. Choose Delete my account and request closure. We will verify ownership and confirm the impact on printed codes before deletion.",
              ],
            ].map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
            <p>
              <a href="/#report">Report a suspicious link</a>
            </p>
            {site.supportEmail && (
              <p>
                <a href={"mailto:" + site.supportEmail}>{site.supportEmail}</a>
              </p>
            )}
          </div>
          <Form />
        </div>
      </main>
      <Footer />
    </>
  );
}
