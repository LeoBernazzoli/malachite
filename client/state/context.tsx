// The page's state given to the window's pieces: `PageProvider` around the window, `usePage()` and the parts' hooks
// inside (client/state/page.ts has the reducer).
import { createContext, type Dispatch, type ReactNode, useContext, useMemo, useReducer } from "react";
import { dialogSetters } from "./dialogs.ts";
import { firstPage, type PageAction, type PageState, pageReducer } from "./page.ts";

const Page = createContext<{ state: PageState; dispatch: Dispatch<PageAction> } | null>(null);

export function PageProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(pageReducer, undefined, firstPage);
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
