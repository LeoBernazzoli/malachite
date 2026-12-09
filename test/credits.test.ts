// About › Built on names every library the page ships (QA 0.4.0 N5: ProseMirror, the note editor, was missing; MIT
// asks for its notice): each package client/ imports has a row, Malachite's own (credits.ts) or the kit's.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { CREDITS, SHIPPED } from "../client/credits.ts";

// the kit's rows (paperboat-ui's about.ts: Built on adds them after Malachite's), by the packages they stand for
const KIT: Record<string, string> = {
  react: "React",
  "react-dom": "React",
  "@xyflow/react": "@xyflow/react",
  "@codemirror/": "CodeMirror, Lezer",
  "@lezer/": "CodeMirror, Lezer",
  uplot: "uPlot",
  katex: "KaTeX",
  "smol-toml": "smol-toml",
};

function imported(dir: string): Set<string> {
  const out = new Set<string>();
  for (const e of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!e.isFile() || !/\.tsx?$/.test(e.name)) continue;
    for (const m of fs
      .readFileSync(path.join(e.parentPath, e.name), "utf8")
      .matchAll(/(?:from|import)\s+"([^".][^"]*)"/g))
      out.add(/^(@[^/]+\/[^/]+|[^/]+)/.exec(m[1])![1]);
  }
  return out;
}

test("Built on has a row for every library the page imports, ProseMirror among them, with its licence", () => {
  const names = [...CREDITS.map(([n]) => n), ...Object.values(KIT)];
  const pm = CREDITS.find(([n]) => n === "ProseMirror");
  assert.ok(pm, `ProseMirror in Built on: ${names.join(", ")}`);
  assert.equal(pm[2], "MIT");
  const missing = [...imported(new URL("../client", import.meta.url).pathname)]
    .filter((p) => !p.startsWith("@paperboatlab/"))
    .filter((p) => {
      const own = SHIPPED.find(([, pkgs]) =>
        pkgs.some((x) => (x.endsWith("*") ? p.startsWith(x.slice(0, -1)) : p === x)),
      );
      const kit = Object.entries(KIT).find(([k]) => (k.endsWith("/") ? p.startsWith(k) : p === k));
      return !(own && names.includes(own[0][0])) && !(kit && names.includes(kit[1]));
    });
  assert.deepEqual(missing, [], "libraries with no row in About › Built on");
  // the licence each row says is the packages' own
  for (const [[name, , licence], pkgs] of SHIPPED)
    for (const p of pkgs.flatMap((x) =>
      x.endsWith("*") ? fs.readdirSync("node_modules").filter((d) => d.startsWith(x.slice(0, -1))) : [x],
    ))
      assert.equal(
        JSON.parse(fs.readFileSync(path.join("node_modules", p, "package.json"), "utf8")).license,
        licence,
        `${name}: ${p}`,
      );
});
