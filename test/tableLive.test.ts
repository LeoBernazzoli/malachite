// End to end in a browser: Live's table (malachite#64). A pipe table edits as a grid in place: typing, Tab, Shift Tab,
// Enter (a row more on the last row), a spreadsheet's tab-separated paste, the column menu (sort, align), a column's
// edge dragged, the header off and on, Ctrl Z through the editor's history; the note keeps an aligned GFM pipe table
// all along. Insert table puts a new one in. An example's table reads as it is. Needs the built page and a Chrome, as
// keys.test.ts. PB_SHOTS=<dir> keeps screenshots, light and dark.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { chromium, type Page } from "playwright-core";
import { Control } from "../server/control.ts";
import { serve } from "../server/main.ts";
import { findTables, parseTable } from "../client/table.ts";

const chrome = [process.env.CHROME, "/usr/bin/google-chrome", "/usr/lib64/chromium-browser/chromium-browser", "/usr/lib/chromium/chromium", "/usr/bin/chromium"].find((p) => p && fs.existsSync(p));
const built = fs.existsSync(new URL("../dist/main.js", import.meta.url));
const skip = process.platform !== "linux" ? "Linux only" : !built ? "no dist/ (npm run build)" : !chrome && "no Chrome (set CHROME)";

const TABLE = `| Step | Valve | Level (cm) |
| ---- | :---: | ---------: |
| Fill | open  |         42 |
| Hold | shut  |          9 |`;
const NOTE = `# Tank\n\nThe runs, in order.\n\n${TABLE}\n\nAfter the table.\n`;
const write = (root: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text); }
};
/** The note's table lines, and that every one of them has the same length (an aligned pipe table). */
const tableIn = (text: string) => {
  const lines = text.split("\n"), [t] = findTables(lines), rows = lines.slice(t.from, t.to + 1);
  const pipes = rows.filter((l) => l.startsWith("|"));
  assert.equal(new Set(pipes.map((l) => [...l].length)).size, 1, `aligned:\n${rows.join("\n")}`);
  return { src: rows.join("\n"), t: parseTable(rows) };
};

