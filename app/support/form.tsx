"use client";
import { useState, useEffect } from "react";
import { categories } from "../../lib/shared";
import { api } from "../../lib/api";
export default function Form() {
  const [ticket, setTicket] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [demo, setDemo] = useState(false),
    [category, setCategory] = useState(categories[0]);
  useEffect(() => {
    const requested = new URLSearchParams(location.search).get("topic");
    if (requested && categories.includes(requested)) setCategory(requested);
    api<{ demo: boolean }>("health")
      .then((r) => setDemo(r.demo))
      .catch(() => {});
  }, []);
  return ticket ? (
    <div className="helpBox boxed">
      <h2>Request received</h2>
      <p>
        Reference <strong>{ticket}</strong>
      </p>
      <p>
        {demo
          ? "Saved to the demo inbox only. No email will be sent."
          : "Keep this number for follow-up. We’ll use your email to reply."}
      </p>
      <a href="/" className="btn dark">
        Back to generator
      </a>
    </div>
  ) : (
    <form
      className="helpBox boxed"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          const data = Object.fromEntries(new FormData(e.currentTarget));
          setTicket((await api<{ id: string }>("support", data)).id);
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Send a request</h2>
      {demo && <small>Private demo. Use fictional details only.</small>}
      <label>
        Topic
        <select
          aria-label="Topic"
          name="category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          {categories.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label>
        Reply email
        <input
          name="email"
          required
          type="email"
          placeholder="you@example.com"
          maxLength={254}
        />
      </label>
      <label>
        Message
        <textarea
          name="message"
          required
          minLength={5}
          maxLength={2000}
          placeholder="Include any relevant order number or printed link."
        />
      </label>
      <small>
        Leave out payment details and sign-in codes. See our{" "}
        <a href="/privacy/">privacy policy</a>.
      </small>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button disabled={busy} className="btn dark">
        {busy ? "Sending…" : "Send request"}
      </button>
    </form>
  );
}
