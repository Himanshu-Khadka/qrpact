import { createClerkClient } from "@clerk/backend";
import { expect, Failure, needed, type Env } from "./services";
import type { Account } from "../lib/shared";

export function publicKey(e: Env) {
  const key = e.CLERK_PUBLISHABLE_KEY;
  if (!key || !e.CLERK_SECRET_KEY) return null;
  const mode =
    new URL(e.APP_ORIGIN).hostname === "localhost" ? "(test|live)" : "(live)";
  const kind = key.match(
    new RegExp("^pk_" + mode + "_[A-Za-z0-9_-]+={0,2}$"),
  )?.[1];
  return kind && e.CLERK_SECRET_KEY.startsWith("sk_" + kind + "_") ? key : null;
}

// Keep the original D1 email as a foreign key. Once claimed, only the Clerk
// subject can open that account, even if either email is changed or recycled.
export async function linkAccount(e: Env, id: string, email: string) {
  const lookup = () =>
    e.DB.prepare(
      "SELECT email,plan,domain,domain_id,verified,accepted,accepted_at FROM accounts WHERE clerk_id=?",
    )
      .bind(id)
      .first<Account>();
  const existing = await lookup();
  if (existing) return existing;
  await e.DB.prepare(
    `INSERT INTO accounts(email,clerk_id) VALUES(?,?)
     ON CONFLICT(email) DO UPDATE SET clerk_id=excluded.clerk_id
       WHERE accounts.clerk_id IS NULL
     ON CONFLICT(clerk_id) DO NOTHING`,
  )
    .bind(email, id)
    .run();
  const account = await lookup();
  expect(
    account,
    "This email is linked to another sign-in. Contact support for account recovery.",
    409,
  );
  return account;
}

export async function authenticate(req: Request, e: Env) {
  const authorization = req.headers.get("Authorization");
  if (!authorization) return null;
  const token = authorization.match(/^Bearer (\S+)$/i)?.[1];
  expect(token, "Please sign in again.", 401);
  const key = publicKey(e);
  needed(key);
  const clerk = createClerkClient({
    secretKey: e.CLERK_SECRET_KEY,
    publishableKey: key!,
  });
  // Only accept Clerk session tokens explicitly sent by our React client.
  // The request body was already consumed and cookies are not credentials here.
  const auth = await clerk.authenticateRequest(
    new Request(req.url, { headers: { Authorization: authorization } }),
    { authorizedParties: [e.APP_ORIGIN], acceptsToken: "session_token" },
  );
  expect(
    auth.isAuthenticated,
    "Your session expired. Please sign in again.",
    401,
  );
  const { sessionClaims: claims } = auth.toAuth();
  expect(
    claims.azp === e.APP_ORIGIN &&
      claims.sid &&
      claims.sub &&
      claims.sts !== "pending",
    "Please sign in again.",
    401,
  );
  const [session, user] = await Promise.all([
    clerk.sessions.getSession(claims.sid),
    clerk.users.getUser(claims.sub),
  ]);
  expect(
    session.status === "active" &&
      session.userId === claims.sub &&
      user.id === claims.sub &&
      !user.banned &&
      !user.locked &&
      !user.deprovisioned,
    "Please sign in again.",
    401,
  );
  const primary = user.primaryEmailAddress;
  const email = primary?.emailAddress?.trim().toLowerCase();
  expect(
    primary?.verification?.status === "verified" &&
      email &&
      email.length <= 254,
    "Verify your primary email in your Clerk account to use QRpact.",
    403,
  );
  const account = await linkAccount(e, user.id, email);
  return {
    account,
    email,
    id: user.id,
    session: session.id,
    async revokeAll() {
      // Revoke other sessions first so the current device can retry on failure.
      for (let page = 0; page < 10; page++) {
        const { data } = await clerk.sessions.getSessionList({
          userId: user.id,
          status: "active",
          limit: 20,
        });
        const others = data.filter((s) => s.id !== session.id);
        if (!others.length) {
          await clerk.sessions.revokeSession(session.id);
          return;
        }
        await Promise.all(
          others.map((s) => clerk.sessions.revokeSession(s.id)),
        );
      }
      throw new Failure(
        "Some sessions remain. Try signing out everywhere again.",
        503,
      );
    },
  };
}
