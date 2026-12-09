// End to end in a browser: the bar in a narrow window (the owner's choice 2026-12-08, option B, icons only; the kit's
// useBarFit). At 720, 560 and 480 px, in a Paperboat window (its window keys), every key of the bar is inside it and the
// bar never scrolls the page sideways; New note shows its icon only and names itself in the kit's tooltip. At 1280 px
// the full bar. Needs the built page (npm run build) and a Chrome or Chromium: set CHROME, or have one where Linux
// keeps it. Skipped without either. PB_SHOTS=<dir> saves the screenshots.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { chromium, type Page } from "playwright-core";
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
const WINDOW = `window.paperboatWindow = { platform: "linux", minimize() {}, toggleMaximize() {}, close() {}, setZoom() {}, onMaximized(fn) { fn(false); return () => {}; } };`;

/** The bar's keys in view past its inner edge (the window keys over their room), and how far the bar takes the page past the window. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>(".win > .bar")!,
      r = bar.getBoundingClientRect(),
      s = getComputedStyle(bar);
    const edge = r.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight) + 0.5;
    const keys = [
      ...bar.querySelectorAll<HTMLElement>("button, .window-keys-room"),
      ...document.querySelectorAll<HTMLElement>(".window-keys button"),
    ].filter((k) => k.checkVisibility());
    const past = keys
      .filter((k) => k.getBoundingClientRect().right > Math.min(edge, innerWidth))
      .map((k) => k.getAttribute("aria-label") || k.className);
    const parts = [...bar.querySelectorAll<HTMLElement>(":scope > *, :scope > .bend > *")].map(
      (e) => e.getBoundingClientRect().right,
    );
    return {
      past,
      over: Math.max(
        0,
        bar.scrollWidth - bar.clientWidth,
        Math.ceil(Math.max(r.right, ...parts) - document.documentElement.clientWidth),
      ),
      fit: bar.dataset.fit ?? "",
    };
  });

test("narrow windows: the bar's keys show their icons only and every one is in the bar, at 720, 560 and 480 px", {
  skip,
  timeout: 180_000,
}, async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "malachite-topbar-")));
  const hub = path.join(tmp, "Lab notebook");
  fs.mkdirSync(path.join(hub, ".malachite"), { recursive: true });
  fs.writeFileSync(
    path.join(hub, ".malachite", "hub.toml"),
    'id = "h_topbartest"\nname = "Lab notebook"\nschema = 3\n',
  );
  fs.writeFileSync(path.join(hub, "a.md"), "# A note\n\nSome text.\n\n[[b]]\n");
  fs.writeFileSync(path.join(hub, "b.md"), "b links to [[a]]\n");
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
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 640 }, colorScheme: "light" });
    await ctx.addInitScript(WINDOW);
    const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`);
    await page.getByRole("treeitem", { name: /^a/ }).first().click();
    await page.locator(".pm-doc").waitFor();
    await page.evaluate(() => document.fonts.ready);
    const shot = async (name: string) => {
      if (process.env.PB_SHOTS)
        await page.screenshot({
          path: path.join(process.env.PB_SHOTS, `malachite-topbar-${name}.png`),
          clip: { x: 0, y: 0, width: page.viewportSize()!.width, height: 120 },
        });
    };
    await page.waitForTimeout(4000); // every transition done: the PR's wide screenshots compare pixel for pixel
    await shot("1280");
    assert.deepEqual(await measure(page), { past: [], over: 0, fit: "" }, "at 1280 the full bar");

    for (const width of [720, 560, 480]) {
      await page.setViewportSize({ width, height: 640 });
      await page.waitForTimeout(900);
      await shot(`${width}`);
      const m = await measure(page);
      assert.deepEqual(m.past, [], `at ${width} every key is inside the bar`);
      assert.equal(m.over, 0, `at ${width} the bar takes the page no wider than the window`);
    }

    // New note: its icon only, named in the kit's tooltip (not a native title), its aria-label kept
    await page.setViewportSize({ width: 720, height: 640 });
    await page.waitForTimeout(600);
    const key = page.locator(".win > .bar .split-key > .key").first();
    assert.equal(await key.getAttribute("aria-label"), "New note");
    assert.equal(await key.getAttribute("title"), null, "no native title");
    await key.hover();
    const tip = page.locator(".bar-tip");
    await tip.waitFor({ timeout: 3000 });
    assert.equal(await tip.textContent(), "New noteCtrl N");
    await shot("720-tip");
    // the Panels key: its own name in the same tooltip
    await page.getByRole("button", { name: "Panels: show or hide" }).hover();
    await page.waitForFunction(() => document.querySelector(".bar-tip")?.textContent === "Panels: show or hide", null, {
      timeout: 3000,
    });

    // the menus are one Menu key; Alt opens it
    await page.mouse.move(300, 400);
    await page.keyboard.press("Alt");
    await page.locator('.pop-float .menu[aria-label="Menu"]').waitFor({ timeout: 3000 });
    await page.keyboard.press("Escape");

    // wide again: the full bar, New note's name back
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.waitForTimeout(600);
    assert.deepEqual(await measure(page), { past: [], over: 0, fit: "" });
    assert.ok(await page.locator(".win > .bar .split-key > .key").getByText("New note").isVisible());
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
    for (const [k, v] of Object.entries(env))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
