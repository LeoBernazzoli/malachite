// A .mo file with a /* block comment */ opens in the editor (no Articula installed: it opens here), highlighted,
// with no error on the page: the kit's Modelica grammar called this.token, which CodeMirror calls bare, so it threw
// and the page could blank (paperboat-ui#135). Needs the built page and a Chrome, as keys.test.ts.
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

test("a .mo with a /* block comment */ opens, highlighted, and nothing throws", { skip, timeout: 60_000 }, async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "malachite-modelica-")));
  const hub = path.join(tmp, "hub");
  fs.mkdirSync(path.join(hub, ".malachite"), { recursive: true });
  fs.writeFileSync(path.join(hub, ".malachite", "hub.toml"), 'id = "h_modelica"\nname = "modelica"\nschema = 3\n');
  fs.writeFileSync(
    path.join(hub, "Tank.mo"),
    "model Tank /* the tank,\n  over two lines */\n  Real h(start = 1); // its level\nend Tank;\n",
  );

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
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`);
    await page.getByRole("treeitem", { name: /^Tank\.mo/ }).click();
    // the editor shows the file, or the page throws (the old grammar: the page blanks, the editor never comes)
    await page
      .locator(".cm-content", { hasText: "end Tank;" })
      .waitFor({ timeout: 10_000 })
      .catch(() => {});
    await page.waitForTimeout(500); // the highlighter has run over the whole file
    assert.deepEqual(errors, []);
    await page.locator(".cm-content", { hasText: "end Tank;" }).waitFor({ timeout: 1000 });
    // the comment's second line is highlighted as one; `Real` after it is code again
    const comment = await page
      .locator(".cm-line", { hasText: "over two lines" })
      .locator("span")
      .first()
      .evaluate((s) => getComputedStyle(s).fontStyle + " " + getComputedStyle(s).color);
    const code = await page.locator(".cm-line", { hasText: "Real h" }).evaluate((l) => getComputedStyle(l).color);
    assert.notEqual(
      comment.split(" ").slice(1).join(" "),
      code,
      `the comment is coloured as one (${comment} vs ${code})`,
    );
  } finally {
    await browser.close();
    server.close();
    for (const [k, v] of Object.entries(env))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
