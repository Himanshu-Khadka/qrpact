import type { Code } from "./shared";
// The generated file has no QRpact API, payment, analytics or database dependency.
export function recovery(domain: string, codes: Code[]) {
  const routes = codes
    .filter(
      (c) => c.origin === "https://" + domain && !c.unsafe && !c.suspended,
    )
    .map((c) => ["/r/" + c.id, c.target]);
  return `// QRpact recovery for ${domain}. Keep this file private and refresh after every edit.
// Run "node qrpact-recovery.mjs" on a Node 22+ host behind an HTTPS proxy.
// Preserve the Host header, forward traffic to PORT (default 3000), and move
// the subdomain DNS after testing. This snapshot only redirects active links.
// Review destinations before deployment. It performs no ongoing safety checks.
import {createServer} from "node:http";
const host = ${JSON.stringify(domain)};
const routes = new Map(${JSON.stringify(routes, null, 2)});
const server = createServer((request,response)=>{
 const path = request.url.split("?")[0];
 const target = routes.get(path);
 const valid = ["GET","HEAD"].includes(request.method)
   && request.headers.host?.split(":")[0].toLowerCase()===host && target;
 response.setHeader("Cache-Control","no-store");
 response.setHeader("Referrer-Policy","no-referrer");
 if(valid)response.writeHead(302,{Location:target});
 else response.writeHead(404);
 response.end();
});
server.listen(Number(process.env.PORT || 3000));
`;
}
