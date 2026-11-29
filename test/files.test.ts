// End to end in a browser: the Files panel's Important / All toggle (malachite#95). Important is the default and
// leaves the settings and what a build writes out of the tree and Search; All shows them; the choice is kept in
// malachite.toml, so another window has it; Ctrl K and the View menu switch it too; a minor file open in Important
// stays in the tree, marked hidden; an example (read-only) does the same. Needs the built page and a Chrome, as
// keys.test.ts. PB_SHOTS=<dir> keeps a screenshot of each mode, light and dark.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { chromium, type Page } from "playwright-core";
import { Control } from "../server/control.ts";
import { serve } from "../server/main.ts";

const chrome = [process.env.CHROME, "/usr/bin/google-chrome", "/usr/lib64/chromium-browser/chromium-browser", "/usr/lib/chromium/chromium", "/usr/bin/chromium"].find((p) => p && fs.existsSync(p));
const built = fs.existsSync(new URL("../dist/main.js", import.meta.url));
const skip = process.platform !== "linux" ? "Linux only" : !built ? "no dist/ (npm run build)" : !chrome && "no Chrome (set CHROME)";

const write = (root: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text); }
};
const FILES = { "a.md": "# A\n", "tools/fit.jl": "1 + 1\n", "Project.toml": "[deps]\n", "sim/build/rig.o": "", "views/board.toml": 'name = "Board"\n' };