test("Live: a pipe table edits as a grid, and the note keeps an aligned GFM table; an example's reads as it is", { skip, timeout: 120_000 }, async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "malachite-table-")));
  const hub = path.join(tmp, "hub"), conf = path.join(tmp, "config"), shots = process.env.PB_SHOTS;
  write(hub, { ".malachite/hub.toml": 'id = "h_tabletest"\nname = "tables"\nschema = 3\n', "tank.md": NOTE, "new.md": "# New\n\nA line.\n" });
  const ex = path.join(tmp, "examples", "malachite", "lab"), bin = path.join(tmp, "paperboat");
  write(ex, { "example.toml": 'app = "malachite"\nname = "Lab"\n', ".malachite/hub.toml": 'id = "h_tableexample"\nname = "lab"\nschema = 3\n', "tank.md": NOTE });
  fs.writeFileSync(bin, `#!/bin/sh\necho '${JSON.stringify([{ app: "malachite", id: "malachite/lab", name: "Lab", path: ex, root: path.join(tmp, "examples") }])}'\n`, { mode: 0o755 });

  const env = { PAPERBOAT_HOME: process.env.PAPERBOAT_HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME, PAPERBOAT_BIN: process.env.PAPERBOAT_BIN };
  process.env.PAPERBOAT_HOME = path.join(tmp, "home"); process.env.XDG_CONFIG_HOME = conf; process.env.PAPERBOAT_BIN = bin;
  const { server } = serve(hub, 0, new Control(path.join(tmp, "none.sock"), false));
  await new Promise((r) => server.once("listening", r));
  const browser = await chromium.launch({ executablePath: chrome });
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  const file = path.join(hub, "tank.md"), read = () => fs.readFileSync(file, "utf8");
  const saved = (ok: (t: ReturnType<typeof tableIn>) => boolean, what: string) => waitFor(() => { try { return ok(tableIn(read())); } catch { return false; } }, what, () => read());
  const shoot = async (page: Page, name: string) => {
    if (!shots) return;
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.waitForTimeout(300);
      await page.locator(".note").screenshot({ path: path.join(shots, `table-${name}-${scheme}.png`) });
    }
    await page.emulateMedia({ colorScheme: "light" });
  };
  try {
    const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(url);
    await page.getByRole("treeitem", { name: /^tank/ }).click();
    const grid = page.locator(".cm-table table.gt");
    await grid.waitFor();
    assert.deepEqual(await grid.locator("th .ce").allInnerTexts(), ["Step", "Valve", "Level (cm)"]);
    assert.equal(await page.locator(".cm-table .tbar").count(), 0, "no toolbar until a cell has the focus");

    // a cell typed in: the note is the same table, the cell changed, still aligned
    await grid.locator("td").first().click();
    const cell = page.locator(".cm-table input.ce");
    await cell.waitFor();
    await page.locator(".cm-table .tbar").waitFor();
    await page.keyboard.press("End");
    await page.keyboard.type(" to the line");
    await saved(({ t }) => t.rows[0][0] === "Fill to the line", "the typed cell saved");
    assert.equal(await cell.inputValue(), "Fill to the line", "the cell keeps its text and the focus while the table is rewritten");
    // the keys typed in a cell are one undo step, as typed text is
    await page.keyboard.press("Control+z");
    await saved(({ t }) => t.rows[0][0] === "Fill", "one Ctrl Z takes back the whole run typed");
    assert.equal(await cell.inputValue(), "Fill");
    await page.keyboard.press("Control+Shift+z");
    await saved(({ t }) => t.rows[0][0] === "Fill to the line", "Ctrl Shift Z puts it back");
    await shoot(page, "live");

    // Tab, Shift Tab; Enter on the last row adds one
    await page.keyboard.press("Tab"); await page.keyboard.press("Tab"); await page.keyboard.press("Shift+Tab");
    assert.equal(await cell.inputValue(), "open");
    await page.keyboard.press("Enter"); await page.keyboard.press("Enter");
    await page.keyboard.type("new");
    await saved(({ t }) => t.rows.length === 3 && t.rows[2][1] === "new", "Enter on the last row adds a row");

    // a spreadsheet's rows pasted: fill from the cell, the table grows
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData("text/plain", "Drain\topen\t0\textra\nRest\tshut\t5\tmore\n");
      document.querySelector(".cm-table input.ce")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await page.locator(".cm-table input.ce").waitFor();
    await saved(({ t }) => t.head.length === 5 && t.rows.length === 4 && t.rows[3][4] === "more", "the paste grows the table");
    const pasted = tableIn(read()).t;
    assert.deepEqual(pasted.rows[2], ["", "Drain", "open", "0", "extra"]);
    await page.getByText(/^Pasted 2 × 4 from the clipboard/).waitFor();
    await shoot(page, "paste");

    // Ctrl Z: the editor's history takes the paste back, the table as before
    await page.keyboard.press("Control+z");
    await saved(({ t }) => t.head.length === 3 && t.rows.length === 3, "Ctrl Z undoes the paste");

    // the column menu: sort the levels Z–A, center a column
    await grid.locator("th").nth(2).hover();
    await grid.locator("th").nth(2).locator(".cmk").click();
    await page.getByRole("menuitem", { name: /Sort Z–A/ }).click();
    await saved(({ t }) => t.rows.map((r) => r[2]).join() === "42,9,", "sorted Z–A");
    await grid.locator("th").first().hover();
    await grid.locator("th").first().locator(".cmk").click();
    await shoot(page, "colmenu");
    await page.getByRole("menuitemcheckbox", { name: /Center/ }).click();
    await saved(({ src }) => /^\| :-+: \| :-+: \| -+: \|$/m.test(src), "centered: :---:");

    // a column's edge dragged: its width in the comment after the table
    const rsz = grid.locator("th").nth(1).locator(".rsz"), box = (await rsz.boundingBox())!;
    await page.mouse.move(box.x + 3, box.y + box.height / 2); await page.mouse.down();
    await page.mouse.move(box.x + 120, box.y + box.height / 2, { steps: 5 }); await page.mouse.up();
    await waitFor(() => /^<!-- table widths: auto \d+ auto -->$/m.test(read()), "the widths comment", read);

    // the header off writes a blank header row, on takes it back
    await grid.locator("td").first().click();
    await page.getByRole("button", { name: "Header" }).click();
    await saved(({ t }) => !t.header && t.rows[0][0] === "Step", "header off");
    assert.equal(await grid.locator("thead").count(), 0, "no header drawn");
    await page.getByRole("button", { name: "Header" }).click();
    await saved(({ t }) => t.header && t.head[0] === "Step", "header on");

    // Esc leaves the grid for the text after it
    await page.keyboard.press("Escape");
    await page.locator(".cm-table .tbar").waitFor({ state: "detached" });
    assert.match(read(), /\n\nAfter the table\.\n$/, "the text around the table as it was");

    // the toolbar's own keys: the column's alignment and sort
    await grid.locator("td").first().click();
    await page.locator(".cm-table .tbar").getByRole("button", { name: "Right" }).click();
    await saved(({ src }) => /^\| -+: \| :-+: \| -+: \|$/m.test(src), "the toolbar's Right: ---:");
    await page.locator(".cm-table .tbar").getByRole("button", { name: /^Sort A–Z/ }).click();
    await saved(({ t }) => t.rows.map((r) => r[0]).join() === ",Fill to the line,Hold", "the toolbar's Sort A–Z");
    await page.locator(".cm-table .tbar").getByRole("button", { name: /^Sort Z–A/ }).waitFor();   // again: reversed
    await page.keyboard.press("Escape");

    // Edit: the pipe text, the cell under the cursor marked, the same toolbar over the table; Tab writes it back
    // aligned, Enter on the last row adds one
    await page.getByRole("radio", { name: "Edit", exact: true }).click();
    const hold = page.locator(".cm-line", { hasText: "Hold" }), hb = (await hold.boundingBox())!;
    await page.mouse.click(hb.x + 30, hb.y + hb.height / 2);
    const bar = page.locator(".cm-tbar .tbar");
    await bar.waitFor();
    assert.equal((await page.locator(".cm-tcell").innerText()).trim(), "Hold");
    await page.keyboard.press("Tab");
    assert.equal((await page.locator(".cm-tcell").innerText()).trim(), "shut");
    await page.keyboard.type(" tight");
    await page.keyboard.press("Tab");
    await saved(({ t }) => t.rows.some((r) => r[1] === "shut tight"), "Tab writes the table back aligned");
    assert.equal((await page.locator(".cm-tcell").innerText()).trim(), "9");
    await page.keyboard.press("Enter");   // Hold is the last row
    await saved(({ t }) => t.rows.length === 4, "Enter on the last row adds one");
    await bar.getByRole("button", { name: "Left" }).click();
    await saved(({ src }) => /^\| -+: \| :-+: \| :-+ \|$/m.test(src), "Edit's toolbar: Left on the cursor's column");
    await shoot(page, "edit");
    await page.getByRole("radio", { name: "Live", exact: true }).click();

    // leaving the grid moves nothing: a click just below the table, while a cell has the focus, lands where it was aimed
    await grid.locator("td").first().click();
    await page.locator(".cm-table .tbar").waitFor();
    const before = (await page.locator(".cm-line", { hasText: "After the table." }).boundingBox())!;
    await page.mouse.click(before.x + 40, before.y + before.height / 2);
    await page.locator(".cm-table .tbar").waitFor({ state: "detached" });
    assert.deepEqual(await page.locator(".cm-line", { hasText: "After the table." }).boundingBox(), before, "the text after the table stays put");

    // Insert table (the note's menu): a 3 × 3, its first header cell typed in
    await page.getByRole("treeitem", { name: /^new/ }).click();
    await page.locator(".cm-line", { hasText: "A line." }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Insert table" }).click();
    await page.locator(".cm-table input.ce").waitFor();
    await page.keyboard.press("Control+a"); await page.keyboard.type("Name");
    await waitFor(() => /A line\.\n\n\| Name \| Column 2 \| Column 3 \|\n\| -{4} \| -{8} \| -{8} \|\n/.test(fs.readFileSync(path.join(hub, "new.md"), "utf8")), "the table inserted", () => fs.readFileSync(path.join(hub, "new.md"), "utf8"));
    assert.deepEqual(errors, []);

    // an example: the grid as it reads, no toolbar, no inputs; a click says why
    const r = await fetch(`${url}api/workspace`, { method: "POST", headers: { "content-type": "application/json", origin: url.slice(0, -1) }, body: JSON.stringify({ path: ex }) });
    assert.equal(r.status, 200, await r.text());
    const three = await (await browser.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
    await three.goto(url);
    await three.getByRole("treeitem", { name: /^tank/ }).click();
    await three.locator(".cm-table table.gt").waitFor();
    await three.locator(".cm-table td").first().click();
    await three.getByText("The table reads as it is").waitFor();
    assert.equal(await three.locator(".cm-table input, .cm-table .tbar, .cm-table .cmk").count(), 0);
    await shoot(three, "example");
    assert.equal(fs.readFileSync(path.join(ex, "tank.md"), "utf8"), NOTE, "the example as it was");
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

async function waitFor(ok: () => boolean, what: string, got?: () => string, ms = 6000) {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`timed out: ${what}${got ? `\n${got()}` : ""}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}
