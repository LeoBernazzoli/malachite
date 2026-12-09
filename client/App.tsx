// Malachite's page (agent-docs/rebrand/apps/malachite): the bar (the menu bar, the hub's workspace well, the
// keys, the window keys), the rail (Notes, Views, Graph, Log; the foot Search, Settings, Help), and on Notes the
// hub's files, the note and its Links as cards that hide to slim bars. With no hub open, the Start page (the
// one file workflow, agent-docs/rebrand/apps/files: Malachite works in hubs only). The parts are the kit's
// (@paperboatlab/ui): the menus and the command registry, the workspace parts, the file tree, the editor and
// its languages, the plot, the canvas layout; Malachite brings the hub, its notes and cells. Files are the record.
import {
  About,
  AppMark,
  AppSettings,
  AskDialog,
  DocsScope,
  GeneralSettings,
  ExampleBanner,
  ExampleOffer,
  EXAMPLES_TO_INSTALL,
  EXAMPLES_TO_INSTALL_LABEL,
  HelpScope,
  exampleLine,
  examplePackage,
  installOffer,
  offeredAddons,
  type OfferedAddon,
  formatBytes,
  holdKeys,
  Key,
  Menu,
  MenuBar,
  Notifications,
  Panel,
  PanelsKey,
  Rail,
  Search,
  SettingRow,
  Settings,
  SettingsSection,
  ShortcutList,
  SplitKey,
  Toasts,
  WindowKeys,
  exampleFromUrl,
  isEnabled,
  readStored,
  useFocusMode,
  usePanelFit,
  useScale,
  useShortcuts,
  useTheme,
  useToasts,
  useBarFit,
  writeStored,
  type Ask,
  type Command,
  type Example,
  type MenuEntry,
  type SearchItem,
  type Theme,
  type IconName,
} from "@paperboatlab/ui";
import {
  DocStates,
  Editor,
  EditorSettingsPane,
  EditorTabs,
  afterClose,
  reloadText,
  languageFor,
  markdown,
  openTab,
  orderTabs,
  tabMenu,
  editorOf,
  editorPatch,
  paletteOf,
  type EditorSettings,
  type Session,
} from "@paperboatlab/ui/editor";
import { EditorView, type KeyBinding } from "@codemirror/view";
import {
  FileTree,
  editUndoLabels,
  fileIconFor,
  undoFocus,
  useFileHistory,
  type FileEntry,
  type FileStep,
} from "@paperboatlab/ui/files";
import { ConnectHub, HubSettings, OpenFile, SaveFile, folderOf, type Hub as KitHub } from "@paperboatlab/ui/hub";
import {
  AppSwitcher,
  Morph,
  NotAHub,
  ServerGone,
  useSettings,
  Start,
  focusFiles,
  openInApp,
  openInItem,
  switchItems,
  type SwitchItem,
  type LoadedSettings,
  TypedPath,
  Unsaved,
  WorkspaceWell,
  baseName,
  recentFor,
  recentMenu,
  shell,
  tilde,
  useOpening,
  type RecentEntry,
} from "@paperboatlab/ui/workspace";
import { redo, undo } from "@codemirror/commands";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { join, patch, split } from "../shared/frontmatter.ts";
import { HubQuestion } from "./HubQuestion.tsx";
import { EDITOR_KEYS, MENUS, OWN, malachiteCommands, type Page } from "./commands.ts";
import { HELP, docsAt, f1Key, news, openDocs, toast } from "./help.ts";
import type { MessageId, Values } from "../shared/messages.ts";
import { HubPackagesSettings } from "./HubPackagesSettings.tsx";
import { MakePackage } from "./MakePackage.tsx";
import { RemoveHub } from "./RemoveHub.tsx";
import { TemplatePicker } from "./TemplatePicker.tsx";
import { NO_TEMPLATES, templateAskNote, templateCount, type TemplateRow, type TemplateShelf } from "./templateWords.ts";
import { clashToast, failedToast, installedToast, unreadToast, type Brought } from "./hubAsk.ts";
import { hubNeedRows, noticeWords, type HubNeedRow } from "./hubNotice.ts";
import { NeedsNotice, useNeeds } from "@paperboatlab/ui/packages";
import {
  api,
  fileOps,
  listen,
  settingsIO,
  patchItems,
  type Cell,
  type Entered,
  type HubConf,
  type HubPackages,
  type KnownHub,
  type Place,
  type Workspace,
  type Entry,
  type Item,
  type Lang,
  type Links,
  type LogEvent,
  type NoteData,
  type Props,
  type Run,
} from "./api.ts";
import { fileMenu, type FileActions } from "./fileMenu.ts";
import { FileGlyph, TEXT, knowApps, mediaOf, ownerOf, extOf, type RegistryApp } from "./files.tsx";
import { MediaEmbed } from "./Media.tsx";
import { CellView, PropsEditor, RunCard, type CardActs, type CodeLook } from "./Note.tsx";
import { valuesIn } from "./views.ts";
import { openSearchPanel } from "@codemirror/search";
import { createIn, createPath, decoded, missingIn, newFilePath, newFileTypes, startable } from "./create.ts";
import { headings } from "./embeds.ts";
import { Ev, LinksCard, Runtimes } from "./Side.tsx";
import { HubGraph, hubLinks } from "./Graph.tsx";
import { ViewsPage } from "./Views.tsx";
import { HubTrash, kept } from "./Trash.tsx";
import { NOTE_SIZES, noteSizeKeys } from "./noteSize.ts";
import { renderer } from "./markdown.ts";
import { insertTable } from "./TableGrid.tsx";
import { BlockEditor, type BlockApi, type Dropped, type EmbedTarget } from "./editor/BlockEditor.tsx";
import { tableEdit } from "./tableEdit.tsx";
import { DiagramEmbed, DiagramFile, DiagramSurface } from "./Diagram.tsx";
import { LANGS } from "../shared/langs.ts";
import { CsvEmbed, CsvPlot, ModelicaEmbed, NoteEmbed } from "./Embeds.tsx";
import { CREDITS } from "./credits.ts";
import { FlowCard } from "./FlowCard.tsx";
import { backupPath, diagramPath, fromMermaid, isDiagram, linkPath, toSvg } from "../shared/diagram.ts";

declare const __VERSION__: string, __COMMIT__: string; // scripts/build.ts

/** The note's view. Blocks is the one-mode editor (malachite#141), in preview beside Read, Live and Edit until it does all they do. */
/** A note is edited in Blocks (malachite#141); its Markdown, raw, only from Ctrl K › Edit source. */
type Mode = "blocks" | "source";
/** The fences that are cells (run in the hub's session), in the note and its source: each language by its name, and the
 *  other names a fence may give it. */
/** The fence languages a cell runs in, as the server reads them (its short names too). */
const CELL_LANGS = Object.keys(LANGS);
/** The NeedsNotice's one key: the open hub (its name the key's context). */
const NEEDS = "hub";