test("Important files by default, All by the toggle, kept for every window; Ctrl K and View switch it; an example the same", { skip, timeout: 120_000 }, async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "malachite-files-")));
  const hub = path.join(tmp, "hub"), conf = path.join(tmp, "config"), shots = process.env.PB_SHOTS;
  write(hub, { ".malachite/hub.toml": 'id = "h_filestest"\nname = "files"\nschema = 3\n', ...FILES });
  // an example where a stand-in paperboat says examples are: read-only
  const ex = path.join(tmp, "examples", "malachite", "lab"), bin = path.join(tmp, "paperboat");
  write(ex, { "example.toml": 'app = "malachite"\nname = "Lab"\n\n[[check]]\ngolden = "index.json"\n', ".malachite/hub.toml": 'id = "h_filesexample"\nname = "lab"\nschema = 3\n', "index.json": "{}\n", ...FILES });
  fs.writeFileSync(bin, `#!/bin/sh\necho '${JSON.stringify([{ app: "malachite", id: "malachite/lab", name: "Lab", path: ex, root: path.join(tmp, "examples") }])}'\n`, { mode: 0o755 });

  const env = { PAPERBOAT_HOME: process.env.PAPERBOAT_HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME, PAPERBOAT_BIN: process.env.PAPERBOAT_BIN };
  process.env.PAPERBOAT_HOME = path.join(tmp, "home"); process.env.XDG_CONFIG_HOME = conf; process.env.PAPERBOAT_BIN = bin;
  const { server } = serve(hub, 0, new Control(path.join(tmp, "none.sock"), false));
  await new Promise((r) => server.once("listening", r));
  const browser = await chromium.launch({ executablePath: chrome });
  try {
    const file = path.join(conf, "paperboat", "malachite.toml");
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
    const open = async (): Promise<Page> => {   // a window of its own (no storage shared with the others)
      const page = await (await browser.newContext({ viewport: { width: 1100, height: 640 } })).newPage();
      await page.goto(url);
      await page.getByRole("treeitem", { name: /^a\.md/ }).waitFor();
      return page;
    };
    const rows = async (page: Page) => (await page.getByRole("tree", { name: "Hub" }).getByRole("treeitem").allInnerTexts()).map((t) => t.split("\n")[0].trim());
    const toggle = (page: Page) => page.getByRole("button", { name: /^Important files only/ });   // pressed: Important
    const shoot = async (page: Page, name: string) => {
      if (!shots) return;
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(shots, `files-${name}-${scheme}.png`) });
      }
    };
    const searched = async (page: Page, q: string) => {   // what Ctrl K offers for q, in its Files and Notes
      await page.keyboard.press("Control+k");
      await page.keyboard.type(q);
      const got = await page.getByRole("option").allInnerTexts();
      await page.keyboard.press("Escape");
      return got.join("\n");
    };

    // Important: the user's own files; not the hub's settings, the Julia environment, the build, the view
    const one = await open();
    assert.equal(await toggle(one).getAttribute("aria-pressed"), "true");
    await one.getByRole("treeitem", { name: /^tools/ }).waitFor();
    let shown = await rows(one);
    for (const r of ["Project.toml", ".malachite", "build", "views"]) assert.ok(!shown.includes(r), `${r} hidden in Important: ${shown}`);
    assert.doesNotMatch(await searched(one, "Project"), /Project\.toml/, "Search follows the mode");
    await shoot(one, "important");

    // All: every file, kept in malachite.toml
    await toggle(one).click();
    await one.getByRole("treeitem", { name: /^Project\.toml/ }).waitFor();
    shown = await rows(one);
    for (const r of ["Project.toml", ".malachite", "sim", "views"]) assert.ok(shown.includes(r), `${r} shown in All: ${shown}`);
    assert.match(await searched(one, "Project"), /Project\.toml/);
    await waitFor(() => fs.existsSync(file) && /^\[files\]\nshow = "all"$/m.test(fs.readFileSync(file, "utf8")));
    await one.getByRole("treeitem", { name: /^build/ }).waitFor();   // sim/, of a build only, shows with it
    await shoot(one, "all");

    // this window's next paint has All before malachite.toml answers (this browser's copy): no flash of Important
    await one.route("**/api/config", () => {});   // never answers
    await one.reload();
    await one.getByRole("treeitem", { name: /^Project\.toml/ }).waitFor();
    await one.unroute("**/api/config");
    await one.reload();

    // .malachite/ is the hub's own: Rename and Move to trash greyed with why, Del and a drag refused, hub.toml read-only
    const own = one.getByRole("treeitem", { name: /^hub\.toml/ });
    await own.click({ button: "right" });
    for (const name of [/^Rename/, /^Move to trash/]) assert.equal(await one.getByRole("menuitem", { name }).getAttribute("aria-disabled"), "true");
    await one.keyboard.press("Escape");
    await own.focus();
    await one.keyboard.press("Delete");
    await one.getByText(/hub\.toml: the hub's own/).first().waitFor();
    assert.equal(await one.locator('.file-row[title=".malachite"]').getAttribute("draggable"), "true");   // the kit's rows drag; .malachite's start is stopped
    await one.locator('.file-row[title=".malachite"]').dragTo(one.getByRole("treeitem", { name: /^tools/ }));
    await own.click();
    await one.locator(".cm-content").waitFor();
    await one.locator(".cm-line").first().click();
    await one.keyboard.type("zz");   // read-only: the keys move about it, the text stays
    assert.equal(await one.locator(".cm-line").first().innerText(), 'id = "h_filestest"');
    assert.ok(fs.existsSync(path.join(hub, ".malachite", "hub.toml")) && !fs.existsSync(path.join(hub, "tools", ".malachite")), "the hub's own stays where it is");

    // another window reads it from the file; there Ctrl K › Show important files switches back
    const two = await open();
    await two.getByRole("treeitem", { name: /^Project\.toml/ }).waitFor();
    assert.equal(await toggle(two).getAttribute("aria-pressed"), "false");
    await two.getByRole("treeitem", { name: /^Project\.toml/ }).click();   // open while shown
    await two.keyboard.press("Control+k");
    await two.keyboard.type("Show important files");
    await two.getByRole("option", { name: /Show important files/ }).click();
    await waitFor(() => /^show = "important"$/m.test(fs.readFileSync(file, "utf8")));
    // the open file stays in the tree, marked hidden; the others go
    await two.getByRole("treeitem", { name: /^Project\.toml/ }).getByText("hidden").waitFor();
    assert.ok(!(await rows(two)).includes("views"));
    // the View menu has both, the current one checked
    await two.getByRole("menubar").getByRole("menuitem", { name: "View", exact: true }).click();
    assert.equal(await two.getByRole("menuitemcheckbox", { name: "Show important files" }).getAttribute("aria-checked"), "true");
    await two.getByRole("menuitemcheckbox", { name: "Show all files" }).click();
    await waitFor(() => /^show = "all"$/m.test(fs.readFileSync(file, "utf8")));
    await toggle(two).click();

    // an example (read-only): the same toggle, the same files hidden, and its goldens with them
    const r = await fetch(`${url}api/workspace`, { method: "POST", headers: { "content-type": "application/json", origin: url.slice(0, -1) }, body: JSON.stringify({ path: ex }) });
    assert.equal(r.status, 200, await r.text());
    const three = await open();
    await three.getByRole("note", { name: "Lab: an example" }).waitFor({ timeout: 5000 });
    shown = await rows(three);
    for (const r of ["Project.toml", "example.toml", "index.json", "views"]) assert.ok(!shown.includes(r), `${r} hidden in the example: ${shown}`);
    await toggle(three).click();
    await three.getByRole("treeitem", { name: /^index\.json/ }).waitFor();
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

async function waitFor(ok: () => boolean, ms = 5000) {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 50));
  }
}
