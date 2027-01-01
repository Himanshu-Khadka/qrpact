"use client";
import { useState } from "react";
import { ShieldCheck, ShieldX, Upload } from "lucide-react";
import { api } from "../../lib/api";
import type {
  ChangeRecord,
  HistoryEntry,
  SignedRecord,
} from "../../lib/shared";
import { Entries, when } from "../history";

type Summary = {
  type: string;
  service: string;
  at: string;
  code: string;
  link: string;
  destination: string;
  changes: number;
  latest: string;
};
type Result = { problem: string; summary?: Summary; entries: HistoryEntry[] };
async function inspect(text: string): Promise<Result> {
  let file: { summary: SignedRecord; records: SignedRecord[] };
  try {
    file = JSON.parse(text);
    if (!file.summary?.record || !Array.isArray(file.records)) throw Error();
  } catch {
    throw Error("This isn’t a QRpact history file.");
  }
  const all = [file.summary, ...file.records];
  const results: { valid: boolean; hash: string }[] = [];
  for (let i = 0; i < all.length; i += 50)
    results.push(
      ...(
        await api<{ results: typeof results }>("proof", {
          records: all.slice(i, i + 50).map(({ record, signature, key }) => ({
            record,
            signature,
            key,
          })),
        })
      ).results,
    );
  // Show nothing from a file that QRpact did not sign.
  if (results.some((r) => !r.valid))
    return {
      problem:
        "At least one entry was altered or wasn’t signed by QRpact. Don’t rely on this file.",
      entries: [],
    };
  const summary = JSON.parse(file.summary.record) as Summary;
  const records = file.records.map((r) => JSON.parse(r.record) as ChangeRecord);
  const complete =
    summary.type === "summary" &&
    summary.changes === records.length &&
    (results[1]?.hash || "") === summary.latest &&
    records.every(
      (r, i) =>
        r.code === summary.code &&
        (!i || r.seq < records[i - 1].seq) &&
        // Each entry has to start from where the one before it ended.
        (records[i - 1]?.event !== "changed" ||
          ["blocked", "unblocked"].includes(r.event) ||
          records[i - 1].from === r.to),
    );
  return {
    problem: complete
      ? ""
      : "The entries are genuine, but some are missing or from another code.",
    summary,
    entries: file.records.map((r) => ({ ...r, valid: true })),
  };
}
export function Verify() {
  const [result, setResult] = useState<Result>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function open(file?: File) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    setResult(undefined);
    try {
      if (file.size > 5000000) throw Error("This isn’t a QRpact history file.");
      setResult(await inspect(await file.text()));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const s = result?.summary;
  return (
    <div className="verify">
      <label
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          open(e.dataTransfer.files[0]);
        }}
      >
        <input
          type="file"
          accept="application/json,.json"
          aria-label="Open history file"
          onChange={(e) => {
            open(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <Upload size={20} />
        <span>{busy ? "Checking…" : "Open history file"}</span>
        <small>or drag and drop</small>
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <section aria-live="polite">
          <h2 className={result.problem ? "error" : "ok"}>
            {result.problem ? <ShieldX /> : <ShieldCheck />}
            {result.problem
              ? "Don’t rely on this file"
              : "Genuine and complete"}
          </h2>
          <p>
            {result.problem ||
              `QRpact signed every entry, and nothing was missing when the file was saved on ${when(s!.at)}. Later changes are not in this file.`}
          </p>
          {s && (
            <>
              <p>
                Printed link <b>{s.link}</b>
              </p>
              <Entries entries={result.entries} />
            </>
          )}
        </section>
      )}
      <section>
        <h2>What this proves</h2>
        <p>
          QRpact signs each entry with a private key when the change is made.
          The entry names the code, the old and new address, the time and the
          account that was signed in. Changing one letter breaks the signature.
        </p>
        <p>
          It shows which account made a change. It can’t show which person was
          using that account. If you think a code was misused, contact support
          with its printed link.
        </p>
      </section>
    </div>
  );
}
