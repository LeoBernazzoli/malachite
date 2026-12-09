// Data tables take the kit's .table (paperboat-ui#169): a CSV's rows and a subsystem's parameters; only a Markdown
// table in a note keeps the note's own grid.
import assert from "node:assert/strict";
import fs from "node:fs";
import module from "node:module";
import path from "node:path";
import { test } from "node:test";

const ROOT = process.cwd(); // npm test runs here
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("a CSV's rows and a subsystem's parameters are the kit's .table, dense", () => {
  const ui = fs.readFileSync(
    module.createRequire(path.join(ROOT, "package.json")).resolve("@paperboatlab/ui/ui.css"),
    "utf8",
  );
  assert.match(ui, /\.table \{/);
  assert.match(ui, /\.table\.dense th, \.table\.dense td \{/);
  assert.match(read("client/EmbedCards.tsx"), /<div className="csvrows">\s*<table className="table dense mono">/);
  assert.match(read("client/FlowCard.tsx"), /<table className="pss-mask table dense"/);
  const css = read("client/app.css");
  assert.doesNotMatch(css, /\.csvrows (table|th|td)\b|\.pss-mask (th|td)\b/, "no table style of malachite's own");
  assert.match(css, /\.doc table:not\(\.table\)/, "the note's Markdown grid leaves the kit's tables alone");
});
