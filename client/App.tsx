// Malachite's page (agent-docs/rebrand/apps/malachite): the bar (the menu bar, the hub's workspace well, the
// keys, the window keys), the rail (Notes, Views, Graph, Log; the foot Search, Settings, Help), and on Notes the
// hub's files, the note and its Links as cards that hide to slim bars. With no hub open, the Start page (the
// one file workflow, agent-docs/rebrand/apps/files: Malachite works in hubs only). The parts are the kit's
// (@paperboatlab/ui): the menus and the command registry, the workspace parts, the file tree, the editor and
// its languages, the plot, the canvas layout; Malachite brings the hub, its notes and cells. Files are the record.
import { EditorView } from "@codemirror/view";
import {
  About,
  DocsScope,
  type Example,
  ExampleBanner,
  examplePackage,
  HelpScope,
  Rail,
  readStored,
  type Theme,
  Toasts,
  useBarFit,
  useFocusMode,
  usePanelFit,
  useScale,
  useTheme,
  useToasts,
  writeStored,
} from "@paperboatlab/ui";
import { DocStates, editorOf, editorPatch, type EditorSettings, orderTabs } from "@paperboatlab/ui/editor";
import type { FileEntry } from "@paperboatlab/ui/files";
import { NeedsNotice } from "@paperboatlab/ui/packages";
import {
  baseName,
  type LoadedSettings,
  Morph,
  type RecentEntry,
  ServerGone,
  tilde,
  useOpening,
  useSettings,
} from "@paperboatlab/ui/workspace";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { split } from "../shared/frontmatter.ts";
import { LANGS } from "../shared/langs.ts";
import {
  api,
  type Entry,
  type HubConf,
  type Item,
  type KnownHub,
  type Lang,
  type Links,
  type LogEvent,
  type NoteData,
  type Run,
  settingsIO,
  type Workspace,
} from "./api.ts";
import type { Mode, Page } from "./commands.ts";
import { missingIn } from "./create.ts";
import { CREDITS } from "./credits.ts";
import { useFileActions } from "./fileActions.ts";
import { extOf, knowApps, type RegistryApp } from "./files.tsx";
import { FilesPanel } from "./FilesPanel.tsx";
import { useFileTree } from "./fileTree.tsx";
import { hubLinks } from "./Graph.tsx";
import { docsAt, HELP, toast } from "./help.ts";
import { HubDialogs } from "./HubDialogs.tsx";
import { opened, useHubFlow } from "./hubFlow.ts";
import { useHubLoad } from "./hubLoad.ts";
import { NEEDS, useHubNeeds } from "./hubNeeds.ts";
import { hubNeedRows, noticeWords } from "./hubNotice.ts";
import { LinksPanel } from "./LinksPanel.tsx";
import type { CodeLook } from "./Note.tsx";
import { NoteBay } from "./NoteBay.tsx";
import { useNoteEditing } from "./noteEditing.tsx";
import { noteSizeKeys } from "./noteSize.ts";
import { OpenDialogs } from "./OpenDialogs.tsx";
import { OtherPages } from "./OtherPages.tsx";
import { useServerEvents } from "./serverEvents.ts";
import type { HubPageActs } from "./SettingsDialog.tsx";
import { StartPage } from "./StartPage.tsx";
import { PageProvider, useDialogs, useLayout, useTabs } from "./state/context.tsx";
import { useTabActions } from "./tabActions.ts";
import type { TemplateShelf } from "./templateWords.ts";
import { TopBar } from "./TopBar.tsx";
import { useDraft } from "./useDraft.ts";
import { FILES_W, LINKS_W, NOTE_MIN, ROW_FIXED } from "./widths.ts";
import { useWindowActions } from "./windowActions.ts";
import { useWindowCommands } from "./windowCommands.tsx";
import { WindowDialogs } from "./WindowDialogs.tsx";

declare const __VERSION__: string, __COMMIT__: string; // scripts/build.ts

