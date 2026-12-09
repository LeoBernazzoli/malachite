// The page's state, shared: one reducer over the parts the window's pieces read, each a pure module in client/state/
// with its own test; client/state/context.tsx gives it to them (`PageProvider` around the window, `usePage()` inside).
import { type DialogsAction, type DialogsView, dialogsReducer, NO_DIALOGS } from "./dialogs.ts";

export type PageState = {
  /** The window's dialogs and what each holds (client/state/dialogs.ts). */
  dialogs: DialogsView;
};

export type PageAction = DialogsAction;

/** The page as it opens: no dialog shown. */
export const firstPage = (): PageState => ({ dialogs: NO_DIALOGS });

export function pageReducer(s: PageState, a: PageAction): PageState {
  const dialogs = dialogsReducer(s.dialogs, a);
  return dialogs === s.dialogs ? s : { ...s, dialogs };
}
