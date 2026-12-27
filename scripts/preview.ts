// Private local demo. Never imported by the Worker or included in out/.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { localDB } from "../lib/local";
import { handle } from "../worker";
const root = resolve("out");
const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json",
};
const port = Number(process.env.PORT || 3000);
const DB = localDB();
const server = createServer(async (req, res) => {
  try {
    const host = String(
      req.headers["x-forwarded-host"] || req.headers.host,
    ).split(",")[0];
    const protocol =
      req.headers["x-forwarded-proto"] === "https" ? "https" : "http";
    const origin = protocol + "://" + host;
    const url = new URL(req.url || "/", origin);
    if (url.origin !== origin) throw Error();
    const path = decodeURIComponent(url.pathname);
    if (/^\/(api|r)\//.test(path)) {
      let body = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        body += part;
        if (body.length > 110000) {
          res.writeHead(413);
          res.end();
          return;
        }
      }
      const request = new Request(url, {
        method: req.method,
        headers: new Headers(req.headers as Record<string, string>),
        body: body || undefined,
      });
      const result = await handle(
        request,
        {
          DB,
          APP_ORIGIN: origin,
          SHORT_ORIGIN: origin,
          SERVICE_KEY: "private-preview",
          ADMIN_EMAIL: "admin@example.com",
        },
        true,
      );
      res.writeHead(result.status, Object.fromEntries(result.headers));
      res.end(Buffer.from(await result.arrayBuffer()));
      return;
    }
    if (path.startsWith("/_headers")) throw Error();
    const file = resolve(
      root,
      "." +
        path +
        (path.endsWith("/")
          ? "index.html"
          : extname(path)
            ? ""
            : "/index.html"),
    );
    if (!file.startsWith(root + sep)) throw Error();
    const data = await readFile(file);
    res.writeHead(200, {
      "Content-Type": types[extname(file)] || "application/octet-stream",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
});
server.listen(port, "0.0.0.0", () =>
  console.log("Private demo with simulated services on port", port),
);