/** A note is edited in Blocks; its Markdown, raw, only from Ctrl K › Edit source. */

const isBool = (v: unknown): v is boolean => typeof v === "boolean";

export function App({ settings }: { settings: LoadedSettings }) {
  return (
    <PageProvider kept={keptLayout}>
      <Window settings={settings} />
    </PageProvider>
  );
}

function Window({ settings: loaded }: { settings: LoadedSettings }) {
  // every app's settings ($PAPERBOAT_HOME/settings.json through the kit's schema), live: a change anywhere shows here
  const [shared, set] = useSettings(settingsIO, loaded);
  // Blocks, the one-mode editor in the making, only when Settings › Malachite › Preview asks for it
  const theme = shared.theme;
  const shown = useTheme(theme);
  useScale(shared.scale);
  // Settings › Editor: the note's editor, its cells and the other files
  // in malachite.toml (the kit's ConfigStore), so every Malachite window has them whatever its port; this browser's
  // copy (malachite.editor) paints the first frame and seeds a first file, which is how an older choice carries over
  const editor = useMemo(() => editorOf(shared), [shared]);
  const setEditor = useCallback(
    (next: EditorSettings) => {
      for (const [k, v] of Object.entries(editorPatch(next, editor))) set(k, v);
    },
    [editor, set],
  );
  const look: CodeLook = useMemo(() => ({ settings: editor, appTheme: shown }), [editor, shown]);
  const shownFiles = shared["malachite.files"],
    setShownFiles = (v: "important" | "all") => set("malachite.files", v); // Important files (the default) or All files
  const allFiles = shownFiles === "all";
  const noteSize = noteSizeKeys(Number(shared["malachite.noteSize"]), (n) => set("malachite.noteSize", n)); // the note text's size (the status bar's − 100 % +, Ctrl = and Ctrl -)
  // a note's text always wraps, at the note text's size
  const prose = useMemo(
    () => ({
      ...editor,
      wrap: true,
      fontSize: editor.fontSize * noteSize.size,
      lineHeight: Math.round(editor.lineHeight * noteSize.size),
    }),
    [editor, noteSize.size],
  );
  // the window's dialogs (client/state/dialogs.ts)
  const {
    setSettings,
    setSearch,
    about,
    setAbout,
    setDlg,
    setNotHub,
    unsaved,
    setAsk,
    setHubAsk,
    setMaking,
    setRemoving,
  } = useDialogs();
  const [ws, setWs] = useState<Workspace | null | undefined>(undefined); // undefined: not asked yet; null: the Start page
  const [home, setHome] = useState<string>();
  const [recent, setRecent] = useState<RecentEntry[]>([]); // $PAPERBOAT_HOME/recent.json, every app's
  const [hub, setHub] = useState<HubConf | null>(null);
  const [hubs, setHubs] = useState<KnownHub[]>([]);
  const [restored, setRestored] = useState(0);
  const [apps, setApps] = useState<RegistryApp[]>([]); // installed beside Malachite: they open their own files
  const [tree, setTree] = useState<Entry[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  // the page shown, the rail's width and the panels hidden (client/state/layout.ts)
  const { page, setPage, wide, setWide, hideL, setHideL, hideR, setHideR } = useLayout();
  // Files and Links shown or hidden, kept as the other apps keep theirs: a page loaded again (a reload, Back through a
  // morph) has them as they were, so focus mode, kept too, still holds
  useEffect(() => {
    writeStored("malachite.panels", { l: hideL, r: hideR });
  }, [hideL, hideR]);
  // Focus mode (Ctrl Shift F, View › Focus mode; Ctrl Shift Enter is Run all cells): Files and Links collapse, the note stays; the same
  // key opens them again as they were
  const panelsHidden = useMemo(() => ({ l: hideL, r: hideR }), [hideL, hideR]);
  const setPanelsHidden = useCallback((h: Record<string, boolean>) => {
    setHideL(!!h.l);
    setHideR(!!h.r);
  }, []);
  const focusMode = useFocusMode({ hidden: panelsHidden, onHidden: setPanelsHidden, remember: "malachite.focus" });
  // Files and Links as laid out: those the window has no room for folded, one opened again lying over the note. Every
  // show or hide of either goes through it (Ctrl B, Ctrl Alt B, View, the Panels key, their hide keys and slim bars);
  // the fold is never stored, so a wider window gives back what the user had
  const fit = usePanelFit({
    hidden: panelsHidden,
    onHidden: setPanelsHidden,
    panels: { r: LINKS_W, l: FILES_W },
    main: NOTE_MIN,
    fixed: ROW_FIXED,
    rail: wide ? 208 : 52,
  });
  const [trashVersion, setTrashVersion] = useState(0);
  // the open tabs, kept per hub, the shown one, the preview and the pinned (client/state/tabs.ts)
  const { tabs, current, preview, setPreview, pinned } = useTabs();
  const [revealed, setRevealed] = useState<string | null>(null); // Reveal in Files: the row the tree shows
  const [note, setNote] = useState<NoteData | null>(null);
  const noteRef = useRef(note); // for the files event: a run card's file changed
  noteRef.current = note;
  const [plain, setPlain] = useState<string | null>(null); // a text file that isn't a note
  const [mode, setMode] = useState<Mode>("blocks");
  // the runtimes the manifest has a session for (runtimes.list): '/' offers a snippet in each, no other
  const [installed, setInstalled] = useState<string[]>([]);
  useEffect(() => {
    if (mode === "blocks")
      api.runtimes().then(
        (p) => setInstalled(p.runtimes.map((r) => r.name).filter((n) => n in LANGS)),
        () => setInstalled([]),
      );
  }, [mode]);
  const [ctx, setCtx] = useState<{ x: number; y: number; at: number | null } | null>(null);
  const [front, setFrontState] = useState<{ path: string; text: string } | null>(null); // the front matter as typed: the properties table's
  const frontRef = useRef(front);
  const setFront = (f: { path: string; text: string } | null) => {
    frontRef.current = f;
    setFrontState(f);
  };
  const [links, setLinks] = useState<Links | null>(null);
  const [runs, setRuns] = useState<Record<string, Run>>({});
  const [running, setRunning] = useState<Record<string, boolean>>({});
  const [peekVersion, setPeekVersion] = useState(0);
  const [log, setLog] = useState<LogEvent[]>([]);
  const [examples, setExamples] = useState<Example[]>([]);
  // New note from a template: the installed templates (yours, in every hub), asked again as the window
  // comes back (a package installed from the Launcher brings some) and as the picker opens
  const [shelf, setShelf] = useState<TemplateShelf[]>([]);
  const loadShelf = useCallback(() => api.templates().then(setShelf, () => setShelf([])), []);
  const notes = useToasts();
  const opener = useOpening(); // a hub on its way: Start, the well and Open a hub say so
  const { toasts, show, dismiss, fail, copy } = notes;
  // what is typed and not yet saved (useDraft.ts): saved 700 ms after the last key, on Ctrl S, and before what needs it
  const { draft, dirty, saved, flush, typed, dropDraft } = useDraft({
    locked: () => lockedRef.current,
    onSaved: (p) => {
      if (extOf(p) === "md")
        api.note(p).then(
          (n) => currentRef.current === p && setNote(n),
          () => {},
        ); // the note as saved (properties, cells)
    },
    onTyped: (path, text, first) => {
      if (first) keep(path); // the first key in this file keeps a preview, even while another file's draft still saves
      if (extOf(path) === "md") {
        // the properties table follows the front matter: redrawn only when it changes
        const m = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---(\r?\n|$)/.exec(text),
          f = m ? m[0] : "",
          o = frontRef.current;
        if (!o || o.path !== path || o.text !== f) setFront({ path, text: f });
      }
    },
    show,
    asking: !!unsaved,
  });
  const { answerHub, hubNeeds, installNeeds, needs, needsHub } = useHubNeeds({ fail, show });
  const currentRef = useRef(current);
  currentRef.current = current;
  // each file's undo, kept while other files show: the shown, a pinned or an unsaved one never
  // dropped for room
  const [docStates] = useState(() => new DocStates());
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const plainView = useRef<EditorView | null>(null);
  docStates.hold = (p) => p === currentRef.current || pinned.has(p) || draft.current?.path === p;
  const sessionNote = useRef<Partial<Record<Lang, number>>>({});

  const wsId = ws?.hub ?? null;
  const wsRef = useRef(wsId);
  wsRef.current = wsId;
  // an example opened where it is: the server says so, with its name, however the window was opened (with or
  // without ?example=, paperboat tells it), as does this window's URL for the hub it first opened.
  // Read-only: nothing on the page changes it (the server refuses anyway); its banner copies it
  const firstHub = useRef<string | null | undefined>(undefined);
  if (firstHub.current === undefined && ws !== undefined) firstHub.current = wsId;
  const example = ws?.example ?? (opened && ws && ws.hub === firstHub.current ? { id: opened.id } : undefined);
  const exampleName = example && (opened?.id === example.id ? opened.name : (example.name ?? ws?.name ?? "It"));
  const locked = example ? `${exampleName} is an example: copy it to change it` : undefined;
  const ro = !!locked;
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const changeTheme = (t: Theme) => set("theme", t);
  useEffect(() => writeStored("malachite.rail.wide", wide), [wide]);
  useEffect(() => {
    if (wsId) writeStored(`malachite.tabs:${wsId}`, tabs);
  }, [tabs]);
  useEffect(() => {
    if (wsId) writeStored(`malachite.tab:${wsId}`, current);
  }, [current]);
  useEffect(() => {
    if (wsId) writeStored(`malachite.preview:${wsId}`, preview);
  }, [preview]);
  // a preview is never pinned, and one closed, renamed or moved is gone (a renamed one comes back kept)
  useEffect(() => {
    if (preview && (pinned.has(preview) || !tabs.includes(preview))) setPreview(null);
  }, [preview, pinned, tabs]);
  useEffect(() => {
    if (wsId) writeStored(`malachite.pinned:${wsId}`, [...pinned]);
  }, [pinned]);
  const strip = useMemo(() => orderTabs(tabs, pinned), [tabs, pinned]);

  const reload = useCallback(() => {
    api.tree().then(setTree, fail);
    api.index().then(setItems, fail);
  }, [fail]);
  const loadRecent = useCallback(
    () =>
      api.recent().then(
        (r) => setRecent(r.recent),
        () => {},
      ),
    [],
  );
  const loadWs = useCallback(
    () =>
      api.workspace().then((r) => {
        setWs(r.workspace);
        setHome(r.home);
        if (r.notHub) setNotHub(r.notHub);
      }, fail),
    [fail],
  );
  useEffect(() => {
    loadWs();
    api.apps().then(
      (all) => {
        knowApps(all);
        setApps(all.filter((a) => a.installed));
      },
      () => setApps([]),
    );
    api.examples().then(setExamples, () => {});
  }, [loadWs]);
  const { load, pending } = useHubLoad({
    blocksApi: () => blocksApi.current,
    currentRef,
    docStates,
    draft,
    dropDraft,
    fail,
    flush,
    liveView: () => liveView.current,
    loadRecent,
    modeRef,
    needs,
    needsHub,
    noteRef,
    open: (p, side, view, glance) => open(p, side, view, glance),
    plainView,
    reload,
    setFront,
    setHub,
    setHubs,
    setItems,
    setLinks,
    setLog,
    setNote,
    setPlain,
    setRuns,
    setTree,
    show,
    wsId,
  });

  useServerEvents({
    currentRef,
    draft,
    fail,
    load,
    loadShelf,
    loadWs,
    noteRef,
    opener,
    reload,
    saved,
    sessionNote,
    setItems,
    setLinks,
    setLog,
    setPeekVersion,
    setRunning,
    setRuns,
    setTree,
    show,
  });
  useEffect(() => {
    if (page === "log") api.log().then(setLog, fail);
  }, [page, fail]);

  const { closeTabs, glance, keep, open } = useTabActions({
    currentRef,
    editor,
    flush,
    loadRecent,
    setMode,
    strip,
  });
  useEffect(() => {
    const pg = new URLSearchParams(location.search).get("page");
    if (pg === "graph" || pg === "views" || pg === "log") setPage(pg);
  }, []);

  // links resolve by path and name only: the same function while only what is in files changes (a save), so a
  // note's rendering stays as it is
  const pathList = useMemo(() => items.map((i) => i.path).join("\n"), [items]);
  const resolve = useMemo(() => {
    const paths = pathList ? pathList.split("\n") : [],
      byName = new Map<string, string>();
    for (const p of paths) {
      const n = baseName(p).toLowerCase();
      byName.set(n.replace(/\.md$/, ""), p);
      byName.set(n, p);
    }
    const has = new Set(paths);
    return (l: string) => (has.has(l) ? l : has.has(`${l}.md`) ? `${l}.md` : (byName.get(l.toLowerCase()) ?? null));
  }, [pathList]);
  const allLinks = useMemo(() => hubLinks(items, resolve), [items, resolve]);
  /** The open note's links to files not written yet that Create can start (Note › Create all missing). */
  const missing = useMemo(() => (note ? missingIn(note.body, note.path, resolve) : []), [note, resolve]);

  // the hub's files as the kit's tree rows: in Important files, no minor one but the open file (and its folders),
  // which says it is hidden there
  const shownPath = revealed ?? current;
  const entries = useMemo(() => {
    const out: FileEntry[] = [];
    const conflict = new Set(hub?.conflicts ?? []); // a sync client's copy: marked so it gets looked at
    const walk = (es: Entry[], depth: number) => {
      for (const e of es) {
        const hidden = !allFiles && e.minor;
        if (hidden && shownPath !== e.path && !shownPath?.startsWith(`${e.path}/`)) continue;
        const badge = conflict.has(e.path) ? "conflict" : hidden && e.kind === "file" ? "hidden" : undefined;
        const at = out.push({
          path: e.path,
          name: e.name,
          depth,
          kind: e.kind === "dir" ? "folder" : "file",
          ...(badge ? { badge } : {}),
        });
        if (e.children) walk(e.children, depth + 1);
        if (e.children?.length && out.length === at) out.pop(); // a folder of minor files only (views/): hidden with them
      }
    };
    walk(tree, 0);
    return out;
  }, [tree, hub?.conflicts, allFiles, shownPath]);
  const shownItems = useMemo(() => (allFiles ? items : items.filter((i) => !i.minor)), [items, allFiles]);
  const {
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
  } = useFileActions({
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
    openApp: (app: string, p: string, copy: boolean) => openApp(app, p, copy),
    reload,
    setRevealed,
    setTrashVersion,
    show,
    strip,
    tree,
    ws,
    wsId,
  });
  useEffect(() => setRevealed(null), [current]);
  // ponytail: a row inside a folder the reader collapsed stays hidden; open its folders if that bites
  useEffect(() => {
    if (revealed)
      document.querySelector(`.file-row[title="${CSS.escape(revealed)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [revealed]);

  const {
    appFor,
    card,
    createFiles,
    onLink,
    openApp,
    openSwitcher,
    runAll,
    runCell,
    settle,
    showFiles,
    stopCell,
    switchTo,
  } = useWindowActions({
    apps,
    draft,
    fail,
    flush,
    glance,
    hub,
    keep,
    load,
    locked,
    open,
    prune,
    recent,
    reload,
    setRuns,
    shared,
    show,
    step,
    ws,
  });
  const {
    blockRun,
    blocksApi,
    codePalette,
    dropBlocks,
    embedCreatable,
    embedCreate,
    embedTargets,
    fileKeys,
    followLink,
    keepBackup,
    linkLook,
    liveView,
    mediaFor,
    mermaidToDrawing,
    noteExt,
    noteKeys,
    noteMenu,
    renderEmbed,
    setProps,
  } = useNoteEditing({
    appFor,
    card,
    createFiles,
    current,
    currentRef,
    draft,
    fail,
    flush,
    glance,
    items,
    locked,
    lockedRef,
    look,
    mode,
    note,
    onLink,
    open,
    openApp,
    reload,
    resolve,
    ro,
    runAll,
    runCell,
    runs,
    show,
    stopCell,
  });

  // About asks the server for the hub format and Paperboat's version as it opens
  const openAbout = () => {
    setAbout({});
    api.about().then(
      (r) => setAbout((a) => a && r),
      () => {},
    );
  };

  const {
    closeFile,
    closeHub,
    copyExample,
    copyTo,
    installAndOpen,
    newHub,
    offerExample,
    onRecent,
    openExample,
    openFile,
    openFolder,
    openPath,
    pickFolder,
    recentItems,
    saveAs,
    switchHub,
  } = useHubFlow({
    closeTabs,
    current,
    draft,
    dropDraft,
    example,
    examples,
    fail,
    flush,
    home,
    hubs,
    loadRecent,
    locked,
    note,
    open,
    opener,
    pending,
    plain,
    recent,
    reload,
    setExamples,
    setWs,
    show,
    ws,
    wsRef,
  });

  const { commands, exampleFooter, searchItems, shot } = useWindowCommands({
    actions,
    allFiles,
    blocksApi,
    changeTheme,
    closeFile,
    closeHub,
    createFiles,
    editor,
    examples,
    fail,
    fileSteps,
    fit,
    flush,
    focusMode,
    fromTemplate,
    glance,
    hub,
    inFiles,
    items,
    keep,
    liveView,
    locked,
    missing,
    mode,
    newNote,
    note,
    noteMenu,
    noteSize,
    offerExample,
    openAbout,
    openExample,
    openFile,
    openFolder,
    openSwitcher,
    own,
    recentItems,
    ro,
    runAll,
    setEditor,
    setMode,
    setShownFiles,
    setTrashVersion,
    shelf,
    show,
    showFiles,
    shownItems,
    theme,
    undoWords,
    ws,
  });
  const { describe, fileTree } = useFileTree({
    actions,
    current,
    entries,
    fail,
    fileSteps,
    filesIn,
    glance,
    items,
    own,
    refuse,
    reload,
    revealed,
    ro,
  });
  const t = current ? extOf(current) : "";
  const liveProps = useMemo(
    () => (note ? split(front?.path === note.path ? front.text : note.text).props : {}),
    [note, front],
  );
  const nRunning = Object.values(running).filter(Boolean).length;
  // the Hub page of Settings: what each of its keys does
  const hubPageActs: HubPageActs = {
    copy: () => copyTo(),
    connect: () => setDlg("connect"),
    make: () => setMaking({}),
    hubSet: (k, v) => api.hubSet(k, v).then(setHub, fail),
    rename: () =>
      hub &&
      setAsk({
        help: HELP["rename-hub"],
        title: "Rename the hub",
        label: "Name",
        value: hub.name,
        ok: "Rename",
        note: "The folder keeps its name; apps show this one.",
        run: (n) =>
          n.trim() &&
          api.hubSet("name", n.trim()).then((h) => {
            setHub(h);
            document.title = `${h.name} · Malachite`;
            api.hubs().then(setHubs);
            loadWs();
          }, fail),
      }),
    move: () => hub && show(toast("malachite.msg.hub-moved-how", { hub: hub.name })),
    remove: () =>
      hub && api.hubBrought(hub.id).then((b) => setRemoving({ id: hub.id, name: hub.name, brought: b }), fail),
    install: (r) => installNeeds([r]),
    fail,
  };
  // in a window too narrow for the bar's keys: icons only (the kit's useBarFit; New note's name its .bar-label)
  const bar = useBarFit();
  const mdCount = items.filter((i) => i.type === "md").length;

  return (
    <DocsScope docs={docsAt()}>
      {/* the kit's own toasts link Learn more to Malachite's docs */}
      <div className={`win frame${ws ? "" : " start"}`}>
        <Morph app="malachite" label="Malachite" before={settle} />
        <TopBar
          {...{
            bar,
            closeHub,
            commands,
            fit,
            fromTemplate,
            home,
            hubs,
            nRunning,
            newHub,
            newNote,
            notes,
            openFolder,
            opener,
            peekVersion,
            recentItems,
            ro,
            shelf,
            showFiles,
            switchHub,
            ws,
          }}
        />

        {ws && (
          <Rail
            help={HELP.rail}
            label="Malachite pages"
            wide={wide}
            onWide={setWide}
            page={page}
            onPage={(p) => setPage(p as Page)}
            pages={[
              { id: "notes", label: "Notes", icon: "a-notes", keys: "Alt+1", count: nRunning ? "live" : mdCount },
              { id: "views", label: "Views", icon: "a-views", keys: "Alt+2" },
              { id: "graph", label: "Graph", icon: "a-trace", keys: "Alt+3" },
              { id: "log", label: "Log", icon: "a-log", keys: "Alt+4" },
            ]}
            foot={[
              { id: "search", label: "Search", icon: "search", keys: "Ctrl+K" },
              { id: "settings", label: "Settings", icon: "a-settings", keys: "Ctrl+," },
              { id: "help", label: "Help", icon: "question", keys: "F1" },
            ]}
            onFoot={(id) => {
              if (id === "search") setSearch(true);
              else if (id === "settings") setSettings("general");
              else openAbout();
            }}
          />
        )}

        {!ws && <StartPage {...{ home, newHub, onRecent, openFile, openFolder, opener, recent, ws }} />}
        {ws && (
          <main className="pages">
            {example && (
              <div data-help={HELP["example-banner"]} style={{ display: "contents" }}>
                <ExampleBanner
                  name={exampleName!}
                  pkg={examplePackage(
                    examples.find((x) => x.id === opened?.id && x.source !== "index") ?? {
                      package: null,
                      version: null,
                    },
                  )}
                  folder={opened?.to && tilde(opened.to, home)}
                  onCopy={copyTo}
                />
              </div>
            )}
            {hubNeeds && !hubNeeds.hidden && !ro && (
              <div data-help={HELP["hub-needs"]} style={{ display: "contents" }}>
                <NeedsNotice
                  {...noticeWords(hubNeeds.ctx, hubNeeds.rows.length)}
                  needs={hubNeedRows(hubNeeds.rows)}
                  allFrom={1}
                  onInstall={(r) => void installNeeds([r])}
                  onInstallAll={async (all) => {
                    // the index's install here; the hub's own, in a hub you don't trust, ask the question again (a toolkit unticked)
                    const own = all.filter((r) => r.path ?? r.install?.path),
                      index = all.filter((r) => !own.includes(r));
                    const again = own.length
                      ? await api.hubPackagesAsk(own.map((r) => r.name)).catch((e) => {
                          fail(e);
                          return null;
                        })
                      : null;
                    await installNeeds(again?.trusted ? all : index);
                    if (again && !again.trusted && again.ask.length) setHubAsk(again);
                  }}
                  onDetails={(r) =>
                    show(
                      toast("malachite.msg.hub-package-not-installed", {
                        name: r.install?.package ?? r.name,
                        error: r.work?.why ?? "",
                      }),
                    )
                  }
                  onHide={() => needs.hide(NEEDS)}
                />
              </div>
            )}
            {page === "notes" && (
              <div className="notes-page" data-help={HELP.notes}>
                <FilesPanel
                  {...{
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
                  }}
                />

                <NoteBay
                  {...{
                    actions,
                    apps,
                    blockRun,
                    blocksApi,
                    closeTabs,
                    codePalette,
                    ctx,
                    dirty,
                    docStates,
                    draft,
                    dropBlocks,
                    embedCreatable,
                    embedCreate,
                    embedTargets,
                    fail,
                    fileKeys,
                    followLink,
                    glance,
                    hub,
                    installed,
                    items,
                    keep,
                    keepBackup,
                    linkLook,
                    links,
                    liveProps,
                    liveView,
                    locked,
                    look,
                    made,
                    mediaFor,
                    mermaidToDrawing,
                    mode,
                    newNote,
                    note,
                    noteExt,
                    noteKeys,
                    noteMenu,
                    noteSize,
                    openApp,
                    own,
                    plain,
                    plainView,
                    prose,
                    renderEmbed,
                    restored,
                    ro,
                    runAll,
                    runs,
                    setCtx,
                    setMode,
                    setPlain,
                    setProps,
                    show,
                    stopCell,
                    strip,
                    t,
                    tabItems,
                    typed,
                    unsaved,
                  }}
                />

                <LinksPanel
                  {...{
                    allLinks,
                    current,
                    dropDraft,
                    fail,
                    fit,
                    glance,
                    items,
                    links,
                    onLink,
                    reload,
                    setFront,
                    setLinks,
                    setNote,
                    setRestored,
                    t,
                  }}
                />
              </div>
            )}
            {page !== "notes" && (
              <OtherPages {...{ allLinks, current, fail, glance, items, log, mdCount, ro, show, wsId }} />
            )}
          </main>
        )}

        <WindowDialogs
          {...{
            appFor,
            apps,
            commands,
            editor,
            example,
            exampleFooter,
            hub,
            hubPageActs,
            installAndOpen,
            locked,
            open,
            openApp,
            searchItems,
            set,
            setEditor,
            shared,
            switchTo,
            ws,
          }}
        />
        <OpenDialogs
          {...{
            copyExample,
            current,
            describe,
            dropDraft,
            entries,
            flush,
            hubs,
            nameFromTemplate,
            newHub,
            open,
            openPath,
            opener,
            saveAs,
            shelf,
            switchHub,
            ws,
          }}
        />
        <HubDialogs {...{ answerHub, apps, fail, hub, loadShelf, pickFolder, setHubs, show }} />
        {about && (
          <HelpScope id={HELP.about}>
            <About
              app="malachite"
              role="The hub of your work: notes, cells and every app's files"
              version={__VERSION__}
              paperboat={about.paperboat}
              repo="paperboatlab/malachite"
              credits={CREDITS}
              onClose={() => setAbout(null)}
              info={
                [about.format && `hub format ${about.format}`, __COMMIT__ && `commit ${__COMMIT__}`]
                  .filter(Boolean)
                  .join(" · ") || undefined
              }
            />
          </HelpScope>
        )}
        {shot.element}
        <Toasts toasts={toasts} onDismiss={dismiss} />
        <HelpScope id={HELP["server-gone"]}>
          <ServerGone app="Malachite" />
        </HelpScope>
      </div>
    </DocsScope>
  );
}

/** The rail's width and the panels as the window kept them (client/state/layout.ts). */
const keptLayout = () => ({
  wide: readStored("malachite.rail.wide", isBool),
  panels: readStored("malachite.panels", isPanels),
});

const isPanels = (v: unknown): v is { l: boolean; r: boolean } =>
  !!v &&
  typeof v === "object" &&
  typeof (v as { l?: unknown }).l === "boolean" &&
  typeof (v as { r?: unknown }).r === "boolean";
