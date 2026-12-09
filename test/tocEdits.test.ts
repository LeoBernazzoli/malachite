// A note's toctree lines changed as text (client/tocEdits.ts): lines counted in the body, past the front matter.
import assert from "node:assert/strict";
import { test } from "node:test";
import { toctreeLines } from "../shared/reader/contents.ts";
import { split } from "../shared/frontmatter.ts";
import {
  appendLine,
  bodyStart,
  insertLine,
  lineFor,
  lineTarget,
  listedIn,
  moveLine,
  removeLine,
  names,
  setTarget,
  targetFor,
} from "../client/tocEdits.ts";
import { contents } from "../shared/reader/contents.ts";

const NOTE =
  "---\ntitle: Stations\n---\n# Stations\n\n```toctree\n[[what]]\n[[wiring|Wiring]]\n[[calibration#top]]\n```\n";
const lines = (t: string) => toctreeLines(split(t).body).map((l) => l.text);
const at = (t: string, target: string) => toctreeLines(split(t).body).find((l) => l.target === target)!.line;

test("a line by its place in the body: changed (label and part kept), removed, put before or after another", () => {
  assert.equal(bodyStart(NOTE), 3);
  assert.equal(bodyStart("# x\n"), 0);
  assert.equal(lineTarget(" [[a/b|B]]"), "a/b");
  assert.equal(lineTarget("not a link"), undefined);
  assert.deepEqual(lines(setTarget(NOTE, at(NOTE, "wiring"), "wiring-a-station")), [
    "[[what]]",
    "[[wiring-a-station|Wiring]]",
    "[[calibration#top]]",
  ]);
  assert.deepEqual(lines(setTarget(NOTE, at(NOTE, "calibration"), "stations/calibration")), [
    "[[what]]",
    "[[wiring|Wiring]]",
    "[[stations/calibration#top]]",
  ]);
  assert.deepEqual(lines(removeLine(NOTE, at(NOTE, "wiring"))), ["[[what]]", "[[calibration#top]]"]);
  assert.deepEqual(lines(insertLine(NOTE, at(NOTE, "what"), "before", "[[first]]"))[0], "[[first]]");
  assert.deepEqual(lines(insertLine(NOTE, at(NOTE, "calibration"), "after", "[[last]]")).at(-1), "[[last]]");
  // a line past the end, or one that is no link, changes nothing
  assert.equal(setTarget(NOTE, 99, "x"), NOTE);
  assert.equal(setTarget(NOTE, 0, "x"), NOTE);
});

test("a line moved within its toctree, down and up; Add here's line at the end of the last toctree, or a new one", () => {
  const w = at(NOTE, "what"),
    c = at(NOTE, "calibration");
  assert.deepEqual(lines(moveLine(NOTE, w, c, "after")), ["[[wiring|Wiring]]", "[[calibration#top]]", "[[what]]"]);
  assert.deepEqual(lines(moveLine(NOTE, c, w, "before")), ["[[calibration#top]]", "[[what]]", "[[wiring|Wiring]]"]);
  assert.deepEqual(lines(moveLine(NOTE, w, c, "before")), ["[[wiring|Wiring]]", "[[what]]", "[[calibration#top]]"]);
  assert.equal(moveLine(NOTE, w, w, "after"), NOTE);
  assert.deepEqual(lines(appendLine(NOTE, "[[scratch]]")).at(-1), "[[scratch]]");
  const two = "# x\n\n```toctree\n[[a]]\n```\n\n```py\n```toctree\n```\n\n~~~toctree\n[[b]]\n~~~\nend\n";
  assert.equal(
    appendLine(two, "[[c]]"),
    "# x\n\n```toctree\n[[a]]\n```\n\n```py\n```toctree\n```\n\n~~~toctree\n[[b]]\n[[c]]\n~~~\nend\n",
  );
  assert.equal(appendLine("# x\n", "[[a]]"), "# x\n\n```toctree\n[[a]]\n```\n");
  assert.equal(appendLine("# x", "[[a]]"), "# x\n\n```toctree\n[[a]]\n```\n");
});

test("the line that names a note, gone or not: by its path from the note's folder or the root, or its file name", () => {
  assert.ok(names("wiring", "stations/index.md", "stations/wiring.md"));
  assert.ok(names("stations/wiring", "index.md", "stations/wiring.md"));
  assert.ok(names("Wiring.md", "other/index.md", "stations/wiring.md"));
  assert.ok(!names("a/wiring", "index.md", "stations/wiring.md"));
  assert.ok(!names("wire", "stations/index.md", "stations/wiring.md"));
  assert.equal(lineFor(NOTE, "stations/index.md", "stations/wiring.md"), at(NOTE, "wiring"));
  assert.equal(lineFor(NOTE, "stations/index.md", "stations/x.md"), -1);
  // a note's line: its file name where that finds it, else its path
  assert.equal(
    targetFor("stations/wiring.md", (l) => (l === "wiring" ? "stations/wiring.md" : null)),
    "wiring",
  );
  assert.equal(
    targetFor("stations/index.md", (l) => (l === "index" ? "index.md" : null)),
    "stations/index",
  );
});

test("the note whose toctree lists a note: the start for a chapter, the chapter's index for its notes", () => {
  const body: Record<string, string> = {
    "index.md": "```toctree\n[[a/index]]\n```\n",
    "a/index.md": "```toctree\n[[x]]\n```\n",
  };
  const c = contents({
    notes: ["index.md", "a/index.md", "a/x.md", "b.md"].map((path) => ({ path, title: path })),
    body: (p) => body[p] ?? "",
    resolve: (l, from) => (l === "a/index" ? "a/index.md" : l === "x" && from === "a/index.md" ? "a/x.md" : null),
  });
  assert.equal(listedIn(c, "a/index.md"), "index.md");
  assert.equal(listedIn(c, "a/x.md"), "a/index.md");
  assert.equal(listedIn(c, "b.md"), null);
  assert.equal(listedIn(null, "a/x.md"), null);
});
