// End to end in a browser: a note's table (malachite#64, #147). In the note it is Blocks' grid; in its source (Ctrl K
// › Edit source) the pipe text has the toolbar over it, and Tab, Enter and the alignment keys write it back aligned.
// The Note menu's Insert table puts a 3 × 3 in where the caret is. An example's table reads as it is. Needs the built
// page and a Chrome, as keys.test.ts. PB_SHOTS=<dir> keeps screenshots, light and dark.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { chromium, type Page } from "playwright-core";
import { Control } from "../server/control.ts";
import { serve } from "../server/main.ts";
import { findTables, parseTable } from "../client/table.ts";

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

const TABLE = `| Step | Valve | Level (cm) |
| ---- | :---: | ---------: |
| Fill | open  |         42 |
| Hold | shut  |          9 |`;
const NOTE = `# Tank\n\nThe runs, in order.\n\n${TABLE}\n\nAfter the table.\n`;
const write = (root: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), text);
  }
};
/** The note's table lines, and that every one of them has the same length (an aligned pipe table). */
const tableIn = (text: string) => {
  const lines = text.split("\n"),
    [t] = findTables(lines),
    rows = lines.slice(t.from, t.to + 1);
  const pipes = rows.filter((l) => l.startsWith("|"));
  assert.equal(new Set(pipes.map((l) => [...l].length)).size, 1, `aligned:\n${rows.join("\n")}`);
  return { src: rows.join("\n"), t: parseTable(rows) };
};

test("a table in its source: the toolbar, Tab and Enter keep it an aligned GFM table; Insert table in the note; an example's reads as it is", {
  skip,
  timeout: 120_000,
}, async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "malachite-table-")));
  const hub = path.join(tmp, "hub"),
    conf = path.join(tmp, "config"),
    shots = process.env.PB_SHOTS;
  write(hub, {
    ".malachite/hub.toml": 'id = "h_tabletest"\nname = "tables"\nschema = 3\n',
    "tank.md": NOTE,
    "new.md": "# New\n\nA line.\n",
  });
  const ex = path.join(tmp, "examples", "malachite", "lab"),
    bin = path.join(tmp, "paperboat");
  write(ex, {
    "example.toml": 'app = "malachite"\nname = "Lab"\n',
    ".malachite/hub.toml": 'id = "h_tableexample"\nname = "lab"\nschema = 3\n',
    "tank.md": NOTE,
  });
  fs.writeFileSync(
    bin,
    `#!/bin/sh\necho '${JSON.stringify([{ app: "malachite", id: "malachite/lab", name: "Lab", path: ex, root: path.join(tmp, "examples") }])}'\n`,
    { mode: 0o755 },
  );

  const env = {
    PAPERBOAT_HOME: process.env.PAPERBOAT_HOME,
    XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
    PAPERBOAT_BIN: process.env.PAPERBOAT_BIN,
  };
  process.env.PAPERBOAT_HOME = path.join(tmp, "home");
  process.env.XDG_CONFIG_HOME = conf;
  process.env.PAPERBOAT_BIN = bin;
  const { server } = serve(hub, 0, new Control(path.join(tmp, "none.sock"), false));
  await new Promise((r) => server.once("listening", r));
  const browser = await chromium.launch({ executablePath: chrome });
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  const file = path.join(hub, "tank.md"),
    read = () => fs.readFileSync(file, "utf8");
  const saved = (ok: (t: ReturnType<typeof tableIn>) => boolean, what: string) =>
    waitFor(
      () => {
        try {
          return ok(tableIn(read()));
        } catch {
          return false;
        }
      },
      what,
      () => read(),
    );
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
    const command = async (p: Page, name: string) => {
      await p.keyboard.press("Control+k");
      await p.keyboard.type(name);
      await p.keyboard.press("Enter");
    };
    await page.goto(url);
    await page.getByRole("treeitem", { name: /^tank/ }).click();
    // in the note: the grid (Blocks, #147)
    const grid = page.locator(".pm-doc .pm-grid");
    await grid.waitFor();
    assert.deepEqual(
      (await grid.locator("th").allInnerTexts()).map((t) => t.trim()),
      ["Step", "Valve", "Level (cm)"],
    );

    // its source (Ctrl K › Edit source): the pipe text, the cell under the cursor marked, the toolbar over the table;
    // Tab writes it back aligned, Enter on the last row adds one
    await command(page, "Edit source");
    const hold = page.locator(".cm-line", { hasText: "Hold" });
    await hold.waitFor();
    const hb = (await hold.boundingBox())!;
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
    await page.keyboard.press("Enter"); // Hold is the last row
    await saved(({ t }) => t.rows.length === 3, "Enter on the last row adds one");
    await bar.getByRole("button", { name: "Left" }).click();
    await saved(
      ({ src }) => /^\| -+ \| :-+: \| :-+ \|$/m.test(src),
      "the toolbar: Left on the cursor's column (the level's)",
    );
    await shoot(page, "edit");
    await command(page, "Back to the note");
    await grid.waitFor();

    // Insert table (the Note menu), in the note: a 3 × 3 where the caret is, its first header cell typed over
    await page.getByRole("treeitem", { name: /^new/ }).click();
    await page.locator(".pm-doc p", { hasText: "A line." }).click({ position: { x: 4, y: 8 } });
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.getByRole("menubar").getByRole("menuitem", { name: "Note", exact: true }).click();
    await page.getByRole("menuitem", { name: "Insert table" }).click();
    await page.keyboard.type("Name");
    await waitFor(
      () =>
        /A line\.\n\n\| Name \| Column 2 \| Column 3 \|\n\| -{4} \| -{8} \| -{8} \|\n/.test(
          fs.readFileSync(path.join(hub, "new.md"), "utf8"),
        ),
      "the table inserted",
      () => fs.readFileSync(path.join(hub, "new.md"), "utf8"),
    );
    assert.deepEqual(errors, []);

    // an example: the grid as it reads, nothing to type in, nothing written
    const r = await fetch(`${url}api/workspace`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: url.slice(0, -1) },
      body: JSON.stringify({ path: ex }),
    });
    assert.equal(r.status, 200, await r.text());
    const three = await (await browser.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
    await three.goto(url);
    await three.getByRole("treeitem", { name: /^tank/ }).click();
    await three.locator(".pm-doc .pm-grid").waitFor();
    await three.locator(".pm-grid td").first().click();
    await three.keyboard.type("x");
    assert.equal(await three.locator(".pm-grid .tbw.on").count(), 0, "no toolbar");
    await shoot(three, "example");
    assert.equal(fs.readFileSync(path.join(ex, "tank.md"), "utf8"), NOTE, "the example as it was");
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
    for (const [k, v] of Object.entries(env))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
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
