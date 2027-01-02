import { encode } from "../lib/content";
import type { WifiDetails } from "../lib/shared";
import { stopped } from "./ended";
import { openBox, prepareTables, sealBox } from "./history";
import { digest, expect, Failure, type Env } from "./services";

// A changeable Wi-Fi code redirects to a page that shows the current details.
// The details are encrypted in D1. Anyone who has the code can read the page,
// exactly as they could read a password printed on a sign.
export const wifiPage = (e: Env, id: string) => e.APP_ORIGIN + "/wifi/?c=" + id;
// Our own page needs no daily safety check, so it is never due.
export const neverDue = 9999999999;

export function readDetails(input: unknown): WifiDetails {
  const d = (input || {}) as Record<string, unknown>;
  const text = (v: unknown, max: number) =>
    typeof v === "string" && v.length <= max ? v : "";
  const security = ["WEP", "nopass"].includes(String(d.security))
    ? String(d.security)
    : "WPA";
  const details = {
    ssid: text(d.ssid, 32),
    password: security === "nopass" ? "" : text(d.password, 64),
    security,
    hidden: d.hidden ? "yes" : "",
  };
  try {
    encode("wifi", details);
  } catch (error) {
    throw new Failure((error as Error).message);
  }
  return details;
}
const context = (id: string) => "wifi|" + id;
export const sealDetails = (e: Env, id: string, details: WifiDetails) =>
  sealBox(e, JSON.stringify(details), context(id));
/** `details` is null when they were sealed under a different SERVICE_KEY. */
export async function storedDetails(e: Env, id: string) {
  await prepareTables(e);
  const row = await e.DB.prepare("SELECT sealed FROM wifi WHERE code=?")
    .bind(id)
    .first<{ sealed: string }>();
  expect(row, "Unknown Wi-Fi code.", 404);
  const details = await openBox(e, row.sealed, context(id))
    .then((text) => JSON.parse(text) as WifiDetails)
    .catch(() => null);
  return { sealed: row.sealed, details };
}
export async function openDetails(e: Env, id: string) {
  const { details } = await storedDetails(e, id);
  expect(
    details,
    "These Wi-Fi details can’t be opened. The owner needs to enter them again.",
    503,
  );
  return details;
}
/**
 * What the signed history says about a network. It names the network and gives
 * each saved version its own number, but never includes the password.
 */
export const describe = async (details: WifiDetails | null, sealed: string) =>
  `Wi-Fi network “${details?.ssid ?? "unreadable"}”, version ${(await digest(sealed)).slice(0, 8)}`;

/** The public lookup behind the printed code. */
export async function showWifi(e: Env, id: string) {
  expect(/^[a-f0-9]{12}$/.test(id), "Unknown Wi-Fi code.", 404);
  const code = await e.DB.prepare(
    "SELECT unsafe,suspended,owner,plan FROM codes JOIN accounts ON email=owner WHERE id=? AND target=?",
  )
    .bind(id, wifiPage(e, id))
    .first<{
      unsafe: number;
      suspended: number;
      owner: string;
      plan: number;
    }>();
  expect(code, "Unknown Wi-Fi code.", 404);
  expect(
    !code.unsafe && !code.suspended,
    "This code has been blocked for safety.",
    403,
  );
  expect(
    code.plan || !(await stopped(e, code.owner)),
    "This code is paused. Ask the person or business that shared it.",
    403,
  );
  return openDetails(e, id);
}
