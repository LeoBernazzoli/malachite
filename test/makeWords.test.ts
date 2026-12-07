// Make a package's words in Malachite (malachite#204, #226; make-package-p7-3a9f.html): the lead from Settings or from
// Files, and the folder key. The toasts (made, installing, refused) are the kit's MakePackage's, tested in paperboat-ui
// (test/makeFlow.test.ts) and here in makeUi.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MAKE_FOLDER, MAKE_ITEM, makeLead } from "../client/makeWords.ts";

test("the lead: from the files you chose, or the hub's to pick; the item; where the last folder is kept", () => {
  assert.match(makeLead(true), /^From Malachite: the files you chose\./);
  assert.match(makeLead(false), /^Pick the hub's files/);
  assert.equal(MAKE_ITEM, "Make a package from these…");
  assert.equal(MAKE_FOLDER, "malachite.make.folder");
});
