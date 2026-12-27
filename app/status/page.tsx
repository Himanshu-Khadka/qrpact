"use client";
import { useEffect, useState } from "react";
import { Footer, SimpleHeader } from "../footer";
import { api } from "../../lib/api";
export default function Status() {
  const [status, setStatus] = useState("Checking…"),
    [time, setTime] = useState(""),
    [demo, setDemo] = useState(false);
  async function check() {
    setStatus("Checking…");
    try {
      const result = await api<{ ok: boolean; demo: boolean }>("health");
      setDemo(result.demo);
      setStatus(result.ok ? "Operational" : "Unavailable");
    } catch {
      setStatus("Unavailable");
    } finally {
      setTime(new Date().toLocaleString());
    }
  }
  useEffect(() => {
    check();
  }, []);
  return (
    <>
      <SimpleHeader />
      <main className="policy">
        <div className="policyHead">
          <small>QRpact &nbsp; / &nbsp; Status</small>
          <h1>Service status</h1>
          <p>
            A live connection check from your browser
            {demo ? " to the private demo" : ""}.
          </p>
        </div>
        <div className="boxed helpBox">
          <div className="row wrap">
            <h2>API and code database</h2>
            <strong
              aria-live="polite"
              className={status === "Operational" ? "ok" : "error"}
            >
              {status}
            </strong>
          </div>
          <p>
            Last checked {time}. This check reads the database without counting
            a scan. It doesn’t test payments, email delivery or individual
            domains.
          </p>
          <div className="actions">
            <button className="btn lime" onClick={check}>
              Check again
            </button>
            <a href="/support/" className="btn">
              Get help
            </a>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
