// The quick diagram's file: a .diagram.svg written and read back byte for byte, its metadata one
// line per shape, its own style following the reader's dark mode; a shape's height follows its text; align and
// distribute; a Mermaid flowchart converted; the next free name beside the note.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  GRID,
  SIZE,
  align,
  diagramPath,
  distribute,
  fromMermaid,
  fromSvg,
  heightFor,
  textWidth,
  toSvg,
  wrap,
  type Diagram,
} from "../shared/diagram.ts";

// the heights are the ones the text needs: a decision with three lines is taller than one with one
const D: Diagram = {
  shapes: [
    { id: "n1", kind: "box", x: 0, y: 0, w: 120, h: 44, text: "Zero check" },
    { id: "n2", kind: "dec", x: 200, y: 64, w: 128, h: 128, text: "Overshoot under 10 % & <ok>?" },
    { id: "n3", kind: "label", x: 0, y: 160, w: 110, h: 28, text: 'a "note"' },
  ],
  arrows: [
    { from: "n1", to: "n2", text: "yes" },
    { from: "n2", to: "n3", text: "" },
  ],
};

test("saved and read back, the file is byte for byte the same", () => {
  const svg = toSvg(D);
  assert.deepEqual(fromSvg(svg), D);
  assert.equal(toSvg(fromSvg(svg)!), svg);
  const empty = toSvg({ shapes: [], arrows: [] });
  assert.equal(toSvg(fromSvg(empty)!), empty);
});

test("the file is a picture: SVG with its own light and dark style, its data one line per shape", () => {
  const svg = toSvg(D);
  assert.match(
    svg,
    /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="-16 -16 360 224" width="360" height="224">/,
  );
  assert.match(svg, /<style>[\s\S]*@media \(prefers-color-scheme: dark\)[\s\S]*<\/style>/);
  const meta = /<metadata id="malachite-diagram">\n([\s\S]*?)\n<\/metadata>/.exec(svg)![1].split("\n");
  assert.equal(meta.filter((l) => l.includes('"kind"')).length, 3, "a line per shape");
  assert.equal(meta.filter((l) => l.includes('"from"')).length, 2, "a line per arrow");
  assert.ok(!/[<&]/.test(meta.join("")), "no markup in the metadata: it is JSON as written");
  assert.match(svg, /<tspan x="264">Overshoot<\/tspan>/);
  assert.match(svg, /&amp; &lt;ok&gt;\?/, "the text escaped in the picture");
  assert.match(
    svg,
    /<path class="w" d="M120 22H160V128H200" marker-end="url\(#ah\)"\/><text class="wl" x="160" y="16">yes<\/text>/,
  );
  assert.equal(fromSvg('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>'), null, "a plain SVG has no diagram");
  assert.equal(fromSvg('<svg><metadata id="malachite-diagram">{oops</metadata></svg>'), null);
});

test("a newline in a shape's text is a line of its own, and every line wraps", () => {
  assert.deepEqual(wrap("one\ntwo", 120), ["one", "two"]);
  assert.deepEqual(wrap("one\n\ntwo", 120), ["one", "", "two"], "an empty line stays a line");
  assert.deepEqual(wrap("one\n", 120), ["one", ""], "a line break at the end is a line");
  assert.deepEqual(wrap("", 120), [""], "no text: no line");
  assert.deepEqual(wrap("a b c d e f g h i j k l m n o p", 120), ["a b c d e f g h", "i j k l m n o p"]);
  assert.deepEqual(wrap("one two\nthree four", 80), ["one two", "three", "four"], "each line wraps for itself");
});

test("a shape's height follows its text: more lines, a taller shape, and back to the kind's own height", () => {
  assert.equal(heightFor("box", "One line", 120), SIZE.box[1], "a box's own height");
  assert.equal(heightFor("box", "One line\nSecond line", 120), 56, "two lines: taller");
  assert.equal(heightFor("box", "One\nTwo\nThree", 120), 72);
  assert.equal(heightFor("box", "", 120), SIZE.box[1], "no text: the kind's own height");
  assert.equal(heightFor("label", "One line", 110), SIZE.label[1], "a label's own height");
  assert.ok(heightFor("label", "One\nTwo", 110) > SIZE.label[1], "a label with two lines is taller");
  assert.equal(heightFor("dec", "One line", 128), SIZE.dec[1], "a decision's own height");
  assert.ok(heightFor("dec", "One\nTwo", 128) > SIZE.dec[1], "a decision with two lines is taller");
  // a decision's text sits in a diamond, which narrows towards its top and bottom: it needs more room
  assert.ok(
    heightFor("dec", "One\nTwo", 128) > heightFor("box", "One\nTwo", 128),
    "a decision grows faster than a box",
  );
  for (const kind of ["box", "dec", "label"] as const)
    for (const text of ["", "one", "one\ntwo", "one\ntwo\nthree", "one\ntwo\nthree\nfour"]) {
      const h = heightFor(kind, text, 120);
      assert.ok(h >= SIZE[kind][1], `${kind}: never smaller than its own height`);
      assert.ok(h === SIZE[kind][1] || h % GRID === 0, `${kind}: on the grid`);
    }
  assert.equal(textWidth("box", 120), 120, "a box's text may use its width");
  assert.ok(textWidth("dec", 128) < 128, "a decision's text is narrower, to stay inside the diamond");
});

