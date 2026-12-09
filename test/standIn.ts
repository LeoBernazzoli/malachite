// A stand-in paperboat CLI for the browser tests: `settings set <json>` merges into settings.json as the CLI does
// (paperboat#229, without its lock), any other command answers `other`.
import fs from "node:fs";
import path from "node:path";

export function standInCli(tmp: string, other: unknown = []): string {
  const cli = path.join(tmp, "paperboat-standin"),
    file = path.join(tmp, "home", "settings.json");
  fs.writeFileSync(
    cli,
    `#!/usr/bin/env node
const fs = require("node:fs"), f = ${JSON.stringify(file)};
if (process.argv[2] !== "settings") { console.log(${JSON.stringify(JSON.stringify(other))}); process.exit(0); }
let s = {}; try { s = JSON.parse(fs.readFileSync(f, "utf8")); } catch {}
const p = JSON.parse(require("node:fs").readFileSync(0, "utf8") || "{}"), fill = p.$fill; delete p.$fill;
for (const [k, v] of Object.entries(p)) if (!fill || !(k in s)) s[k] = v;   // $fill: only what is missing, as the CLI does
s.rev = (s.rev || 0) + 1;
fs.mkdirSync(require("node:path").dirname(f), { recursive: true });
fs.writeFileSync(f + ".tmp", JSON.stringify(s)); fs.renameSync(f + ".tmp", f);
console.log(JSON.stringify(s));
`,
    { mode: 0o755 },
  );
  return cli;
}
