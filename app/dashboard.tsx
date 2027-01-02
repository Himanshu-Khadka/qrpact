import { useState } from "react";
import {
  ArrowUpRight,
  Archive,
  ArchiveRestore,
  CopyPlus,
  Settings2,
  Search,
  ChartNoAxesColumn,
  Check,
  Copy,
  Download,
  Globe2,
  History,
  Lock,
  LogOut,
  Pencil,
  Plus,
} from "lucide-react";
import { linkFor, type Code, type State, type Scan } from "../lib/shared";
import { recovery } from "../lib/recovery";
import { save } from "../lib/qr";
import { QR } from "./ui";
function exportCodes(codes: Code[]) {
  const rows = [
    [
      "printed_url",
      "target",
      "status",
      "scans",
      "created_utc",
      "name",
      "folder",
      "archived",
    ],
    ...codes.map((c) => [
      linkFor(c),
      c.target,
      c.unsafe || c.suspended ? "blocked" : "active",
      String(c.hits),
      new Date(c.created * 1000).toISOString(),
      c.name || "",
      c.folder || "",
      c.archived ? "yes" : "no",
    ]),
  ];
  const data = rows
    .map((row) =>
      row
        .map(
          (cell) =>
            '"' +
            (/^[=+@\-\t\r]/.test(cell) ? "'" + cell : cell).replaceAll(
              '"',
              '""',
            ) +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  save(
    new Blob([data], { type: "text/csv;charset=utf-8" }),
    "qrpact-links.csv",
  );
}
function CopyLink({ link }: { link: string }) {
  const [ok, set] = useState(false);
  return (
    <button
      aria-label="Copy short link"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(link);
          set(true);
          setTimeout(() => set(false), 2000);
        } catch {
          prompt("Copy this link", link);
        }
      }}
    >
      {ok ? <Check size={15} /> : <Copy size={15} />}
    </button>
  );
}
export function Dashboard({
  state,
  account,
  select,
  domain,
  buy,
  logout,
}: {
  state: State;
  account: () => void;
  select: (
    c: Code,
    action: "stats" | "history" | "edit" | "download" | "duplicate" | "archive",
  ) => void;
  domain: () => void;
  buy: (plan: number) => void;
  logout: () => void;
}) {
  const a = state.account!;
  // After a refund, codes can't be changed and stop 14 days later.
  const locked = !a.plan && state.codes.length > 0;
  const stops = new Date((state.stopsAt || 0) * 1000);
  const paused = locked && stops.getTime() <= Date.now();
  const [search, setSearch] = useState(""),
    [group, setGroup] = useState(""),
    [archived, setArchived] = useState(false);
  const folders = [
    ...new Set(state.codes.map((c) => c.folder).filter(Boolean)),
  ];
  const filtered = state.codes.filter(
    (c) =>
      !!c.archived === archived &&
      (!group || group === c.folder) &&
      [c.name, c.target, c.folder, linkFor(c)]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );

  return (
    <div className="dashboard">
      <div className="row wrap">
        <h1>My codes</h1>
        <div className="actions wrap">
          {state.admin && (
            <a href="#ops" className="textBtn">
              Admin panel
            </a>
          )}
          <button className="textBtn" onClick={account}>
            <Settings2 size={16} />
            Account
          </button>
          <button className="textBtn" onClick={logout}>
            Sign out <LogOut size={16} />
          </button>
        </div>
      </div>
      <p>
        {a.email} ·{" "}
        {a.plan === 100 ? "Pro" : a.plan === 10 ? "Starter" : "Free"}{" "}
        {a.plan > 0 && " · " + state.codes.length + " of " + a.plan + " used"}
      </p>
      {state.demo && (
        <p className="note">
          Local demo · No real payments or safety lookups. Use test data only.
          Preview links are private.
        </p>
      )}
      {locked && (
        <div className="note lockedNote">
          <p>
            <strong>Your codes are {paused ? "paused" : "locked"}.</strong>{" "}
            {paused
              ? "Your plan has ended, so scans show a paused page. Your saved links are still here, and a plan turns them back on."
              : `Your plan has ended, for example after a refund. Each code opens the last link you saved until ${stops.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}, then it pauses.`}
          </p>
          {(state.sales || 0) >= 10 && (
            <button className="btn lime" onClick={() => buy(10)}>
              {paused ? "Turn on" : "Unlock"} with Starter, $19 once
            </button>
          )}
        </div>
      )}
      <div className="actions wrap">
        {!locked && (
          <a className="btn lime" href="#dynamic">
            <Plus />
            New code
          </a>
        )}
        <button
          className="btn"
          disabled={!state.codes.length}
          onClick={() => exportCodes(state.codes)}
        >
          <Download />
          Export CSV
        </button>
        {a.plan === 100 ? (
          <button className="btn" onClick={domain}>
            <Globe2 />
            {a.verified ? a.domain : "Connect domain"}
          </button>
        ) : (
          <a className="btn" href="#pricing">
            View plans
            <ArrowUpRight />
          </a>
        )}
      </div>
      {a.plan === 100 &&
        a.verified === 1 &&
        a.domain &&
        state.codes.some((c) => c.origin === "https://" + a.domain) && (
          <details>
            <summary>Back up custom redirects</summary>
            <p>
              Save a new copy after every edit. This standalone Node.js server
              includes active paths on {a.domain}. Run it behind HTTPS and move
              your DNS to restore those paths elsewhere. Keep the file private.
            </p>
            <button
              className="btn"
              style={{ marginTop: 14 }}
              onClick={() =>
                save(
                  new Blob([recovery(a.domain!, state.codes)], {
                    type: "text/javascript",
                  }),
                  "qrpact-recovery.mjs",
                )
              }
            >
              <Download />
              Download recovery server
            </button>
          </details>
        )}
      {!state.codes.length && (
        <div className="empty boxed">
          <h2>No editable codes yet</h2>
          <p>
            {a.plan
              ? "Create a dynamic code to start tracking scans."
              : "Choose a one-time plan to create editable codes. Static codes stay on your device."}
          </p>
        </div>
      )}
      {state.codes.length > 0 && (
        <>
          <div className="filters">
            <div className="urlField">
              <Search size={18} />
              <input
                aria-label="Search codes"
                placeholder="Search names or links"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              aria-label="Filter by folder"
              value={group}
              onChange={(e) => setGroup(e.target.value)}
            >
              <option value="">All folders</option>
              {folders.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
            <button
              className="btn"
              onClick={() => {
                setArchived(!archived);
                setGroup("");
                setSearch("");
              }}
            >
              <Archive />
              {archived ? "Show current" : "Archived"}
            </button>
          </div>
          {archived && (
            <p>Archived codes keep working and count toward your plan.</p>
          )}
          {!filtered.length && <p className="empty">No matching codes.</p>}
        </>
      )}
      {filtered.map((c) => (
        <article key={c.id} className="codeRow boxed">
          <button className="thumb" onClick={() => select(c, "download")}>
            <QR url={linkFor(c)} color={c.color} logo={c.logo} />
          </button>
          <div className="links">
            {c.name && <h3>{c.name}</h3>}
            {c.folder && <small>{c.folder}</small>}
            <div>
              <a href={linkFor(c)} target="_blank" rel="noreferrer">
                {linkFor(c)}
              </a>
              <CopyLink link={linkFor(c)} />
            </div>
            <p>
              {(c.unsafe === 1 || c.suspended === 1) && (
                <strong className="error">Blocked · </strong>
              )}
              {paused && <strong>Paused · </strong>}
              {c.wifi ? "Wi-Fi details you can change" : c.target}
            </p>
          </div>
          <div className="actions">
            <button className="btn" onClick={() => select(c, "stats")}>
              <ChartNoAxesColumn />
              {c.hits} {c.hits === 1 ? "scan" : "scans"}
            </button>
            <button
              className="btn"
              disabled={locked}
              onClick={() => select(c, "edit")}
            >
              {locked ? <Lock /> : <Pencil />}
              {locked ? "Locked" : "Edit"}
            </button>
            <button
              className="btn"
              title="Link history"
              aria-label="Link history"
              onClick={() => select(c, "history")}
            >
              <History />
            </button>
            <button
              className="btn"
              aria-label="Download code"
              onClick={() => select(c, "download")}
            >
              <Download />
            </button>
            <button
              className="btn"
              disabled={locked}
              title="Duplicate code"
              aria-label="Duplicate code"
              onClick={() => select(c, "duplicate")}
            >
              <CopyPlus />
            </button>
            <button
              className="btn"
              disabled={locked}
              title={archived ? "Restore code" : "Archive code"}
              aria-label={archived ? "Restore code" : "Archive code"}
              onClick={() => select(c, "archive")}
            >
              {archived ? <ArchiveRestore /> : <Archive />}
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}
export function Stats({ scans }: { scans: Scan[] }) {
  const day: Record<string, number> = {},
    country: Record<string, number> = {};
  for (const s of scans) {
    day[s.day] = (day[s.day] || 0) + s.hits;
    country[s.country] = (country[s.country] || 0) + s.hits;
  }
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const total = scans.reduce((n, s) => n + s.hits, 0);
  if (!total)
    return <p>No scans yet. Scan this code to see the first count.</p>;
  return (
    <>
      <h3>
        {total} total {total === 1 ? "scan" : "scans"}
      </h3>
      <p>Counts include repeat visits. Countries are approximate.</p>
      <h4>Last 14 days · UTC</h4>
      <div className="spark">
        {Array.from({ length: 14 }, (_, i) => {
          const key = new Date(Date.now() - (13 - i) * 86400000)
            .toISOString()
            .slice(0, 10);
          const n = day[key] || 0;
          return (
            <div
              key={key}
              title={key + " · " + n}
              aria-label={key + " · " + n}
              style={{
                height:
                  Math.max(3, (n / Math.max(...Object.values(day))) * 100) +
                  "%",
              }}
            />
          );
        })}
      </div>
      <h4>By country</h4>
      {Object.entries(country)
        .sort((a, b) => b[1] - a[1])
        .map(([key, value]) => (
          <div className="stat" key={key}>
            <span style={{ width: (value / total) * 100 + "%" }} />
            {key === "XX" ? "Unknown" : names.of(key)}
            <b>{value}</b>
          </div>
        ))}
      <h4>By day (UTC)</h4>
      {Object.entries(day).map(([key, value]) => (
        <div className="stat" key={key}>
          <span style={{ width: (value / total) * 100 + "%" }} />
          {key}
          <b>{value}</b>
        </div>
      ))}
    </>
  );
}
