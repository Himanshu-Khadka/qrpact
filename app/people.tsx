import { useEffect, useState } from "react";
import { Download, Search } from "lucide-react";
import { api } from "../lib/api";
import { caseFile } from "../lib/casefile";
import { save } from "../lib/qr";
import type { HistoryData, Person, PersonRow } from "../lib/shared";
import { ChangeTable } from "./history";
import { OrderTable } from "./operations";
import { QRPicture } from "./qrpicture";
import { Table } from "./table";

const plans: Record<number, string> = { 0: "Free", 10: "Starter", 100: "Pro" };
const date = (v: number) =>
  new Date(v * 1000).toLocaleDateString(undefined, { dateStyle: "medium" });
/** Look up an account or a code, see its history, and save a case file. */
export function People() {
  const [query, setQuery] = useState(""),
    [people, setPeople] = useState<PersonRow[]>(),
    [person, setPerson] = useState<Person>(),
    [picked, setPicked] = useState<string[]>([]),
    [past, setPast] = useState<HistoryData>(),
    [reference, setReference] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const ops = <T,>(body: object) => api<T>("ops", body);
  async function open(owner: string, code = "") {
    setPast(undefined);
    setPerson(await ops<Person>({ action: "person", owner }));
    // A search for one code starts with only that code in the file.
    setPicked(code ? [code] : []);
  }
  const find = (q: string) =>
    run(async () => {
      setPerson(undefined);
      const found = await ops<{ people: PersonRow[]; code: string }>({
        action: "people",
        query: q,
      });
      setPeople(found.people);
      if (found.code && !found.people.length)
        throw Error("No saved code has this link.");
      if (found.code && found.people[0])
        await open(found.people[0].email, found.code);
    });
  useEffect(() => {
    find("");
  }, []);
  const exportFile = () =>
    run(async () => {
      const codes = person!.codes.filter((c) => picked.includes(c.id));
      const made = await ops<{ at: string; by: string }>({
        action: "casefile",
        reference,
        owner: person!.account.email,
      });
      const histories: HistoryData[] = [];
      for (const c of codes)
        histories.push(
          await ops<HistoryData>({ action: "history", link: c.link }),
        );
      save(
        new Blob(
          [
            caseFile({
              reference: reference.trim(),
              at: made.at,
              by: made.by,
              origin: location.origin,
              person: person!,
              histories,
            }),
          ],
          { type: "text/html;charset=utf-8" },
        ),
        "qrpact-case-" +
          (reference
            .trim()
            .replace(/[^a-z\d]+/gi, "-")
            .slice(0, 40) || "file") +
          ".html",
      );
      setNotice("Case file saved. Open it and print to PDF if you need one.");
    });
  return (
    <section className="people">
      <h2>People and codes</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          find(query);
        }}
      >
        <div className="urlField">
          <Search size={18} />
          <input
            aria-label="Find a person or code"
            placeholder="Email, account ID or printed link"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="textBtn" disabled={busy}>
            Search
          </button>
        </div>
      </form>
      <div className="row wrap pick">
        <QRPicture
          label="Find with a QR picture"
          disabled={busy}
          onLink={(link) => {
            setQuery(link);
            find(link);
          }}
          onError={setError}
        />
        <small>
          No link to paste? Use a photo or screenshot of the code. The picture
          isn’t uploaded.
        </small>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!person && people && (
        <>
          {!people.length && !error && <p>No matching account.</p>}
          {people.length > 0 && (
            <Table
              label="Accounts"
              width={720}
              head={["Email", "Plan", "Codes", "Agreed to terms", "Account ID"]}
            >
              {people.map((p) => (
                <tr key={p.email}>
                  <td>
                    <button
                      className="textBtn"
                      disabled={busy}
                      onClick={() => run(() => open(p.email))}
                    >
                      {p.email}
                    </button>
                  </td>
                  <td>{plans[p.plan]}</td>
                  <td className="num">{p.codes}</td>
                  <td>{p.accepted_at ? date(p.accepted_at) : "Not yet"}</td>
                  <td>{p.clerk_id || "—"}</td>
                </tr>
              ))}
            </Table>
          )}
        </>
      )}
      {person && (
        <article className="boxed case">
          <div className="row wrap">
            <h3>{person.account.email}</h3>
            <button
              className="textBtn"
              onClick={() => {
                setPerson(undefined);
                setPast(undefined);
              }}
            >
              Back to people
            </button>
          </div>
          <p>
            {plans[person.account.plan]}
            {person.account.clerk_id && " · " + person.account.clerk_id}
            {person.account.accepted_at
              ? " · Agreed to terms " + date(person.account.accepted_at)
              : " · Hasn’t agreed to the terms yet"}
          </p>
          {!person.codes.length && (
            <p>
              No editable codes. Free static codes aren’t stored, so they can’t
              be traced to anyone.
            </p>
          )}
          {person.codes.length > 0 && (
            <Table
              label="Codes"
              width={900}
              head={[
                "In file",
                "Code",
                "Opens now",
                "Created",
                "Scans",
                "Reports",
                "Status",
                "History",
              ]}
            >
              {person.codes.map((c) => (
                <tr key={c.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={"Put " + (c.name || c.link) + " in the file"}
                      checked={picked.includes(c.id)}
                      onChange={(e) =>
                        setPicked(
                          e.target.checked
                            ? [...picked, c.id]
                            : picked.filter((id) => id !== c.id),
                        )
                      }
                    />
                  </td>
                  <td>
                    {c.name && <b>{c.name}</b>}
                    <div>{c.link}</div>
                  </td>
                  <td>{c.target}</td>
                  <td>{date(c.created)}</td>
                  <td className="num">{c.hits}</td>
                  <td className="num">{c.reports}</td>
                  <td>
                    {c.suspended || c.unsafe
                      ? "Blocked"
                      : c.archived
                        ? "Archived"
                        : "Active"}
                  </td>
                  <td>
                    <button
                      className="textBtn"
                      disabled={busy}
                      aria-label={"Show history of " + (c.name || c.link)}
                      onClick={() =>
                        run(async () =>
                          setPast(
                            await ops({ action: "history", link: c.link }),
                          ),
                        )
                      }
                    >
                      Show
                    </button>
                  </td>
                </tr>
              ))}
            </Table>
          )}
          {past && (
            <>
              <h3>Changes to {past.link}</h3>
              <ChangeTable data={past} />
            </>
          )}
          <h3>Payments</h3>
          <OrderTable orders={person.orders} />
          {person.codes.length > 0 && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                exportFile();
              }}
            >
              <h3>Case file for a legal request</h3>
              <p>
                Ask for the warrant, court order or written legal authority
                first, and tick only the codes it covers. The file includes the
                owner’s email, IP addresses and payments. Saving it is logged.
              </p>
              <label>
                Case or warrant number, or the reason
                <input
                  required
                  minLength={3}
                  maxLength={120}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </label>
              <button className="btn dark" disabled={busy || !picked.length}>
                <Download />
                {picked.length
                  ? `Save case file (${picked.length} ${picked.length === 1 ? "code" : "codes"})`
                  : "Tick a code first"}
              </button>
              <small role="status">{notice}</small>
            </form>
          )}
        </article>
      )}
    </section>
  );
}
