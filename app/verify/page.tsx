import { Footer, SimpleHeader } from "../footer";
import { Verify } from "./verify";
export const metadata = {
  title: "Verify a link history · QRpact",
  description:
    "Check that a saved QRpact link history is genuine, complete and unchanged.",
};
export default function Page() {
  return (
    <>
      <SimpleHeader />
      <main className="policy">
        <div className="policyHead">
          <small>QRpact &nbsp; / &nbsp; Verify</small>
          <h1>Verify a link history</h1>
          <p>
            Open a history file saved from QRpact to see where a code pointed
            and when, and whether anyone has altered the file.
          </p>
        </div>
        <Verify />
      </main>
      <Footer />
    </>
  );
}
