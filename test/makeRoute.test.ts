// Make a package (paperboat#259, P7; malachite#204; make-package-p7-3a9f.html): the hub's files something takes (each
// kind's `make` endings, `addon kinds`), what the chosen ones become (`package make --dry-run`), and the make itself:
// in the hub (packages/<name>, added to hub.toml by the CLI) or a folder, then installed for you when asked; a refusal
// is the CLI's words, and nothing is installed. Save as .pbpkg… is `package pack`; Show in Packages opens the Launcher.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Control } from "../server/control.ts";
import { serve } from "../server/main.ts";

const tmp = (p: string) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), p)));
const bin = path.join(tmp("make-bin-"), "paperboat"), said = path.join(path.dirname(bin), "said");
fs.writeFileSync(bin, `#!/usr/bin/env node
const fs = require("node:fs"), path = require("node:path"), args = process.argv.slice(2).filter((x) => x !== "--json");
fs.appendFileSync(${JSON.stringify(said)}, args.join(" ") + "\\n");
const [a, b] = args, opt = (k) => (args.indexOf(k) >= 0 ? args[args.indexOf(k) + 1] : undefined);
const KINDS = [{ kind: "template", by: "app malachite", label: "Malachite templates", make: [".md"] },
  { kind: "subsystem-library", by: "app simplicial", label: "Subsystems", make: [".pss"] },
  { kind: "julia-package", by: "runtime julia", label: "Julia package", make: [".jl"] },
  { kind: "runtime", by: "paperboat", label: "Runtimes", make: [".runtime.toml"] }];
if (a === "addon" && b === "kinds") console.log(JSON.stringify(KINDS));
else if (a === "package" && b === "list") console.log(JSON.stringify([{ name: "control", version: "0.3.1", source: "index:paperboat-index" }]));
else if (a === "package" && b === "make") {
  const name = args[2], files = args.slice(3).filter((x, i, all) => !x.startsWith("--") && !(all[i - 1] ?? "").startsWith("--"));
  if (name === "taken-folder") { console.error("a package folder taken-folder is already there"); process.exit(2); }
  const folder = path.join(opt("--hub") ? path.join(opt("--hub"), "packages") : opt("--to"), name);
  const of = (f) => KINDS.find((k) => k.make.some((e) => f.endsWith(e)));
  const rows = files.map((f) => ({ file: f, kind: of(f)?.kind ?? null, label: of(f)?.label ?? null, by: of(f)?.by ?? null }));
  if (args.includes("--dry-run")) {
    const kinds = [...new Set(rows.filter((r) => r.kind).map((r) => r.kind))];
    console.log(JSON.stringify({ name, folder, files: rows, there: false,
      addons: kinds.map((k) => ({ kind: k, name: k === "julia-package" ? "MyTools" : name, files: rows.filter((r) => r.kind === k).map((r) => path.basename(r.file)) })) }));
  } else { fs.mkdirSync(folder, { recursive: true }); console.log(JSON.stringify({ name, folder, files: files.length, hub: opt("--hub") ? "Pump study" : null })); }
} else if (a === "package" && b === "install") {
  if (opt("--from").includes("refused")) { console.error("refused-one can't be installed: nothing takes template"); process.exit(2); }
  console.log(JSON.stringify({ name: path.basename(opt("--from")), version: "0.1.0", installed: [{ kind: "template", name: "x" }, { kind: "julia-package", name: "MyTools" }], pending: [], skipped: [] }));
} else if (a === "package" && b === "pack") console.log(JSON.stringify({ file: path.join(opt("--to"), path.basename(args[2]) + "-0.1.0.pbpkg") }));
else if (a === "launcher") console.log("{}");
else console.log("[]");
`, { mode: 0o755 });
process.env.PAPERBOAT_BIN = bin; process.env.PAPERBOAT_HOME = tmp("make-pb-"); process.env.HOME = tmp("make-home-"); process.env.XDG_CONFIG_HOME = tmp("make-cfg-");

