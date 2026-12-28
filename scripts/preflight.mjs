import { readFileSync, writeFileSync, existsSync } from "node:fs";
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const model = read("wrangler.jsonc");
const site = read("site.json");
const settings = existsSync("launch.json")
  ? read("launch.json")
  : read("launch.example.json");
const { domain, databaseId, stage } = settings;
const problems = [];
if (
  !/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,63}$/.test(domain) ||
  /example\.(org|com|net)$/.test(domain)
)
  problems.push("Enter a domain you control in launch.json.");
if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(databaseId))
  problems.push("Enter the D1 database ID in launch.json.");
if (!["free", "starter", "pro"].includes(stage))
  problems.push("Set stage to free, starter or pro.");
if (stage !== "free" && !/^\S+@\S+\.\S+$/.test(site.supportEmail))
  problems.push(
    "Set a monitored public support email in site.json for paying customers.",
  );
if (!site.name)
  console.log(
    "Policies identify an independent operator. Check your local seller disclosure requirements.",
  );
for (const page of [
  "",
  "sign-in",
  "sign-up",
  "privacy",
  "terms",
  "lifetime",
  "refunds",
  "acceptable-use",
  "support",
  "status",
]) {
  const file = "out/" + page + "/index.html";
  if (!existsSync(file)) problems.push("Run npm run build to generate " + file);
}
if (
  existsSync("out/privacy/index.html") &&
  site.supportEmail &&
  !readFileSync("out/privacy/index.html", "utf8").includes(site.supportEmail)
)
  problems.push("Rebuild the site to include your support address.");
if (problems.length) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
} else {
  const app = "https://" + domain,
    short = "https://go." + domain;
  model.vars = { APP_ORIGIN: app, SHORT_ORIGIN: short, SALES: stage };
  model.d1_databases[0].database_id = databaseId;
  model.routes = [
    { pattern: domain + "/api/*", zone_name: domain },
    { pattern: "go." + domain, custom_domain: true },
  ];
  writeFileSync("wrangler.live.json", JSON.stringify(model, null, 2) + "\n");
  console.log(
    "Prepared wrangler.live.json for",
    domain,
    "with",
    stage,
    "enabled. No deployment or credentials checked.",
  );
  console.log(
    "Worker secrets for this stage:",
    [
      "SERVICE_KEY",
      "WEB_RISK_KEY",
      "CLERK_PUBLISHABLE_KEY",
      "CLERK_SECRET_KEY",
      "CLERK_ADMIN_USER_ID",
      ...(stage === "free"
        ? []
        : ["LEMON_KEY", "WEBHOOK_SECRET", "STORE_ID", "STARTER_ID"]),
      ...(stage === "pro"
        ? ["PRO_ID", "UPGRADE_ID", "CF_TOKEN", "ZONE_ID", "CNAME"]
        : []),
    ].join(", "),
  );
}
