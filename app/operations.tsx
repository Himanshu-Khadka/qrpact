"use client";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { HistoryData, Ops, Order, State } from "../lib/shared";
import { People } from "./people";
import { ChangeTable, saveHistory } from "./history";
import { QRPicture } from "./qrpicture";
import { Table } from "./table";
import { RefreshCw } from "lucide-react";
const date = (value: number | null) =>
  value
    ? new Date(value * 1000).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
function money(o: { currency: string | null; amount: number | null }) {
  if (!o.currency || o.amount === null) return "—";
  const fmt = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: o.currency,
  });
  return fmt.format(
    o.amount / 10 ** (fmt.resolvedOptions().maximumFractionDigits ?? 2),
  );
}
export function Orders({ orders }: { orders: Order[] }) {
  return (
    <div className="orderList">
      {!orders.length ? (
        <p>No orders yet.</p>
      ) : (
        orders.map((o) => (
          <div key={o.id} className="order">
            <b>
              {o.upgrade ? "Pro upgrade" : o.plan === 100 ? "Pro" : "Starter"} ·{" "}
              {money(o)}
            </b>
            <span>{o.status.replace("_", " ")}</span>
            <small>
              {date(o.paid_at)} · #{o.id}
            </small>
            {o.receipt && (
              <a target="_blank" rel="noreferrer" href={o.receipt}>
                Receipt
              </a>
            )}
          </div>
        ))
      )}
    </div>
  );
}
/** Orders for the admin panel. The customer column shows when rows carry one. */
export function OrderTable({
  orders,
}: {
  orders: (Order & { email?: string })[];
}) {
  const customers = orders.some((o) => o.email);
  if (!orders.length) return <p>No orders yet.</p>;
  return (
    <Table
      label="Orders"
      width={customers ? 860 : 640}
      head={[
        "Paid",
        ...(customers ? ["Customer"] : []),
        "Plan",
        "Amount",
        "Status",
        "Order",
        "Receipt",
      ]}
    >
      {orders.map((o) => (
        <tr key={o.id}>
          <td>{date(o.paid_at)}</td>
          {customers && <td>{o.email}</td>}
          <td>
            {o.upgrade ? "Pro upgrade" : o.plan === 100 ? "Pro" : "Starter"}
          </td>
          <td className="num">{money(o)}</td>
          <td>{o.status.replace("_", " ")}</td>
          <td>{o.id}</td>
          <td>
            {o.receipt ? (
              <a target="_blank" rel="noreferrer" href={o.receipt}>
                Open
              </a>
            ) : (
              "—"
            )}
          </td>
        </tr>
      ))}
    </Table>
  );
}
export function AccountPanel({
  state,
  logoutAll,
}: {
  state: State;
  logoutAll: () => void;
}) {
  return (
    <div className="accountPanel">
      <p>{state.account?.email}</p>
      {state.account?.id && (
        <p>
          Account ID <code>{state.account.id}</code>
        </p>
      )}
      <h3>Purchases</h3>
      <Orders orders={state.orders || []} />
      <a href="/support/?topic=Billing%20or%20refund">Payment help or refund</a>
      <a href="/support/?topic=Account%20recovery">Recover account access</a>
      <a href="/support/?topic=Privacy%20request">Request personal data</a>
      <a href="/support/?topic=Delete%20my%20account">
        Request account deletion
      </a>
      <button className="btn" onClick={logoutAll}>
        Sign out everywhere
      </button>
    </div>
  );
}
export function Operations({ demo }: { demo: boolean }) {
  const [data, setData] = useState<Ops>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [link, setLink] = useState(""),
    [linkError, setLinkError] = useState(""),
    [notice, setNotice] = useState("");
  const [closed, setClosed] = useState(false);
  const [past, setPast] = useState<HistoryData>();
  async function lookup() {
    setBusy(true);
    setError("");
    setNotice("");
    setPast(undefined);
    try {
      setPast(await api<HistoryData>("ops", { action: "history", link }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function load(body: Record<string, unknown> = {}) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setData(await api<Ops>("ops", body));
      if (body.action) setNotice("Change saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    load();
  }, []);
  function resolve(queue: string, id: number | string) {
    return (
      <button
        className="btn"
        disabled={busy}
        onClick={() =>
          load({ action: closed ? "reopen" : "resolve", queue, id })
        }
      >
        {closed ? "Reopen" : "Resolve"}
      </button>
    );
  }
  const tickets = data?.tickets.filter((t) => !!t.resolved === closed) || [],
    reports = data?.reports.filter((r) => !!r.resolved === closed) || [];
  return (
    <div className="dashboard ops">
      <div className="row wrap">
        <h1>Admin panel</h1>
        <button className="btn" onClick={() => load()} disabled={busy}>
          <RefreshCw />
          Refresh
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {data && (
        <>
          <div className="metrics">
            {Object.entries({
              Accounts: data.totals.customers,
              Paid: data.totals.paid,
              Codes: data.totals.codes,
              Scans: data.totals.scans,
            }).map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <strong>{v.toLocaleString()}</strong>
              </div>
            ))}
          </div>
          {demo && (
            <p className="note">
              Private demo · Example orders and requests. The production safety
              schedule is off.
            </p>
          )}
          <p>
            Paid orders · {data.revenue.map(money).join(" · ") || "No payments"}{" "}
            including tax, before fees. Partially refunded orders excluded.
          </p>
          {!demo && (
            <p className={data.totals.overdue ? "error" : ""}>
              Last scheduled check · {date(data.totals.lastCheck)} · Overdue
              codes ({data.totals.overdue})
            </p>
          )}
          <People />
          <div className="row wrap">
            <h2>Inbox</h2>
            <button className="btn" onClick={() => setClosed(!closed)}>
              {closed ? "View open" : "View resolved"}
            </button>
          </div>
          {!tickets.length && !reports.length && (
            <p>No {closed ? "resolved" : "open"} requests.</p>
          )}
          {tickets.length > 0 && (
            <Table
              label="Support requests"
              width={860}
              head={[
                "Received",
                "Topic",
                "From",
                "Message",
                "Request",
                "Action",
              ]}
            >
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td>{date(t.created)}</td>
                  <td>
                    <b>{t.category}</b>
                  </td>
                  <td>
                    <a
                      href={
                        "mailto:" +
                        encodeURIComponent(t.email) +
                        "?subject=QRpact%20" +
                        t.id
                      }
                    >
                      {t.email}
                    </a>
                  </td>
                  <td className="long">{t.message}</td>
                  <td>{t.id}</td>
                  <td>{resolve("tickets", t.id)}</td>
                </tr>
              ))}
            </Table>
          )}
          {reports.length > 0 && (
            <Table
              label="Reported links"
              width={860}
              head={["Received", "Reported link", "Reason", "Action"]}
            >
              {reports.map((r) => (
                <tr key={r.id}>
                  <td>{date(r.created)}</td>
                  <td>{r.link}</td>
                  <td className="long">{r.reason}</td>
                  <td>
                    <div className="cellActions">
                      <button
                        className="btn"
                        onClick={() => {
                          setLink(r.link);
                          document.getElementById("moderation")?.focus();
                        }}
                      >
                        Review link
                      </button>
                      {resolve("reports", r.id)}
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
          )}
          <h2>Link moderation</h2>
          <p>
            Paste a printed URL, or use a picture of the code. A manual block
            stays in effect through destination edits and safety checks. Link
            history shows every address this code has opened, and the account,
            network and browser behind each change. Each look is logged.
          </p>
          <form onSubmit={(e) => e.preventDefault()}>
            <input
              id="moderation"
              aria-label="Printed URL"
              placeholder="https://…/r/…"
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
            <div className="actions wrap">
              <QRPicture
                label="Fill in the link from a QR picture"
                disabled={busy}
                onLink={setLink}
                onError={(message) => {
                  setNotice("");
                  setLinkError(message);
                }}
              />
              <button className="btn" disabled={busy || !link} onClick={lookup}>
                Link history
              </button>
              {["block", "unblock"].map((action) => (
                <button
                  key={action}
                  className="btn"
                  disabled={busy || !link}
                  onClick={() => {
                    if (window.confirm(action + " this printed link? " + link))
                      load({ action, link });
                  }}
                >
                  {action === "block" ? "Block" : "Unblock"}
                </button>
              ))}
            </div>
            {linkError && (
              <p className="error" role="alert">
                {linkError}
              </p>
            )}
            <small role="status">{notice || error}</small>
          </form>
          {past && (
            <article className="boxed case">
              <strong>{past.link}</strong>
              <p>Owner {past.owner}</p>
              <ChangeTable data={past} />
              <button className="btn" onClick={() => saveHistory(past)}>
                Save signed record
              </button>
            </article>
          )}
          <h2>Access log</h2>
          <p>
            Who opened or changed what in this panel. Only the newest 25 show
            here.
          </p>
          {data.access.length > 0 && (
            <Table
              label="Access log"
              head={["When", "Action", "Account or item", "Done by"]}
            >
              {data.access.map((x) => (
                <tr key={x.id}>
                  <td>{date(x.created)}</td>
                  <td>
                    <b>{x.event}</b>
                  </td>
                  <td>{x.item}</td>
                  <td>{x.actor}</td>
                </tr>
              ))}
            </Table>
          )}
          <h2>Recent orders</h2>
          <OrderTable orders={data.recent} />
        </>
      )}
    </div>
  );
}