test("a shape with several lines: saved and read back, the lines and the height", () => {
  const d: Diagram = {
    shapes: [
      { id: "n1", kind: "box", x: 0, y: 0, w: 120, h: 44, text: "First line\nSecond line" },
      { id: "n2", kind: "dec", x: 200, y: 0, w: 128, h: 72, text: "Too high?\nNot too high" },
    ],
    arrows: [],
  };
  const svg = toSvg(d);
  const back = fromSvg(svg)!;
  assert.equal(back.shapes[0].text, "First line\nSecond line", "the newline kept");
  assert.equal(back.shapes[0].h, 56, "the height the text needs");
  assert.equal(back.shapes[1].h, heightFor("dec", "Too high?\nNot too high", 128));
  assert.equal(toSvg(back), svg, "byte for byte");
  assert.match(
    svg,
    /<text y="25"><tspan x="60">First line<\/tspan><tspan x="60" dy="15">Second line<\/tspan><\/text>/,
    "a line each",
  );
  assert.match(svg, /<rect class="s" x="0" y="0" width="120" height="56" rx="6"\/>/, "the shape drawn taller");
});

test("align and distribute", () => {
  const ids = ["n1", "n2", "n3"];
  assert.deepEqual(
    align(D, ids, "left").shapes.map((n) => n.x),
    [0, 0, 0],
  );
  assert.deepEqual(
    align(D, ids, "right").shapes.map((n) => n.x + n.w),
    [328, 328, 328],
  );
  assert.deepEqual(
    align(D, ids, "vcenter").shapes.map((n) => n.y + n.h / 2),
    [96, 96, 96],
  );
  assert.deepEqual(align(D, ["n1"], "top"), D, "one shape: nothing to align");
  const spread = distribute({ ...D, shapes: D.shapes.map((n, i) => ({ ...n, y: [0, 10, 300][i], h: 40 })) }, ids, "y");
  assert.deepEqual(
    spread.shapes.map((n) => n.y),
    [0, 150, 300],
  );
});

test("a Mermaid flowchart becomes a drawing", () => {
  const d = fromMermaid(`flowchart LR
  Z[Zero check] --> F[Fill to the setpoint]
  F --> S[Step and record 120 s]
  S --> C{Overshoot under 10 %?}
  C -- yes --> N[Next step]
  C -- no --> G[Retune the gains in sweep.jl]
  G --> S`)!;
  assert.deepEqual(
    d.shapes.map((n) => [n.id, n.kind, n.text]),
    [
      ["Z", "box", "Zero check"],
      ["F", "box", "Fill to the setpoint"],
      ["S", "box", "Step and record 120 s"],
      ["C", "dec", "Overshoot under 10 %?"],
      ["N", "box", "Next step"],
      ["G", "box", "Retune the gains in sweep.jl"],
    ],
  );
  assert.deepEqual(
    d.arrows.map((a) => `${a.from}>${a.to}:${a.text}`),
    ["Z>F:", "F>S:", "S>C:", "C>N:yes", "C>G:no", "G>S:"],
  );
  assert.deepEqual(
    d.shapes.map((n) => n.x),
    [0, 176, 352, 528, 704, 704],
    "columns, left to right; the loop back left out",
  );
  assert.equal(new Set(d.shapes.map((n) => `${n.x},${n.y}`)).size, 6, "no two on the same spot");
  assert.equal(fromMermaid("sequenceDiagram\n A->>B: hi"), null);
});

test("the next free name, beside the note", () => {
  const taken = new Set(["notes/diagrams/tank-1.diagram.svg"]);
  assert.equal(
    diagramPath("notes/tank.md", (p) => taken.has(p)),
    "notes/diagrams/tank-2.diagram.svg",
  );
  assert.equal(
    diagramPath("top.md", () => false),
    "diagrams/top-1.diagram.svg",
  );
});

