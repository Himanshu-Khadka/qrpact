import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/instrument-serif/latin-italic.css";
import "./style.css";
export const metadata = {
  applicationName: "QRpact",
  title: "QRpact — QR codes that last",
  description:
    "Print once. Change anytime. Create free static QR codes or pay once for editable links with private scan counts. Download PNG, SVG and PDF.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
