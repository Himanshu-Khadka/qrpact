"use client";
import { useEffect, useState } from "react";
import { Check, Copy, Wifi } from "lucide-react";
import { encode } from "../../lib/content";
import type { WifiDetails } from "../../lib/shared";
import { QR } from "../ui";

export function WifiCard() {
  const [wifi, setWifi] = useState<WifiDetails>(),
    [error, setError] = useState(""),
    [copied, setCopied] = useState(false);
  useEffect(() => {
    const code = new URLSearchParams(location.search).get("c") || "";
    fetch("/api/wifi?c=" + encodeURIComponent(code), { cache: "no-store" })
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw Error(data.error);
        setWifi(data);
      })
      .catch((e) =>
        setError(
          e instanceof TypeError || e instanceof SyntaxError
            ? "We couldn’t load these details. Check your mobile data and try again."
            : e.message,
        ),
      );
  }, []);
  if (error)
    return (
      <div className="wifiCard boxed">
        <h1>Wi-Fi details</h1>
        <p className="error" role="alert">
          {error}
        </p>
      </div>
    );
  if (!wifi)
    return (
      <div className="wifiCard boxed">
        <h1>Wi-Fi details</h1>
        <p>Loading…</p>
      </div>
    );
  return (
    <div className="wifiCard boxed">
      <div>
        <p>
          <Wifi size={18} style={{ verticalAlign: "-3px" }} /> Wi-Fi network
        </p>
        <h1>{wifi.ssid}</h1>
      </div>
      {wifi.security !== "nopass" && (
        <>
          <code className="secret" aria-label="Wi-Fi password">
            {wifi.password}
          </code>
          <button
            className="btn dark"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(wifi.password);
                setCopied(true);
                setTimeout(() => setCopied(false), 3000);
              } catch {
                prompt("Copy the password", wifi.password);
              }
            }}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? "Copied" : "Copy password"}
          </button>
        </>
      )}
      <ol>
        <li>Open your phone’s Wi-Fi settings.</li>
        <li>
          {wifi.hidden
            ? `Add a network named “${wifi.ssid}”. It doesn’t show in the list.`
            : `Choose “${wifi.ssid}”.`}
        </li>
        {wifi.security !== "nopass" && <li>Paste the password and join.</li>}
      </ol>
      <details>
        <summary>Join on another device</summary>
        <p>Scan this with the other device’s camera to join without typing.</p>
        <QR
          url={encode("wifi", wifi)}
          color="#151515"
          logo=""
          label="Joins this Wi-Fi network"
        />
      </details>
      <small>
        These details come from the code’s owner. Only join a network you trust.
      </small>
    </div>
  );
}
