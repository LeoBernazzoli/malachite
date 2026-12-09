// The Files menu by the mouse: a right click on a file, then a press on Open opens it. The kit's tree closes its menu
// on any press in the page, which took the item away before its click (since paperboat-ui fb871a1; ui#138 fixed it).
// Needs the built page and a Chrome, as keys.test.ts.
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

test("the Files menu: a mouse press on Open opens the file", { skip, timeout: 60_000 }, async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "malachite-filemenu-")));
  const hub = path.join(tmp, "hub");
  fs.mkdirSync(path.join(hub, ".malachite"), { recursive: true });
  fs.writeFileSync(path.join(hub, ".malachite", "hub.toml"), 'id = "h_filemenu"\nname = "filemenu"\nschema = 3\n');
  fs.writeFileSync(path.join(hub, "pump.md"), "# Pump\n\nThe pump's own words.\n");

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
    await page.getByRole("treeitem", { name: /^pump/ }).click({ button: "right" });
    assert.equal(await page.locator(".pm-doc", { hasText: "own words" }).count(), 0, "not open before the press");
    await page
      .locator(".file-menu")
      .getByRole("menuitem", { name: /^Open\b/ })
      .first()
      .click(); // the mouse: pointerdown, then click
    await page.locator(".pm-doc", { hasText: "The pump's own words." }).first().waitFor({ timeout: 5000 });
    assert.equal(await page.locator(".file-menu").count(), 0, "the menu closed after its item ran");
  } finally {
    await browser.close();
    server.close();
    for (const [k, v] of Object.entries(env))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
