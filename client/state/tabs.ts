// The window's tabs: the open files, kept per hub (read as the hub opens, written as they change), the one shown, the
// preview tab a look opened (the next look takes its place; an edit, a double click, Pin or Keep open keeps it: the
// kit's openTab, the hub's Preview tabs note) and the pinned ones.
import type { Holds } from "./dialogs.ts";

export type TabsView = {
  tabs: string[];
  current: string | null;
  preview: string | null;
  pinned: ReadonlySet<string>;
};

/** One action for each of the tabs' fields: its value, or how from what it was. */
export type TabsAction = {
  [K in keyof TabsView]: { type: "tabs/set"; key: K; holds: Holds<TabsView[K]> };
}[keyof TabsView];

/** No hub yet: no tab. */
export const NO_TABS: TabsView = { tabs: [], current: null, preview: null, pinned: new Set() };

export function tabsReducer(s: TabsView, a: TabsAction): TabsView {
  const was = s[a.key];
  const holds = typeof a.holds === "function" ? (a.holds as (was: unknown) => unknown)(was) : a.holds;
  return was === holds ? s : { ...s, [a.key]: holds };
}

/** Each field's setter, by the name the window's code calls it. */
export const tabsSetters = (dispatch: (a: TabsAction) => void) => {
  const set =
    <K extends keyof TabsView>(key: K) =>
    (holds: Holds<TabsView[K]>) =>
      dispatch({ type: "tabs/set", key, holds } as TabsAction);
  return {
    setTabs: set("tabs"),
    setCurrent: set("current"),
    setPreview: set("preview"),
    setPinned: set("pinned"),
  };
};
