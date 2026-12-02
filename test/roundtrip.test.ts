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
  const out = serialize(next);
  assert.ok(out.startsWith("---\ntags: [a]\n---\n# Title\n\nFirst   paragraph,  spaced *oddly*.\n\n\n* a star list\n* kept\n\n"), out);
  assert.ok(out.endsWith(" More.\n"), out);
});

test("a file with no front matter, no final newline, CRLF lines, or nothing at all round-trips", () => {
  for (const text of ["", "\n\n", "no newline at the end", "a\r\nb\r\n\r\n- c\r\n", "﻿---\r\nk: v\r\n---\r\nbody\r\n"]) assert.equal(serialize(parse(text)), text, JSON.stringify(text));
});