test("a note named with spaces, parentheses, % or other letters gets an image line every reader parses", async () => {
  const { marked } = await import("marked");
  const { linkPath, backupPath } = await import("../shared/diagram.ts");
  // the kit's embed line (livePreview.ts EMBED_MD), which draws the picture in its editor
  const EMBED_MD = /^\s*!\[([^\]]*)\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)\s*$/;
  for (const note of [
    "notes/Tank run (v2).md",
    "notes/Café 水位.md",
    "notes/50% done.md",
    "notes/a<b>.md",
    "notes/Q&A #2?.md",
  ]) {
    const p = diagramPath(note, () => false),
      rel = p.slice("notes/".length),
      line = `![Diagram](${linkPath(rel)})`;
    const img = /<img src="([^"]*)"/.exec(marked.parse(line, { async: false }) as string);
    assert.ok(img, `${note}: an image in CommonMark: ${line}`);
    assert.equal(decodeURIComponent(img![1].replace(/&amp;/g, "&")), rel, `${note}: its path`);
    assert.equal(decodeURIComponent(EMBED_MD.exec(line)![2]), rel, `${note}: the kit's editor draws it`);
  }
  assert.equal(linkPath("diagrams/Tank run (v2)-1.diagram.svg"), "diagrams/Tank%20run%20%28v2%29-1.diagram.svg");
  assert.equal(linkPath("diagrams/Café-1.diagram.svg"), "diagrams/Café-1.diagram.svg", "other letters as they are");
  assert.equal(
    backupPath("notes/diagrams/tank-1.diagram.svg", new Date("2026-11-30T09:05:07Z")),
    "notes/diagrams/tank-1.backup-20261130-090507.svg",
  );
});

test("a file from someone else: impossible numbers clamped, self, dangling and repeated arrows dropped, control characters gone", () => {
  const meta = (j: unknown) =>
    `<svg xmlns="http://www.w3.org/2000/svg"><metadata id="malachite-diagram">${JSON.stringify(j)}</metadata></svg>`;
  const d = fromSvg(
    meta({
      shapes: [
        { id: "a", kind: "box", x: -1e308, y: 5, w: -5, h: 1e308, text: "A\u0001\u0007b\u001F" },
        { id: "b", kind: "nope", x: "3", y: null, w: Infinity, text: 7 },
        { id: "a", kind: "dec", x: 0, y: 0, w: 1, h: 1, text: "the same id again" },
        null,
        3,
        { kind: "box" },
      ],
      arrows: [
        { from: "a", to: "a" },
        { from: "a", to: "b", text: "go\u0000" },
        { from: "a", to: "b" },
        { from: "a", to: "zz" },
        null,
      ],
    }),
  )!;
  assert.deepEqual(d.shapes, [
    { id: "a", kind: "box", x: -100000, y: 5, w: 8, h: 44, text: "Ab" },
    { id: "b", kind: "box", x: 0, y: 0, w: 120, h: 44, text: "7" },
  ]);
  assert.deepEqual(d.arrows, [{ from: "a", to: "b", text: "go" }]);
  const svg = toSvg({
    shapes: [{ id: "n1", kind: "box", x: 0, y: 0, w: 120, h: 44, text: "bell\u0007 tab\u000B" }],
    arrows: [],
  });
  assert.ok(
    !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(svg),
    "no control characters in the file: it stays valid XML",
  );
  assert.match(svg, /<tspan x="60">bell tab<\/tspan>/);
  assert.equal(
    fromSvg(meta({ shapes: {}, arrows: "x" }))!.shapes.length,
    0,
    "a list that isn't one: nothing, not an error",
  );
});

test("a file with too many shapes: the first 5000 read, marked to open view-only; a huge one is still written without a stack overflow", async () => {
  const { MAX_SHAPES } = await import("../shared/diagram.ts");
  const many = (n: number) => ({
    shapes: Array.from({ length: n }, (_, i) => ({
      id: `n${i}`,
      kind: "box" as const,
      x: i * 8,
      y: -i,
      w: 120,
      h: 44,
      text: "",
    })),
    arrows: [],
  });
  const d = fromSvg(toSvg(many(MAX_SHAPES + 1)))!;
  assert.equal(d.shapes.length, MAX_SHAPES);
  assert.equal(d.over, MAX_SHAPES + 1, "how many the file has, for the view-only note");
  assert.equal(fromSvg(toSvg(many(MAX_SHAPES)))!.over, undefined, "at the cap: editable");
  const big = toSvg(many(200_000)); // the spread into Math.min threw RangeError here
  assert.match(big.slice(0, 200), /viewBox="-16 -200015 1600144 200075"/);
  assert.deepEqual(
    align(many(3), ["n0", "n1", "n2"], "top").shapes.map((n) => n.y),
    [-2, -2, -2],
  );
});
