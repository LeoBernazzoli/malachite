// The owning app's group in the Files menu (Morph QA N3): a .jl's Run all cells, a .psf's Run the station and a .mo's
// Simulate were greyed "Julix isn't installed yet" with Julix installed, a stub since c4af112. Malachite has no way to
// have another app run a file, so the item stays greyed, with a why that is true: open it there to run it, or, with
// the app not installed, that it isn't. Bundled (the menu takes files.tsx), then driven as data.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const out = path.join(import.meta.dirname, "../node_modules/.cache/file-menu-app-test.mjs");
await build({
  stdin: {
    contents: 'export { fileMenu } from "./client/fileMenu.ts"; export { knowApps } from "./client/files.tsx";',
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: out,
  // the kit ships TypeScript, which node doesn't strip under node_modules: bundled; every other package as it is
  plugins: [
    {
      name: "kit-inside",
      setup(b) {
        b.onResolve({ filter: /^[^./]/ }, (a) =>
          a.path.startsWith("@paperboatlab/ui") ? undefined : { external: true },
        );
      },
    },
  ],
  loader: { ".css": "empty", ".woff2": "empty", ".woff": "empty", ".ttf": "empty", ".webp": "empty", ".png": "empty" },
  jsx: "automatic",
  logLevel: "silent",
});
const { fileMenu, knowApps } = await import(pathToFileURL(out).href);

const actions = (installed: boolean) => ({
  open() {},
  newNote() {},
  newFolder() {},
  rename() {},
  move() {},
  trash() {},
  seal() {},
  copy() {},
  reveal() {},
  graph() {},
  backlinks() {},
  backlinkCount: () => 0,
  sealed: () => false,
  makePackage() {},
  openIn: () => (installed ? { id: "in", label: "Open in Julix", run() {} } : null),
});
const entry = { path: "pedal/knobs.jl", name: "knobs.jl", kind: "file", depth: 1 };
const item = (installed: boolean) => {
  knowApps([{ name: "julix", label: "Julix", opens: ["jl"], installed }]);
  return fileMenu(entry, actions(installed)).find((i: { id?: string }) => i?.id === "app");
};

test("the owning app's group says a true why: open it there to run it, or that the app isn't installed", () => {
  const there = item(true);
  assert.equal(there.label, "Run all cells");
  assert.equal(there.disabled, true);
  assert.doesNotMatch(there.why, /isn't installed/, "Julix is installed");
  assert.match(there.why, /Open in Julix/);
  assert.match(item(false).why, /Julix isn't installed yet/);
});
