// The window's dialogs (client/state/dialogs.ts) through the page's reducer (client/state/page.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { type DialogsAction, dialogSetters, dialogsReducer, NO_DIALOGS } from "../client/state/dialogs.ts";
import { firstPage, pageReducer } from "../client/state/page.ts";

test("a dialog shows while it holds what it asks for, and shuts with null, false or nothing", () => {
  let s = dialogsReducer(NO_DIALOGS, { type: "dialogs/show", dialog: "dlg", holds: "connect" });
  assert.equal(s.dlg, "connect");
  assert.equal(dialogsReducer(s, { type: "dialogs/show", dialog: "dlg", holds: "connect" }), s);
  s = dialogsReducer(s, { type: "dialogs/show", dialog: "settings", holds: "editor" });
  s = dialogsReducer(s, { type: "dialogs/show", dialog: "dlg", holds: "" });
  assert.deepEqual([s.dlg, s.settings], ["", "editor"]);
});

test("a dialog's next state can come from what it held, as React's setters take it", () => {
  let s = dialogsReducer(NO_DIALOGS, { type: "dialogs/show", dialog: "search", holds: (o) => !o });
  assert.equal(s.search, true);
  s = dialogsReducer(s, { type: "dialogs/show", dialog: "search", holds: (o) => !o });
  assert.equal(s.search, false);
  // About keeps the server's word only while it is still open
  const said = { format: 1, paperboat: "0.4.1" };
  assert.equal(dialogsReducer(s, { type: "dialogs/show", dialog: "about", holds: (a) => a && said }).about, null);
  s = dialogsReducer(s, { type: "dialogs/show", dialog: "about", holds: {} });
  assert.deepEqual(dialogsReducer(s, { type: "dialogs/show", dialog: "about", holds: (a) => a && said }).about, said);
});

test("each setter shows its own dialog", () => {
  const sent: DialogsAction[] = [];
  const set = dialogSetters((a) => sent.push(a));
  set.setDlg("file");
  set.setTrashOpen(true);
  set.setMaking({ paths: ["a.md"] });
  set.setSwitcher(null);
  assert.deepEqual(
    sent.map((a) => [a.dialog, a.holds]),
    [
      ["dlg", "file"],
      ["trashOpen", true],
      ["making", { paths: ["a.md"] }],
      ["switcher", null],
    ],
  );
});

test("the page routes dialogs/ actions to the dialogs", () => {
  const page = firstPage();
  const next = pageReducer(page, { type: "dialogs/show", dialog: "picking", holds: true });
  assert.equal(next.dialogs.picking, true);
  assert.equal(pageReducer(next, { type: "dialogs/show", dialog: "picking", holds: true }), next);
});
