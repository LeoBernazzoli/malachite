// The notes page's left panel: the hub's files as a tree, or the trash.
import { Key, Panel, type usePanelFit, type useToasts } from "@paperboatlab/ui";
import type { JSX } from "react";
import type { HubConf, Item } from "./api.ts";
import type { FileActions } from "./fileMenu.ts";
import { HELP, toast } from "./help.ts";
import { useDialogs } from "./state/context.tsx";
import { HubTrash, kept } from "./Trash.tsx";
import { FILES_W } from "./widths.ts";

export type FilesPanelProps = {
  actions: FileActions;
  allFiles: boolean;
  fail: (e: unknown, title?: string) => number;
  fileTree: JSX.Element;
  fit: ReturnType<typeof usePanelFit>;
  hub: HubConf | null;
  newNote: (dir?: string, type?: string) => void;
  reload: () => void;
  ro: boolean;
  setShownFiles: (v: "important" | "all") => void;
  show: ReturnType<typeof useToasts>["show"];
  shownItems: Item[];
  trashVersion: number;
};

export function FilesPanel(o: FilesPanelProps) {
  const {
    actions,
    allFiles,
    fail,
    fileTree,
    fit,
    hub,
    newNote,
    reload,
    ro,
    setShownFiles,
    show,
    shownItems,
    trashVersion,
  } = o;
  const { trashOpen, setTrashOpen } = useDialogs();
  return (
    <Panel
      help={trashOpen ? HELP.trash : HELP.files}
      name={trashOpen ? "Trash" : "Files"}
      count={trashOpen ? (hub ? kept(hub.keep) : undefined) : `${shownItems.length}`}
      side="left"
      {...fit.panel("l")}
      icon="a-notes"
      width={FILES_W}
      tools={
        <>
          {!trashOpen && (
            <Key
              size="sm"
              kind="quiet"
              round
              icon="filter"
              label="Important files only"
              aria-pressed={!allFiles}
              onClick={() => setShownFiles(allFiles ? "important" : "all")}
            />
          )}
          {!trashOpen && !ro && (
            <>
              <Key size="sm" kind="quiet" round icon="new-file" label="New file (Ctrl N)" onClick={() => newNote("")} />
              <Key
                size="sm"
                kind="quiet"
                round
                icon="new-folder"
                label="New folder"
                onClick={() => actions.newFolder("")}
              />
            </>
          )}
          {!ro && (
            <Key
              size="sm"
              kind="quiet"
              round
              icon="trash"
              label={trashOpen ? "Back to the hub" : "Trash"}
              aria-pressed={trashOpen}
              onClick={() => setTrashOpen((o) => !o)}
            />
          )}
        </>
      }
    >
      {trashOpen && !ro ? (
        <HubTrash
          version={trashVersion}
          fail={fail}
          onRestored={(p, was) => {
            reload();
            if (p !== was) show(toast("malachite.msg.restored-renamed", { was, path: p }));
          }}
        />
      ) : (
        fileTree
      )}
    </Panel>
  );
}
