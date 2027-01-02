import { Footer } from "../footer";
export const metadata = {
  title: "This QR code is paused · QRpact",
  description: "The code you scanned is paused.",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <>
      <main>
        <div className="wifiCard boxed">
          <h1>This QR code is paused</h1>
          <p>
            It doesn’t open a link right now. Ask the person or business that
            shared it for the address.
          </p>
          <p>
            Is it your code? <a href="/#dashboard">Open My codes</a> to turn it
            back on.
          </p>
        </div>
      </main>
      <Footer />
    </>
  );
}
