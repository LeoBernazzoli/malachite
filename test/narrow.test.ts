// End to end in a browser: the narrow layout. Below the kit's 860 px the rail is a tab bar at the bottom of the
// window, and the note column spans the window: no blank column where the rail stood, with Files and Links open or
// collapsed and in focus mode (Ctrl Shift F). The wide layout keeps the rail at the left. Needs the built page
// (npm run build) and a Chrome or Chromium: set CHROME, or have one where Linux keeps it. Skipped without either.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { chromium, type Page } from "playwright-core";
import { Control } from "../server/control.ts";
import { serve } from "../server/main.ts";
import { standInCli } from "./standIn.ts";

const chrome = [process.env.CHROME, "/usr/bin/google-chrome", "/usr/lib64/chromium-browser/chromium-browser", "/usr/lib/chromium/chromium", "/usr/bin/chromium"].find((p) => p && fs.existsSync(p));
const built = fs.existsSync(new URL("../dist/main.js", import.meta.url));
const skip = process.platform !== "linux" ? "Linux only" : !built ? "no dist/ (npm run build)" : !chrome && "no Chrome (set CHROME)";

type Rect = { x: number; y: number; w: number; h: number };
const rect = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
}) as Promise<Rect>;

test("below 860 px the note column spans the window and the rail is a bar at the bottom", { skip, timeout: 180_000 }, async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "malachite-narrow-")));
  const hub = path.join(tmp, "hub");
  fs.mkdirSync(path.join(hub, ".malachite"), { recursive: true });
  fs.writeFileSync(path.join(hub, ".malachite", "hub.toml"), 'id = "h_narrowtest"\nname = "narrow"\nschema = 3\n');
  fs.writeFileSync(path.join(hub, "a.md"), "# A note\n\nSome text that wraps across the column. ".repeat(4) + "\n\n[[b]]\n");
  fs.writeFileSync(path.join(hub, "b.md"), "b links to [[a]]\n");
  const env = { PAPERBOAT_HOME: process.env.PAPERBOAT_HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME, PAPERBOAT_BIN: process.env.PAPERBOAT_BIN };
  process.env.PAPERBOAT_HOME = path.join(tmp, "home"); process.env.XDG_CONFIG_HOME = path.join(tmp, "config"); process.env.PAPERBOAT_BIN = standInCli(tmp);
  const { server } = serve(hub, 0, new Control(path.join(tmp, "none.sock"), false));
  await new Promise((r) => server.once("listening", r));
  const browser = await chromium.launch({ executablePath: chrome });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`);
    await page.getByRole("treeitem", { name: /^a/ }).first().click();
    await page.locator(".pm-doc").waitFor();
    const shot = async (name: string) => {
      if (process.env.PB_SHOTS) await page.screenshot({ path: path.join(process.env.PB_SHOTS, `malachite-narrow-${name}.png`) });
    };
    const settle = () => page.waitForTimeout(900);   // the panels' slide
    const states = [
      ["open", async () => {}],
      ["collapsed", async () => { await page.keyboard.press("Control+Alt+KeyB"); }],   // Links hidden by hand
      ["focus", async () => { await page.locator(".pm-doc").click(); await page.keyboard.press("Control+Shift+KeyF"); }],
    ] as const;
    for (const [state, go] of states) {
      await go();
      for (const width of [1280, 879, 720, 480]) {
        await page.setViewportSize({ width, height: 800 });
        await settle();
        await shot(`${state}-${width}`);
        const win = await rect(page, ".win"), rail = await rect(page, ".rail");
        const bay = await rect(page, ".notes-page");   // Files, the note, Links
        const gutter = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--gutter")));
        if (width > 860) {
          assert.ok(rail.h > rail.w && rail.x < bay.x, `${state} at ${width}: the rail stands at the left`);
          continue;
        }
        // the note column: from the window's left edge to its right, with only the frame's gutters
        assert.ok(bay.x <= win.x + gutter + 1, `${state} at ${width}: the notes start at the window's left (x ${bay.x})`);
        assert.ok(bay.x + bay.w >= win.x + win.w - gutter - 1, `${state} at ${width}: the notes reach the window's right (${bay.x + bay.w} of ${win.w})`);
        // in focus mode Files and Links are slim bars at the window's edges, and the note takes all between them
        if (state === "focus") {
          const note = await rect(page, ".panel.note"), files = await rect(page, '.panel[aria-label="Files"]'), links = await rect(page, '.panel[aria-label="Links"]');
          assert.ok(files.w <= 40 && links.w <= 40, `focus at ${width}: Files and Links collapsed`);
          assert.ok(note.x - (files.x + files.w) <= 2 * gutter && links.x - (note.x + note.w) <= 2 * gutter && note.w >= win.w - 2 * (40 + 2 * gutter),
            `focus at ${width}: the note spans the window between the slim bars (${JSON.stringify({ files, note, links, w: win.w })})`);
        }
        // the rail: a tab bar across the bottom, under the notes
        assert.ok(rail.w > rail.h && rail.w >= win.w - 2 * gutter - 1, `${state} at ${width}: the rail is a bar across the window (${rail.w}×${rail.h})`);
        assert.ok(rail.y >= bay.y + bay.h - 1 && rail.y + rail.h <= win.y + win.h + 1, `${state} at ${width}: the rail sits under the notes`);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await settle();
    }
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