test("Make a package: the files something takes, what they become, made in the hub and installed; refusals in the CLI's words", async () => {
  const dir = tmp("make-hub-");
  fs.mkdirSync(path.join(dir, ".malachite"));
  fs.writeFileSync(path.join(dir, ".malachite", "hub.toml"), 'id = "h_make"\nname = "Pump study"\nschema = 3\n');
  for (const [f, text] of [["notes/run.md", "# Run log\n"], ["src/fit.jl", "fit() = 1\n"], ["data/flow.csv", "a,b\n"], ["packages/old/x.md", "# x\n"]] as const) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
  const { server } = serve(dir, 0, new Control(path.join(dir, "none.sock"), false));
  await new Promise((r) => server.once("listening", r));
  const port = (server.address() as import("node:net").AddressInfo).port;
  const post = (url: string, body: object) => fetch(`http://127.0.0.1:${port}${url}`, { method: "POST", headers: { "content-type": "application/json", origin: `http://127.0.0.1:${port}` }, body: JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, json: await r.json() }));
  try {
    // the hub's files something takes (none under packages/, the hub's own packages); the asked ones, taken or not
    const all = await post("/api/make/files", {});
    assert.equal(all.status, 200, JSON.stringify(all.json));
    assert.deepEqual(all.json, [{ path: "notes/run.md", takes: "Malachite templates", kind: "template" }, { path: "src/fit.jl", takes: "Julia package", kind: "julia-package" }]);
    const some = await post("/api/make/files", { paths: ["data/flow.csv", "notes/run.md"] });
    assert.deepEqual(some.json, [{ path: "data/flow.csv", takes: null, kind: null }, { path: "notes/run.md", takes: "Malachite templates", kind: "template" }]);
    assert.equal((await post("/api/make/files", { paths: ["../outside.md"] })).status, 400, "never a file outside the hub");
    assert.deepEqual((await post("/api/make/files", { paths: ["notes"] })).json, [{ path: "notes/run.md", takes: "Malachite templates", kind: "template" }], "a folder: its files something takes");

    // what they become, and a name installed from elsewhere
    const plan = await post("/api/make/plan", { name: "mytools", files: ["notes/run.md", "src/fit.jl"] });
    assert.equal(plan.status, 200, JSON.stringify(plan.json));
    assert.deepEqual(plan.json.becomes, [{ goesTo: "Malachite templates · Malachite", name: "mytools", from: "run.md" }, { goesTo: "Julia package · julia", name: "MyTools", from: "fit.jl" }]);
    assert.equal(plan.json.taken, null);
    assert.equal((await post("/api/make/plan", { name: "control", files: ["notes/run.md"] })).json.taken, "paperboat-index");

    // made in the hub, installed for you
    const made = await post("/api/make", { name: "mytools", files: ["notes/run.md", "src/fit.jl"], licence: "CC-BY-4.0 AND MIT", where: "hub", install: true });
    assert.equal(made.status, 200, JSON.stringify(made.json));
    assert.deepEqual(made.json, { name: "mytools", version: "0.1.0", folder: path.join(dir, "packages", "mytools"), shown: "Pump study/packages/mytools", installed: 2, why: null });
    const lines = fs.readFileSync(said, "utf8");
    assert.ok(lines.includes(`package make mytools ${path.join(dir, "notes/run.md")} ${path.join(dir, "src/fit.jl")} --hub ${dir} --license CC-BY-4.0 AND MIT`), lines);
    assert.ok(lines.includes(`package install --from ${path.join(dir, "packages", "mytools")} --hub ${dir}`), lines);

    // in a folder, not installed; a refusal is the CLI's words; an install refused after the make says so
    const out = tmp("make-out-");
    const folder = await post("/api/make", { name: "loose", files: ["notes/run.md"], licence: "CC-BY-4.0", where: "folder", folder: out, install: false });
    assert.deepEqual(folder.json, { name: "loose", version: "0.1.0", folder: path.join(out, "loose"), shown: path.join(out, "loose"), installed: null, why: null });
    const refused = await post("/api/make", { name: "taken-folder", files: ["notes/run.md"], licence: "CC-BY-4.0", where: "hub", install: true });
    assert.equal(refused.status, 502);
    assert.match(refused.json.error, /a package folder taken-folder is already there/);
    const half = await post("/api/make", { name: "refused-one", files: ["notes/run.md"], licence: "CC-BY-4.0", where: "hub", install: true });
    assert.equal(half.status, 200);
    assert.match(half.json.why, /nothing takes template/);
    assert.equal(half.json.installed, null);
    assert.equal((await post("/api/make", { name: "x", files: ["notes/run.md"], licence: "CC-BY-4.0", where: "folder", install: false })).status, 400, "a folder to put it in");
    assert.equal((await post("/api/make", { name: "x", files: ["notes/run.md"], licence: "MIT; rm -rf", where: "hub", install: false })).status, 400);

    // Save as .pbpkg… and Show in Packages
    const packed = await post("/api/make/pack", { folder: path.join(dir, "packages", "mytools"), to: out });
    assert.equal(packed.status, 200, JSON.stringify(packed.json));
    assert.ok(fs.readFileSync(said, "utf8").includes(`package pack ${path.join(dir, "packages", "mytools")} --to ${out}`));
    assert.equal((await post("/api/launcher", { page: "packages" })).status, 200);
    assert.ok(fs.readFileSync(said, "utf8").includes("launcher --page packages"));
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
