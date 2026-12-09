// What the server's events mean for the page (client/hubEvents.ts), without a browser: when a change on disk shows
// the open file again, and the toasts for a package change and a session's start.
import assert from "node:assert/strict";
import test from "node:test";
import type { Item, NoteData } from "../client/api.ts";
import { openFileAfter, packagesNews, sessionNews } from "../client/hubEvents.ts";

const note = (path: string, body: string, files: string[] = []): NoteData => ({
  path,
  text: body,
  props: {},
  body,
  title: path,
  cells: files.map((file, i) => ({ lang: "julia", code: "", hash: `h${i}`, line: 0, file })),
  sealed: false,
  outputs: {},
});
const item = (path: string, mtime: number) => ({ path, mtime }) as unknown as Item;

test("a file changed on disk shows again, unless it is typed in or the change is this page's own save", () => {
  const s = { current: "a.md", typing: undefined, saved: "", note: null };
  assert.equal(openFileAfter({ changed: ["a.md"] }, s), "again");
  assert.equal(openFileAfter({ changed: ["a.md"] }, { ...s, typing: "a.md" }), null);
  assert.equal(openFileAfter({ changed: ["a.md"], items: [item("a.md", 7)] }, { ...s, saved: "a.md:7" }), null);
  assert.equal(openFileAfter({ changed: ["a.md"], items: [item("a.md", 8)] }, { ...s, saved: "a.md:7" }), "again");
  assert.equal(openFileAfter({ changed: ["b.md"] }, s), null);
  assert.equal(openFileAfter({ changed: ["a.md"] }, { ...s, current: null }), null);
});

test("a run card's file changed, or a .jl or .py came or went for a note that embeds one: the note read again", () => {
  const s = { current: "n.md", typing: undefined, saved: "", note: note("n.md", "![[fit.jl]]", ["fit.jl"]) };
  assert.equal(openFileAfter({ changed: ["fit.jl"] }, s), "cards");
  assert.equal(openFileAfter({ changed: ["other.jl"] }, s), null);
  assert.equal(openFileAfter({ changed: [], tree: true }, s), "cards");
  assert.equal(openFileAfter({ changed: [], tree: true }, { ...s, note: note("n.md", "no embeds") }), null);
  assert.equal(openFileAfter({ changed: ["fit.jl"] }, { ...s, typing: "n.md" }), null);
});

test("a package change: Restart for the sessions it names, and whether a template came or went", () => {
  const plain = packagesNews({});
  assert.deepEqual(plain.restart, []);
  assert.equal(plain.templates, false);
  assert.deepEqual(packagesNews({ restart: ["python"] }), {
    restart: ["python"],
    label: "Restart Python",
    templates: false,
  });
  assert.equal(packagesNews({ restart: ["julia"] }).label, "Restart Julia");
  assert.equal(packagesNews({ restart: ["julia", "python"] }).label, "Restart sessions");
  assert.equal(packagesNews({ ready: [{ kind: "template" }] }).templates, true);
  assert.equal(packagesNews({ removed: [{ kind: "template" }] }).templates, true);
  assert.equal(packagesNews({ updated: [{ kind: "runtime" }] }).templates, false);
});

test("a session's start is one toast: working, then started or failed on the same toast", () => {
  assert.deepEqual(
    sessionNews({ lang: "julia", state: "starting", detail: "installing the hub's packages" }, undefined),
    {
      msg: "malachite.msg.session-starting",
      values: { lang: "Julia", step: "installing the hub's packages" },
      working: true,
    },
  );
  assert.equal(sessionNews({ lang: "python", state: "starting" }, 4)?.id, 4);
  assert.equal(sessionNews({ lang: "python", state: "starting" }, 4)?.values.step, "the cell runs once it is up");
  assert.deepEqual(sessionNews({ lang: "python", state: "running" }, 4), {
    id: 4,
    msg: "malachite.msg.session-started",
    values: { lang: "Python" },
  });
  assert.deepEqual(sessionNews({ lang: "julia", state: "failed", error: "no runtime" }, 4), {
    id: 4,
    msg: "malachite.msg.session-not-started",
    values: { lang: "Julia", error: "no runtime" },
  });
  assert.equal(sessionNews({ lang: "julia", state: "running" }, undefined), null); // no start seen: nothing to end
  assert.equal(sessionNews({ lang: "julia", state: "stopped" }, 4), null);
});
