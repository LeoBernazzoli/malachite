// The file tree's actions: undo in Files (a move, the trash and a new file as the window's steps), New note and From template, rename, move, trash, copy path, Open in, and a tab's menu.
import { holdKeys, type useToasts } from "@paperboatlab/ui";
import { type DocStates, tabMenu } from "@paperboatlab/ui/editor";
import { editUndoLabels, type FileEntry, type FileStep, undoFocus, useFileHistory } from "@paperboatlab/ui/files";
import { folderOf } from "@paperboatlab/ui/hub";
import { openInItem } from "@paperboatlab/ui/workspace";
import { type Dispatch, type RefObject, type SetStateAction, useCallback, useEffect, useRef, useState } from "react";
import { api, type Entry, fileOps, type Item, type Workspace } from "./api.ts";
import type { Mode } from "./commands.ts";
import { newFilePath, newFileTypes } from "./create.ts";
import { type FileActions, fileMenu } from "./fileMenu.ts";
import type { RegistryApp } from "./files.tsx";
import type { Link } from "./Graph.tsx";
import { HELP, toast } from "./help.ts";
import { useDialogs, useLayout, useTabs } from "./state/context.tsx";
import { templateAskNote, type TemplateRow } from "./templateWords.ts";
import type { Draft } from "./useDraft.ts";

export type FileActionsOf = {
  allLinks: Link[];
  apps: RegistryApp[];
  closeTabs: (paths: string[]) => void;
  copy: (text: string, what: string) => Promise<void>;
  currentRef: RefObject<string | null>;
  dirty: boolean;
  docStates: DocStates;
  draft: RefObject<Draft | null>;
  entries: FileEntry[];
  fail: (e: unknown, title?: string) => number;
  flush: RefObject<() => Promise<void>>;
  glance: (p: string) => void;
  items: Item[];
  keep: (p: string | null) => void;
  load: (p: string | null, disk?: boolean) => void;
  loadShelf: () => Promise<void>;
  locked: string | undefined;
  open: (p: string, side?: boolean, view?: Mode, glance?: boolean) => void;
  openApp: (app: string, p: string, copy: boolean) => Promise<number | void>;
  reload: () => void;
  /** After Rename… moved a file: the contents' prompt (tocFixes' `renamed`). */
  renamed?: (from: string, to: string) => void;
  setRevealed: Dispatch<SetStateAction<{ path: string } | null>>;
  /** Show the Files panel through the panel fit: a folded one (a narrow window) opens too. */
  showFiles: () => void;
  setTrashVersion: Dispatch<SetStateAction<number>>;
  show: ReturnType<typeof useToasts>["show"];
  strip: string[];
  tree: Entry[];
  ws: Workspace | null | undefined;
  wsId: string | null;
};

