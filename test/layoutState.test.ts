// The window's layout (client/state/layout.ts) through the page's reducer (client/state/page.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { firstLayout, type LayoutAction, layoutReducer, layoutSetters } from "../client/state/layout.ts";
import { firstPage, pageReducer } from "../client/state/page.ts";

test("the window opens on the notes page, with the rail and the panels as they were kept", () => {
  assert.deepEqual(firstLayout({}), { page: "notes", wide: false, hideL: false, hideR: false });
  assert.deepEqual(firstLayout({ wide: true, panels: { l: true, r: false } }), {
    page: "notes",
    wide: true,
    hideL: true,
    hideR: false,
  });
});

test("a setting takes its value, or one from what it was, and is the same state when it doesn't change", () => {
  const first = firstLayout({});
  let s = layoutReducer(first, { type: "layout/set", key: "page", holds: "graph" });
  assert.equal(s.page, "graph");
  assert.equal(layoutReducer(s, { type: "layout/set", key: "page", holds: "graph" }), s);
  s = layoutReducer(s, { type: "layout/set", key: "wide", holds: (w) => !w });
  assert.equal(s.wide, true);
  assert.deepEqual([s.hideL, s.hideR], [false, false]);
});

test("each setter sets its own setting", () => {
  const sent: LayoutAction[] = [];
  const set = layoutSetters((a) => sent.push(a));
  set.setPage("log");
  set.setWide(true);
  set.setHideL(true);
  set.setHideR((h) => !h);
  assert.deepEqual(
    sent.map((a) => a.key),
    ["page", "wide", "hideL", "hideR"],
  );
});

test("the page's reducer routes the layout's actions to it and leaves the dialogs be", () => {
  const page = firstPage({ panels: { l: false, r: true } });
  assert.equal(page.layout.hideR, true);
  const next = pageReducer(page, { type: "layout/set", key: "hideR", holds: false });
  assert.equal(next.layout.hideR, false);
  assert.equal(next.dialogs, page.dialogs);
  assert.equal(pageReducer(next, { type: "layout/set", key: "hideR", holds: false }), next);
  const shown = pageReducer(next, { type: "dialogs/show", dialog: "search", holds: true });
  assert.equal(shown.layout, next.layout);
});
