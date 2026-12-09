// The window's dialogs, each shown while it holds what it asks for: Settings (on a page), Ctrl K's search, About, the
// trash, the workflow's (Open asks, a typed path, Save as, Copy to), a folder that isn't a hub, the unsaved note before
// the hub or the file goes, a name or a yes (`ask`), New note from a template, Make a package, Remove a hub, a hub's
// question about its packages, Switch app, and the offer of an example's package. Pure; test/dialogsState.test.ts runs it.
import type { Ask, OfferedAddon } from "@paperboatlab/ui";
import type { SwitchItem } from "@paperboatlab/ui/workspace";
import type { HubPackages } from "../api.ts";
import type { Brought } from "../hubAsk.ts";

/** The workflow's dialogs: Connect, Open (the hub's picker), Save as, a typed path for a folder or a file, Copy to. */
export type OpenAsk = "" | "connect" | "open" | "save" | "folder" | "file" | "copy";

/** The offer to install the package of an example you don't have: which, and what the package adds. */
export type PackageOffer = {
  id: string;
  name: string;
  pkg: string;
  version?: string;
  index?: string;
  adds?: OfferedAddon[];
};

export type DialogsView = {
  /** The page Settings is open on; null: shut. */
  settings: string | null;
  search: boolean;
  /** About, with the hub format and Paperboat's version once the server says them. */
  about: { format?: number; paperboat?: string | null } | null;
  trashOpen: boolean;
  dlg: OpenAsk;
  /** A folder opened that isn't a hub: its name and path. */
  notHub: { name: string; path: string } | null;
  unsaved: { closing?: string; then: () => void } | null;
  ask: Ask | null;
  /** New note from a template: the picker. */
  picking: boolean;
  /** A hub that isn't yours asks before its own packages install. */
  hubAsk: HubPackages | null;
  /** Make a package…, from these files (none: the picker's own choice). */
  making: { paths?: string[] } | null;
  /** Remove from the list, and what only it brought. */
  removing: { id: string; name: string; brought: Brought } | null;
  /** Switch app (Alt A): this hub's apps and recent files. */
  switcher: SwitchItem[] | null;
  offer: PackageOffer | null;
};

/** What a dialog holds, or how from what it held (as React's setters take it). */
export type Holds<V> = V | ((was: V) => V);

/** One action for every dialog: shown with what it holds, or shut (null, false or ""). */
export type DialogsAction = {
  [K in keyof DialogsView]: { type: "dialogs/show"; dialog: K; holds: Holds<DialogsView[K]> };
}[keyof DialogsView];

export const NO_DIALOGS: DialogsView = {
  settings: null,
  search: false,
  about: null,
  trashOpen: false,
  dlg: "",
  notHub: null,
  unsaved: null,
  ask: null,
  picking: false,
  hubAsk: null,
  making: null,
  removing: null,
  switcher: null,
  offer: null,
};

export function dialogsReducer(s: DialogsView, a: DialogsAction): DialogsView {
  const was = s[a.dialog];
  const holds = typeof a.holds === "function" ? (a.holds as (was: unknown) => unknown)(was) : a.holds;
  return was === holds ? s : { ...s, [a.dialog]: holds };
}

/** Each dialog's setter, by the name the code that opens and shuts it calls it. */
export const dialogSetters = (dispatch: (a: DialogsAction) => void) => {
  const show =
    <K extends keyof DialogsView>(dialog: K) =>
    (holds: Holds<DialogsView[K]>) =>
      dispatch({ type: "dialogs/show", dialog, holds } as DialogsAction);
  return {
    setSettings: show("settings"),
    setSearch: show("search"),
    setAbout: show("about"),
    setTrashOpen: show("trashOpen"),
    setDlg: show("dlg"),
    setNotHub: show("notHub"),
    setUnsaved: show("unsaved"),
    setAsk: show("ask"),
    setPicking: show("picking"),
    setHubAsk: show("hubAsk"),
    setMaking: show("making"),
    setRemoving: show("removing"),
    setSwitcher: show("switcher"),
    setOffer: show("offer"),
  };
};