export function useFileActions(o: FileActionsOf) {
  const {
    allLinks,
    apps,
    closeTabs,
    copy,
    currentRef,
    dirty,
    docStates,
    draft,
    entries,
    fail,
    flush,
    glance,
    items,
    keep,
    load,
    loadShelf,
    locked,
    open,
    openApp,
    reload,
    renamed,
    setRevealed,
    setTrashVersion,
    show,
    showFiles,
    strip,
    tree,
    ws,
    wsId,
  } = o;
  const { setTabs, current, setCurrent, preview, pinned, setPinned } = useTabs();
  const { setPage, setHideR } = useLayout();
  const { setTrashOpen, setAsk, setPicking, setMaking } = useDialogs();

  // undo in Files: a rename or move, Move to trash and a new file, note or folder are steps of the
  // window's; Ctrl Z in the tree, the toast's key and Edit › Undo (while Files has the focus) take them back
  const under = (x: string, from: string) => x === from || x.startsWith(`${from}/`);
  const moveIn = (x: string, from: string, to: string) => (under(x, from) ? to + x.slice(from.length) : x);
  /** What follows a move: tabs, pinned tabs, the shown file and the kept editor states. */
  const movedTo = (from: string, to: string) => {
    docStates.rename(from, to);
    setTabs((t) => t.map((x) => moveIn(x, from, to)));
    setPinned((s) => new Set([...s].map((x) => moveIn(x, from, to))));
    if (currentRef.current && under(currentRef.current, from)) setCurrent(moveIn(currentRef.current, from, to));
  };
  /** What follows the trash: its tabs close (remembered, to open again if it comes back) and its kept states go. */
  const wasOpen = useRef(new Set<string>());
  const trashedHere = (p: string) => {
    const gone = strip.filter((x) => under(x, p));
    gone.forEach((x) => wasOpen.current.add(x));
    docStates.drop(p);
    if (gone.length) closeTabs(gone);
    setTrashVersion((n) => n + 1);
  };
  /** Folders a created file's undo removes after it, while empty (createFiles). */
  const prune = useRef(new Map<string, string[]>());
  const fileSteps = useFileHistory(fileOps(prune.current), {
    show,
    before: () => (draft.current ? flush.current() : undefined),
    follow: {
      moved: movedTo,
      trashed: trashedHere,
      restored: (p) => {
        setTrashVersion((n) => n + 1);
        for (const x of [...wasOpen.current])
          if (under(x, p)) {
            wasOpen.current.delete(x);
            open(x, true);
          }
      },
      done: reload,
    },
  });
  const step = (s: FileStep) => {
    fileSteps.record(s);
    show(fileSteps.toast(s));
  };
  useEffect(() => {
    fileSteps.clear();
    wasOpen.current.clear();
    prune.current.clear();
  }, [wsId]); // another hub: its own steps
  // Edit › Undo follows the focus: the file tree's steps while it had it last, else the editor's
  const [focusIn, setFocusIn] = useState(undoFocus());
  useEffect(() => {
    const f = () => queueMicrotask(() => setFocusIn(undoFocus()));
    window.addEventListener("focusin", f);
    return () => window.removeEventListener("focusin", f);
  }, []);
  const inFiles = focusIn === "files",
    undoWords = editUndoLabels(fileSteps); // "Undo move of fit.jl", "Undo typing"

  // New file: a note (its title, id and author), or a file of Malachite's or an installed app's types, started as
  // its kind starts (shared/starters.ts); never a Simplicial flow or station (newFileTypes)
  // the note New note or a template just made: once its editor is ready, the caret goes to its title (QA M-N1: the
  // focus was left on the page, and what the user typed next went nowhere). What is typed from the name's Enter until
  // then is held (the kit's holdKeys) and typed there: meanwhile the old note's editor has the focus back, and keys
  // typed at once went into it. A file of another kind takes no caret: they are dropped.
  const made = useRef<{ path: string; release: (replay?: boolean) => void } | null>(null);
  const madeNote = (release: (replay?: boolean) => void, note: boolean) => (r: { path: string; expect?: unknown }) => {
    reload();
    made.current?.release(false);
    if (note) made.current = { path: r.path, release };
    else release(false);
    open(r.path);
    step({ kind: "create", items: [{ path: r.path, expect: r.expect }] });
  };
  const notMade = (release: (replay?: boolean) => void) => (e: unknown) => {
    release(false);
    fail(e);
  };
  const newNote = useCallback(
    (dir = current ? folderOf(current) : "", type = ".md") =>
      setAsk({
        help: HELP["new-file"],
        title: "New file",
        label: "Name",
        ok: "Create",
        choices: { label: "Type", options: newFileTypes(apps), value: type },
        run: (name, ext = ".md") => {
          const release = holdKeys();
          return (ext === ".md" ? api.create(dir, name) : api.createFile(newFilePath(dir, name, ext))).then(
            madeNote(release, ext === ".md"),
            notMade(release),
          );
        },
      }),
    [current, open, reload, fail, apps, fileSteps],
  ); // eslint-disable-line react-hooks/exhaustive-deps

  // From a template: the picker (TemplatePicker), then its name asked as New note asks it; the note goes where New note
  // puts it (the open note's folder), made from the template by the server (its own id, time and author)
  useEffect(() => {
    if (!ws) return;
    void loadShelf();
    const again = () => {
      void loadShelf();
    };
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [!!ws]); // eslint-disable-line react-hooks/exhaustive-deps
  const fromTemplate = () => {
    void loadShelf();
    setPicking(true);
  };
  const nameFromTemplate = (t: TemplateRow) => {
    const dir = current ? folderOf(current) : "";
    setAsk({
      help: HELP["template-name"],
      title: `New note from ${t.title}`,
      note: (name) => templateAskNote(dir, { name: t.name, package: t.from }, t.title, name),
      label: "Name",
      ok: "Make the note",
      run: (name) => {
        const release = holdKeys();
        return api
          .createFrom(dir, name, { name: t.name, file: t.file })
          .then(madeNote(release, true), notMade(release));
      },
    });
  };

  // .malachite/ (All files shows hub.toml): opened to read only; the server refuses a change there too
  const own = (p?: string | null) => !!p && (p === ".malachite" || p.startsWith(".malachite/"));
  const refuse = (p: string) => {
    show(toast("malachite.msg.hub-own", { path: p }));
    return true;
  };
  /** Typing not saved yet in what a step takes (the file, or one in the folder) is saved first: the save that was
   *  waiting would otherwise write it back at the old path once the file has moved or gone to the trash. */
  const savedFirst = (p: string) =>
    draft.current && under(draft.current.path, p) ? flush.current() : Promise.resolve();
  /** How many files a folder holds, by the tree the server sent. */
  const treeRef = useRef(tree);
  treeRef.current = tree;
  const filesIn = (p: string): number => {
    const count = (e: Entry): number => (e.kind === "file" ? 1 : (e.children ?? []).reduce((n, c) => n + count(c), 0));
    const find = (es: Entry[]): Entry | undefined => {
      for (const e of es) {
        if (e.path === p) return e;
        if (e.children && p.startsWith(`${e.path}/`)) return find(e.children);
      }
      return undefined;
    };
    const e = find(treeRef.current);
    return e ? count(e) : 0;
  };
  /** A rename or a move (Rename…, a drag): one step, with what it carried (a note's diagrams). True once moved. */
  const moveFile = (from: string, to: string) =>
    savedFirst(from)
      .then(() => api.move(from, to))
      .then(
        (r) => {
          movedTo(from, to);
          reload();
          step({ kind: "move", items: [{ from, to, expect: r.expect }], carried: r.carried });
          return true;
        },
        (e) => {
          fail(e);
          return false;
        },
      );
  const actions: FileActions = {
    open,
    newNote,
    move: moveFile,
    newFolder: (dir) =>
      setAsk({
        help: HELP["new-folder"],
        title: "New folder",
        label: "Name",
        ok: "Create",
        run: (n) =>
          api.folder(dir ? `${dir}/${n}` : n).then((r) => {
            reload();
            step({ kind: "create", items: [{ path: r.path, expect: r.expect }] });
          }, fail),
      }),
    rename: (p) =>
      own(p)
        ? refuse(p)
        : setAsk({
            help: HELP.rename,
            title: "Rename",
            label: "Path in the hub",
            value: p,
            ok: "Rename",
            run: (to) => {
              if (to !== p) void moveFile(p, to).then((ok) => ok && renamed?.(p, to));
            },
          }),
    // no question: it goes to the hub's trash, and the toast's Undo (or Ctrl Z in Files) brings it back
    trash: (p) =>
      own(p)
        ? refuse(p)
        : savedFirst(p)
            .then(() => api.trash(p))
            .then((r) => {
              trashedHere(p);
              reload();
              step({ kind: "trash", items: [{ path: r.path, id: r.id }] });
            }, fail),
    seal: (p) =>
      setAsk({
        help: HELP.seal,
        title: `Seal ${p}?`,
        ok: "Seal",
        danger: true,
        note: "Its body is frozen and hashed; afterwards it only takes annotations, and corrections go in a new note.",
        run: () => api.seal(p).then(() => load(p), fail),
      }),
    copy,
    reveal: (p) => {
      api.reveal(p).catch(fail);
    },
    graph: (p) => {
      glance(p);
      setPage("graph");
    },
    backlinks: (p) => {
      glance(p);
      setHideR(false);
    },
    backlinkCount: (p) => allLinks.filter((l) => l.to === p).length,
    sealed: (p) => !!items.find((i) => i.path === p)?.props.sealed,
    makePackage: (p) => setMaking({ paths: [p] }),
    // Open in <app>: the installed app the manifests say opens it (the kit's; an example's file too, as that example)
    openIn: (p) => openInItem(p, apps, "malachite", (a) => void openApp(a.name, p, false)),
    locked,
  };
  // a right click on a tab: the tab's group, then the file's menu without Open
  const tabItems = (p: string) => {
    const e = entries.find((x) => x.path === p);
    return tabMenu(
      p,
      { tabs: strip, pinned, preview, dirty: (t) => t === current && dirty },
      {
        keep,
        close: closeTabs,
        pin: (t, on) =>
          setPinned((s) => {
            const n = new Set(s);
            if (on) n.add(t);
            else n.delete(t);
            return n;
          }),
        reveal: (t) => {
          setPage("notes");
          setTrashOpen(false);
          showFiles();
          setRevealed({ path: t }); // a new request each time: the kit's tree opens its folders and goes to it
        },
        file: e ? fileMenu(e, actions, true) : [],
      },
    );
  };
  return {
    actions,
    fileSteps,
    filesIn,
    fromTemplate,
    inFiles,
    made,
    nameFromTemplate,
    newNote,
    own,
    prune,
    refuse,
    step,
    tabItems,
    undoWords,
  };
}
