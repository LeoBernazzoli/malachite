// The hub's files and its other apps (paperboat-ui#129, #130) end to end in a browser: the well's Files key shows and
// focuses a hidden Files panel; Switch app… (Alt A) lists the app running on this hub and morphs there. A stand-in CLI
// and a stand-in Julix page. Needs the built page (npm run build) and a Chrome or Chromium: set CHROME.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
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
const built = fs.existsSync(new URL("../dist/index.html", import.meta.url));
const skip =
  process.platform !== "linux"
    ? "Linux only"
    : !built
      ? "no dist/ (npm run build)"
      : !chrome && "no Chrome (set CHROME)";

test("the Files key shows and focuses the hub's tree; Alt A switches to the app running on the hub", {
  skip,
  timeout: 120_000,
}, async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "mlc-hubfiles-")));
  const hub = path.join(tmp, "hub"),
    bin = path.join(tmp, "paperboat");
  fs.mkdirSync(path.join(hub, ".malachite"), { recursive: true });
  fs.writeFileSync(path.join(hub, ".malachite/hub.toml"), 'id = "h_hubfiles"\nname = "lab"\nschema = 3\n');
  fs.writeFileSync(path.join(hub, "step.md"), "# Step\n");
  const julix = http
    .createServer((_q, r) => r.end("<!doctype html><title>lab · Julix</title><p>Julix</p>"))
    .listen(0, "127.0.0.1");
  await new Promise((r) => julix.once("listening", r));
  const there = `http://127.0.0.1:${(julix.address() as { port: number }).port}`;
  fs.writeFileSync(
    bin,
    `#!/bin/sh\ncase "$1 $2" in\n  "app list") echo '[{"name":"julix","label":"Julix","installed":{},"opens":["jl"]}]';;\n` +
      `  "session list") echo '[{"id":"julix-1","app":"julix","url":"${there}/","project":"${hub}","started":1}]';;\n  *) echo '[]';;\nesac\n`,
    { mode: 0o755 },
  );
  const env = {
    PAPERBOAT_HOME: process.env.PAPERBOAT_HOME,
    XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
    PAPERBOAT_BIN: process.env.PAPERBOAT_BIN,
  };
  process.env.PAPERBOAT_HOME = path.join(tmp, "home");
  process.env.XDG_CONFIG_HOME = path.join(tmp, "config");
  process.env.PAPERBOAT_BIN = bin;
  const { server } = serve(hub, 0, new Control(path.join(tmp, "control.sock"), false));
  await new Promise((r) => server.once("listening", r));
  const browser = await chromium.launch({ executablePath: chrome });
  try {
    const here = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
    const page = await (await browser.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
    await page.goto(here);
    await page
      .getByRole("treeitem", { name: /step\.md/ })
      .first()
      .waitFor();

    // Files hidden (Ctrl B), then the well's Files key: shown, and the focus on a row of it
    await page.locator("body").click({ position: { x: 5, y: 300 } });
    await page.keyboard.press("Control+b");
    await page
      .getByRole("treeitem", { name: /step\.md/ })
      .first()
      .waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Files", exact: true }).click();
    await page
      .getByRole("treeitem", { name: /step\.md/ })
      .first()
      .waitFor();
    await page.waitForFunction(() => document.activeElement?.classList.contains("file-row"));

    // Alt A: Julix, running on this hub; choosing it morphs there
    await page.keyboard.press("Alt+a");
    await page.locator(".search-row", { hasText: "Julix" }).first().click();
    await page.waitForURL((u) => u.href.startsWith(`${there}/?morph=julix&back=`), { timeout: 15_000 });
    assert.equal(JSON.parse(new URL(page.url()).searchParams.get("back")!).app, "malachite");
  } finally {
    await browser.close();
    server.close();
    julix.close();
    for (const [k, v] of Object.entries(env))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
