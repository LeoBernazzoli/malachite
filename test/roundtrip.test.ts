// The one-mode editor's golden rule (malachite#142): a note opened and saved unchanged is the same file, byte for
// byte. Over every .md in paperboat-examples (PAPERBOAT_EXAMPLES_DIR, as CI checks it out) and over test/roundtrip/,
// the hard cases kept here so the rule is checked without a checkout too. An edit rewrites only the block it touched.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { EditorState } from "prosemirror-state";
import { parse, schema, serialize, sourceOf } from "../client/editor/markdown.ts";

const mdFiles = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  if (e.name === ".git" || e.name === "node_modules") return [];
  const p = path.join(dir, e.name);
  return e.isDirectory() ? mdFiles(p) : e.name.endsWith(".md") ? [p] : [];
});
const roundTrip = (files: string[]) => {
  assert.ok(files.length, "no .md files found");
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8"), doc = parse(text);
    doc.check();   // a valid document of the schema
    assert.equal(serialize(doc), text, `${f}: saved unchanged, it must be the same bytes`);
  }
};

test("golden: test/roundtrip/*.md open and save unchanged, byte for byte", () => {
  roundTrip(mdFiles(new URL("roundtrip", import.meta.url).pathname));
});

const examples = process.env.PAPERBOAT_EXAMPLES_DIR;
test("golden: every .md in paperboat-examples opens and saves unchanged, byte for byte", { skip: !examples && "no paperboat-examples checkout (set PAPERBOAT_EXAMPLES_DIR)" }, () => {
  roundTrip(mdFiles(examples!));
});

test("what the schema can't hold is a raw block, kept as written", () => {
  const text = "# T\n\n| a | b |\n| - | -: |\n| 1 | 2 |\n<!-- table widths: 4 auto -->\n\n<div>x</div>\n\n[ref]: https://example.com\n";
  const doc = parse(text), kinds: string[] = [];
  doc.forEach((n) => kinds.push(n.type.name));
  assert.deepEqual(kinds, ["heading", "raw", "raw", "raw", "raw"]);
  assert.equal(serialize(doc), text);
});

test("$$ … $$ is one math block, blank lines inside and all", () => {
  const doc = parse("Before\n\n$$\na = b\n\nc = d\n$$\n\nAfter\n");
  assert.deepEqual(doc.content.content.map((n) => n.type.name), ["paragraph", "math_block", "paragraph"]);
  assert.equal(doc.child(1).textContent, "a = b\n\nc = d");
});

test("an edit rewrites the block it touched; every other byte stays", () => {
  const text = "---\ntags: [a]\n---\n# Title\n\nFirst   paragraph,  spaced *oddly*.\n\n\n* a star list\n* kept\n\nThird with [[a link]] and $x^2$.\n";
  const doc = parse(text);
  const state = EditorState.create({ schema, doc });
  // type into the last paragraph: its end, before the gap
  let end = 0; doc.forEach((n, off, i) => { if (i === doc.childCount - 1) end = off + n.nodeSize - 1; });
  const next = state.apply(state.tr.insertText(" More.", end)).doc;
  assert.equal(sourceOf(next.child(0)), "# Title", "untouched blocks keep their source");
  assert.equal(sourceOf(next.lastChild!), null, "the edited block has none");
  assert.equal(serialize(next), "---\ntags: [a]\n---\n# Title\n\nFirst   paragraph,  spaced *oddly*.\n\n\n* a star list\n* kept\n\nThird with [[a link]] and $x^2$. More.\n");
});

/** The note's text after typing `more` at the end of its block number `k` (0-based). */
function typeInto(text: string, k: number, more = " More.") {
  const doc = parse(text), state = EditorState.create({ schema, doc });
  let end = 0; doc.forEach((n, off, i) => { if (i === k) end = off + n.nodeSize - 1; });
  // the end of the block's last textblock: step inside its closing tokens
  const $end = state.doc.resolve(end);
  let pos = end; for (let d = $end.depth; d >= 0; d--) { const at = state.doc.resolve(pos); if (at.parent.inlineContent) break; pos--; }
  return serialize(state.apply(state.tr.insertText(more, pos)).doc);
}

