type AuthClient = {
  getToken: () => Promise<string | null>;
  signOut: () => Promise<void>;
};
let auth: AuthClient | undefined;
export function connectAuth(client: AuthClient) {
  auth = client;
  return () => {
    if (auth === client) auth = undefined;
  };
}
export async function signOut() {
  if (!auth) throw Error("Sign-in is unavailable. Refresh the page.");
  await auth.signOut();
  location.replace("/");
}
export async function api<T = unknown>(
  action: string,
  body?: object,
): Promise<T> {
  const headers = new Headers();
  if (body) headers.set("Content-Type", "application/json");
  if (!["auth", "health", "static", "report", "support"].includes(action)) {
    const token = await auth?.getToken();
    if (token) headers.set("Authorization", "Bearer " + token);
  }
  const response = await fetch("/api/" + action, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw Error("Service unavailable. Please try again shortly.");
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Please try again.");
  return data;
}
