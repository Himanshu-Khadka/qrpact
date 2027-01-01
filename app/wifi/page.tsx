import { Footer } from "../footer";
import { WifiCard } from "./wifi";
export const metadata = {
  title: "Join this Wi-Fi · QRpact",
  description: "The current Wi-Fi details for the code you scanned.",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <>
      <main>
        <WifiCard />
      </main>
      <Footer />
    </>
  );
}
