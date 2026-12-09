// Files in contents order (malachite#378): the tree's rows as the contents walk them, ghost rows for the lines to no
// note, the other-page tag and the warnings on index rows (client/treeOrder.ts), on the mockup's hub.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FileEntry } from "@paperboatlab/ui/files";
import { contents } from "../shared/reader/contents.ts";
import { hasToctree, inContentsOrder, ordered } from "../client/treeOrder.ts";

/** The mockup's hub, Pump rig guide: its files and its toctrees. */
const TOC: Record<string, string[]> = {
  "index.md": ["getting-started/index", "stations/index", "reference", "appendix/glossary"],
  "getting-started/index.md": ["install", "first-run", "install"],
  "stations/index.md": ["what-a-station-is", "placing-blocks", "wiring", "calibration"],
  "reference/index.md": ["keys", "settings"],
};
const FILES = [
  "index.md",
  "todo.md",
  "logo.png",
  "getting-started/index.md",
  "getting-started/install.md",
  "getting-started/first-run.md",
  "stations/index.md",
  "stations/what-a-station-is.md",
  "stations/placing-blocks.md",
  "stations/wiring-a-station.md",
  "stations/scratch-notes.md",
  "stations/rig.jl",
  "stations/data/pump-curve.csv",
  "reference/index.md",
  "reference/keys.md",
  "reference/settings.md",
  "appendix/glossary.md",
  "appendix/changelog.md",
  "examples/basic-rig.md",
];

const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/") + 1) : "");
function walk(files: string[], toc: Record<string, string[]>) {
  const notes = files.filter((f) => f.endsWith(".md")).map((path) => ({ path, title: path }));
  const has = new Set(notes.map((n) => n.path));
  // as the index resolves a link: a path from the note's folder or the root, else a file name
  const resolve = (l: string, from: string) =>
    [`${dirOf(from)}${l}.md`, `${l}.md`, l].find((p) => has.has(p)) ??
    notes.find((n) => n.path.slice(n.path.lastIndexOf("/") + 1) === `${l}.md`)?.path ??
    null;
  return contents({
    notes,
    body: (p) => (toc[p] ? `# ${p}\n\n\`\`\`toctree\n${toc[p].map((l) => `[[${l}]]`).join("\n")}\n\`\`\`\n` : "# x\n"),
    resolve,
  });
}
/** The tree's rows by name, as the server sends them: folders first, then files, each by name. */
function byName(files: string[]): FileEntry[] {
  const out: FileEntry[] = [];
  const level = (dir: string, depth: number) => {
    const here = files.filter((f) => f.startsWith(dir)).map((f) => f.slice(dir.length));
    const folders = [...new Set(here.filter((f) => f.includes("/")).map((f) => f.slice(0, f.indexOf("/"))))].sort();
    for (const f of folders) {
      out.push({ path: `${dir}${f}`, name: f, depth, kind: "folder" });
      level(`${dir}${f}/`, depth + 1);
    }
    for (const f of here.filter((x) => !x.includes("/")).sort())
      out.push({ path: `${dir}${f}`, name: f, depth, kind: "file" });
  };
  level("", 0);
  return out;
}
const show = (es: FileEntry[]) =>
  es.map(
    (e) =>
      `${"  ".repeat(e.depth)}${e.name}${e.ghost ? " (ghost)" : ""}${e.warn ? ` ! ${e.warn}` : ""}${e.badge ? ` · ${e.badge}` : ""}`,
  );

test("the tree in contents order: chapters where their lines stand, ghosts in place, the rest after by name", () => {
  const c = walk(FILES, TOC);
  assert.ok(hasToctree(c));
  const { entries, ghosts } = inContentsOrder(byName(FILES), c);
  assert.deepEqual(show(entries), [
    "index.md",
    "getting-started",
    "  index.md ! listed twice",
    "  install.md",
    "  first-run.md",
    "stations",
    "  index.md",
    "  what-a-station-is.md",
    "  placing-blocks.md",
    "  wiring.md (ghost) ! no such note",
    "  calibration.md (ghost) ! no such note",
    "  data",
    "    pump-curve.csv",
    "  rig.jl",
    "  scratch-notes.md · other page",
    "  wiring-a-station.md · other page",
    "reference (ghost) ! a folder",
    "appendix",
    "  glossary.md",
    "  changelog.md · other page",
    "examples",
    "  basic-rig.md · other page",
    "reference",
    "  index.md · other page",
    "  keys.md · other page",
    "  settings.md · other page",
    "logo.png",
    "todo.md · other page",
  ]);
  // each ghost row is its line, at a path no file has
  assert.deepEqual(
    [...ghosts].map(([p, g]) => [p, g.note, g.kind]),
    [
      ["stations/wiring.md", "stations/index.md", "no-such-note"],
      ["stations/calibration.md", "stations/index.md", "no-such-note"],
      ["reference/", "index.md", "names-a-folder"],
    ],
  );
});

test("a renamed line says so; Important files' rows stay as given; By name and a hub with no toctree: as they were", () => {
  const c = walk(FILES, TOC);
  const hinted = {
    ...c,
    problems: c.problems.map((p) =>
      p.kind === "no-such-note" && p.target === "wiring" ? { ...p, renamed: "stations/wiring-a-station.md" } : p,
    ),
  };
  const { entries } = inContentsOrder(byName(FILES), hinted);
  assert.equal(entries.find((e) => e.path === "stations/wiring.md")?.warn, "renamed");
  // a folder the tree leaves out takes no ghost
  const some = byName(FILES).filter((e) => e.path !== "stations" && !e.path.startsWith("stations/"));
  assert.deepEqual(
    inContentsOrder(some, c)
      .entries.filter((e) => e.ghost)
      .map((e) => e.path),
    ["reference/"],
  );
  const names = byName(FILES);
  assert.equal(ordered(names, c, "name").entries, names);
  assert.equal(ordered(names, null, "contents").entries, names);
  const none = walk(FILES, {});
  assert.equal(hasToctree(none), false);
  assert.equal(ordered(names, none, "contents").entries, names);
  // a toctree whose lines all name nothing still counts
  assert.ok(hasToctree(walk(FILES, { "index.md": ["nothing"] })));
});

test("a line listed twice to no note: two ghosts, each its own path; a badge already there stays", () => {
  const files = ["index.md", "a.md"];
  const c = walk(files, { "index.md": ["x", "a", "x"] });
  const { entries, ghosts } = inContentsOrder(
    [...byName(files), { path: "b.md", name: "b.md", depth: 0, kind: "file", badge: "hidden" }],
    c,
  );
  assert.deepEqual(show(entries), [
    "index.md",
    "x.md (ghost) ! no such note",
    "a.md",
    "x.md (ghost) ! no such note",
    "b.md · hidden",
  ]);
  assert.deepEqual([...ghosts.keys()], ["x.md", "x.md (2)"]);
});
