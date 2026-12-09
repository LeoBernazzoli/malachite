// What an embed of a note, a CSV or a Modelica file shows (malachite#104).
import assert from "node:assert/strict";
import { test } from "node:test";
import { csvRows, headings, modelica, section } from "../client/embedContent.ts";

const NOTE =
  "# E1\n\nIntro.\n\n## Result\n\nIt held.\n\n### Figures\n\n85.6°\n\n```md\n## Not a heading\n```\n\n## Next ##\n\nE2.\n";

test("a note's section: under its heading (any case), down to the next as high; none in code", () => {
  assert.deepEqual(
    headings(NOTE).map((h) => `${h.level} ${h.text}`),
    ["1 E1", "2 Result", "3 Figures", "2 Next"],
  );
  assert.equal(
    section(NOTE, "result"),
    "## Result\n\nIt held.\n\n### Figures\n\n85.6°\n\n```md\n## Not a heading\n```",
  );
  assert.equal(section(NOTE, "Figures"), "### Figures\n\n85.6°\n\n```md\n## Not a heading\n```");
  assert.equal(section(NOTE, " next "), "## Next ##\n\nE2.");
  assert.equal(section(NOTE, "Not a heading"), null);
  assert.equal(section("no headings", "x"), null);
});

test("a CSV's first rows and how many", () => {
  assert.deepEqual(csvRows('t,"a b"\r\n0,1\n1,2\n\n2,3\n', 2), {
    head: ["t", "a b"],
    rows: [
      ["0", "1"],
      ["1", "2"],
    ],
    count: 3,
  });
  assert.deepEqual(csvRows(""), { head: [], rows: [], count: 0 });
});

test("a Modelica file: its class, kind, description and package; the classes inside; a word in a string isn't one", () => {
  const pkg = `within Lab;\n/* model Hidden */\npackage Furuta "Bench 3: a model of the rig" // model Nope\n  model Pendulum "the arm"\n    parameter Real m = 1;\n  end Pendulum;\n  partial block Base end Base;\n  model Rig\n    extends Pendulum;\n  end Rig;\n  model Pendulum end Pendulum;\nend Furuta;\n`;
  assert.deepEqual(modelica(pkg), {
    kind: "package",
    name: "Furuta",
    within: "Lab",
    description: "Bench 3: a model of the rig",
    classes: [
      { kind: "model", name: "Pendulum" },
      { kind: "block", name: "Base" },
      { kind: "model", name: "Rig" },
    ],
  });
  assert.deepEqual(modelica('model Decay "x falls"\n  Real x(start = 1);\nequation\n  der(x) = -x;\nend Decay;'), {
    kind: "model",
    name: "Decay",
    description: "x falls",
    classes: [],
  });
  assert.equal(modelica("// nothing here\n"), null);
});
