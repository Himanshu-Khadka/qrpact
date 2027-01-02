import { useEffect, useState } from "react";
import { Download, ShieldCheck, ShieldX } from "lucide-react";
import { api } from "../lib/api";
import { save } from "../lib/qr";
import { Table } from "./table";
import type {
  ChangeRecord,
  Code,
  HistoryData,
  HistoryEntry,
} from "../lib/shared";

export const when = (at: string) =>
  new Date(at).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
const names = {
  created: "Created",
  changed: "Changed",
  blocked: "Blocked by QRpact",
  unblocked: "Unblocked by QRpact",
};
export function Entries({ entries }: { entries: HistoryEntry[] }) {
  return (
    <ol className="history">
      {entries.map((entry) => {
        const r = JSON.parse(entry.record) as ChangeRecord;
        return (
          <li key={r.seq}>
            <b>{names[r.event]}</b>
            <small>
              <time dateTime={r.at}>{when(r.at)}</time>
            </small>
            {r.event === "changed" && (
              <p>
                From <span>{r.from}</span>
              </p>
            )}
            {r.to && (
              <p>
                {r.event === "changed" ? "To " : "Opens "}
                <span>{r.to}</span>
              </p>
            )}
            {entry.valid === false && (
              <p className="error">This entry fails its signature check.</p>
            )}
            {entry.actor && (
              <p>
                {[
                  entry.actor.email,
                  entry.actor.ip,
                  entry.actor.country,
                  entry.actor.browser,
                  entry.actor.session && "Session " + entry.actor.session,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
/** The same entries for the operator, with who was behind each change. */
export function ChangeTable({ data }: { data: HistoryData }) {
  if (!data.entries.length)
    return <p>No changes recorded since the history started.</p>;
  return (
    <>
      <HistoryStatus data={data} />
      <Table
        label="Change history"
        width={1180}
        head={[
          "When",
          "Change",
          "Before",
          "After",
          "Signed-in email",
          "IP address",
          "Country",
          "Browser",
          "Session",
        ]}
      >
        {data.entries.slice(0, 50).map((entry) => {
          const r = JSON.parse(entry.record) as ChangeRecord;
          const { actor } = entry;
          return (
            <tr key={r.seq}>
              <td>{when(r.at)}</td>
              <td>
                <b>{names[r.event]}</b>
                {entry.valid === false && (
                  <p className="error">Fails its signature check</p>
                )}
              </td>
              <td>{r.from || "—"}</td>
              <td>{r.to || "—"}</td>
              <td>{actor ? actor.email : "No longer kept"}</td>
              <td>{actor?.ip || "—"}</td>
              <td>{actor?.country || "—"}</td>
              <td>{actor?.browser || "—"}</td>
              <td>{actor?.session || "—"}</td>
            </tr>
          );
        })}
      </Table>
      {data.entries.length > 50 && (
        <small>
          The newest 50 of {data.entries.length} changes show here. A saved file
          has more.
        </small>
      )}
    </>
  );
}
export function saveHistory(data: HistoryData) {
  const summary = JSON.parse(data.summary.record) as { code: string };
  const file = {
    about:
      "Signed history of one QRpact code. Check it at " +
      location.origin +
      "/verify/. Each signature is Ed25519 over the exact text of its record. Public keys: " +
      location.origin +
      "/api/keys",
    summary: data.summary,
    records: data.entries.map(({ record, signature, key }) => ({
      record,
      signature,
      key,
    })),
  };
  save(
    new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }),
    "qrpact-history-" + summary.code + ".json",
  );
}
export function HistoryStatus({ data }: { data: HistoryData }) {
  return (
    <p className={"note " + (data.intact ? "" : "error")} role="status">
      {data.intact ? <ShieldCheck size={18} /> : <ShieldX size={18} />}{" "}
      {data.intact
        ? "Every signature matches and no entry is missing."
        : "This history fails its check. Contact support before you rely on it."}
    </p>
  );
}
export function History({ code }: { code: Code }) {
  const [data, setData] = useState<HistoryData>(),
    [error, setError] = useState("");
  useEffect(() => {
    api<HistoryData>("history", { id: code.id })
      .then(setData)
      .catch((e) => setError(e.message));
  }, [code.id]);
  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  if (!data) return <p>Loading history…</p>;
  return (
    <>
      <p>
        Each time this code changes what it opens, we save what it was, what it
        became and when. Wi-Fi passwords are never included. An entry can’t be
        edited or removed without it showing.
      </p>
      {data.entries.length ? (
        <>
          <HistoryStatus data={data} />
          <Entries entries={data.entries.slice(0, 50)} />
          {data.entries.length > 50 && (
            <small>The saved file has all {data.entries.length} entries.</small>
          )}
        </>
      ) : (
        <p>
          No changes recorded yet. This code was made before we started keeping
          a history, and it opens {code.target}
        </p>
      )}
      <button className="btn dark" onClick={() => saveHistory(data)}>
        <Download /> Save signed record
      </button>
      <small>
        Anyone you give the file to can check it on the{" "}
        <a href="/verify/" target="_blank">
          verify page
        </a>
        . It includes your past addresses but not your email.
      </small>
    </>
  );
}
