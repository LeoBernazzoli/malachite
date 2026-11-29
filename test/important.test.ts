// Important files and All files (malachite#95): which of a hub's files are minor (the settings, and what Malachite,
// the platform or a build writes), over real hub layouts: paperboat-examples' hubs/furuta-lab and malachite/tank-lab,
// each copied out first (a hub of the user's, not the example). Needs PAPERBOAT_EXAMPLES_DIR (CI checks one out).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Hub, type Entry } from "../server/hub.ts";
import { Index } from "../server/index.ts";

const examples = process.env.PAPERBOAT_EXAMPLES_DIR;
const skip = !examples && "no paperboat-examples checkout (set PAPERBOAT_EXAMPLES_DIR)";
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "malachite-important-")));
process.env.PAPERBOAT_HOME = tmp();

/** The hub copied out of the checkout, and its tree as the page gets it, split into minor and important files. */
function split(example: string) {
  const dir = path.join(tmp(), path.basename(example));
  fs.cpSync(path.join(examples!, example), dir, { recursive: true });
  const hub = new Hub(dir), minor: string[] = [], important: string[] = [];
  const walk = (es: Entry[]) => { for (const e of es) { if (e.kind === "file") (e.minor ? minor : important).push(e.path); if (e.children) walk(e.children); } };
  walk(hub.shown());
  const ix = new Index(hub); ix.build();
  for (const [p, it] of ix.items) assert.equal(!!it.minor, minor.includes(p), `the index marks ${p} as the tree does`);
  return { minor: minor.sort(), important };
}

test("furuta-lab: the settings, the station's settings, the views and the goldens are minor; the study is important", { skip }, () => {
  const { minor, important } = split("hubs/furuta-lab");
  assert.deepEqual(minor, [
    ".malachite/hub.toml", "example.toml",
    // the goldens example.toml names (golden/estimate.json is named but not there); the harness's scripts are not minor
    "golden/design.json", "golden/e1-lqr-datasheet.json", "golden/e4-lqr-identified.json", "golden/excite.json", "golden/index.json", "golden/model.json", "golden/mpc.json",
    "stations/furuta-rig/descriptor.toml", "stations/furuta-rig/station.toml",
    "views/furuta.toml",
  ]);
  for (const f of ["index.md", "report.md", "notes/e5-mpc.md", "tools/make_runs.jl", "tools/rig.toml", "design/datasheet.toml", "results.toml",
    "runs/2026-11-17_e1-lqr-datasheet/run.csv", "media/e1-arm.svg", "model/Furuta.mo", "flows/mpc.psf", "golden/design.jl",
    "stations/furuta-rig/main.cpp", "stations/furuta-rig/CMakeLists.txt", "stations/furuta-rig/fmu/Rig.fmu", "stations/furuta-rig-0.1.0.pst"]) assert.ok(important.includes(f), `${f} is important`);
  assert.ok(!important.some((f) => f.startsWith("design/out/")), "the hub's ignore still hides out/ in both modes");
});

test("tank-lab: its goldens (index.json, cells.json) and its view are minor; the notes, scripts, media and runs are not", { skip }, () => {
  const { minor, important } = split("malachite/tank-lab");
  assert.deepEqual(minor, [".malachite/hub.toml", "cells.json", "example.toml", "index.json", "views/tank-level.toml"]);
  for (const f of ["README.md", "start-here.md", "projects/tank-level/tank-level.md", "projects/tank-level/sweep.jl", "projects/tank-level/media/tank-rig.jpg",
    "projects/tank-level/runs/2026-11-17_14-01/level.csv"]) assert.ok(important.includes(f), `${f} is important`);
});

test("a Julia environment, a build folder, a lock file and what apps export are minor anywhere; a same-named note is not", () => {
  const dir = tmp();
  for (const f of ["Project.toml", "Manifest.toml", "sim/build/a.o", "app/out/k.toml", "uv.lock", "sim/package-lock.json", "notes/build.md", "data/views/a.toml", "x.pyc"]) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), "");
  }
  const hub = new Hub(dir);
  hub.conf.ignore = "";   // `out/` is in the default ignore: here it shows, as a minor file
  for (const f of ["Project.toml", "Manifest.toml", "sim/build/a.o", "app/out/k.toml", "uv.lock", "sim/package-lock.json", "x.pyc"]) assert.ok(hub.minor(f), `${f} is minor`);
  assert.ok(hub.minor("sim/build", true));
  for (const f of ["notes/build.md", "data/views/a.toml"]) assert.ok(!hub.minor(f), `${f} is important`);
});
