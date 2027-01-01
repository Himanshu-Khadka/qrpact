import type { ChangeRecord, HistoryData, Person } from "./shared";

const esc = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const utc = (seconds: number | null) =>
  seconds
    ? new Date(seconds * 1000).toISOString().replace("T", " ").slice(0, 19) +
      " UTC"
    : "Not recorded";
const rows = (list: [string, unknown][]) =>
  `<table>${list.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>`;
const events = {
  created: "Code created",
  changed: "Changed",
  blocked: "Blocked by QRpact",
  unblocked: "Unblocked by QRpact",
};
/**
 * One file that opens in any browser and prints to PDF. It holds only the codes
 * that were picked, so a request gets what it covers and nothing more.
 */
export function caseFile(input: {
  reference: string;
  at: string;
  by: string;
  origin: string;
  person: Person;
  histories: HistoryData[];
}) {
  const { person, histories } = input;
  const { account } = person;
  const codes = histories.map((h) => {
    const s = JSON.parse(h.summary.record) as { code: string; link: string };
    const code = person.codes.find((c) => c.id === s.code)!;
    const entries = h.entries.map((e) => {
      const r = JSON.parse(e.record) as ChangeRecord;
      return (
        `<h4>${esc(r.at.replace("T", " ").replace(".000Z", " UTC"))} · ${esc(events[r.event])}</h4>` +
        rows([
          ...(r.from ? [["Before", r.from] as [string, unknown]] : []),
          ...(r.to ? [["After", r.to] as [string, unknown]] : []),
          [
            "Made by",
            r.by === "owner" ? "The account holder’s account" : "QRpact",
          ],
          ["Account ID", r.account],
          ...(e.actor
            ? ([
                ["Signed-in email", e.actor.email],
                ["IP address", e.actor.ip],
                ["Country of IP address", e.actor.country || "Unknown"],
                ["Browser", e.actor.browser],
                ["Sign-in session", e.actor.session],
              ] as [string, unknown][])
            : ([["Network details", "No longer kept"]] as [string, unknown][])),
          ["Entry number", r.seq],
          ["Signature", e.signature],
        ])
      );
    });
    return (
      `<section><h3>${esc(s.link)}</h3>` +
      rows([
        ["Name given by owner", code.name || "None"],
        ["Created", utc(code.created)],
        ["Opens now", code.target],
        ["Total scans", code.hits],
        ["Reports received", code.reports],
        [
          "Status",
          code.suspended || code.unsafe
            ? "Blocked"
            : code.archived
              ? "Active, archived by owner"
              : "Active",
        ],
        [
          "Signature check",
          h.intact
            ? "Every signature checked matches and no entry is missing"
            : "FAILED. Do not rely on this history",
        ],
      ]) +
      (entries.join("") ||
        "<p>No changes recorded since the history began.</p>") +
      "</section>"
    );
  });
  const signed = histories.map((h) => ({
    summary: h.summary,
    records: h.entries.map(({ record, signature, key }) => ({
      record,
      signature,
      key,
    })),
  }));
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>QRpact case file ${esc(input.reference)}</title>
<style>body{font:14px/1.5 system-ui,Arial,sans-serif;max-width:820px;margin:40px auto;padding:0 20px;color:#171815}h1{font-size:28px;margin:0 0 4px}h2{margin-top:36px;border-bottom:2px solid}h3{margin-top:30px;overflow-wrap:anywhere}h4{margin:20px 0 6px}table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;border:1px solid #ccc;padding:6px 9px;overflow-wrap:anywhere}th{width:190px;background:#f4f4f0;font-weight:600}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:10px}tr,h3,h4{break-inside:avoid;break-after:avoid}</style>
<h1>QRpact case file</h1><p>Confidential. Contains personal information.</p>
${rows([
  ["Reference", input.reference],
  ["Prepared", input.at.replace("T", " ").slice(0, 19) + " UTC"],
  ["Prepared by", input.by],
  [
    "Codes in this file",
    `${histories.length} of ${person.codes.length} on the account`,
  ],
])}
<h2>Account</h2>${rows([
    ["Email", account.email],
    ["Account ID", account.clerk_id || "None"],
    ["Plan", { 0: "Free", 10: "Starter", 100: "Pro" }[account.plan]],
    ["Agreed to terms dated", account.accepted || "Not recorded"],
    ["Agreed on", utc(account.accepted_at)],
    ...person.orders.map(
      (o) =>
        [
          "Payment",
          `${utc(o.paid_at)}, ${o.plan === 100 ? "Pro" : "Starter"}, ${o.status.replace("_", " ")}, Stripe reference ${o.id}`,
        ] as [string, unknown],
    ),
  ])}
<h2>Codes</h2>${codes.join("")}
<h2>How to read this</h2><p>All times are UTC. Each entry was written by QRpact’s server when the change happened, signed with an Ed25519 key and linked to the account’s previous entry. It shows which account was signed in, not which person was using it. The country comes from the IP address and can be wrong. The history began on January 1, 2027, so earlier changes are not listed. Free static codes are made in the visitor’s browser and are not stored, so they can’t appear here. Wi-Fi passwords are left out.</p>
<h2>Signed records</h2><p>Each record below can be checked against the public keys at ${esc(input.origin)}/api/keys. The signature covers the exact text of “record”.</p><pre>${esc(JSON.stringify(signed, null, 1))}</pre></html>`;
}
