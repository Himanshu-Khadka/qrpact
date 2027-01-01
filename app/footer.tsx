import { Flag, ArrowUpRight } from "lucide-react";
export const topics = [
  ["privacy", "Privacy"],
  ["terms", "Terms"],
  ["refunds", "Refunds"],
  ["lifetime", "Lifetime"],
  ["acceptable-use", "Acceptable use"],
  ["status", "Status"],
  ["support", "Support"],
  ["verify", "Verify a history"],
];
export function Footer({ report }: { report?: () => void }) {
  return (
    <footer className="siteFooter">
      <a href="/" className="brand">
        <img src="/icon.svg" alt="" />
        QRpact
      </a>
      <div className="footerLinks">
        {topics.map(([path, label]) => (
          <a key={path} href={"/" + path + "/"}>
            {label}
          </a>
        ))}
      </div>
      {report ? (
        <button className="textBtn" onClick={report}>
          <Flag size={15} />
          Report a link
        </button>
      ) : (
        <a className="textBtn" href="/#report">
          Report a link
        </a>
      )}
    </footer>
  );
}
export function SimpleHeader() {
  return (
    <header>
      <div className="navInner simple">
        <a className="brand" href="/">
          <img src="/icon.svg" alt="" />
          QRpact
        </a>
        <a className="btn sign" href="/#generator">
          Open generator <ArrowUpRight />
        </a>
      </div>
    </header>
  );
}
