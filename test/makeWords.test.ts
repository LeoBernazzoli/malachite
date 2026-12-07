// Make a package's words in Malachite (malachite#204; make-package-p7-3a9f.html, section 3: what comes back).
import assert from "node:assert/strict";
import { test } from "node:test";
import { madeNote, makeLead } from "../client/makeWords.ts";

test("what comes back: made, installed for you with its add-ons; made only; made but its install refused", () => {
  const m = { name: "mytools", version: "0.1.0", folder: "/h/packages/mytools", shown: "Pump study/packages/mytools", installed: 3, why: null };
  assert.deepEqual(madeNote(m), { title: "mytools 0.1.0 made", detail: "in Pump study/packages/mytools · installed for you · 3 add-ons", failed: false });
  assert.deepEqual(madeNote({ ...m, installed: 1 }).detail, "in Pump study/packages/mytools · installed for you · 1 add-on");
  assert.deepEqual(madeNote({ ...m, installed: null }), { title: "mytools 0.1.0 made", detail: "in Pump study/packages/mytools", failed: false });
  assert.deepEqual(madeNote({ ...m, installed: null, why: "nothing takes template" }),
    { title: "mytools 0.1.0 made, not installed", detail: "in Pump study/packages/mytools · nothing takes template", failed: true });
  assert.match(makeLead(true), /^From Malachite: the files you chose\./);
  assert.match(makeLead(false), /^Pick the hub's files/);
});
