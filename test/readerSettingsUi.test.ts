// Settings › Hub › Reader in the page: Title, Icon, Start and Other pages write .malachite/reader.toml, a key back
// at its default leaves it, and an icon that isn't square says so under its row.
// Needs the built page and a Chrome, as keys.test.ts.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { shoot } from "./shots.ts";
import { makeHub, skip, startApp, tempDir, waitForFile } from "./browser.ts";

/** A PNG's signature and IHDR, of this size. */
const png = (w: number, h: number) => {
  const b = Buffer.alloc(33);
  b.writeUInt32BE(0x89504e47, 0);
  b.writeUInt32BE(0x0d0a1a0a, 4);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "latin1");
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};

test("Settings › Hub › Reader: the four rows write reader.toml; a picture that isn't square says so", {
  skip,
  timeout: 60_000,
}, async () => {
  const tmp = tempDir("malachite-readerset-");
  const hub = makeHub(path.join(tmp, "hub"), { id: "h_readerset", name: "Guide hub" });
  fs.writeFileSync(path.join(hub, "index.md"), "# Guide\n");
  fs.mkdirSync(path.join(hub, "guide"));
  fs.writeFileSync(path.join(hub, "guide", "start.md"), "# Start\n");
  fs.mkdirSync(path.join(hub, "assets"));
  fs.writeFileSync(path.join(hub, "assets", "mark.png"), png(64, 64));
  fs.writeFileSync(path.join(hub, "assets", "wide.png"), png(200, 100));
  const bin = path.join(tmp, "paperboat-standin");
  fs.writeFileSync(bin, "#!/bin/sh\necho '[]'\n", { mode: 0o755 }); // the hub asks for no packages
  const file = path.join(hub, ".malachite", "reader.toml");

  const { browser, url, close } = await startApp(hub, { tmp, bin });
  try {
    const page = await (await browser.newContext()).newPage();
    await page.goto(url);
    await page.waitForFunction(() => document.title.startsWith("Guide hub"), null, { timeout: 10_000 });
    await page.keyboard.press("Control+,");
    await page
      .getByRole("button", { name: "Hub", exact: true })
      .or(page.getByRole("tab", { name: "Hub" }))
      .first()
      .click();
    const pane = page.locator(".settings-section").filter({ has: page.getByRole("heading", { name: "Reader" }) });
    await pane.waitFor({ timeout: 10_000 });
    // Packages, above, loaded: its rows move the pane, and a Select's menu closes when its well moves
    await page.getByText("The hub asks for no packages", { exact: false }).waitFor({ timeout: 10_000 });
    const row = (label: string) => pane.locator(".set-row").filter({ has: page.getByText(label, { exact: true }) });
    const choose = async (label: string, option: string) => {
      // scrolled to first: the scroll's event, late, would close the menu it opened (the kit's Select closes when its
      // well moves)
      const well = pane.getByRole("button", { name: label });
      await well.scrollIntoViewIfNeeded();
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await well.click();
      await page.locator(".select-menu .menu-item", { hasText: option }).click(); // in a portal, as create.test.ts
    };

    // the defaults: no file, the reader's own title as the well's hint, Malachite's mark, index.md, Listed
    assert.equal(await pane.getByLabel("Title").inputValue(), "");
    assert.equal(await pane.getByLabel("Title").getAttribute("placeholder"), "Malachite reader");
    assert.match(await row("Icon").innerText(), /Malachite's mark/);
    assert.match(await row("Start").innerText(), /index\.md/);
    assert.equal(await pane.getByRole("radio", { name: "Listed" }).getAttribute("aria-checked"), "true");
    assert.ok(!fs.existsSync(file));

    await pane.getByLabel("Title").fill("Simplicial user guide");
    await pane.getByLabel("Title").press("Enter");
    await waitForFile(file, (t) => /^title = "Simplicial user guide"$/m.test(t));

    await choose("Icon", "assets/wide.png");
    await row("Icon").getByText("The icon assets/wide.png isn't square").waitFor();
    assert.match(await row("Icon").innerText(), /200 × 100: the reader shows Malachite's mark/);
    await shoot(page, "hub-reader");
    await choose("Icon", "assets/mark.png");
    await waitForFile(file, (t) => /^icon = "assets\/mark\.png"$/m.test(t));
    await row("Icon").getByRole("status").waitFor({ state: "detached" });

    await choose("Start", "guide/start.md");
    await pane.getByRole("radio", { name: "Hidden" }).click();
    await waitForFile(file, (t) => /^start = "guide\/start\.md"$/m.test(t) && /^other_pages = "hidden"$/m.test(t));

    // back to the defaults: each line leaves the file, and the file goes with the last
    await pane.getByRole("radio", { name: "Listed" }).click();
    await waitForFile(file, (t) => !/other_pages/.test(t));
    await choose("Start", "index.md");
    await waitForFile(file, (t) => !/^start/m.test(t));
    await choose("Icon", "Malachite's mark");
    await waitForFile(file, (t) => !/^icon/m.test(t));
    await pane.getByLabel("Title").fill("");
    await pane.getByLabel("Title").press("Enter");
    for (let i = 0; i < 80 && fs.existsSync(file); i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(!fs.existsSync(file), "only defaults: no reader.toml");
  } finally {
    await close();
  }
});
