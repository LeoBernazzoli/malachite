// The window's tabs (client/state/tabs.ts) through the page's reducer (client/state/page.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { firstPage, pageReducer } from "../client/state/page.ts";
import { NO_TABS, type TabsAction, tabsReducer, tabsSetters } from "../client/state/tabs.ts";

test("the window opens with no tab", () => {
  assert.deepEqual(NO_TABS.tabs, []);
  assert.equal(NO_TABS.current, null);
  assert.equal(NO_TABS.preview, null);
  assert.equal(NO_TABS.pinned.size, 0);
  assert.equal(firstPage().tabs, NO_TABS);
});

test("a field takes its value, or one from what it was, and is the same state when it doesn't change", () => {
  let s = tabsReducer(NO_TABS, { type: "tabs/set", key: "tabs", holds: ["a.md", "b.md"] });
  s = tabsReducer(s, { type: "tabs/set", key: "current", holds: "a.md" });
  assert.equal(tabsReducer(s, { type: "tabs/set", key: "current", holds: "a.md" }), s);
  s = tabsReducer(s, { type: "tabs/set", key: "pinned", holds: (p) => new Set([...p, "b.md"]) });
  assert.deepEqual([...s.pinned], ["b.md"]);
  // Keep open: the preview becomes a normal tab only while it is still the one asked about
  s = tabsReducer(s, { type: "tabs/set", key: "preview", holds: "a.md" });
  assert.equal(tabsReducer(s, { type: "tabs/set", key: "preview", holds: (v) => (v === "b.md" ? null : v) }), s);
  assert.equal(
    tabsReducer(s, { type: "tabs/set", key: "preview", holds: (v) => (v === "a.md" ? null : v) }).preview,
    null,
  );
});

test("each setter sets its own field", () => {
  const sent: TabsAction[] = [];
  const set = tabsSetters((a) => sent.push(a));
  set.setTabs([]);
  set.setCurrent(null);
  set.setPreview("x.md");
  set.setPinned(new Set());
  assert.deepEqual(
    sent.map((a) => a.key),
    ["tabs", "current", "preview", "pinned"],
  );
});

test("the page's reducer routes the tabs' actions to them and leaves the other parts be", () => {
  const page = firstPage();
  const next = pageReducer(page, { type: "tabs/set", key: "current", holds: "a.md" });
  assert.equal(next.tabs.current, "a.md");
  assert.equal(next.layout, page.layout);
  assert.equal(next.dialogs, page.dialogs);
  assert.equal(pageReducer(next, { type: "layout/set", key: "page", holds: "graph" }).tabs, next.tabs);
});
