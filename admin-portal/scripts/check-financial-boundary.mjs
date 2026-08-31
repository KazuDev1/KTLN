import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(process.cwd(), "src");
const forbidden = [
  /fineract-provider/i,
  /tenantIdentifier/i,
  /FINERACT_(PASSWORD|USERNAME|BASE_URL|TENANT_ID)/i,
  /:\/\/(?:localhost|127\.0\.0\.1):\d+\/fineract/i,
  /\/api\/v1\/(?:clients|loanproducts|savingsaccounts|savingsproducts|charges)(?:\/|\?|['"]|$)/i,
  /password\s*:\s*["'][^"']+[^"']["']/i,
];
const files = [];

function walk(directory) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(ts|tsx|js|mjs|json)$/.test(entry)) files.push(path);
  }
}

if (existsSync(root)) walk(root);
const findings = [];
for (const file of files) {
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, index) => {
    if (forbidden.some((pattern) => pattern.test(line))) findings.push(`${file}:${index + 1}: ${line.trim()}`);
  });
}

if (findings.length) {
  console.error("Forbidden direct Fineract implementation reference(s) found in Admin Portal:");
  findings.forEach((finding) => console.error(finding));
  process.exitCode = 1;
} else {
  console.log("Admin Portal financial boundary check passed.");
}
