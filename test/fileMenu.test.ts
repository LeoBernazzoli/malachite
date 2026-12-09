// The Files menu by the mouse: a right click on a file, then a press on Open opens it. The kit's tree closes its menu
// on any press in the page, which took the item away before its click (since paperboat-ui fb871a1; ui#138 fixed it).
// Needs the built page and a Chrome, as keys.test.ts.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { standInCli } from "./standIn.ts";
import { skip, startApp, tempDir } from "./browser.ts";

test("the Files menu: a mouse press on Open opens the file", { skip, timeout: 60_000 }, async () => {
  const tmp = tempDir("malachite-filemenu-");
  const hub = path.join(tmp, "hub");
  fs.mkdirSync(path.join(hub, ".malachite"), { recursive: true });
  fs.writeFileSync(path.join(hub, ".malachite", "hub.toml"), 'id = "h_filemenu"\nname = "filemenu"\nschema = 3\n');
  fs.writeFileSync(path.join(hub, "pump.md"), "# Pump\n\nThe pump's own words.\n");

  const { browser, url, close } = await startApp(hub, { tmp, bin: standInCli(tmp) });
  try {
    const page = await (await browser.newContext()).newPage();
    await page.goto(url);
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
    await close();
  }
});
