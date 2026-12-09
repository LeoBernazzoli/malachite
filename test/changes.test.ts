// Package changes (paperboat#258): the ones that touch a kind Malachite uses, in the page's words.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { newsNote, packageNews, usedKinds } from "../server/changes.ts";
import { Control } from "../server/control.ts";
import { Hub } from "../server/hub.ts";
import { Sessions } from "../server/sessions.ts";

const changed = {
  event: "packages.changed",
  kinds: ["julia-package", "python-package", "toolkit"],
  from: "launcher",
  added: [
    { kind: "julia-package", name: "ControlSystems", version: "1.10.2", owners: ["control"] },
    { kind: "toolkit", name: "control", version: "0.3.1", owners: ["control"] },
  ],
  removed: [],
  packages: [{ name: "control", version: "0.3.1", was: "0.3.0" }],
};
const kinds = ["julia-package", "python-package"];

test("the kinds: PAPERBOAT_USES from app open, else Julia and Python packages", () => {
  assert.deepEqual(usedKinds({ PAPERBOAT_USES: "python-package" }), ["python-package"]);
  assert.deepEqual(usedKinds({}), kinds);
});

test("a change to a kind Malachite uses: what is ready, by whom; any other is none of Malachite's", () => {
  const n = packageNews(changed, kinds)!;
  assert.deepEqual(n.ready, [{ kind: "julia-package", name: "ControlSystems", version: "1.10.2" }]); // not the toolkit
  assert.deepEqual(newsNote(n), {
    id: "malachite.msg.package-ready",
    title: "ControlSystems 1.10.2 is ready",
    detail: "from control 0.3.1 · Julia cells can use it now, no restart",
    restart: [],
  });
  const both = packageNews(
    {
      ...changed,
      added: [...changed.added, { kind: "python-package", name: "control", version: "0.10.1", owners: ["control"] }],
    },
    kinds,
  )!;
  assert.deepEqual(newsNote(both), {
    id: "malachite.msg.packages-ready",
    title: "2 packages are ready",
    detail: "from control 0.3.1 · Julia and Python cells can use them now, no restart: ControlSystems, control",
    restart: [],
  });
  assert.equal(packageNews({ ...changed, kinds: ["toolkit"] }, kinds), null);
  assert.equal(packageNews({ event: "packages.failed", package: "x", why: "y" }, kinds), null); // a refusal changed nothing
  const gone = packageNews(
    { ...changed, added: [], removed: [changed.added[0]], packages: [{ name: "control", version: "", was: "0.3.1" }] },
    kinds,
  )!;
  assert.deepEqual(newsNote(gone), {
    id: "malachite.msg.packages-removed",
    title: "ControlSystems removed",
    detail: "from control · a running session keeps what it loaded until it restarts",
    restart: [],
  });
});

test("an update takes effect after a session restart, offered for its language; a change with none of ours is no news", () => {
  const up = packageNews(
    {
      ...changed,
      removed: [{ kind: "julia-package", name: "ControlSystems", version: "1.10.1", owners: ["control"] }],
    },
    kinds,
  )!;
  assert.deepEqual(up.updated, [{ kind: "julia-package", name: "ControlSystems", version: "1.10.2", was: "1.10.1" }]);
  assert.deepEqual(up.ready, []);
  assert.deepEqual(newsNote(up), {
    id: "malachite.msg.package-updated",
    title: "ControlSystems updated to 1.10.2",
    restart: ["julia"],
    detail:
      "from control 0.3.1 · takes effect after a Julia session restart; a running session keeps ControlSystems 1.10.1 if it loaded it",
  });
  assert.equal(packageNews({ ...changed, added: [changed.added[1]] }, kinds), null); // only the toolkit came
});

test("the sessions pass it to the page as it comes, beside the raw event", () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "malachite-changes-")));
  const control = new Control(path.join(dir, "control.sock"), false);
  const events: Record<string, unknown>[] = [];
  fs.mkdirSync(path.join(dir, "hub"));
  new Sessions(new Hub(path.join(dir, "hub")), control, (e) => events.push(e));
  control.onEvent(changed);
  assert.deepEqual(
    events.map((e) => e.type),
    ["runtime", "packages"],
  );
  assert.equal(events[1].title, "ControlSystems 1.10.2 is ready");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a template is for New note › From a template, not cells; its update needs no session restart (malachite#232)", () => {
  const tk = [...kinds, "template"];
  const tmpl = { kind: "template", name: "runbook", version: "0.1.0", owners: ["mytools"] };
  const ready = packageNews(
    { ...changed, kinds: ["template"], added: [tmpl], packages: [{ name: "mytools", version: "0.1.0", was: "" }] },
    tk,
  )!;
  assert.deepEqual(newsNote(ready), {
    id: "malachite.msg.package-ready",
    title: "runbook 0.1.0 is ready",
    detail: "from mytools 0.1.0 · New note › From a template lists it now",
    restart: [],
  });
  const mixed = packageNews({ ...changed, kinds: ["julia-package", "template"], added: [changed.added[0], tmpl] }, tk)!;
  assert.deepEqual(newsNote(mixed), {
    id: "malachite.msg.packages-ready",
    title: "2 packages are ready",
    restart: [],
    detail:
      "from control 0.3.1 · Julia cells can use ControlSystems now, no restart; New note › From a template lists runbook",
  });
  const up = packageNews(
    { ...changed, kinds: ["template"], added: [{ ...tmpl, version: "0.2.0" }], removed: [tmpl] },
    tk,
  )!;
  assert.deepEqual(newsNote(up), {
    id: "malachite.msg.package-updated",
    title: "runbook updated to 0.2.0",
    restart: [],
    detail: "from control 0.3.1 · New note › From a template uses it now",
  });
});