test("an edited block keeps Malachite's syntax exactly: links, embeds, math, footnotes, task boxes, reference links, escapes", () => {
  const cases: [string, string][] = [
    ["See [[Pump notes#Curve|the curve]] and [[a link]].\n", "See [[Pump notes#Curve|the curve]] and [[a link]]. More.\n"],
    ["An embed ![[mix.psf]] inline.\n", "An embed ![[mix.psf]] inline. More.\n"],
    ["Math $x^2$ and $\\frac{a}{b}$, money \\$5.\n", "Math $x^2$ and $\\frac{a}{b}$, money \\$5. More.\n"],
    ["A footnote[^1] here.\n\n[^1]: the note.\n", "A footnote[^1] here. More.\n\n[^1]: the note.\n"],
    ["- [ ] to do\n- [x] done\n", "- [ ] to do\n- [x] done More.\n"],
    ["See [the second][ref2] and [ref].\n\n[ref]: https://a.b\n[ref2]: https://c.d\n", "See [the second][ref2] and [ref]. More.\n\n[ref]: https://a.b\n[ref2]: https://c.d\n"],
    ["Snake_case, a \\* star, *em* and **strong**.\n", "Snake_case, a \\* star, *em* and **strong**. More.\n"],
    ["* star list\n* two\n", "* star list\n* two More.\n"],
    ["3) three\n4) four\n", "3) three\n4) four More.\n"],
  ];
  for (const [text, want] of cases) assert.equal(typeInto(text, 0), want, JSON.stringify(text));
});

test("an edited block changes only what was typed: code spans with $, brackets in a link's text, line breaks, list numbers", () => {
  const cases: [string, string][] = [
    ["A `price $5 and ` then $x$ and `$y$` code.\n", "A `price $5 and ` then $x$ and `$y$` code. More.\n"],
    ["Costs $5 and `x$` here, `price $5 and `$`.\n", "Costs $5 and `x$` here, `price $5 and `$`. More.\n"],
    ["See [a [b]](c) and [x](y \"t\").\n", "See [a [b]](c) and [x](y \"t\"). More.\n"],
    ["line one\nline two\n", "line one\nline two More.\n"],
    ["hard  \nbreak and\\\nback\n", "hard  \nbreak and\\\nback More.\n"],
    ["- item\n  continued\n", "- item\n  continued More.\n"],
    ["> quote\n> second\n", "> quote\n> second More.\n"],
    ["1. a\n1. b\n1. c\n", "1. a\n1. b\n1. c More.\n"],
    ["8. a\n9. b\n10. c\n", "8. a\n9. b\n10. c More.\n"],
  ];
  for (const [text, want] of cases) assert.equal(typeInto(text, 0), want, JSON.stringify(text));
});

test("a lone \\r ends a line, as markdown-it counts it: no throw, the same bytes", () => {
  for (const text of ["a\rb", "# T\r\rpara\r", "x\r\n\ry\n\rz"]) assert.equal(serialize(parse(text)), text, JSON.stringify(text));
});

test("an edited block in a CRLF file is written with CRLF", () => {
  assert.equal(typeInto("# T\r\n\r\n- a\r\n- b\r\n\r\nlast\r\n", 1), "# T\r\n\r\n- a\r\n- b More.\r\n\r\nlast\r\n");
  assert.equal(typeInto("# T\r\n\r\nlast\r\n", 1), "# T\r\n\r\nlast More.\r\n");
});

test("a file with no front matter, no final newline, CRLF lines, or nothing at all round-trips", () => {
  for (const text of ["", "\n\n", "no newline at the end", "a\r\nb\r\n\r\n- c\r\n", "﻿---\r\nk: v\r\n---\r\nbody\r\n"]) assert.equal(serialize(parse(text)), text, JSON.stringify(text));
});
