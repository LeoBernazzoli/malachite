// The window's layout: the page the rail shows, the rail wide or narrow, and Files and Links hidden by the user. The
// rail's width and the panels are kept (malachite.rail.wide, malachite.panels): the window reads them as it opens and
// writes them as they change.
import type { Page } from "../commands.ts";
import type { Holds } from "./dialogs.ts";

export type LayoutView = {
  page: Page;
  wide: boolean;
  /** Files hidden. */
  hideL: boolean;
  /** Links hidden. */
  hideR: boolean;
};

/** One action for each of the layout's settings: its value, or how from what it was. */
export type LayoutAction = {
  [K in keyof LayoutView]: { type: "layout/set"; key: K; holds: Holds<LayoutView[K]> };
}[keyof LayoutView];

/** The layout as the window opens: the notes page, the rail and the panels as they were kept. */
export const firstLayout = (kept: { wide?: boolean; panels?: { l: boolean; r: boolean } }): LayoutView => ({
  page: "notes",
  wide: kept.wide ?? false,
  hideL: kept.panels?.l ?? false,
  hideR: kept.panels?.r ?? false,
});

export function layoutReducer(s: LayoutView, a: LayoutAction): LayoutView {
  const was = s[a.key];
  const holds = typeof a.holds === "function" ? (a.holds as (was: unknown) => unknown)(was) : a.holds;
  return was === holds ? s : { ...s, [a.key]: holds };
}

/** Each setting's setter, by the name the window's code calls it. */
export const layoutSetters = (dispatch: (a: LayoutAction) => void) => {
  const set =
    <K extends keyof LayoutView>(key: K) =>
    (holds: Holds<LayoutView[K]>) =>
      dispatch({ type: "layout/set", key, holds } as LayoutAction);
  return { setPage: set("page"), setWide: set("wide"), setHideL: set("hideL"), setHideR: set("hideR") };
};
