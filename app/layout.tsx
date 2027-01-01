import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/instrument-serif/latin-italic.css";
import "./style.css";
export const metadata = {
  applicationName: "QRpact",
  title: "QRpact — QR codes that last",
  description:
    "Create free QR codes for links, Wi-Fi, contacts, WhatsApp, events and more. Pay once for links you can change after printing, with private scan counts. Download PNG, SVG and PDF.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
