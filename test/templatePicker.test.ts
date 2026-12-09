// New note from a template (malachite#204; new-note-template-p7-3a9f.html, approved 2026-12-07): what the picker lists.
// GET /api/templates gives each installed template add-on with its package (`paperboat addon list template`: its owner),
// that package's version and the hub it came from (`paperboat package list`), and each note with a look at how it starts
// (its properties but the note's own, then its first lines). A CLI that can't say leaves the package unknown, never the
// templates unlisted. And the dialog's words: a group's head, the foot, the filter, the name prompt's note.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Control } from "../server/control.ts";
import { serve } from "../server/main.ts";
import {
  NO_TEMPLATES,
  templateAskNote,
  templateCount,
  templateFoot,
  templateGroup,
  templateRows,
} from "../client/templateWords.ts";

const tmp = (p: string) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), p)));

test("GET /api/templates: each template add-on with its package, version and hub, each note with a look at how it starts", async () => {
  const home = tmp("tplpick-home-"),
    dir = tmp("tplpick-hub-"),
    bin = path.join(tmp("tplpick-bin-"), "paperboat");
  fs.writeFileSync(
    bin,
    `#!/usr/bin/env node
const args = process.argv.slice(2).filter((x) => x !== "--json");
if (args.join(" ") === "addon list template") console.log(JSON.stringify([{ kind: "template", name: "labnotes", owner: "labnotes", owners: ["labnotes"] },
  { kind: "template", name: "pumps", owner: "mytools", owners: ["mytools"] }, { kind: "template", name: "loose-one", owner: "loose", owners: [] }]));
else if (args.join(" ") === "package list") console.log(JSON.stringify([{ name: "labnotes", version: "0.2.0", hub: null }, { name: "mytools", version: "0.3.0", hub: "Pump study" }]));
else { console.error("no"); process.exit(2); }
`,
    { mode: 0o755 },
  );
  const put = (f: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(home, "templates", f)), { recursive: true });
    fs.writeFileSync(path.join(home, "templates", f), text);
  };
  put(
    "labnotes/run.md",
    "---\nid: n_template\ncreated: 2026-01-01T00:00:00Z\nauthor: Mara Lind\ntags: [run, pump]\nkind: experiment\n---\n# Run log\n\nSetpoint:\n\nResult:\n\n\n",
  );
  put(
    "labnotes/plan.md",
    "# Experiment plan\n\n" + Array.from({ length: 20 }, (_, i) => `line ${i}`).join("\n") + "\n",
  );
  put("pumps/sizing.md", "# Pump sizing\n");
  put("loose-one/x.md", "Just a line\n");
  const was = { home: process.env.PAPERBOAT_HOME, bin: process.env.PAPERBOAT_BIN };
  process.env.PAPERBOAT_HOME = home;
  process.env.PAPERBOAT_BIN = bin;
  const { server } = serve(dir, 0, new Control(path.join(dir, "none.sock"), false));
  await new Promise((r) => server.once("listening", r));
  const get = () =>
    fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api/templates`).then((r) => r.json());
  try {
    const l = await get();
    assert.deepEqual(
      l.map((t: { name: string; package: string | null; version: string | null; hub: string | null }) => [
        t.name,
        t.package,
        t.version,
        t.hub,
      ]),
      [
        ["labnotes", "labnotes", "0.2.0", null],
        ["loose-one", null, null, null],
        ["pumps", "mytools", "0.3.0", "Pump study"],
      ],
    );
    const lab = l.find((t: { name: string }) => t.name === "labnotes");
    assert.deepEqual(
      lab.notes.map((n: { file: string; title: string }) => [n.file, n.title]),
      [
        ["plan.md", "Experiment plan"],
        ["run.md", "Run log"],
      ],
    );
    // its properties but the note's own (id, created, author), then its first lines, the blank ones at its end left
    assert.equal(lab.notes[1].look, "tags: run, pump · kind: experiment\n# Run log\n\nSetpoint:\n\nResult:");
    assert.equal(lab.notes[0].look.split("\n").length, 8, "a look: its first lines");
    // the look leaves out what the new note won't take: its id, time, author, title and seal
    const { lookOf } = await import("../server/templates.ts");
    assert.equal(
      lookOf(
        '---\nid: n_x\ntitle: Run log\nsealed: "2026-01-01T00:00:00Z"\nsealed_by: Mara\nhash: "sha256:00"\nauthor: Mara\ntags: [run]\n---\n# Run log\n',
      ),
      "tags: run\n# Run log",
    );

    // the CLI can't say: the templates still, their package unknown
    process.env.PAPERBOAT_BIN = path.join(home, "no-such-paperboat");
    assert.deepEqual(
      (await get()).map((t: { name: string; package: string | null }) => [t.name, t.package]),
      [
        ["labnotes", null],
        ["loose-one", null],
        ["pumps", null],
      ],
    );
  } finally {
    server.close();
    for (const [k, v] of [
      ["PAPERBOAT_HOME", was.home],
      ["PAPERBOAT_BIN", was.bin],
    ] as const)
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  }
});

test("the picker's words: a group's head, the foot, the filter, the name prompt's note, and why the item is greyed", () => {
  const lab = {
    name: "labnotes",
    package: "labnotes",
    version: "0.2.0",
    hub: null,
    notes: [
      { file: "run.md", title: "Run log", look: "" },
      { file: "plan.md", title: "Experiment plan", look: "" },
    ],
  };
  const mine = {
    name: "pumps",
    package: "mytools",
    version: "0.3.0",
    hub: "Pump study",
    notes: [{ file: "sizing.md", title: "Pump sizing", look: "" }],
  };
  const loose = {
    name: "loose-one",
    package: null,
    version: null,
    hub: null,
    notes: [{ file: "x.md", title: "Just a line", look: "" }],
  };
  assert.equal(templateGroup(lab), "labnotes 0.2.0");
  assert.equal(templateGroup(mine), "mytools 0.3.0 · from hub Pump study");
  assert.equal(templateGroup(loose), "loose-one");
  assert.equal(templateFoot([lab, mine, loose]), "4 templates from 3 packages · in every hub");
  assert.equal(templateFoot([mine]), "1 template from 1 package · in every hub");

  // the rows, by group; the filter finds a title, a file or a package
  assert.deepEqual(
    templateRows([lab, mine], "").map((r) => [r.group, r.title]),
    [
      ["labnotes 0.2.0", "Run log"],
      ["labnotes 0.2.0", "Experiment plan"],
      ["mytools 0.3.0 · from hub Pump study", "Pump sizing"],
    ],
  );
  assert.deepEqual(
    templateRows([lab, mine], "sizing").map((r) => r.title),
    ["Pump sizing"],
  );
  assert.deepEqual(
    templateRows([lab, mine], "MYTOOLS").map((r) => r.title),
    ["Pump sizing"],
  );
  assert.deepEqual(
    templateRows([lab, mine], "plan.md").map((r) => r.title),
    ["Experiment plan"],
  );
  assert.equal(templateRows([lab, mine], "").find((r) => r.title === "Pump sizing")!.key, "pumps/sizing.md");

  // said as the name is typed: the file it becomes, as the server names it
  assert.equal(
    templateAskNote("runs", lab, "Run log", "Pump 3 at 40 %"),
    "In runs/ as pump-3-at-40.md. Its properties and body come from labnotes' Run log; it gets its own id.",
  );
  assert.equal(
    templateAskNote("runs", lab, "Run log", ""),
    "In runs/ as untitled.md. Its properties and body come from labnotes' Run log; it gets its own id.",
  );
  assert.equal(
    templateAskNote("", { ...lab, package: "control" }, "Plan", "Größe Ölpumpe"),
    "At the top of the hub as größe-ölpumpe.md. Its properties and body come from control's Plan; it gets its own id.",
  );
  assert.equal(NO_TEMPLATES, "no templates: Make a package from these… makes some");
  // on New note's caret: how many
  assert.equal(templateCount([lab, mine, loose]), "4 templates");
  assert.equal(templateCount([mine]), "1 template");
});
