// The toolkits' docs as a hub (malachite#358, reader stage 11.10): test/hubs/toolkit is a fixture toolkit's hub as
// Simplicial makes it from the toolkit's catalog (`npm run docs:toolkits`, from its web/test/fixtures/toolkit; copy it
// again when that changes): a note per block, each block drawn by the kit's flowPreviewSvg as a -light/-dark SVG pair.
// `malachite hub site --check` exports it with no problem; its pages are their kept copies (test/reader/toolkit;
// PB_UPDATE=1 writes them again, then read the diff); each block's page shows its drawing as the pair, and both files
// go out as they are. Needs the build's renderer (dist/render.js), as siteCheck.test.ts.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { RENDER_JS } from "../server/reader.ts";
import { tempDir } from "./browser.ts";

const skip = fs.existsSync(RENDER_JS) ? false : "no dist/render.js (npm run build)";
const HUB = path.join(import.meta.dirname, "hubs", "toolkit");
const KEPT = path.join(import.meta.dirname, "reader", "toolkit");
const BLOCKS = ["pump", "start", "tank_level", "valves"];
const PAGES = ["index.html", "rig/index.html", "rig/blocks/index.html", ...BLOCKS.map((b) => `rig/blocks/${b}.html`)];

test("a toolkit's generated hub: exported with no problem, its pages as kept, each block drawn as its pair", {
  skip,
}, () => {
  const tmp = tempDir("malachite-toolkit-"),
    home = path.join(tmp, "home"),
    out = path.join(tmp, "site");
  fs.mkdirSync(home);
  const bin = path.join(import.meta.dirname, "..", "bin", "malachite");
  const env = { ...process.env, HOME: home, PAPERBOAT_HOME: home, XDG_DATA_HOME: path.join(home, "data") };
  const r = spawnSync(bin, ["hub", "site", HUB, out, "--check", "--json"], { env, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.problems, []);
  assert.equal(j.pages, PAGES.length);
  for (const p of PAGES) {
    const html = fs.readFileSync(path.join(out, p), "utf8"),
      kept = path.join(KEPT, p);
    if (process.env.PB_UPDATE) {
      fs.mkdirSync(path.dirname(kept), { recursive: true });
      fs.writeFileSync(kept, html);
    }
    assert.equal(html, fs.readFileSync(kept, "utf8"), `${p}: PB_UPDATE=1 writes it again, then read the diff`);
  }
  for (const b of BLOCKS) {
    const html = fs.readFileSync(path.join(out, `rig/blocks/${b}.html`), "utf8");
    assert.match(html, new RegExp(`<img class="rd-media pair-light" src="${b}-light.svg"`), b);
    assert.match(html, new RegExp(`<img class="rd-media pair-dark" src="${b}-dark.svg"`), b);
    for (const side of ["light", "dark"]) {
      const f = `rig/blocks/${b}-${side}.svg`;
      assert.equal(fs.readFileSync(path.join(out, f), "utf8"), fs.readFileSync(path.join(HUB, f), "utf8"), f);
    }
  }
  // the contents: the toolkit, its blocks' page, each block, in the generator's order
  type Entry = { title: string; kids?: Entry[] };
  const titles: string[] = [];
  const walk = (x: Entry) => {
    titles.push(x.title);
    for (const k of x.kids ?? []) walk(k);
  };
  walk(JSON.parse(fs.readFileSync(path.join(out, "reader/contents.json"), "utf8")).contents.root);
  assert.deepEqual(titles, ["Rig toolkits", "rig", "Blocks", "Pump", "Tank level | gauge", "Valves", "Start"]);
});
