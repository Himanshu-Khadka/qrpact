export async function api<T = unknown>(
  action: string,
  body?: object,
): Promise<T> {
  const response = await fetch(
    "/api/" + action,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw Error("Service unavailable. Please try again shortly.");
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Please try again.");
  return data;
}
