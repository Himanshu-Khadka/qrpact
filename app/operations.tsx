"use client";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { HistoryData, Ops, Order, State } from "../lib/shared";
import { People } from "./people";
import { Entries, HistoryStatus, saveHistory } from "./history";
import { RefreshCw } from "lucide-react";
const date = (value: number | null) =>
  value ? new Date(value * 1000).toLocaleString() : "—";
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
          {tickets.map((t) => (
            <article className="boxed case" key={t.id}>
              <strong>{t.category}</strong>
              <small>
                #{t.id} · {date(t.created)}
              </small>
              <p>{t.message}</p>
              <div className="row wrap">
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
                {resolve("tickets", t.id)}
              </div>
            </article>
          ))}
          {reports.map((r) => (
            <article className="boxed case" key={r.id}>
              <strong>Reported URL</strong>
              <small>{date(r.created)}</small>
              <code>{r.link}</code>
              <p>{r.reason}</p>
              <div className="row wrap">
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
            </article>
          ))}
          <h2>Link moderation</h2>
          <p>
            Paste a printed URL. A manual block stays in effect through
            destination edits and safety checks. Link history shows every
            address this code has opened, and the account, network and browser
            behind each change. Each look is logged.
          </p>
          <form onSubmit={(e) => e.preventDefault()}>
            <input
              id="moderation"
              aria-label="Printed URL"
              placeholder="https://…/r/…"
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
            <div className="actions">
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
            <small role="status">{notice || error}</small>
          </form>
          {past && (
            <article className="boxed case">
              <strong>{past.link}</strong>
              <p>Owner {past.owner}</p>
              {past.entries.length ? (
                <>
                  <HistoryStatus data={past} />
                  <Entries entries={past.entries.slice(0, 50)} />
                </>
              ) : (
                <p>No changes recorded since the history started.</p>
              )}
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
          <div className="access">
            {data.access.map((x) => (
              <p key={x.id}>
                <small>{date(x.created)}</small> <b>{x.event}</b> {x.item}{" "}
                <small>by {x.actor}</small>
              </p>
            ))}
          </div>
          <h2>Recent orders</h2>
          {data.recent.map((o) => (
            <article key={o.id} className="case">
              <b>{o.email}</b>
              <Orders orders={[o]} />
            </article>
          ))}
        </>
      )}
    </div>
  );
}