/** A cell drawn into Live: Read's cell, known by its hash as the server knows it (the code may be unsaved). */
function LiveCell({
  lang,
  code,
  note,
  runs,
  look,
  onRun,
  onStop,
}: {
  lang: string;
  code: string;
  note: NoteData;
  runs: Record<string, Run>;
  look: CodeLook;
  onRun: (c: Cell) => void;
  onStop: (c: Cell) => void;
}) {
  const L: Lang = lang.startsWith("j") ? "julia" : "python";
  const [hash, setHash] = useState(() => note.cells.find((c) => c.lang === L && c.code === code)?.hash ?? "");
  useEffect(() => {
    hashOf(L, code).then(setHash);
  }, [L, code]);
  const at = note.cells.findIndex((c) => c.hash === hash),
    cell: Cell = { lang: L, code, hash, line: at >= 0 ? note.cells[at].line : 0 };
  return (
    <CellView
      cell={cell}
      n={at >= 0 ? at + 1 : "·"}
      run={hash ? (runs[hash] ?? note.outputs[hash]) : undefined}
      sealed={note.sealed}
      look={look}
      onRun={() => onRun(cell)}
      onStop={() => onStop(cell)}
    />
  );
}
/** server/note.ts cellHash, in the page. */
async function hashOf(lang: Lang, code: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${lang}\n${code}`));
  return [...new Uint8Array(d)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 16);
}
/** The cell around `pos` in a note's text (server/note.ts parse's fences): its language and code, else null. */
function cellAt(text: string, pos: number): { lang: Lang; code: string; line: number } | null {
  const front = text.length - split(text).body.length,
    lines = text.slice(front).split("\n");
  const LANGS: Record<string, Lang> = { julia: "julia", jl: "julia", python: "python", py: "python" };
  let at = front;
  for (let i = 0; i < lines.length; i++) {
    const fence = /^(`{3,}|~{3,})\s*([\w+-]*)/.exec(lines[i]);
    if (!fence) {
      at += lines[i].length + 1;
      continue;
    }
    let j = i + 1,
      end = at + lines[i].length + 1;
    while (j < lines.length && !(/^(`{3,}|~{3,})\s*$/.test(lines[j]) && lines[j][0] === fence[1][0]))
      end += lines[j++].length + 1;
    const lang = LANGS[fence[2].toLowerCase()];
    if (pos >= at && pos <= end + (lines[j]?.length ?? 0))
      return lang ? { lang, code: lines.slice(i + 1, j).join("\n"), line: i } : null;
    at = end + (j < lines.length ? lines[j].length + 1 : 0);
    i = j;
  }
  return null;
}
/** a/b/../c → a/c */
const normalise = (p: string) =>
  p
    .split("/")
    .reduce<string[]>((o, s) => (s === ".." ? o.slice(0, -1) : s && s !== "." ? [...o, s] : o), [])
    .join("/");
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isStr = (v: unknown): v is string => typeof v === "string";
const isList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
// a read-only editor (an example, a sealed note) the kit leaves unfocusable; this one takes the focus and its
// state stays read-only, so Vim's and Helix's keys move about it and `:w` reaches Malachite's Save, which says why
// not (the kit's Editor puts `extra` ahead of its read-only: the first editable value wins)
const FOCUSABLE = EditorView.editable.of(true);
// the editor asks the hub's running session (lint, complete): /api/ask answers only while one runs
const SESSIONS: Record<Lang, Session> = {
  julia: { request: (op, args) => api.ask("julia", op, args) },
  python: { request: (op, args) => api.ask("python", op, args) },
};
// the example this window opened (paperboat example open's ?example=…, paperboat#75): read once, at load
const opened = exampleFromUrl(location.search);
// the window's sketch for the Panels key's previews (64 × 44)
// The note's minimum width: about 45 characters of its prose at the usual size, the shortest line that still reads as
// a paragraph (app.css lays the note's foot on two rows there). In a narrower window Files and Links fold to their slim
// bars (the kit's usePanelFit), the last opened kept while it fits, Files before Links when neither has been opened.
// What the row takes besides: the rail (the kit's `rail`, a bar at the bottom below its RAIL_BREAK), the frame's
// gutter after it, the bay's padding round the note.
const NOTE_MIN = 360,
  FILES_W = 262,
  LINKS_W = 300,
  GUTTER = 14,
  ROW_FIXED = GUTTER + 2 * (GUTTER + 1);
const LAYOUT = { l: [4, 4, 14, 36], m: [20, 4, 26, 36], r: [48, 4, 12, 36] } as const satisfies Record<
  string,
  [number, number, number, number]
>;

export function App({ settings: loaded }: { settings: LoadedSettings }) {
  // every app's settings ($PAPERBOAT_HOME/settings.json through the kit's schema), live: a change anywhere shows here
  const [shared, set] = useSettings(settingsIO, loaded);
  // Blocks, the one-mode editor in the making (malachite#141), only when Settings › Malachite › Preview asks for it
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
  const [ws, setWs] = useState<Workspace | null | undefined>(undefined); // undefined: not asked yet; null: the Start page
  const [home, setHome] = useState<string>();
  const [recent, setRecent] = useState<RecentEntry[]>([]); // $PAPERBOAT_HOME/recent.json, every app's
  const [dlg, setDlg] = useState<"" | "connect" | "open" | "save" | "folder" | "file" | "copy">("");
  const [notHub, setNotHub] = useState<{ name: string; path: string } | null>(null);
  const [unsaved, setUnsaved] = useState<{ closing?: string; then: () => void } | null>(null);
  const [hub, setHub] = useState<HubConf | null>(null);
  const [hubs, setHubs] = useState<KnownHub[]>([]);
  const [settings, setSettings] = useState<string | null>(null); // the page Settings is open on
  const [restored, setRestored] = useState(0);
  const [apps, setApps] = useState<RegistryApp[]>([]); // installed beside Malachite: they open their own files
  const [tree, setTree] = useState<Entry[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [page, setPage] = useState<Page>("notes");
  const [wide, setWide] = useState(() => readStored("malachite.rail.wide", isBool) ?? false);
  // Files and Links shown or hidden, kept as the other apps keep theirs: a page loaded again (a reload, Back through a
  // morph) has them as they were, so focus mode, kept too, still holds (QA of Morph mode, B5)
  const [hideL, setHideL] = useState(() => readStored("malachite.panels", isPanels)?.l ?? false);
  const [hideR, setHideR] = useState(() => readStored("malachite.panels", isPanels)?.r ?? false);
  useEffect(() => {
    writeStored("malachite.panels", { l: hideL, r: hideR });
  }, [hideL, hideR]);
  // Focus mode (Ctrl Shift F, View › Focus mode; paperboat-ui#67; Ctrl Shift Enter is Run all cells): Files and Links collapse, the note stays; the same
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
  const [trashOpen, setTrashOpen] = useState(false),
    [trashVersion, setTrashVersion] = useState(0);
  // the open tabs, kept per hub (read when the hub opens)
  const [tabs, setTabs] = useState<string[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  // the tab a look opened (a click in Files, search, a link, a backlink, the graph, Views): the next look takes its
  // place; an edit, a double click, Pin or Keep open keeps it (the kit's openTab, the hub's Preview tabs note)
  const [preview, setPreview] = useState<string | null>(null);
  const [pinned, setPinned] = useState<ReadonlySet<string>>(new Set());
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
  // what is typed and not yet saved, and in which file: kept out of React state, so a key redraws the editor
  // only (not the whole page); the page hears that there is some (`dirty`), and saves 700 ms after the last key
  const draft = useRef<{ path: string; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  // leaving the page (a reload, a morph, the window closing) asks while something typed isn't saved
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [dirty]);
  const [front, setFrontState] = useState<{ path: string; text: string } | null>(null); // the front matter as typed: Live's properties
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
  const [search, setSearch] = useState(false);
  const [examples, setExamples] = useState<Example[]>([]);
  // the offer to install the package of an example you don't have (paperboat#296): which, and what the package adds
  const [offer, setOffer] = useState<{
    id: string;
    name: string;
    pkg: string;
    version?: string;
    index?: string;
    adds?: OfferedAddon[];
  } | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  // New note from a template (malachite#204): the installed templates (yours, in every hub), asked again as the window
  // comes back (a package installed from the Launcher brings some) and as the picker opens
  const [shelf, setShelf] = useState<TemplateShelf[]>([]);
  const [picking, setPicking] = useState(false);
  const loadShelf = useCallback(() => api.templates().then(setShelf, () => setShelf([])), []);
  const [about, setAbout] = useState<{ format?: number; paperboat?: string | null } | null>(null);
  const notes = useToasts();
  const opener = useOpening(); // a hub on its way: Start, the well and Open a hub say so
  const { toasts, show, dismiss, fail, copy } = notes;
  const [hubAsk, setHubAsk] = useState<HubPackages | null>(null);
  const [making, setMaking] = useState<{ paths?: string[] } | null>(null); // Make a package… (malachite#204)
  const [removing, setRemoving] = useState<{ id: string; name: string; brought: Brought } | null>(null); // Remove from the list, and what only it brought  // a hub that isn't yours asks before its own packages install
  // its NeedsNotice (needs-notice-p7-3a9f.html): the hub's needs, each with its install; hidden until it opens again.
  // The kit's useNeeds holds them (paperboat-ui#221): one key, the open hub; each install's work on its row (installing,
  // done, refused in the kit's words, Details the whole), then the hub checked again
  const needs = useNeeds<HubNeedRow, string>({
    check: () => api.hubPackagesCheck().then((c) => c.notice),
    install: async (r, work) => {
      work.line("checking it fits…");
      const done = await api.hubPackagesInstall({
        package: r.install!.package,
        version: r.install!.version,
        ...((r.path ?? r.install!.path) ? { path: r.install!.path ?? r.path } : {}),
      });
      if (done?.ask) {
        // the hub's own in a hub you don't trust: its question again
        if (done.ask.ask.length) setHubAsk(done.ask);
        return false;
      }
    },
  });
  const hubNeeds = needs.entries.find((e) => e.key === NEEDS);
  const needsHub = useRef(""); // the open hub's name, as its notice says it
  const setRows = (rows: HubNeedRow[]) => {
    if (needs.has(NEEDS)) needs.put(NEEDS, needsHub.current, rows);
  };
  const answerHub = (o: HubPackages, install: string[], trust: boolean) => {
    setHubAsk(null);
    api
      .hubPackagesAnswer({ install, trust, asked: o.ask.map((a) => ({ name: a.name, version: a.version })) })
      .then((r) => {
        r.installed.forEach((x) => show(news(installedToast(o.hub, x))));
        r.failed.forEach((x) => show(news(failedToast(o.hub, x))));
        setRows(r.notice);
      }, fail);
  };
  /** Installs, one after another, each its row's work; the hub checked again after one went in. */
  const installNeeds = (rows: HubNeedRow[]) => needs.install(NEEDS, rows);
  const currentRef = useRef(current);
  currentRef.current = current;
  // each file's undo, kept while other files show (paperboat-ui#205): the shown, a pinned or an unsaved one never
  // dropped for room
  const [docStates] = useState(() => new DocStates());
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const plainView = useRef<EditorView | null>(null);
  docStates.hold = (p) => p === currentRef.current || pinned.has(p) || draft.current?.path === p;
  const sessionNote = useRef<Partial<Record<Lang, number>>>({});
  const saveNote = useRef<number | undefined>(undefined); // a failed save's toast; the next save that works ends it

  const wsId = ws?.hub ?? null;
  const wsRef = useRef(wsId);
  wsRef.current = wsId;
  // an example opened where it is: the server says so, with its name, however the window was opened (with or
  // without ?example=, paperboat tells it: pb#91), as does this window's URL for the hub it first opened.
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
  // a file to open once its hub is open: a deep link (/?open=<path in the hub>&mode=edit), a file opened from outside
  const pending = useRef<{ path: string; mode: Mode } | null>(
    (() => {
      const u = new URLSearchParams(location.search),
        p = u.get("open"),
        m = u.get("mode");
      return p ? { path: p, mode: m === "edit" || m === "source" ? "source" : "blocks" } : null; // ?mode=edit, as links said it
    })(),
  );
  // a hub opens: its tabs, its files, its settings; none: the Start page
  useEffect(() => {
    api.hubs().then(setHubs, () => setHubs([]));
    loadRecent();
    setTabs(wsId ? (readStored(`malachite.tabs:${wsId}`, isList) ?? []) : []);
    setCurrent(wsId ? (readStored(`malachite.tab:${wsId}`, isStr) ?? null) : null);
    setPreview(wsId ? (readStored(`malachite.preview:${wsId}`, isStr) ?? null) : null);
    setPinned(new Set(wsId ? (readStored(`malachite.pinned:${wsId}`, isList) ?? []) : []));
    dropDraft();
    setLog([]);
    setRuns({});
    setTrashOpen(false);
    docStates.clear(); // another hub: none of the last one's histories (a note at the same path would take one)
    if (!wsId) {
      setHub(null);
      setTree([]);
      setItems([]);
      document.title = "Malachite";
      return;
    }
    const go = pending.current;
    pending.current = null;
    if (go) open(go.path, false, go.mode);
    api.hub().then(
      (v) => {
        setHub(v);
        document.title = `${v.name} · Malachite`;
        const files = `${v.conflicts.slice(0, 3).join(", ")}${v.conflicts.length > 3 ? ", …" : ""}`;
        if (v.conflicts.length === 1) show(toast("malachite.msg.conflict-copy", { hub: v.name, files }));
        else if (v.conflicts.length)
          show(toast("malachite.msg.conflict-copies", { count: v.conflicts.length, hub: v.name, files }));
        // its packages (malachite#204): its own installed for you when it is yours, else asked; none without the CLI
        needs.keep([]);
        api.hubPackagesOpen().then(
          (o) => {
            needsHub.current = o.hub;
            needs.put(NEEDS, o.hub, o.notice);
            o.installed.forEach((x) => show(news(installedToast(o.hub, x))));
            o.failed.forEach((x) => show(news(failedToast(o.hub, x))));
            o.clash.forEach((x) => show(news(clashToast(o.hub, x))));
            if (o.ask.length) setHubAsk(o);
          },
          (e: { status?: number }) => {
            // no CLI (501), no packages; the CLI's refusal (502: a range it can't read) is said
            if (e.status === 502) show(news(unreadToast(v.name, e)));
          },
        );
      },
      (e) => show(toast("malachite.msg.hub-not-opened", { error: (e as Error).message ?? String(e) })),
    );
    reload();
  }, [wsId]);

  /** The file's note or text, read again; `disk`: it changed on disk while it shows, so the editor takes the new text
   *  in place, as one step Ctrl Z takes back (its key doesn't change, so it wouldn't be drawn again: malachite#207). */
  const load = useCallback(
    (p: string | null, disk = false) => {
      if (!p) {
        setNote(null);
        setPlain(null);
        setLinks(null);
        return;
      }
      const t = extOf(p);
      if (t === "md") {
        api.note(p).then((n) => {
          if (currentRef.current !== p) return;
          // typed in while the disk's text was on its way (a note just made: its own file event): the typing wins, as
          // when it came before the event, and saves over it
          if (disk && draft.current?.path === p) return;
          if (disk && noteRef.current?.path === p) {
            if (modeRef.current === "blocks") blocksApi.current?.reload(n.text);
            else if (liveView.current) reloadText(liveView.current, n.text);
          }
          setNote(n);
          setFront(null);
          setPlain(null);
          dropDraft(p);
        }, fail);
        api.links(p).then(
          (l) => currentRef.current === p && setLinks(l),
          () => setLinks(null),
        );
      } else {
        setNote(null);
        setLinks(null);
        if (TEXT.has(t) || t === "svg")
          api.text(p).then((s) => {
            if (currentRef.current === p) {
              if (disk && plainView.current) reloadText(plainView.current, s);
              setPlain(s);
              dropDraft(p);
            }
          }, fail);
        else setPlain(null);
      }
    },
    [fail],
  );
  useEffect(() => {
    setRuns({});
    load(current);
  }, [current, load]);
  // another file shows: what was typed in the one before is saved now, to that file
  useEffect(() => {
    if (draft.current && draft.current.path !== current) flush.current();
  }, [current]);

  // live: the hub (switched here or in another tab), files (anyone's changes), cells, sessions and the log
  useEffect(
    () =>
      listen((e) => {
        if (e.type === "workspace") loadWs();
        else if (e.type === "opening")
          opener.detail(e.detail as string); // what the server is doing: "Indexing 4 812 files"
        else if (e.type === "files") {
          // the server says what changed: the index is patched, the tree asked for only when a file came or went
          const upd = e.items as Item[] | undefined,
            gone = e.gone as string[] | undefined;
          if (!upd || !gone) reload();
          else {
            if (e.tree) api.tree().then(setTree, fail);
            if (upd.length || gone.length) setItems((its) => patchItems(its, upd, gone));
          }
          // the open file changed on disk (another editor, git): it shows again, unless something is typed in it
          // or the change is this page's own save
          const c = currentRef.current,
            it = upd?.find((i) => i.path === c);
          if (
            c &&
            (e.changed as string[]).includes(c) &&
            draft.current?.path !== c &&
            !(it && saved.current === `${c}:${it.mtime}`)
          )
            load(c, true);
          // a file a run card shows changed (the card shows its new text, its run as stale), or a file came or went in a
          // note that embeds a .jl or .py (an embed's card may appear or go)
          else if (
            c &&
            draft.current?.path !== c &&
            noteRef.current?.path === c &&
            ((e.changed as string[]).some((p) => noteRef.current!.cells.some((x) => x.file === p)) ||
              (e.tree && /!\[\[[^\]]+\.(jl|py)\b/i.test(noteRef.current.body)))
          )
            load(c);
        } else if (e.type === "cell") {
          const r = e.run as Run;
          if (e.path === currentRef.current) setRuns((m) => ({ ...m, [r.hash]: r }));
          setRunning((m) => ({ ...m, [r.lang]: r.state === "running" || r.state === "queued" }));
          setPeekVersion((v) => v + 1);
        } else if (e.type === "packages") {
          // a package installed or removed anywhere (paperboat#258): a new one, no restart;
          // an update takes effect after a session restart, offered here
          // a template's: New note › From a template lists it now, not once the window comes back (QA 0.4.0 N1)
          if (
            [e.ready, e.updated, e.removed].some(
              (l) => Array.isArray(l) && l.some((a: { kind?: string }) => a.kind === "template"),
            )
          )
            void loadShelf();
          const langs = (Array.isArray(e.restart) ? e.restart : []) as Lang[];
          show({
            ...news({ id: e.id as MessageId, title: String(e.title), detail: String(e.detail) }),
            actions: langs.length
              ? [
                  {
                    label:
                      langs.length > 1 ? "Restart sessions" : `Restart ${langs[0] === "python" ? "Python" : "Julia"}`,
                    primary: true,
                    run: () => {
                      for (const l of langs) api.restart(l).catch(fail);
                    },
                  },
                  { label: "Later", run: () => {} },
                ]
              : undefined,
          });
        } else if (e.type === "session") {
          if (e.state === "stopped") setRunning((m) => ({ ...m, [e.lang]: false }));
          // a session starting is background work (a container may be pulled): one toast, working, then its end
          const name = e.lang === "julia" ? "Julia" : "Python",
            id = sessionNote.current[e.lang as Lang];
          // a start says what it does past the first word: the hub's Julia packages installed, the runtime downloaded
          if (e.state === "starting")
            sessionNote.current[e.lang as Lang] = show({
              ...(id && { id }),
              ...toast("malachite.msg.session-starting", {
                lang: name,
                step: (e.detail as string | undefined) ?? "the cell runs once it is up",
              }),
              state: "working",
            });
          else if (id && e.state === "running") show({ id, ...toast("malachite.msg.session-started", { lang: name }) });
          else if (id && e.state === "failed")
            show({ id, ...toast("malachite.msg.session-not-started", { lang: name, error: String(e.error) }) });
          if (e.state !== "starting") delete sessionNote.current[e.lang as Lang];
          setPeekVersion((v) => v + 1);
        } else if (e.type === "log") {
          setLog((l) => [e.event, ...l].slice(0, 300));
          const c = currentRef.current;
          if (c && extOf(c) === "md")
            api.links(c).then(
              (l) => currentRef.current === c && setLinks(l),
              () => {},
            );
        }
      }),
    [reload, load, show, loadWs],
  );
  useEffect(() => {
    if (page === "log") api.log().then(setLog, fail);
  }, [page, fail]);

  /** Opens a file in a tab (to the side: kept, beside the current one, not shown); a note opens in Blocks unless asked
   *  (its source). `glance`: in the preview tab (Settings › Editor › Preview tabs off: kept). At most 12 kept tabs. */
  const strip_ = useRef({ tabs, current, preview, pinned, previews: true });
  strip_.current = { tabs, current, preview, pinned, previews: editor.previewTabs };
  const open = useCallback(
    (p: string, side = false, view: Mode = "blocks", glance = false) => {
      setPage("notes");
      if (!side) {
        setMode(view);
        api.opened(p).then(loadRecent, () => {});
      } // Open recent's files
      const was = strip_.current;
      const next = openTab(was, p, { keep: side || !glance || !was.previews, pinned: was.pinned, limit: 12 });
      strip_.current = { ...was, ...next, current: side ? was.current : p };
      setTabs(next.tabs);
      setPreview(next.preview);
      if (!side) setCurrent(p);
    },
    [loadRecent],
  );
  /** A look: the file in the preview tab. */
  const glance = useCallback((p: string) => open(p, false, "blocks", true), [open]);
  /** The preview becomes a normal tab, where it is. */
  const keep = useCallback((p: string | null) => {
    setPreview((v) => (p !== null && v === p ? null : v));
  }, []);
  // a diagram file has no keystroke and its drawing waits for Save: a press in it keeps the preview, so the next look
  // never takes a drawing away
  useEffect(() => {
    const press = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.(".dg-file")) keep(currentRef.current);
    };
    document.addEventListener("pointerdown", press, true);
    return () => document.removeEventListener("pointerdown", press, true);
  }, [keep]);
  /** Closes tabs (kit tabs.ts): what is typed in the shown one is saved first; its neighbour shows. */
  const closeTabs = (paths: string[]) => {
    if (current && paths.includes(current)) flush.current();
    const next = afterClose(strip, current, paths);
    setTabs(next.tabs);
    setCurrent(next.current);
    setPinned((s) => new Set([...s].filter((t) => !paths.includes(t))));
  };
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

  const saved = useRef(""); // "<path>:<mtime>" of this page's last save: its watcher event is not news
  const save = useCallback(
    async (p: string, text: string) => {
      if (lockedRef.current) {
        dropDraft();
        show(toast("malachite.msg.not-saved-example", { why: lockedRef.current }));
        return;
      }
      try {
        const r = await api.save(p, text);
        saved.current = `${p}:${r.mtime}`;
        if (draft.current?.path === p && draft.current.text === text) dropDraft(); // typed on while it saved: that stays to save next
        if (extOf(p) === "md")
          api.note(p).then(
            (n) => currentRef.current === p && setNote(n),
            () => {},
          ); // the note as saved (properties, cells)
        if (saveNote.current) show({ id: saveNote.current, ...toast("malachite.msg.saved-again", { path: p }) });
        saveNote.current = undefined;
      } catch (e) {
        saveNote.current = show({
          id: saveNote.current,
          ...toast("malachite.msg.save-failed", { name: baseName(p), error: (e as Error).message ?? String(e) }),
        });
      }
    },
    [show],
  );
  // save what is typed after a pause (and on Ctrl+S); the file is the record
  const timer = useRef<number | undefined>(undefined);
  const unsavedRef = useRef(unsaved);
  unsavedRef.current = unsaved;
  const flush = useRef(async () => {});
  const saving = useRef<{ d: { path: string; text: string }; done: Promise<void> } | null>(null);
  flush.current = async () => {
    clearTimeout(timer.current);
    const d = draft.current;
    if (!d) return;
    if (saving.current?.d === d) return saving.current.done; // Ctrl S heard twice (the editor's key and the window's): one save
    const done = save(d.path, d.text);
    saving.current = { d, done };
    try {
      await done;
    } finally {
      if (saving.current?.d === d) saving.current = null;
    }
  };
  const arm = () => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!unsavedRef.current) flush.current();
    }, 700);
  }; // asking Save or Don't save: it waits for the answer
  useEffect(() => {
    if (!unsaved && draft.current) arm();
  }, [unsaved]);
  /** A key in an editor: the text is held, the save armed; the page redraws only when it becomes dirty. */
  const typed = useCallback((path: string, text: string) => {
    const was = draft.current;
    draft.current = { path, text };
    if (!was) setDirty(true); // no state set on the other keys: not even one that ends up the same redraws
    if (was?.path !== path) keep(path); // the first key in this file keeps a preview, even while another file's draft still saves
    if (extOf(path) === "md") {
      // Live's properties follow the front matter: redrawn only when it changes
      const m = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---(\r?\n|$)/.exec(text),
        f = m ? m[0] : "",
        o = frontRef.current;
      if (!o || o.path !== path || o.text !== f) setFront({ path, text: f });
    }
    arm();
  }, []);
  /** Nothing typed any more (saved, discarded, or the file shown again); with `path`, only when it was typed there. */
  function dropDraft(path?: string) {
    if (path !== undefined && draft.current && draft.current.path !== path) return;
    clearTimeout(timer.current);
    draft.current = null;
    setDirty(false);
  }

  // undo in Files (paperboat-ui#205): a rename or move, Move to trash and a new file, note or folder are steps of the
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
  // typed at once went into it (QA of 0.3.0, N1). A file of another kind takes no caret: they are dropped.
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
  /** A rename or a move (Rename…, a drag): one step, with what it carried (a note's diagrams). */
  const moveFile = (from: string, to: string) =>
    savedFirst(from)
      .then(() => api.move(from, to))
      .then((r) => {
        movedTo(from, to);
        reload();
        step({ kind: "move", items: [{ from, to, expect: r.expect }], carried: r.carried });
      }, fail);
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
              if (to !== p) moveFile(p, to);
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
  // a right click on a tab (REBRAND "Tab menu"): the tab's group, then the file's menu without Open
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
          setHideL(false);
          setRevealed(t);
        },
        file: e ? fileMenu(e, actions, true) : [],
      },
    );
  };
  useEffect(() => setRevealed(null), [current]);
  // ponytail: a row inside a folder the reader collapsed stays hidden; open its folders if that bites
  useEffect(() => {
    if (revealed)
      document.querySelector(`.file-row[title="${CSS.escape(revealed)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [revealed]);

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

  // the runs' states come from the `cell` events only: the reply is the run as queued, and may come after its end
  const runCell = (c: Cell) => {
    if (current) {
      keep(current);
      api.run(current, c.hash).catch(fail);
    }
  };
  const stopCell = (c: Cell) => {
    api.interrupt(c.lang).catch(fail);
  };
  /** An app's own file opened in it (it works in the hub; an example's, as that example), or copied out to its folder:
   *  this window morphs into it, or it opens in a new one (Settings › General), once what is typed here is saved; a
   *  save that didn't go through keeps the window here (its toast says why). The kit's openInApp: a double click is
   *  one opening. */
  const openApp = (app: string, p: string, copy: boolean) => {
    const label = apps.find((a) => a.name === app)?.label ?? app;
    let r: Awaited<ReturnType<typeof api.openIn>> | undefined;
    return openInApp({ app, label, file: baseName(p) }, async () => (r = await api.openIn(app, p, copy)), {
      mode: shared.open,
      before: settle,
      path: `${copy ? "copy:" : ""}${p}`,
    })
      .then(() => {
        if (r && shared.open === "window")
          show(
            copy
              ? toast("malachite.msg.copied-to-app", { app: label, path: `${r.folder}/${r.file}` })
              : toast("malachite.msg.opened-in-app", { app: label, hub: hub?.name ?? "the hub" }),
          );
      })
      .catch(fail);
  };
  // the well's Files key (Show files): the Files panel shown and its tree focused; Switch app… (Alt A): this hub's
  // running apps and recent files (paperboat-ui#129)
  const showFiles = () => {
    setPage("notes");
    setTrashOpen(false);
    setHideL(false);
    focusFiles();
  };
  const [switcher, setSwitcher] = useState<SwitchItem[] | null>(null);
  const openSwitcher = () => {
    if (ws)
      void api
        .sessions()
        .catch(() => [])
        .then((s) => setSwitcher(switchItems(s, recent, ws.root, "malachite")));
  };
  /** What is typed saved first (Switch app…, Back through a morph); a save that didn't go through stays here. */
  const settle = async () => {
    if (draft.current) await flush.current();
    return !draft.current;
  };
  const switchTo = (it: Extract<SwitchItem, { kind: "app" }>) =>
    openInApp(
      { app: it.app, label: apps.find((a) => a.name === it.app)?.label ?? it.app, file: it.file },
      async () => ({ url: it.url }),
      { mode: shared.open, before: settle, path: "" },
    ).catch(fail);
  /** The installed app that opens a file, if another does. */
  const appFor = (p: string) => {
    const o = ownerOf(p);
    return o && apps.find((a) => a.name === o.name);
  };
  /** A run card's Open (a .jl in Julix when it is installed, else a tab here) and Clear output. */
  const card: Pick<CardActs, "open" | "clear"> = {
    open: (p) => {
      const app = appFor(p);
      if (app) void openApp(app.name, p, false);
      else open(p);
    },
    clear: (c) => {
      if (current && c.file)
        api.clear(current, c.file).then(() => {
          setRuns((m) => Object.fromEntries(Object.entries(m).filter(([, r]) => r.file !== c.file)));
          load(current);
        }, fail);
    },
  };
  /** Note › Run all cells: what is typed saved first, then every cell in order, whatever its language. */
  const runAll = async () => {
    if (!current) return;
    if (draft.current) await flush.current();
    keep(current);
    api.runAll(current).catch(fail);
  };
  /** Files links name that aren't written yet, made from their starters (malachite#98); a link's opens, an embed's
   *  draws in place. One that can't be made says why, and the rest are still made. Undo moves them to the trash and
   *  removes the folders made for them while they are empty. */
  const createFiles = async (paths: string[], openIt: boolean) => {
    const made: { path: string; expect?: unknown }[] = [];
    for (const p of paths) {
      // its undo removes the folders made for it, deepest first, while they are empty
      try {
        const r = await api.createFile(p);
        made.push({ path: r.path, expect: r.expect });
        prune.current.set(r.path, r.dirs);
      } catch (e) {
        fail(e);
      }
    }
    if (!made.length) return [];
    reload();
    if (openIt && made.length === 1) open(made[0].path);
    step({ kind: "create", items: made });
    return made.map((m) => m.path);
  };
  const onLink = (target: string, missing: boolean, embed = false) => {
    if (!missing) return glance(target);
    if (locked) return show(toast("malachite.msg.not-in-example", { target, why: locked }));
    if (!startable(target)) return show(toast("malachite.msg.not-written-here", { target }));
    createFiles([target], !embed);
  };

  // the note editor's own keys, ahead of Vim's or Helix's mode: Ctrl S (what :w runs), Ctrl Enter the cell at the
  // cursor, Ctrl Shift Enter every cell
  const keyAct = useRef({ save: () => {}, run: (_v: EditorView): boolean => false, runAll: () => {} });
  keyAct.current = {
    save: () => {
      if (lockedRef.current) show(toast("malachite.msg.not-saved-read-only", { why: lockedRef.current }));
      else if (!draft.current && note?.sealed && note.path === currentRef.current)
        show(toast("malachite.msg.not-saved-sealed"));
      else flush.current();
    },
    run: (v) => {
      const c = cellAt(v.state.doc.toString(), v.state.selection.main.head);
      if (!c && note && !note.sealed) {
        // a run card's line: its file runs
        const w = /!\[\[([^\]|#]+)/.exec(v.state.doc.lineAt(v.state.selection.main.head).text),
          p = w && resolve(w[1].trim());
        const card = p ? note.cells.find((x) => x.file === p) : undefined;
        if (card) {
          liveAct.current.run(card);
          return true;
        }
      }
      if (!c || !note || note.sealed) return false;
      hashOf(c.lang, c.code).then((hash) => liveAct.current.run({ ...c, hash }));
      return true;
    },
    runAll: () => {
      if (note?.cells.length && !note.sealed) runAll();
    },
  };
  const noteKeys = useMemo<KeyBinding[]>(
    () => [
      {
        key: "Mod-s",
        preventDefault: true,
        run: () => {
          keyAct.current.save();
          return true;
        },
      },
      { key: "Mod-Enter", preventDefault: true, run: (v) => keyAct.current.run(v) },
      {
        key: "Mod-Shift-Enter",
        preventDefault: true,
        run: () => {
          keyAct.current.runAll();
          return true;
        },
      },
    ],
    [],
  );
  const fileKeys = useMemo<KeyBinding[]>(() => [noteKeys[0]], [noteKeys]);

  // Edit source: the note's Markdown in CodeMirror; Ctrl Enter runs the cell at the caret, after a save
  const liveView = useRef<EditorView | null>(null);
  const liveAct = useRef({ run: (_c: Cell) => {} });
  liveAct.current = {
    run: async (cell) => {
      if (!current || !cell.hash) return;
      if (liveView.current && draft.current) await flush.current();
      runCell(cell);
    },
  };
  // the source's tables: a pipe table kept aligned as it is typed in (malachite#64)
  const tableAct = useRef({
    inline: (_s: string): string => "",
    say: (_id: MessageId, _v?: Values) => {},
    locked: (): string | undefined => undefined,
  });
  const inline = useMemo(() => renderer(resolve, current ?? "").inline, [resolve, current]);
  tableAct.current = { inline, say: (id, values) => show(toast(id, values)), locked: () => lockedRef.current };
  const editTables = useMemo(
    () =>
      tableEdit({
        inline: (s) => tableAct.current.inline(s),
        say: (id, v) => tableAct.current.say(id, v),
        locked: () => tableAct.current.locked(),
      }),
    [],
  );

  /** A picture, a video or a sound, wherever a note embeds one and in the file view. */
  const mediaFor = (path: string | null, alt: string) => (
    <MediaEmbed
      path={path}
      alt={alt}
      version={path ? items.find((i) => i.path === path)?.mtime : undefined}
      fail={fail}
      readOnly={ro}
      onSaved={(p) => {
        reload();
        show(toast("malachite.msg.media-saved", { path: p }));
      }}
    />
  );
  /** A file of another kind a note embeds, drawn read-only: a flow (FlowCard), a note or its section, a CSV, a
   *  Modelica class (Embeds); its app's Open when it is installed (Copy in an example), else it opens here. */
  const embedFor = (p: string, part?: string) => {
    const app = appFor(p),
      item = items.find((i) => i.path === p);
    const acts = {
      app,
      onApp: (copy: boolean) => {
        if (app) void openApp(app.name, p, copy);
      },
      open: (x: string) => open(x),
    };
    const t = extOf(p),
      common = { path: p, version: item?.mtime, size: item?.size, example: ro, acts };
    return t === "psf" || t === "pst" || t === "pss" ? (
      <FlowCard path={p} part={part} version={item?.mtime} size={item?.size} example={ro} acts={acts} />
    ) : t === "md" ? (
      <NoteEmbed {...common} part={part} resolve={resolve} />
    ) : t === "csv" ? (
      <CsvEmbed {...common} />
    ) : (
      <ModelicaEmbed {...common} />
    );
  };
  /** An embed as Live found it: a wikilink's target resolved, a Markdown path from the note's folder. */
  const embedPath = (target: string, wiki: boolean) =>
    wiki
      ? resolve(target)
      : /^[a-z][\w+.-]*:/i.test(target)
        ? null
        : resolve(normalise(current ? `${folderOf(current)}/${decoded(target)}` : decoded(target)));

  /** Files dropped, pasted or picked into a note, uploaded beside it (a pasted picture named by the time): their paths. */
  const uploadBeside = async (files: File[]) => {
    const dir = folderOf(current!),
      stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-"),
      paths: string[] = [];
    for (const [i, f] of files.entries()) {
      const ext = f.name.includes(".")
        ? ""
        : `.${(f.type.split("/")[1] ?? "bin").replace("jpeg", "jpg").replace(/\W.*/, "")}`;
      const name =
        !f.name || f.name === "image.png"
          ? `pasted-${stamp}${files.length > 1 ? `-${i + 1}` : ""}.${f.type.split("/")[1]?.replace("jpeg", "jpg") ?? "png"}`
          : f.name + ext;
      paths.push((await api.upload(dir ? `${dir}/${name}` : name, f)).path);
    }
    return paths;
  };
  // files dropped or pasted into a note: uploaded beside it, embedded on the line where they fell
  const dropAct = useRef(async (_files: File[], _at: number | null) => {});
  dropAct.current = async (files, at) => {
    const v = liveView.current;
    if (!v || !current || note?.sealed) return;
    if (lockedRef.current) {
      show(toast("malachite.msg.not-added", { why: lockedRef.current }));
      return;
    }
    const dir = folderOf(current),
      lines: string[] = [];
    const id = show({
      ...toast("malachite.msg.adding", {
        what: files.length === 1 ? files[0].name || "a file" : `${files.length} files`,
      }),
      state: "working",
    });
    try {
      for (const p of await uploadBeside(files)) {
        const short = baseName(p),
          clash = items.some((x) => x.path !== p && baseName(x.path) === short);
        lines.push(`${mediaOf(p) ? "!" : ""}[[${clash ? p : short}]]`);
      }
      const text0 = v.state.doc.toString(),
        front = text0.length - split(text0).body.length;
      const want = at ?? v.state.selection.main.head,
        line = v.state.doc.lineAt(want < front ? v.state.doc.length : want);
      const insert = `${line.text.trim() ? "\n" : ""}${lines.join("\n")}\n`;
      v.dispatch({ changes: { from: line.to, insert }, selection: { anchor: line.to + insert.length } });
      reload();
      show({
        id,
        ...toast("malachite.msg.added", {
          what: lines.length === 1 ? "a file" : `${lines.length} files`,
          where: dir || "the hub's root",
        }),
      });
    } catch (e) {
      show({ id, ...toast("malachite.msg.not-added-error", { error: (e as Error).message ?? String(e) }) });
    }
  };
  const dropExt = useMemo(
    () =>
      EditorView.domEventHandlers({
        drop(e, view) {
          const files = [...(e.dataTransfer?.files ?? [])];
          if (!files.length) return false;
          e.preventDefault();
          dropAct.current(files, view.posAtCoords({ x: e.clientX, y: e.clientY }));
          return true;
        },
        paste(e) {
          const files = [...(e.clipboardData?.files ?? [])];
          if (!files.length) return false;
          e.preventDefault();
          dropAct.current(files, null);
          return true;
        },
      }),
    [],
  );
  /** A diagram Malachite can't read, kept beside itself before Start over (Diagram.tsx `Unreadable`). */
  const keepBackup = (p: string) => (text: string) => {
    const b = backupPath(p);
    return api.save(b, text).then(
      () => {
        reload();
        show(toast("malachite.msg.backup-kept", { path: b }));
      },
      (e) => {
        fail(e);
        throw e;
      },
    );
  };
  const fixed = !!note?.sealed || ro;
  /** What Blocks' embed picker offers: the hub's notes (by name, as a wikilink finds them), their sections, its other
   *  files (a flow, a run card's .jl, a table); not this note, and not diagrams ('/' Diagram draws those). */
  const embedTargets = async (e: { wiki: boolean; target: string; accept: string | null }): Promise<EmbedTarget[]> => {
    if (!e.wiki) return mediaTargets(e.accept ?? mediaOf(e.target) ?? "image");
    const here = current,
      files = items.filter((i) => i.path !== here && !isDiagram(i.path) && !i.path.startsWith("."));
    // a file as a wikilink names it: its shortest unique name, or as the embed asked about writes it when that names it
    // too (![[flows/mix.psf]]: from the hub's root), so the picker's "Embedded now" finds it (QA 0.4.0 P1)
    const asked = e.target.split("#")[0].trim(),
      byPath = asked.includes("/") && here ? createPath(asked, true, here) : null;
    const link = (p: string, short: string) =>
      byPath === p
        ? asked
        : files.some((x) => x.path !== p && baseName(x.path).replace(/\.md$/, "") === short)
          ? p.replace(/\.md$/, "")
          : short;
    const notes = files.filter((i) => i.type === "md");
    // a note's sections from its text: fetched as the picker opens (shortcut: every note's text, the first 200; an index of headings when hubs grow)
    const texts = await Promise.all(notes.slice(0, 200).map((n) => api.text(n.path).catch(() => "")));
    const out: EmbedTarget[] = [];
    notes.forEach((n) =>
      out.push({
        id: n.path,
        label: n.title || baseName(n.path).replace(/\.md$/, ""),
        group: "Notes",
        icon: "note",
        detail: n.path,
        target: link(n.path, baseName(n.path).replace(/\.md$/, "")),
        part: "",
        wiki: true,
      }),
    );
    notes.slice(0, 200).forEach((n, k) => {
      for (const h of headings(split(texts[k]).body))
        out.push({
          id: `${n.path}#${h.text}`,
          label: `${baseName(n.path).replace(/\.md$/, "")} › ${h.text}`,
          group: "Sections",
          icon: "list-flat",
          detail: n.path,
          target: link(n.path, baseName(n.path).replace(/\.md$/, "")),
          part: h.text,
          wiki: true,
        });
    });
    files
      .filter((i) => i.type !== "md")
      .forEach((f) =>
        out.push({
          id: f.path,
          label: baseName(f.path),
          group: "Files",
          icon: fileIconFor(baseName(f.path), "file", false).icon,
          detail: f.path,
          target: link(f.path, baseName(f.path)),
          part: "",
          wiki: true,
        }),
      );
    return out;
  };
  /** A hub path as a Markdown link from this note's folder (../ where it is elsewhere), encoded as Live writes one. */
  const linkFromNote = (p: string) => {
    const from = folderOf(current!).split("/").filter(Boolean),
      to = p.split("/");
    let k = 0;
    while (k < from.length && k < to.length - 1 && from[k] === to[k]) k++;
    return linkPath([...from.slice(k).map(() => ".."), ...to.slice(k)].join("/"));
  };
  /** A media embed's picker: From this computer… (copied in beside the note), then the hub's files of its kind. */
  const mediaTargets = (kind: string): EmbedTarget[] => [
    {
      id: "pc",
      label: "From this computer…",
      group: "Add",
      icon: "desktop-download",
      detail: "copied into the hub, beside the note",
      target: "",
      part: "",
      wiki: false,
      choose: () =>
        new Promise<string | null>((done) => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = `${kind}/*`;
          input.onchange = () => {
            const f = [...(input.files ?? [])];
            if (!f.length) return done(null);
            uploadBeside(f).then(
              (ps) => {
                reload();
                done(linkFromNote(ps[0]));
              },
              (err) => {
                fail(err);
                done(null);
              },
            );
          };
          input.oncancel = () => done(null);
          input.click();
        }),
    },
    ...items
      .filter((i) => mediaOf(i.path) === kind)
      .map((f) => ({
        id: f.path,
        label: baseName(f.path),
        group: "Files",
        icon: (kind === "audio" ? "volume" : "file-media") as IconName,
        detail: f.path,
        target: linkFromNote(f.path),
        part: "",
        wiki: false,
      })),
  ];
  /** Files pasted or dropped into the note in Blocks: copied in beside it; media an embed block, others a link. */
  const dropBlocks = async (files: File[]): Promise<Dropped[]> => {
    if (lockedRef.current) {
      show(toast("malachite.msg.not-added", { why: lockedRef.current }));
      return [];
    }
    const id = show({
      ...toast("malachite.msg.adding", {
        what: files.length === 1 ? files[0].name || "a file" : `${files.length} files`,
      }),
      state: "working",
    });
    try {
      const paths = await uploadBeside(files);
      reload();
      show({
        id,
        ...toast("malachite.msg.added", {
          what: paths.length === 1 ? "a file" : `${paths.length} files`,
          where: folderOf(current!) || "the hub's root",
        }),
      });
      // another file: a [[link]] by its name, or its path where another file has that name (as Live writes it)
      return paths.map((p) =>
        mediaOf(p)
          ? { target: linkFromNote(p), embed: true }
          : {
              target: items.some((x) => x.path !== p && baseName(x.path) === baseName(p)) ? p : baseName(p),
              embed: false,
            },
      );
    } catch (e) {
      show({ id, ...toast("malachite.msg.not-added-error", { error: (e as Error).message ?? String(e) }) });
      return [];
    }
  };
  /** Blocks' picker offers Create “name” only for a name no file in the hub has (this note's, a diagram's) that
   *  stays in the hub (createIn), and not in an example. */
  const embedCreatable = (name: string) => {
    const p = current && createIn(name, current),
      n = name.trim().toLowerCase(),
      stem = (x: string) => baseName(x).replace(/\.md$/i, "").toLowerCase();
    return (
      !!p &&
      !locked &&
      !items.some((i) => i.path === p || baseName(i.path).toLowerCase() === n || stem(i.path) === stem(p))
    );
  };
  /** The file made, then the name its line is written with (resolved: never a path climbing out); null when it wasn't. */
  const embedCreate = async (name: string) => {
    const p = current && embedCreatable(name) ? createIn(name, current) : null;
    const made = p ? await createFiles([p], false) : [];
    if (!made[0]) return null;
    const short = baseName(made[0]).replace(/\.md$/i, "");
    return items.some(
      (x) => x.path !== made[0] && baseName(x.path).replace(/\.md$/i, "").toLowerCase() === short.toLowerCase(),
    )
      ? made[0].replace(/\.md$/i, "")
      : short;
  };
  /** A link in the note, as Read drew it: where it goes, or what a click would create (null: nothing, a web or mail link). */
  const linkTarget = (t: string, wiki: boolean): { path: string } | { create: string } | null => {
    if (!current || (!wiki && /^[a-z][\w+.-]*:/i.test(t))) return null;
    const p = wiki ? resolve(t) : resolve(createPath(t, false, current));
    return p ? { path: p } : { create: createPath(t, wiki, current) };
  };
  /** What a link not written yet says on hover (a Markdown link only when it names a file Malachite starts). */
  const linkLook = (t: string, wiki: boolean) => {
    const to = linkTarget(t, wiki);
    if (!to || "path" in to || (!wiki && !startable(to.create))) return undefined;
    return startable(to.create) && !locked ? `Not written yet: click to create ${to.create}` : "Not written yet";
  };
  /** A click on a link: the web in a new tab, a note or file opened, one not written yet created (and opened). */
  const followLink = (t: string, _part: string, wiki = true) => {
    if (!wiki && /^(https?:|mailto:)/i.test(t)) {
      window.open(t, "_blank", "noopener");
      return;
    }
    const to = linkTarget(t, wiki);
    if (!to) return;
    if ("path" in to) glance(to.path);
    else onLink(to.create, true);
  };
  useEffect(() => {
    blocksApi.current?.refresh();
  }, [items]); // a file made or gone: links looked at again
  /** A Mermaid fence's Convert to a drawing (malachite#45, as Live had it): its flowchart a .diagram.svg beside the
   *  note; the link to put in the fence's place, or null (refused, or not a flowchart). */
  const mermaidToDrawing = async (src: string): Promise<string | null> => {
    if (!current) return null;
    if (lockedRef.current || note?.sealed) {
      show(toast("malachite.msg.not-converted", { why: lockedRef.current ?? "the note is sealed" }));
      return null;
    }
    const d = fromMermaid(src);
    if (!d) {
      show(toast("malachite.msg.not-a-flowchart"));
      return null;
    }
    const p = diagramPath(current, (x) => items.some((i) => i.path === x)),
      dir = folderOf(current);
    try {
      await api.save(p, toSvg(d));
    } catch (e) {
      fail(e);
      return null;
    }
    reload();
    show(toast("malachite.msg.converted", { path: p, shapes: d.shapes.length, arrows: d.arrows.length }));
    return linkPath(dir ? p.slice(dir.length + 1) : p);
  };
  // a snippet's code in the editor's theme, light or dark as the app (as the Editor and a cell's code draw it)
  const codePalette = useMemo(
    () => paletteOf(look.settings.theme, look.appTheme, look.settings.themes),
    [look.settings.theme, look.settings.themes, look.appTheme],
  );
  /** A run from Blocks: the note as typed is saved first, so the cell runs what shows. */
  const blockRun = async (c: Cell) => {
    if (draft.current) await flush.current();
    runCell(c);
  };
  /** An embed in a note, as Live and Blocks draw it: a cell's run card, a flow card, a note's section, a diagram
   *  (Edit opens its surface), media; a file not written yet, a card that creates it; a draft (Blocks' new diagram),
   *  the drawing surface until Done writes it. */
  const renderEmbed = (
    e: {
      target: string;
      part?: string;
      alt: string;
      wiki: boolean;
      draft?: boolean;
      accept?: string | null;
      inline?: boolean;
      set?: (a: { draft?: boolean; alt?: string }) => void;
      remove?: () => void;
    },
    run: (c: Cell) => void,
  ): ReactNode => {
    if (!note) return null;
    if (e.draft && !e.target)
      return (
        <div className="embed-card pick">
          <b>
            {e.accept
              ? `Add ${e.accept === "image" ? "an image" : e.accept === "audio" ? "a sound" : "a video"}`
              : "Embed a note or a file"}
          </b>
          <small>pick one below{e.accept ? ", or drop a file here" : ""} · a click on an embed picks another</small>
        </div>
      );
    if (e.draft && current) {
      const dir = folderOf(current),
        p = normalise(dir ? `${dir}/${decoded(e.target)}` : decoded(e.target));
      return (
        <DiagramSurface
          diagram={{ shapes: [], arrows: [] }}
          path={p}
          done="Done"
          onCancel={() => {
            e.remove?.();
            show(toast("malachite.msg.nothing-drawn"));
          }}
          onDone={(d) => {
            if (!d.shapes.length) {
              e.remove?.();
              show(toast("malachite.msg.nothing-drawn"));
              return;
            }
            void api.save(p, toSvg(d)).then(() => {
              reload();
              e.set?.({ draft: false });
              show(toast("malachite.msg.diagram-saved", { path: p, shapes: d.shapes.length, arrows: d.arrows.length }));
            }, fail);
          }}
        />
      );
    }
    const p = embedPath(e.target, e.wiki),
      c = p ? note.cells.find((x) => x.file === p) : undefined,
      to = p ? "" : createPath(e.target, e.wiki, note.path);
    if (to && startable(to) && !ro)
      return (
        <button type="button" className="embed-card miss" title={`Create ${to}`} onClick={() => onLink(to, true, true)}>
          <b>{e.target}</b>
          <small>not written yet · click to create {to}</small>
        </button>
      );
    return c ? (
      <RunCard
        cell={c}
        runs={runs}
        saved={note.outputs}
        sealed={note.sealed}
        look={look}
        acts={{ ...card, run, stop: stopCell }}
      />
    ) : p && /\.(ps[fst]|md|csv|mo)$/i.test(p) ? (
      embedFor(p, e.part)
    ) : p && isDiagram(p) ? (
      <DiagramEmbed
        path={p}
        alt={e.alt}
        src={api.raw(p, items.find((i) => i.path === p)?.mtime)}
        readOnly={fixed}
        why={locked}
        load={() => api.text(p)}
        backup={keepBackup(p)}
        save={(d) =>
          api.save(p, toSvg(d)).then(
            () => {
              reload();
              show(toast("malachite.msg.drawing-saved", { path: p }));
            },
            (err) => {
              fail(err);
              throw err;
            },
          )
        }
      />
    ) : // in Blocks, a picture, a video or a sound has its caption (the alt text) as a field right under it
    e.set && !e.wiki && !e.inline && p && mediaOf(p) && !fixed ? (
      <div className="pm-media">
        {mediaFor(p, "")}
        <input
          className="pm-caption"
          placeholder="Write a caption…"
          aria-label="Caption"
          value={e.alt}
          onChange={(ev) => e.set!({ alt: ev.target.value })}
        />
      </div>
    ) : (
      mediaFor(p, e.alt || (p ? "" : e.target))
    );
  };
  const editExt = useMemo(() => [editTables, dropExt], [editTables, dropExt]);
  const noteExt = useMemo(() => [editExt, fixed ? FOCUSABLE : []], [editExt, fixed]);
  /** The properties table's change, made in the editor (so it undoes, and saves like typing). */
  const blocksApi = useRef<BlockApi | null>(null);
  const setProps = (next: Props) => {
    if (mode === "blocks" && note) {
      // a step in Blocks' own history: Ctrl Z takes it back like typing
      const text = draft.current?.path === note.path ? draft.current.text : note.text,
        joined = patch(text, next);
      blocksApi.current?.setFront(joined.slice(0, joined.length - split(joined).body.length));
      return;
    }
    const v = liveView.current;
    if (!v) return;
    const text = v.state.doc.toString(),
      { body } = split(text),
      joined = patch(text, next);
    v.dispatch({
      changes: { from: 0, to: text.length - body.length, insert: joined.slice(0, joined.length - body.length) },
    });
  };
  /** A new cell below the line at `at` (where the menu was opened; else the caret), the caret in it; never
   *  inside the front matter (the caret starts there). */
  const insertCell = (lang: Lang, at?: number | null) => {
    if (mode === "blocks") {
      blocksApi.current?.insert(`snippet-${lang}`);
      return;
    } // the '/' menu's, where the caret is
    const v = liveView.current;
    if (!v || ro) return;
    const text0 = v.state.doc.toString(),
      front = text0.length - split(text0).body.length;
    const want = at ?? v.state.selection.main.head,
      pos = want < front ? v.state.doc.length : want; // no caret in the text yet: at its end
    const line = v.state.doc.lineAt(pos),
      blank = !line.text.trim();
    const from = blank ? line.from : line.to,
      lead = blank ? "" : "\n\n",
      text = `${lead}\`\`\`${lang}\n\n\`\`\`\n`;
    v.dispatch({
      changes: { from, to: blank ? line.to : from, insert: text },
      selection: { anchor: from + lead.length + 4 + lang.length },
    });
    v.focus();
  };
  /** A table of `rows` (its header row counted) × `cols` on the line at `at` (else the caret's); in Blocks, '/' Table's. */
  const tableHere = (at?: number | null, rows = 3, cols = 3) => {
    if (mode === "blocks") {
      blocksApi.current?.insert("table");
      return;
    }
    const v = liveView.current;
    if (!v || ro || note?.sealed) return;
    const text0 = v.state.doc.toString(),
      front = text0.length - split(text0).body.length,
      want = at ?? v.state.selection.main.head;
    insertTable(v, want < front ? v.state.doc.length : want, rows, cols); // never inside the (hidden) front matter
  };
  const noteMenu = (at?: number | null): MenuEntry[] => [
    {
      id: "jl",
      label: "Insert Julia cell",
      icon: "add",
      disabled: !!note?.sealed || ro,
      why: locked ?? "It is sealed",
      run: () => insertCell("julia", at),
    },
    {
      id: "py",
      label: "Insert Python cell",
      icon: "add",
      disabled: !!note?.sealed || ro,
      why: locked ?? "It is sealed",
      run: () => insertCell("python", at),
    },
    {
      id: "table",
      label: "Insert table",
      icon: "table",
      disabled: !!note?.sealed || ro,
      why: locked ?? "It is sealed",
      run: () => tableHere(at),
    },
    {
      id: "diagram",
      label: "Insert diagram",
      icon: "edit",
      disabled: !!note?.sealed || ro || mode !== "blocks",
      why: locked ?? (note?.sealed ? "It is sealed" : "In the note, not its source"),
      run: () => blocksApi.current?.insert("diagram"),
    },
  ];

  // About asks the server for the hub format and Paperboat's version as it opens
  const openAbout = () => {
    setAbout({});
    api.about().then(
      (r) => setAbout((a) => a && r),
      () => {},
    );
  };

  // ── the one file workflow (plans/2026-11-26_11-05_one_file_workflow.md): Malachite works in hubs only ──
  /** A hub opened (or none): its file, when one was asked for, opens in it. */
  const enter = (r: Entered) => {
    // the hub may be open here already (this hub, or the server's event came first): then the file opens now
    if (r.open) {
      if ((r.workspace?.hub ?? null) === wsRef.current) open(r.open);
      else pending.current = { path: r.open, mode: "blocks" };
    }
    setWs(r.workspace);
    setDlg("");
    loadRecent();
  };
  /** A folder or a file by its path: its hub opens; a plain folder asks to become one (NotAHub). Start, the
   *  well and Open a hub show it opening until it is open (a big hub indexes first), and a failure in place. */
  const openPath = (p: string, make = false) => {
    flush.current();
    opener
      .open({ name: baseName(p), path: p }, () => api.enter({ path: p, make }).then(enter))
      .catch((e) => {
        const nh = (e as { body?: { notHub?: { name: string; path: string } } }).body?.notHub;
        if (nh) {
          opener.clear();
          setDlg("");
          setNotHub(nh);
        } else fail(e);
      });
  };
  /** What is typed and not yet saved asks first (Save, Don't save, Cancel), then `then` runs. */
  const guard = (closing: string | undefined, then: () => void) => {
    if (draft.current && current) setUnsaved({ closing, then });
    else then();
  };
  const switchHub = (id: string) =>
    guard("the hub", () => {
      opener
        .open({ name: hubs.find((h) => h.id === id)?.name ?? "the hub", hub: id }, () => api.enter({ id }).then(enter))
        .catch(fail);
    });
  const closeHub = () => guard("the hub", () => api.enter({}).then(enter, fail));
  const closeFile = () =>
    current &&
    guard(undefined, () => {
      dropDraft();
      closeTabs([current]);
    });
  const newHub = () =>
    setAsk({
      help: HELP["new-hub"],
      title: "New hub",
      label: "Name",
      ok: "Create",
      note: "It goes in ~/Documents/paperboat, and Malachite works in it.",
      run: (n) =>
        guard("the hub", () => {
          opener.open({ name: n }, () => api.hubNew(n).then(enter)).catch(fail);
        }),
    });
  // the system's dialogs in a Paperboat window; in a browser, the path typed
  // the example banner's Copy: to the folder it was opened from, else one asked for as Open folder… asks
  const copyExample = (to: string) => {
    if (example)
      api
        .copyExample(example.id, to)
        .then((r) => show(toast("malachite.msg.example-copied", { path: tilde(r.path, home) })), fail);
  };
  /** A folder the shell picks, else one typed (a page in a plain browser). */
  const pickFolder = (title: string) => {
    const sh = shell();
    return sh
      ? sh.pickFolder(title)
      : new Promise<string | null>((done) =>
          setAsk({
            help: HELP["choose-folder"],
            title,
            label: "Folder",
            placeholder: "/home/you/packages",
            ok: "Choose",
            run: (p) => done(p.trim() || null),
          }),
        );
  };
  // Open example: where it is, in a new window (paperboat example open). One of a package you don't have, from the
  // indexes or a link, is offered first (paperboat#296, the kit's ExampleOffer: what the package adds, from its
  // install's dry run); Install and open installs it for you, then opens it.
  type Offer = NonNullable<typeof offer>;
  const offerExample = (o: Offer) => {
    setOffer(o);
    const said = (adds: OfferedAddon[]) => setOffer((x) => (x && x.id === o.id ? { ...x, adds } : x));
    api.examplePlan(o.pkg).then(
      (plan) => said(offeredAddons(plan)),
      () => said([]),
    );
  };
  const openExample = (id: string) =>
    api.openExample(id, opened ? (opened.to ?? null) : undefined).then(
      () => {},
      (e) => {
        const i = installOffer(e);
        if (!i) return fail(e);
        offerExample({
          id,
          name: examples.find((x) => x.id === id)?.name ?? id.split("/").pop()!,
          pkg: i.package,
          version: i.version || undefined,
        });
      },
    );
  const installAndOpen = (o: Offer) => {
    const t = show({
      ...toast("malachite.msg.example-installing", { package: o.pkg, example: o.name }),
      state: "working",
    });
    api.installExamplePackage(o.pkg, o.version).then(
      (list) => {
        setExamples(list);
        show({
          id: t,
          ...toast("malachite.msg.example-installed", {
            package: `${o.pkg}${o.version ? ` ${o.version}` : ""}`,
            example: o.name,
          }),
        });
        return openExample(o.id);
      },
      (e) =>
        show({
          id: t,
          ...toast("malachite.msg.example-not-installed", { package: o.pkg, error: (e as Error).message }),
        }),
    );
  };
  const copyTo = () => {
    if (opened?.to) return copyExample(opened.to);
    const sh = shell();
    if (sh) sh.pickFolder("Copy the example to a folder").then((p) => p && copyExample(p), fail);
    else setDlg("copy");
  };
  const openFolder = () => {
    const sh = shell();
    if (sh) sh.pickFolder("Open a hub or a folder").then((p) => p && openPath(p), fail);
    else setDlg("folder");
  };
  const openFile = () => {
    if (ws) return setDlg("open"); // in a hub: our picker over it
    const sh = shell();
    if (sh) sh.pickFile(["md"], "Open a note").then((p) => p && openPath(p), fail);
    else setDlg("file");
  };
  const onRecent = (e: RecentEntry) =>
    e.kind === "hub" && e.hub && hubs.some((h) => h.id === e.hub && !h.missing) ? switchHub(e.hub) : openPath(e.path);
  const recentItems = recentMenu(recentFor({ version: 1, recent }, "malachite", { folders: false }), onRecent, () => {
    api.clearRecent().then(loadRecent, fail);
  });
  /** Save as…: the text into another file in the hub (a note without the old one's id and seal: it is another
   *  note), then that file shows. Onto itself it is Save. */
  const saveAs = (to: string) => {
    if (!current) return;
    if (locked) {
      setDlg("");
      show(toast("malachite.msg.not-saved", { why: locked }));
      return;
    }
    if (to === current) {
      setDlg("");
      flush.current();
      return;
    }
    let text = draft.current?.text ?? note?.text ?? plain ?? "";
    if (extOf(current) === "md") {
      const { props, body } = split(text);
      for (const k of ["id", "sealed", "sealed_by", "hash"]) delete props[k];
      text = join(props, body);
    }
    setDlg("");
    api.save(to, text).then(() => {
      dropDraft();
      reload();
      open(to);
    }, fail);
  };

  // ── the commands: the menu bar, the command search (Ctrl K) and the shortcuts read this one list (commands.ts) ──
  const editing = () => !ro && !!note && !note.sealed && mode === "source" && !!liveView.current;
  const commands: Command[] = malachiteCommands({
    ws: ws ?? null,
    hubName: hub?.name,
    current,
    preview,
    recent: recentItems,
    locked,
    own: own(current),
    note: note ? { path: note.path, sealed: !!note.sealed, cells: note.cells.length } : null,
    undo: inFiles
      ? {
          files: true,
          undo: undoWords.undo,
          redo: undoWords.redo,
          canUndo: fileSteps.canUndo,
          canRedo: fileSteps.canRedo,
        }
      : {
          files: false,
          undo: undoWords.undo,
          redo: undoWords.redo,
          canUndo: () => (mode === "blocks" ? !!blocksApi.current?.canUndo() : editing()),
          canRedo: () => (mode === "blocks" ? !!blocksApi.current?.canRedo() : editing()),
        },
    editor,
    setEditor,
    page,
    source: mode === "source",
    shown: (side) => fit.shown(side),
    focus: { on: focusMode.on, onToggle: focusMode.toggle },
    files: allFiles ? "all" : "important",
    theme,
    templates: shelf.some((t) => t.notes.length) ? null : NO_TEMPLATES,
    missing: missing.length,
    hub: !!hub,
    examples,
    inserts: noteMenu(),
    on: {
      newNote: () => newNote(),
      connect: () => setDlg("connect"),
      openFile,
      openFolder,
      save: () => {
        flush.current();
      },
      saveAs: () => setDlg("save"),
      closeFile,
      closeHub,
      settings: (pg) => setSettings(pg),
      undoFiles: () => {
        void fileSteps.undo();
      },
      redoFiles: () => {
        void fileSteps.redo();
      },
      undo: () => {
        if (mode === "blocks") blocksApi.current?.undo();
        else {
          const v = liveView.current;
          if (v) undo(v);
        }
      },
      redo: () => {
        if (mode === "blocks") blocksApi.current?.redo();
        else {
          const v = liveView.current;
          if (v) redo(v);
        }
      },
      rename: () => current && actions.rename(current),
      copyLink: () => current && actions.copy(`[[${baseName(current).replace(/\.md$/, "")}]]`, "Link"),
      copyPath: () => current && actions.copy(current, "Path"),
      trash: () => current && actions.trash(current),
      find: () => {
        if (mode === "blocks") blocksApi.current?.find();
        else {
          const v = liveView.current;
          if (v) {
            openSearchPanel(v);
          }
        }
      },
      search: () => setSearch((o) => !o),
      page: setPage,
      toggle: fit.toggle,
      setFiles: setShownFiles,
      source: () => setMode((m) => (m === "source" ? "blocks" : "source")),
      bigger: noteSize.bigger,
      smaller: noteSize.smaller,
      usual: noteSize.usual,
      setTheme: changeTheme,
      fromTemplate,
      createMissing: () => {
        createFiles(missing, false);
      },
      runAll: () => {
        runAll();
      },
      seal: () => note && actions.seal(note.path),
      graph: () => note && actions.graph(note.path),
      restart: (l) => {
        api.restart(l).catch(fail);
      },
      makePackage: () =>
        hub && !ro
          ? setMaking({})
          : show(toast("malachite.msg.make-package-unavailable", { why: locked ?? "open a hub first" })),
      runtimes: () => {
        api.manageRuntimes().catch(fail);
      },
      showTrash: () => {
        setPage("notes");
        setHideL(false);
        setTrashOpen(true);
      },
      emptyTrash: () =>
        setAsk({
          help: HELP["empty-trash"],
          title: "Empty the trash?",
          note: "Everything in it leaves the hub for good; it can't be restored.",
          danger: true,
          ok: "Empty trash",
          run: () => api.emptyTrash().then(() => setTrashVersion((n) => n + 1), fail),
        }),
      docs: openDocs,
      issue: () => {
        window.open("https://github.com/paperboatlab/malachite/issues/new", "_blank", "noopener");
      },
      keys: () => setSettings("shortcuts"),
      about: () => openAbout(),
      keep,
      openExample: (id) => {
        void openExample(id);
      },
      offerExample: (e) =>
        offerExample({
          id: e.id,
          name: e.name,
          pkg: e.package!,
          version: e.version ?? undefined,
          index: e.index ?? undefined,
        }),
      files: showFiles,
      switchApp: openSwitcher,
    },
  });
  useShortcuts(commands);
  // F1: the docs' page of the panel, page or dialog with the focus (its help id); elsewhere, Malachite's docs
  useEffect(() => {
    const on = f1Key(openDocs);
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, []);
  // what Search offers: built when it opens (every note and file: not on every redraw)
  const searchItems = (): SearchItem[] => [
    ...shownItems
      .filter((i) => i.type === "md")
      .map(
        (i): SearchItem => ({
          id: `n:${i.path}`,
          label: i.title,
          detail: i.path,
          group: "Notes",
          scope: "Notes",
          icon: "markdown",
          run: () => glance(i.path),
        }),
      ),
    ...shownItems
      .filter((i) => i.type !== "md")
      .map(
        (i): SearchItem => ({
          id: `f:${i.path}`,
          label: baseName(i.path),
          detail: folderOf(i.path),
          group: "Files",
          scope: "Files",
          icon: "file",
          run: () => glance(i.path),
        }),
      ),
    // a note's diagrams' labels (malachite#45): "Retune" finds the note whose diagram says it
    ...shownItems
      .filter((i) => i.diagrams)
      .flatMap((i) =>
        [...new Set(i.diagrams!.flatMap((d) => items.find((x) => x.path === d)?.labels ?? []))].map(
          (l): SearchItem => ({
            id: `d:${i.path}:${l}`,
            label: l,
            detail: `${i.title} · in its diagram`,
            group: "Diagrams",
            scope: "Notes",
            icon: "markdown",
            run: () => glance(i.path),
          }),
        ),
      ),
    ...[...new Set(shownItems.flatMap((i) => i.tags))].sort().map(
      (t): SearchItem => ({
        id: `t:${t}`,
        label: `#${t}`,
        detail: `${shownItems.filter((i) => i.tags.includes(t)).length} notes`,
        group: "Tags",
        scope: "Notes",
        icon: "tag",
        run: () => setPage("views"),
      }),
    ),
    ...commands
      .filter((c) => !c.quiet && !c.sub)
      .map(
        (c): SearchItem => ({
          id: `c:${c.id}`,
          label: c.label,
          shortcut: c.shortcut,
          group:
            c.group === EXAMPLES_TO_INSTALL
              ? EXAMPLES_TO_INSTALL_LABEL
              : (MENUS.find((m) => m.id === c.menu)?.label ?? "Commands"),
          scope: "Commands",
          icon: c.icon,
          disabled: !isEnabled(c),
          why: c.why,
          run: c.run,
          ...(c.meta ? { detail: c.meta } : {}),
        }),
      ),
  ];
  // Ctrl K's line over the keys for an example of a package you don't have: what Enter does
  const exampleFooter = (sel: SearchItem | undefined) => {
    const e =
      sel?.group === EXAMPLES_TO_INSTALL_LABEL
        ? examples.find((x) => `c:example:${x.id}` === sel.id && x.source === "index")
        : undefined;
    return e ? exampleLine(e) : undefined;
  };

  /** Our picker's preview of a note: its title, when it changed, its size. */
  const describe = (e: FileEntry) => {
    const it = items.find((i) => i.path === e.path),
      size = it?.size;
    return (
      it && (
        <>
          {it.title !== baseName(e.path) && <small>{it.title}</small>}
          <small>
            changed {new Date(it.mtime).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
            {size === undefined ? "" : ` · ${formatBytes(size)}`}
          </small>
        </>
      )
    );
  };

  // the hub's tree (thousands of rows) redraws when its rows or the open file change, not with the rest of the
  // page; its keys reach the actions as they are now
  const act = useRef(actions);
  act.current = actions;
  // a .malachite row never drags (the kit's rows all drag or none do)
  const noOwnDrag = (e: React.DragEvent) => {
    if (own((e.target as HTMLElement).closest?.(".file-row")?.getAttribute("title"))) e.preventDefault();
  };
  const fileTree = useMemo(
    () => (
      <div style={{ display: "contents" }} onDragStartCapture={noOwnDrag}>
        <FileTree
          entries={entries}
          active={revealed ?? current ?? undefined}
          ariaLabel="Hub"
          menu={(e) => fileMenu(e, own(e?.path) ? { ...act.current, locked: OWN } : act.current)}
          actions={{
            onOpen: (e, how) => (how?.keep ? act.current.open(e.path) : glance(e.path)),
            onCopyPath: (e) => act.current.copy(e.path, "Path"),
            // an example: no rename, no delete, no drag and drop (its menu greys them, with why)
            ...(ro
              ? {}
              : {
                  onRename: (e: FileEntry) => act.current.rename(e.path),
                  onDelete: (e: FileEntry) => act.current.trash(e.path),
                  onMove: (src: FileEntry, target?: FileEntry) => {
                    if (own(src.path) || own(target?.path)) return void refuse(src.path);
                    const to = target ? `${target.path}/${src.name}` : src.name;
                    if (to === src.path) return;
                    // a folder of over 100 files asks first (the owner, 2026-12-06): a drag is easy to make by mistake
                    const n = src.kind === "folder" ? filesIn(src.path) : 0;
                    if (n <= 100) return void act.current.move(src.path, to);
                    setAsk({
                      help: HELP["move-folder"],
                      title: `Move ${src.name} to ${target ? `${target.path}/` : "the top of the hub"}?`,
                      note: `It holds ${n} files. Undo or Ctrl Z in Files brings it back.`,
                      ok: "Move",
                      run: () => act.current.move(src.path, to),
                    });
                  },
                  onUndo: () => {
                    void fileSteps.undo();
                  },
                  onRedo: () => {
                    void fileSteps.redo();
                  },
                }),
          }}
        />
      </div>
    ),
    [entries, revealed, current, reload, fail, ro, fileSteps],
  );
  const t = current ? extOf(current) : "";
  const liveProps = useMemo(
    () => (note ? split(front?.path === note.path ? front.text : note.text).props : {}),
    [note, front],
  );
  const nRunning = Object.values(running).filter(Boolean).length;
  // in a window too narrow for the bar's keys: icons only (the kit's useBarFit; New note's name its .bar-label)
  const bar = useBarFit();
  const mdCount = items.filter((i) => i.type === "md").length;

  return (
    <DocsScope docs={docsAt()}>
      {/* the kit's own toasts link Learn more to Malachite's docs */}
      <div className={`win frame${ws ? "" : " start"}`}>
        <Morph app="malachite" label="Malachite" before={settle} />
        <header ref={bar} className="bar">
          <span className="lk">
            <AppMark app="malachite" size={26} idle label="Malachite" />
            <span className="wm">Malachite</span>
          </span>
          <MenuBar commands={commands} menus={MENUS} />
          {ws && (
            <WorkspaceWell
              workspace={ws}
              home={home}
              recent={recentItems}
              hubs={hubs.map(kitHub)}
              opening={opener.opening}
              onOpenFolder={openFolder}
              onConnect={() => setDlg("connect")}
              onClose={closeHub}
              onSwitchHub={switchHub}
              onNewHub={newHub}
              onFiles={showFiles}
            />
          )}
          <span className="bend">
            {/* New note (the kit SplitKey, the owner's choice 2026-12-07): its press a blank note; its caret Blank note and
              From a template…, greyed with why when there is none */}
            {ws && page === "notes" && !ro && (
              <SplitKey
                kind="primary"
                icon="new-file"
                menu="New note"
                aria-label="New note"
                data-tip-keys="Ctrl N"
                onClick={() => newNote()}
                items={[
                  { id: "blank", label: "Blank note", shortcut: "Ctrl N", run: () => newNote() },
                  shelf.some((t) => t.notes.length)
                    ? { id: "template", label: "From a template…", meta: templateCount(shelf), run: fromTemplate }
                    : { id: "template", label: "From a template…", disabled: true, why: NO_TEMPLATES, run: () => {} },
                ]}
              >
                <span className="bar-label">New note</span>
              </SplitKey>
            )}
            <Runtimes running={nRunning} version={peekVersion} />
            <Notifications {...notes} />
            {ws && page === "notes" && (
              <PanelsKey
                layout={LAYOUT}
                onToggle={fit.toggle}
                panels={[
                  { id: "l", label: "Files", keys: "Ctrl B", shown: fit.shown("l") },
                  { id: "r", label: "Links", keys: "Ctrl Alt B", shown: fit.shown("r") },
                ]}
              />
            )}
            <WindowKeys />
          </span>
        </header>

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

        {!ws && (
          <main className="pages">
            <div className="bay">
              <section className="panel start" aria-label="Start" data-help={HELP.start}>
                {ws === null && (
                  <Start
                    app="Malachite"
                    noun="note"
                    nouns="notes"
                    hubs
                    hubOnly
                    recent={recent}
                    home={home}
                    opening={opener.opening}
                    onOpenFolder={openFolder}
                    onOpenFile={openFile}
                    onNew={() => setDlg("connect")}
                    onConnect={() => setDlg("connect")}
                    onNewHub={newHub}
                    onRecent={onRecent}
                  />
                )}
              </section>
            </div>
          </main>
        )}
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
                          <Key
                            size="sm"
                            kind="quiet"
                            round
                            icon="new-file"
                            label="New file (Ctrl N)"
                            onClick={() => newNote("")}
                          />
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

                <div className="bay">
                  <section
                    className="panel note"
                    aria-label="Note"
                    data-help={HELP.note}
                    data-focus
                    style={{ "--note-scale": noteSize.size } as React.CSSProperties}
                  >
                    <EditorTabs
                      label="Open notes"
                      current={current}
                      onShow={glance}
                      onClose={(p) => closeTabs([p])}
                      menu={tabItems}
                      onKeep={keep}
                      onUnpin={(p) => setPinned((s) => new Set([...s].filter((x) => x !== p)))}
                      tabs={strip.map((p) => ({
                        id: p,
                        label: baseName(p).replace(/\.md$/, ""),
                        pinned: pinned.has(p),
                        dirty: p === current && dirty,
                        preview: p === preview,
                      }))}
                    />
                    {current && (
                      <div className="crumb">
                        <span>
                          {hub?.name} /{" "}
                          {current
                            .split("/")
                            .slice(0, -1)
                            .map((d) => `${d} / `)
                            .join("")}
                          <b>{baseName(current)}</b>
                        </span>
                        <span className="row-end">
                          {(note || plain !== null) && (
                            <span title={locked}>
                              {ro
                                ? "read-only"
                                : unsaved
                                  ? "not saved"
                                  : dirty
                                    ? "saving…"
                                    : note?.sealed
                                      ? "sealed"
                                      : "saved"}
                            </span>
                          )}
                          {note && !note.sealed && !ro && (
                            <Key
                              size="sm"
                              icon="lock"
                              onClick={() => actions.seal(note.path)}
                              title="Seal: freeze the body and record its hash"
                            >
                              Seal…
                            </Key>
                          )}
                        </span>
                      </div>
                    )}
                    <div className="body">
                      {!current && (
                        <div className="empty">
                          <AppMark app="malachite" size={72} idle label="" />
                          {ro ? (
                            <p>Open a note from the example.</p>
                          ) : (
                            <>
                              <p>Open a note from the hub, or make one.</p>
                              <Key kind="primary" icon="new-file" onClick={() => newNote("")}>
                                New note
                              </Key>
                            </>
                          )}
                        </div>
                      )}
                      {note && mode === "blocks" && (
                        <div
                          className="edit blocks"
                          onContextMenu={(e) => {
                            // the note's own words (not a card, a cell or a picture in it): the Note menu, the caret where it was opened
                            const t = e.target as HTMLElement;
                            // (a sealed note or an example: the menu all the same, its inserts greyed with why, as 0.1.7's)
                            const fixedNote = note.sealed || ro;
                            if (!t.closest(".pm-doc") || (!fixedNote && t.closest('[contenteditable="false"]'))) return;
                            e.preventDefault();
                            if (!fixedNote) blocksApi.current?.caretAt(e.clientX, e.clientY);
                            setCtx({ x: e.clientX, y: e.clientY, at: null });
                          }}
                        >
                          {ctx && (
                            <div className="ctxmenu" style={{ left: ctx.x, top: ctx.y }}>
                              <Menu label="Note" items={noteMenu(null)} onClose={() => setCtx(null)} />
                            </div>
                          )}
                          <div className="livecol">
                            <PropsEditor
                              props={liveProps}
                              sealed={note.sealed || ro}
                              onChange={setProps}
                              choices={(k) =>
                                valuesIn(
                                  items.filter((i) => i.type === "md"),
                                  k,
                                )
                              }
                              ask={(title, value, ok, run) =>
                                setAsk({
                                  help: HELP["property-value"],
                                  title,
                                  label: "Value",
                                  value,
                                  ok,
                                  run: (v) => v.trim() && run(v.trim()),
                                })
                              }
                            />
                            <BlockEditor
                              key={`${note.path}:${note.sealed}:${restored}`}
                              path={note.path}
                              states={docStates}
                              onReady={(a) => {
                                blocksApi.current = a;
                                if (made.current?.path === note.path) {
                                  const { release } = made.current;
                                  made.current = null;
                                  a.start();
                                  release();
                                }
                              }}
                              onRunAll={() => {
                                if (note.cells.length && !note.sealed) runAll();
                              }}
                              say={(id, values) => show(toast(id, values))}
                              palette={codePalette}
                              text={draft.current?.path === note.path ? draft.current.text : note.text}
                              readOnly={note.sealed || ro}
                              ariaLabel={`${note.title}, the note`}
                              onChange={(text) => typed(note.path, text)}
                              links={{
                                targets: () => embedTargets({ wiki: true, target: "", accept: null }),
                                creatable: embedCreatable,
                                create: embedCreate,
                                look: linkLook,
                                follow: followLink,
                              }}
                              embeds={{
                                render: (e) => renderEmbed(e, blockRun),
                                targets: embedTargets,
                                creatable: embedCreatable,
                                create: embedCreate,
                                upload: dropBlocks,
                                newDiagram: () => {
                                  const p = diagramPath(note.path, (x) => items.some((i) => i.path === x)),
                                    dir = folderOf(note.path);
                                  return linkPath(dir ? p.slice(dir.length + 1) : p);
                                },
                              }}
                              cells={{
                                langs: CELL_LANGS,
                                names: installed,
                                convert: mermaidToDrawing,
                                render: (lang, code) => (
                                  <LiveCell
                                    lang={lang}
                                    code={code}
                                    note={note}
                                    runs={runs}
                                    look={look}
                                    onStop={stopCell}
                                    onRun={blockRun}
                                  />
                                ),
                              }}
                            />
                          </div>
                        </div>
                      )}
                      {note &&
                        mode === "source" &&
                        (() => {
                          const editor = (
                            <Editor
                              key={`${note.path}:${note.sealed}:${mode}:${restored}`}
                              path={`${note.path}#source`}
                              states={docStates}
                              value={draft.current?.path === note.path ? draft.current.text : note.text}
                              language={markdown}
                              settings={prose}
                              appTheme={look.appTheme}
                              readOnly={note.sealed || ro}
                              ariaLabel={`${note.title}, Markdown`}
                              keys={noteKeys}
                              onChange={(text) => typed(note.path, text)}
                              extra={noteExt}
                              onView={(v) => {
                                liveView.current = v;
                              }}
                            />
                          );
                          return (
                            <div
                              className={`edit ${mode}`}
                              onContextMenu={(e) => {
                                if ((e.target as HTMLElement).closest(".cm-editor")) {
                                  e.preventDefault();
                                  setCtx({
                                    x: e.clientX,
                                    y: e.clientY,
                                    at: liveView.current?.posAtCoords({ x: e.clientX, y: e.clientY }) ?? null,
                                  });
                                }
                              }}
                            >
                              {editor}
                              {ctx && (
                                <div className="ctxmenu" style={{ left: ctx.x, top: ctx.y }}>
                                  <Menu label="Note" items={noteMenu(ctx.at)} onClose={() => setCtx(null)} />
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      {current && t === "svg" && (
                        <DiagramFile
                          states={docStates}
                          path={current}
                          text={plain}
                          readOnly={ro || own(current)}
                          backup={keepBackup(current)}
                          save={(d) => {
                            const svg = toSvg(d);
                            return api.save(current, svg).then(() => {
                              setPlain(svg);
                              show(toast("malachite.msg.drawing-saved", { path: current }));
                            }, fail);
                          }}
                          plain={
                            <FileView
                              path={current}
                              text={null}
                              look={look}
                              keys={fileKeys}
                              onChange={() => {}}
                              media={mediaFor}
                              apps={apps}
                              onApp={() => {}}
                            />
                          }
                        />
                      )}
                      {current && t !== "md" && t !== "svg" && (
                        <FileView
                          states={docStates}
                          onView={(v) => {
                            plainView.current = v;
                          }}
                          path={current}
                          text={plain}
                          look={look}
                          readOnly={ro || own(current)}
                          keys={fileKeys}
                          onChange={(text) => typed(current, text)}
                          media={mediaFor}
                          apps={apps}
                          onApp={(app, copy) => openApp(app, current, copy)}
                        />
                      )}
                    </div>
                    {note && (
                      <div className="efoot">
                        <span>
                          markdown · {note.body.split(/\s+/).filter(Boolean).length} words · {note.cells.length} cells
                        </span>
                        {mode === "source" && (
                          <Key
                            size="sm"
                            kind="quiet"
                            onClick={() => setMode("blocks")}
                            title="Back to the note (Ctrl K › Back to the note)"
                          >
                            Back to the note
                          </Key>
                        )}
                        <span className="efoot-end">
                          <span className="note-size" role="group" aria-label="Note text size">
                            <Key
                              size="sm"
                              kind="quiet"
                              onClick={noteSize.smaller}
                              disabled={noteSize.size === NOTE_SIZES[0]}
                              title="Smaller note text (Ctrl -)"
                              aria-label="Smaller note text"
                            >
                              −
                            </Key>
                            <button
                              type="button"
                              className="note-size-now"
                              onClick={noteSize.usual}
                              title="Note text at its usual size (Ctrl 0)"
                            >
                              {Math.round(noteSize.size * 100)} %
                            </button>
                            <Key
                              size="sm"
                              kind="quiet"
                              onClick={noteSize.bigger}
                              disabled={noteSize.size === NOTE_SIZES.at(-1)}
                              title="Bigger note text (Ctrl =)"
                              aria-label="Bigger note text"
                            >
                              +
                            </Key>
                          </span>
                          <span>
                            {links?.backlinks.length ?? 0} backlinks · {links?.links.length ?? 0} links
                          </span>
                        </span>
                      </div>
                    )}
                  </section>
                </div>

                <Panel
                  help={HELP.links}
                  name="Links"
                  side="right"
                  {...fit.panel("r")}
                  icon="references"
                  width={LINKS_W}
                >
                  <LinksCard
                    links={links}
                    self={current ?? ""}
                    onOpen={glance}
                    onCreate={(n) => onLink(createPath(n, true, current ?? ""), true)}
                    onRestore={(v) =>
                      current &&
                      setAsk({
                        help: HELP["restore-version"],
                        title: `Restore ${baseName(current)} as it was ${v.time.slice(0, 16).replace("T", " ")}?`,
                        note: "The current version stays in its versions; you can come back to it.",
                        ok: "Restore",
                        run: () =>
                          api
                            .restoreVersion(v.id, current)
                            .then(() => api.note(current))
                            .then((n) => {
                              setNote(n);
                              setFront(null);
                              dropDraft();
                              setRestored((k) => k + 1);
                              reload();
                              api.links(current).then(setLinks, () => {});
                            }, fail),
                      })
                    }
                    graph={
                      current && t === "md" ? (
                        <HubGraph focus={current} links={allLinks} items={items} local onOpen={glance} />
                      ) : undefined
                    }
                  />
                </Panel>
              </div>
            )}
            {page !== "notes" && (
              <div className="bay">
                {page === "graph" && (
                  <Panel
                    help={HELP.graph}
                    name="Graph"
                    showName={false}
                    count={`${mdCount} notes · ${allLinks.length} links`}
                  >
                    <HubGraph
                      focus={current}
                      links={allLinks}
                      items={items}
                      hub={wsId ?? undefined}
                      onOpen={(p) => {
                        glance(p);
                        setPage("notes");
                      }}
                    />
                  </Panel>
                )}
                {page === "log" && (
                  <Panel
                    help={HELP.log}
                    name="Activity log"
                    showName={false}
                    count={`${log.length} events · .malachite/log`}
                  >
                    <div className="lev big">
                      {log.map((e, i) => (
                        <Ev key={i} e={e} path />
                      ))}
                    </div>
                  </Panel>
                )}
                {page === "views" && (
                  <ViewsPage
                    help={HELP.views}
                    items={items}
                    onOpen={(p) => glance(p)}
                    fail={fail}
                    show={show}
                    readOnly={ro}
                    ask={(title, value, ok, run) =>
                      setAsk({
                        help: HELP["view-name"],
                        title,
                        label: "Name",
                        value,
                        ok,
                        run: (n) => n.trim() && run(n.trim()),
                      })
                    }
                  />
                )}
              </div>
            )}
          </main>
        )}

        {switcher && (
          <HelpScope id={HELP["app-switcher"]}>
            <AppSwitcher
              items={switcher}
              example={!!example}
              labels={Object.fromEntries(apps.map((a) => [a.name, a.label]))}
              onClose={() => setSwitcher(null)}
              onApp={(it) => {
                setSwitcher(null);
                void switchTo(it);
              }}
              onFile={(p) => {
                setSwitcher(null);
                const app = appFor(p);
                if (app) void openApp(app.name, p, false);
                else open(p);
              }}
            />
          </HelpScope>
        )}
        {search && (
          <HelpScope id={HELP.search}>
            <Search
              items={searchItems()}
              footer={exampleFooter}
              scopes={["All", "Notes", "Files", "Commands"]}
              placeholder={
                ws ? `Search ${hub?.name ?? "the hub"} or run a command` : "Run a command or open an example"
              }
              onClose={() => setSearch(false)}
            />
          </HelpScope>
        )}
        {offer && (
          <HelpScope id={HELP["example-offer"]}>
            <ExampleOffer
              name={offer.name}
              pkg={offer.pkg}
              version={offer.version}
              index={offer.index}
              adds={offer.adds}
              onInstall={() => installAndOpen(offer)}
              onClose={() => setOffer(null)}
            />
          </HelpScope>
        )}
        {settings && (
          <HelpScope id={HELP.settings}>
            <Settings
              app="Malachite"
              key={settings}
              page={settings}
              onClose={() => setSettings(null)}
              pages={[
                {
                  id: "general",
                  label: "General",
                  icon: "settings-gear",
                  body: <GeneralSettings settings={shared} set={set} />,
                },
                {
                  id: "malachite",
                  label: "Malachite",
                  icon: "mark-malachite",
                  body: (
                    <>
                      <AppSettings app="malachite" settings={shared} set={set} />
                      <SettingsSection title="Notes">
                        <SettingRow label="A note opens in" hint="Read and Edit are in the note's foot and in View">
                          <span className="set-fact">Live</span>
                        </SettingRow>
                        <SettingRow
                          label="Lines"
                          hint="A note's text always wraps; Editor › Wrap lines is for its cells and other files"
                        >
                          <span className="set-fact">Wrapped</span>
                        </SettingRow>
                        <SettingRow
                          label="Cells run"
                          hint="In the hub's Julia or Python session, one each, started by the first cell; the Runtimes key shows them"
                        >
                          <span className="set-fact">In the note's folder</span>
                        </SettingRow>
                      </SettingsSection>
                      <SettingsSection title="New hubs">
                        <SettingRow label="Folder" hint="New hub makes them here; Connect to a hub… opens one anywhere">
                          <span className="set-fact">~/Documents/paperboat</span>
                        </SettingRow>
                      </SettingsSection>
                      <p className="settings-note">Nothing here to change yet: this is how Malachite works today.</p>
                    </>
                  ),
                },
                {
                  id: "editor",
                  label: "Editor",
                  icon: "file-code",
                  body: (
                    <EditorSettingsPane
                      settings={editor}
                      onSettings={setEditor}
                      lintNote="Julia and Python, by the hub's running session"
                    />
                  ),
                },
                {
                  id: "hub",
                  label: "Hub",
                  icon: "folder",
                  body:
                    hub && ro ? (
                      <SettingsSection title={hub.name}>
                        <SettingRow
                          label="An example"
                          hint={`${locked}: its settings are the example's own, and it keeps no versions`}
                        >
                          <Key
                            size="sm"
                            onClick={() => {
                              setSettings(null);
                              copyTo();
                            }}
                          >
                            Copy it…
                          </Key>
                        </SettingRow>
                      </SettingsSection>
                    ) : hub ? (
                      <>
                        <HubSettings
                          hub={kitHub({ ...hub, shown: hub.shown })}
                          values={{ author: hub.author, keep: hub.keep, ignore: hub.ignore }}
                          onSet={(k, v) => api.hubSet(k as "author" | "keep" | "ignore", String(v)).then(setHub, fail)}
                          onRename={() =>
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
                            })
                          }
                          onMove={() => show(toast("malachite.msg.hub-moved-how", { hub: hub.name }))}
                          onRemove={() =>
                            api
                              .hubBrought(hub.id)
                              .then((b) => setRemoving({ id: hub.id, name: hub.name, brought: b }), fail)
                          }
                        />
                        <HubPackagesSettings
                          hub={hub.name}
                          onMake={() => {
                            setSettings(null);
                            setMaking({});
                          }}
                          onInstall={(r) => installNeeds([r])}
                          onFail={fail}
                        />
                      </>
                    ) : (
                      <SettingsSection title="The hub">
                        <SettingRow
                          label="No hub open"
                          hint="A hub's name, author, history and folder are set here once one is open"
                        >
                          <Key
                            size="sm"
                            onClick={() => {
                              setSettings(null);
                              setDlg("connect");
                            }}
                          >
                            Connect to a hub…
                          </Key>
                        </SettingRow>
                      </SettingsSection>
                    ),
                },
                {
                  id: "shortcuts",
                  label: "Shortcuts",
                  icon: "keys",
                  body: <ShortcutList commands={[...commands, ...EDITOR_KEYS]} menus={MENUS} />,
                },
              ]}
            />
          </HelpScope>
        )}
        {dlg === "connect" && (
          <HelpScope id={HELP["connect-hub"]}>
            <ConnectHub
              app="Malachite"
              hubOnly
              hubs={hubs.map(kitHub)}
              opening={opener.opening}
              onConnect={switchHub}
              onNew={newHub}
              onClose={() => setDlg("")}
            />
          </HelpScope>
        )}
        {dlg === "open" && ws && (
          <HelpScope id={HELP["open-from-hub"]}>
            <OpenFile
              what="a note"
              types={["md"]}
              kinds="Notes"
              hub={kitHub(
                hubs.find((h) => h.id === ws.hub) ?? { id: ws.hub, name: ws.name, shown: ws.root, place: "local" },
              )}
              list={async () => entries}
              describe={describe}
              onOpen={(p) => {
                setDlg("");
                open(p);
              }}
              onClose={() => setDlg("")}
            />
          </HelpScope>
        )}
        {dlg === "save" && ws && current && (
          <HelpScope id={HELP["save-to-hub"]}>
            <SaveFile
              what={extOf(current) === "md" ? "the note" : "the file"}
              types={[extOf(current)]}
              name={baseName(current).replace(/\.[^.]+$/, "")}
              hub={kitHub(
                hubs.find((h) => h.id === ws.hub) ?? { id: ws.hub, name: ws.name, shown: ws.root, place: "local" },
              )}
              list={async () => entries}
              onSave={saveAs}
              onClose={() => setDlg("")}
            />
          </HelpScope>
        )}
        {(dlg === "folder" || dlg === "file") && (
          <HelpScope id={HELP["typed-path"]}>
            <TypedPath
              title={dlg === "folder" ? "Open folder" : "Open a local file"}
              what={dlg}
              onOpen={(p) => openPath(p)}
              onClose={() => setDlg("")}
            />
          </HelpScope>
        )}
        {dlg === "copy" && (
          <HelpScope id={HELP["typed-path"]}>
            <TypedPath
              title="Copy the example to a folder"
              onOpen={(p) => {
                setDlg("");
                copyExample(p);
              }}
              onClose={() => setDlg("")}
            />
          </HelpScope>
        )}
        {notHub && (
          <HelpScope id={HELP["not-a-hub"]}>
            <NotAHub
              name={notHub.name}
              onMake={() => {
                openPath(notHub.path, true);
                setNotHub(null);
              }}
              onOpenHub={() => {
                setNotHub(null);
                setDlg("connect");
              }}
              onClose={() => setNotHub(null)}
            />
          </HelpScope>
        )}
        {unsaved && current && (
          <HelpScope id={HELP.unsaved}>
            <Unsaved
              name={baseName(current)}
              closing={unsaved.closing}
              onSave={() => {
                const then = unsaved.then;
                setUnsaved(null);
                flush.current().then(() => {
                  dropDraft();
                  then();
                });
              }}
              onDiscard={() => {
                const then = unsaved.then;
                setUnsaved(null);
                dropDraft();
                then();
              }}
              onClose={() => setUnsaved(null)}
            />
          </HelpScope>
        )}
        {ask && <AskDialog ask={ask} onClose={() => setAsk(null)} />}
        {picking && (
          <HelpScope id={HELP["template-picker"]}>
            <TemplatePicker shelf={shelf} onNext={nameFromTemplate} onClose={() => setPicking(false)} />
          </HelpScope>
        )}
        {making && hub && (
          <HelpScope id={HELP["make-package"]}>
            <MakePackage
              hub={hub.name}
              root={hub.root}
              paths={making.paths}
              show={show}
              apps={{ malachite: "Malachite", ...Object.fromEntries(apps.map((a) => [a.name, a.label])) }}
              onClose={() => setMaking(null)}
              onFail={fail}
              pickFolder={pickFolder}
              onMade={(m) => {
                if (m.installed) void loadShelf();
              }}
            />
          </HelpScope>
        )}
        {removing && (
          <HelpScope id={HELP["remove-hub"]}>
            <RemoveHub
              hub={removing.name}
              brought={removing.brought}
              onClose={() => setRemoving(null)}
              onRemove={(packages) => {
                const r = removing;
                setRemoving(null);
                api.hubForget(r.id, packages).then((d) => {
                  d.removed.forEach((n) => show(toast("malachite.msg.package-removed", { name: n, hub: r.name })));
                  d.failed.forEach((f) =>
                    show(toast("malachite.msg.package-not-removed", { name: f.name, error: f.why })),
                  );
                  api.hubs().then(setHubs);
                }, fail);
              }}
            />
          </HelpScope>
        )}
        {hubAsk && (
          <HelpScope id={HELP["hub-question"]}>
            <HubQuestion
              hub={hubAsk.hub}
              author={hubAsk.author}
              ask={hubAsk.ask}
              onAnswer={(install, trust) => answerHub(hubAsk, install, trust)}
            />
          </HelpScope>
        )}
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
        <Toasts toasts={toasts} onDismiss={dismiss} />
        <HelpScope id={HELP["server-gone"]}>
          <ServerGone app="Malachite" />
        </HelpScope>
      </div>
    </DocsScope>
  );
}

const isPanels = (v: unknown): v is { l: boolean; r: boolean } =>
  !!v &&
  typeof v === "object" &&
  typeof (v as { l?: unknown }).l === "boolean" &&
  typeof (v as { r?: unknown }).r === "boolean";

/** A hub as the kit draws it. */
const kitHub = (h: {
  id: string;
  name: string;
  shown: string;
  place: Place;
  missing?: boolean;
  conflicts?: string[];
  notes?: number;
}): KitHub => ({
  id: h.id,
  name: h.name,
  place: h.place,
  path: h.shown,
  missing: h.missing,
  conflicts: h.conflicts?.length,
  holds: h.notes === undefined ? undefined : `${h.notes} note${h.notes === 1 ? "" : "s"}`,
});

/** A file that isn't a note: another app's (its name and type), an image, or text in the kit's editor
 *  with its language, linted and completed by the hub's session for Julia and Python. */
function FileView({
  path,
  text,
  look,
  readOnly,
  keys,
  onChange,
  media,
  apps,
  onApp,
  states,
  onView,
}: {
  states?: DocStates;
  onView?: (v: EditorView | null) => void;
  path: string;
  text: string | null;
  look: CodeLook;
  readOnly?: boolean;
  keys: readonly KeyBinding[];
  onChange: (t: string) => void;
  media: (p: string, alt: string) => React.ReactNode;
  apps: { name: string; label: string }[];
  onApp: (app: string, copy: boolean) => void;
}) {
  const t = extOf(path),
    o = ownerOf(path),
    owner = o?.label,
    language = languageFor(path);
  const app = o && apps.find((a) => a.name === o.name);
  const session =
    language.runtime === "julia" || language.runtime === "python" ? SESSIONS[language.runtime] : undefined;
  return (
    <div className="fileview">
      {(owner || mediaOf(path) || text === null) && (
        <div className="fcard">
          <FileGlyph path={path} size={20} />
          <b>{baseName(path)}</b>
          <small>
            {app
              ? `${owner}'s file: open it there on this hub, or copy it out to work on it alone.`
              : owner
                ? `${owner} draws this once it is installed (paperboat app install ${owner.toLowerCase()}); until then Malachite shows its text.`
                : mediaOf(path)
                  ? `a ${mediaOf(path) === "image" ? "picture" : mediaOf(path)} in the hub`
                  : "a file in the hub"}
          </small>
          {app && (
            <span className="fcard-keys">
              <Key
                size="sm"
                icon="link-external"
                onClick={() => onApp(app.name, false)}
                title={`${owner} opens this hub and this file; what you change is in the hub`}
              >
                Open in {owner}
              </Key>
              <Key
                size="sm"
                icon="copy"
                onClick={() => onApp(app.name, true)}
                title={`A copy in ${owner}'s own folder, outside the hub; the hub's file stays as it is`}
              >
                Copy to {owner}
              </Key>
            </span>
          )}
        </div>
      )}
      {mediaOf(path) && media(path, "")}
      {t === "csv" && text !== null && <CsvPlot text={text} />}
      {text !== null && (
        <div className="fedit">
          <Editor
            key={path}
            path={path}
            states={states}
            onView={onView}
            value={text}
            language={language}
            session={session}
            settings={look.settings}
            appTheme={look.appTheme}
            ariaLabel={`${baseName(path)}, ${language.label}`}
            readOnly={readOnly}
            keys={keys}
            extra={readOnly ? FOCUSABLE : undefined}
            onChange={onChange}
          />
        </div>
      )}
    </div>
  );
}
