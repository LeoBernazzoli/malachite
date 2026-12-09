// The page's state given to the window's pieces: `PageProvider` around the window, `usePage()` and the parts' hooks
// inside (client/state/page.ts has the reducer).
import { createContext, type Dispatch, type ReactNode, useContext, useMemo, useReducer } from "react";
import { dialogSetters } from "./dialogs.ts";
import { layoutSetters } from "./layout.ts";
import { tabsSetters } from "./tabs.ts";
import { firstPage, type PageAction, type PageState, pageReducer } from "./page.ts";

const Page = createContext<{ state: PageState; dispatch: Dispatch<PageAction> } | null>(null);

/** `kept`: the layout as the window kept it, read once as the page opens. */
export function PageProvider({
  children,
  kept,
}: {
  children: ReactNode;
  kept?: () => Parameters<typeof firstPage>[0];
}) {
  const [state, dispatch] = useReducer(pageReducer, undefined, () => firstPage(kept?.()));
  const value = useMemo(() => ({ state, dispatch }), [state]);
  return <Page value={value}>{children}</Page>;
}

/** The page's state and its dispatch; inside `PageProvider` only. */
export function usePage() {
  const page = useContext(Page);
  if (!page) throw new Error("usePage outside PageProvider");
  return page;
}

/** The window's dialogs: what each holds, and its setter (`setDlg`, `setAsk`, …). */
export function useDialogs() {
  const { state, dispatch } = usePage();
  const setters = useMemo(() => dialogSetters(dispatch), [dispatch]);
  return { ...state.dialogs, ...setters };
}

/** The window's layout: the page shown, the rail wide, Files and Links hidden, and their setters (`setPage`, …). */
export function useLayout() {
  const { state, dispatch } = usePage();
  const setters = useMemo(() => layoutSetters(dispatch), [dispatch]);
  return { ...state.layout, ...setters };
}

/** The window's tabs: the open files, the shown one, the preview and the pinned, and their setters (`setTabs`, …). */
export function useTabs() {
  const { state, dispatch } = usePage();
  const setters = useMemo(() => tabsSetters(dispatch), [dispatch]);
  return { ...state.tabs, ...setters };
}
