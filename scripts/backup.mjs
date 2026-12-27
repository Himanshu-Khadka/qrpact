import { execFileSync } from "node:child_process";
import { mkdirSync, chmodSync, existsSync } from "node:fs";
if (!existsSync("wrangler.live.json"))
  throw Error("Run npm run check:launch first");
process.umask(0o077);
mkdirSync(".local/backups", { recursive: true, mode: 0o700 });
const file =
  ".local/backups/" + new Date().toISOString().replace(/[:.]/g, "-") + ".sql";
execFileSync(
  "npx",
  [
    "--no-install",
    "wrangler",
    "d1",
    "export",
    "qrpact",
    "--remote",
    "--config",
    "wrangler.live.json",
    "--output",
    file,
  ],
  { stdio: "inherit" },
);
chmodSync(file, 0o600);
console.log(
  "Private backup saved to",
  file,
  "Store encrypted off-site and verify restoration in an isolated database.",
);
