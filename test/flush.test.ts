// A pick the page hasn't written yet when it goes (a morph, a close) is flushed in a request that outlives it
// (paperboat-ui#131's SettingsIO.flush: a keepalive PUT). A stand-in CLI whose first write hangs, then fails: only
// the flush can get the pick into settings.json.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { Control } from "../server/control.ts";
import { serve } from "../server/main.ts";

const chrome = [
  process.env.CHROME,
  "/usr/bin/google-chrome",
  "/usr/lib64/chromium-browser/chromium-browser",
  "/usr/lib/chromium/chromium",
  "/usr/bin/chromium",
].find((p) => p && fs.existsSync(p));
const built = fs.existsSync(new URL("../dist/main.js", import.meta.url));
const skip =
  process.platform !== "linux"
    ? "Linux only"
    : !built
      ? "no dist/ (npm run build)"
      : !chrome && "no Chrome (set CHROME)";

test("a pick not yet written when the page goes reaches settings.json through the flush", {
  skip,
  timeout: 60_000,
}, async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "mlc-flush-")));
  const home = path.join(tmp, "home"),
    file = path.join(home, "settings.json"),
    cli = path.join(tmp, "paperboat"),
    first = path.join(tmp, "first");
  fs.mkdirSync(home);
  fs.writeFileSync(file, JSON.stringify({ version: 1, rev: 1, theme: "light" }));
  // settings: the file; settings set: the first one hangs 4 s then fails, the next merges
  fs.writeFileSync(
    cli,
    `#!/usr/bin/env node
const fs = require("node:fs"), f = ${JSON.stringify(file)};
if (process.argv[2] !== "settings") { console.log("[]"); process.exit(0); }
if (process.argv[3] !== "set") { console.log(fs.readFileSync(f, "utf8")); process.exit(0); }
const p = JSON.parse(fs.readFileSync(0, "utf8"));
if (!fs.existsSync(${JSON.stringify(first)})) { fs.writeFileSync(${JSON.stringify(first)}, ""); setTimeout(() => process.exit(1), 4000); return; }
const s = JSON.parse(fs.readFileSync(f, "utf8")); Object.assign(s, p); s.rev++;
fs.writeFileSync(f, JSON.stringify(s)); console.log(JSON.stringify(s));
`,
    { mode: 0o755 },
  );
  const env = {
    PAPERBOAT_HOME: process.env.PAPERBOAT_HOME,
    XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
    PAPERBOAT_BIN: process.env.PAPERBOAT_BIN,
  };
  process.env.PAPERBOAT_HOME = home;
  process.env.XDG_CONFIG_HOME = path.join(tmp, "config");
  process.env.PAPERBOAT_BIN = cli;
  const { server } = serve(null, 0, new Control(path.join(tmp, "control.sock"), false));
  await new Promise((r) => server.once("listening", r));
  const browser = await chromium.launch({ executablePath: chrome });
  try {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`);
    await page.getByRole("button", { name: /^Open folder/ }).waitFor(); // the Start page, ready
    await page.keyboard.press("Control+Comma");
    await page.getByRole("dialog").getByRole("radio", { name: /Dark/ }).click();
    await new Promise((r) => setTimeout(r, 300)); // its write is out, and hangs
    await page.goto("about:blank"); // the page goes: the flush
    const deadline = Date.now() + 3000;
    while (JSON.parse(fs.readFileSync(file, "utf8")).theme !== "dark" && Date.now() < deadline)
      await new Promise((r) => setTimeout(r, 100));
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).theme, "dark");
  } finally {
    await browser.close();
    server.close();
    for (const [k, v] of Object.entries(env))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
