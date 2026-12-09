// Ctrl K lists each command once (QA 0.4.0 N4): Restart the Julia session and Restart the Python session had the ids
// of Insert Julia cell and Insert Python cell (note.jl, note.py), so the list showed each Restart twice. Every row of
// Ctrl K has an id of its own. Needs the built page and a Chrome, as keys.test.ts.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { Control } from "../server/control.ts";
import { serve } from "../server/main.ts";
import { standInCli } from "./standIn.ts";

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

test("Ctrl K: Restart the Julia and the Python session once each, and no two rows with one id", {
  skip,
  timeout: 60_000,
}, async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "malachite-cmdids-")));
  const hub = path.join(tmp, "hub");
  fs.mkdirSync(path.join(hub, ".malachite"), { recursive: true });
  fs.writeFileSync(path.join(hub, ".malachite", "hub.toml"), 'id = "h_cmdids"\nname = "ids"\nschema = 3\n');
  fs.writeFileSync(path.join(hub, "a.md"), "# A\n");
  const env = {
    PAPERBOAT_HOME: process.env.PAPERBOAT_HOME,
    XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
    PAPERBOAT_BIN: process.env.PAPERBOAT_BIN,
  };
  process.env.PAPERBOAT_HOME = path.join(tmp, "home");
  process.env.XDG_CONFIG_HOME = path.join(tmp, "config");
  process.env.PAPERBOAT_BIN = standInCli(tmp);
  const { server } = serve(hub, 0, new Control(path.join(tmp, "none.sock"), false));
  await new Promise((r) => server.once("listening", r));
  const browser = await chromium.launch({ executablePath: chrome });
  try {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`);
    await page.getByRole("treeitem", { name: /^a/ }).first().click();
    await page.locator(".pm-doc").waitFor();
    await page.keyboard.press("Control+k");
    const list = page.locator("#pb-search-list");
    await list.waitFor();
    const ids = await list.locator("[id^=pb-search-]").evaluateAll((els) => els.map((e) => e.id));
    assert.ok(ids.length > 10, `Ctrl K lists the commands (${ids.length})`);
    assert.deepEqual(
      ids.filter((x, i) => ids.indexOf(x) !== i),
      [],
      "no two rows with one id",
    );
    await page.keyboard.type("Restart the");
    await list.getByText("Restart the Python session").first().waitFor();
    const rows = (await list.locator("[id^=pb-search-]").allTextContents()).filter((t) =>
      /Restart the (Julia|Python) session/.test(t),
    );
    assert.equal(rows.length, 2, `each Restart once: ${JSON.stringify(rows)}`);
  } finally {
    await browser.close();
    server.close();
    for (const [k, v] of Object.entries(env)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
