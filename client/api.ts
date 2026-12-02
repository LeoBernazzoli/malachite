// The app server's API (server/main.ts), typed for the page.
import type { Example } from "@paperboatlab/ui";
import { editorFromToml } from "@paperboatlab/ui/editor";
import { shownIn } from "./filesShown.ts";
import type { HubPlace as Place } from "@paperboatlab/ui/hub";
import type { AppSession, RecentStore, SettingsIO } from "@paperboatlab/ui/workspace";
import type { RegistryApp } from "./files.tsx";
export type Entry = { path: string; name: string; kind: "dir" | "file"; size?: number; mtime?: number; minor?: true; children?: Entry[] };   // minor: All files only (Hub.minor)
export type Props = Record<string, string | string[]>;
export type Item = { path: string; name: string; type: string; title: string; props: Props; tags: string[]; links: string[]; cells: number; mtime: number; size: number; minor?: true; diagrams?: string[]; labels?: string[] };
export type Output =
  | { type: "stream"; name: string; text: string }
  | { type: "display" | "result"; data: Record<string, string> }
  | { type: "error"; error: { type?: string; message: string; traceback?: string } };
export type Lang = "julia" | "python";
export type Run = { note: string; hash: string; lang: Lang; file?: string; state: "queued" | "running" | "done" | "failed" | "skipped"; ran?: string; ms?: number; outputs: Output[]; runtime?: { name: string; version: string; backend: string } };
/** `file`: a run card, a `.jl` or `.py` file the note embeds (server/note.ts withFiles); `mtime` when it changed, `big`
 *  its size when it is too big to run in a note. */
export type Cell = { lang: Lang; code: string; hash: string; line: number; file?: string; mtime?: number; big?: number };
/** A station package (.pst): `graph` is its starter flow as written, checked by the page (the kit's graphProblem). */
export type Station = { name: string; version?: string; language?: string; objects: { id: string; type: string }[]; toolkits: string[]; graph?: unknown; flows: string[] };
export type NoteData = { path: string; text: string; props: Props; body: string; title: string; cells: Cell[]; sealed: boolean; intact?: boolean; outputs: Record<string, Run> };
export type LogEvent = { time: string; actor: string; action: string; target?: string; details?: Record<string, unknown> } | { damaged: string };
export type Links = { links: { link: string; path: string | null }[]; backlinks: { path: string; title: string; context: string }[]; history: LogEvent[] };
export type Session = { id: string; runtime: string; lang: Lang; backend: string; state: string; uptime_s?: number; idle_s?: number; stats: { cpu_percent: number; memory_bytes: number } | null; running: { note: string; title?: string; path?: string; since?: string }[] };
export type Trashed = { id: string; path: string; kind: "file" | "folder"; time: string; actor: string };
/** The open hub's settings (.malachite/hub.toml) and where it is. */
export type HubConf = { id: string; name: string; schema: number; author: string; created: string; keep: "90d" | "1y" | "always"; ignore: string; root: string; shown: string; place: Place; conflicts: string[] };
/** A hub this machine knows ($PAPERBOAT_HOME/hubs.toml). */
export type { Place };
export type KnownHub = { id: string; path: string; shown: string; place: Place; name: string; missing?: boolean; conflicts?: string[]; notes?: number };
/** What Malachite works in (the kit's `Workspace`): a hub, or nothing (the Start page). */
/** `example`: an example opened where it is (paperboat-examples), read-only: the server refuses every change.
 *  The server knows it however the window was opened (paperboat's PAPERBOAT_EXAMPLE, pb#91). */
export type Workspace = { kind: "hub"; root: string; name: string; hub: string; example?: { id: string; name?: string } };
/** Opening a workspace: the hub, and the file to open in it (a file opened from outside). */
export type Entered = { workspace: Workspace | null; open?: string };
export type Version = { id: string; time: string; author: string; what: string };
export type Peek = { sessions: Session[]; runtimes: { name: string; version: string }[] };

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({ error: r.statusText }));
  if (!r.ok) throw Object.assign(new Error(j.error ?? r.statusText), { body: j });
  return j as T;
}
const q = (p: string) => encodeURIComponent(p);

export const api = {
  hub: () => call<HubConf>("GET", "/api/hub"),
  hubs: () => call<KnownHub[]>("GET", "/api/hubs"),
  hubSet: (key: "name" | "author" | "keep" | "ignore", value: string) => call<HubConf>("POST", "/api/hub/config", { key, value }),
  workspace: () => call<{ workspace: Workspace | null; home: string; notHub?: { name: string; path: string } }>("GET", "/api/workspace"),
  /** { id }: a known hub; { path }: a folder or a file (a plain folder throws with `body.notHub`), `make` makes it a hub; {}: close. */
  enter: (to: { id: string } | { path: string; make?: boolean } | Record<string, never>) => call<Entered>("POST", "/api/workspace", to),
  hubNew: (name: string) => call<Entered>("POST", "/api/hubs/new", { name }),
  recent: () => call<RecentStore>("GET", "/api/recent"),
  opened: (p: string) => call("POST", "/api/recent", { path: p }),
  clearRecent: () => call("POST", "/api/recent/clear", {}),
  /** malachite.toml, the editor settings file: its path as shown and its text (null while there is none). */
  /** malachite.toml, where the editor settings and Files' choice were kept before settings.json: read once, to move them. */
  config: () => call<{ path: string; text: string | null }>("GET", "/api/config"),
  hubForget: (id: string) => call("POST", "/api/hubs/remove", { id }),
  /** The registry's apps: the types each opens (apps.toml `opens`) and whether it is installed. */
  apps: () => call<RegistryApp[]>("GET", "/api/apps"),
  openIn: (app: string, p: string, copy: boolean) => call<{ url: string; folder: string; file: string }>("POST", "/api/apps/open", { app, path: p, copy }),
  /** What runs now (`paperboat session list`): Switch app… keeps this hub's. */
  sessions: () => call<AppSession[]>("GET", "/api/sessions"),
  versions: (p: string) => call<{ ok: boolean; example?: boolean; versions: Version[] }>("GET", `/api/versions?path=${q(p)}`),
  restoreVersion: (id: string, p: string) => call<{ id: string | null }>("POST", "/api/versions/restore", { id, path: p }),
  about: () => call<{ format: number; paperboat: string | null }>("GET", "/api/about"),
  tree: () => call<Entry[]>("GET", "/api/tree"),
  index: () => call<Item[]>("GET", "/api/index"),
  note: (p: string) => call<NoteData>("GET", `/api/note?path=${q(p)}`),
  text: (p: string) => fetch(`/api/raw?path=${q(p)}`).then((r) => r.text()),
  /** A .pst a note embeds: what it holds (server/station.ts) and the hub's flows on it. */
  station: (p: string) => call<Station>("GET", `/api/station?path=${q(p)}`),
  /** Writes the file; `mtime` is the one it has now (its watcher event says the same). */
  save: (p: string, text: string) => call<{ mtime?: number }>("PUT", `/api/note?path=${q(p)}`, { text }),
  /** A file a link names, not written yet, from its starter (server/starters.ts). */
  createFile: (p: string) => call<{ path: string; dirs: string[] }>("POST", "/api/create", { path: p }),
  /** Undo of createFile: the files to the trash, the folders it made removed while empty. */
  uncreate: (paths: string[], dirs: string[]) => call("POST", "/api/create/undo", { paths, dirs }),
  create: (dir: string, title: string, kind = "note") => call<{ path: string }>("POST", "/api/note", { dir, title, kind }),
  folder: (p: string) => call("POST", "/api/folder", { path: p }),
  move: (from: string, to: string) => call("POST", "/api/move", { from, to }),
  trash: (p: string) => call("POST", "/api/trash", { path: p }),
  trashed: () => call<Trashed[]>("GET", "/api/trash"),
  restore: (id: string) => call<{ path: string }>("POST", "/api/trash/restore", { id }),
  purge: (id: string) => call("POST", "/api/trash/delete", { id }),
  emptyTrash: () => call("POST", "/api/trash/empty", {}),
  seal: (p: string) => call("POST", "/api/seal", { path: p }),
  prop: (p: string, key: string, value: string) => call("POST", "/api/prop", { path: p, key, value }),
  reveal: (p: string) => call("POST", "/api/reveal", { path: p }),
  links: (p: string) => call<Links>("GET", `/api/links?path=${q(p)}`),
  log: () => call<LogEvent[]>("GET", "/api/log?limit=300"),
  run: (p: string, hash: string) => call<Run>("POST", "/api/run", { path: p, hash }),
  /** Every cell of the note, in order; after one fails the rest are skipped. */
  runAll: (p: string) => call<Run[]>("POST", "/api/run-all", { path: p }),
  /** A run card's Clear output: its saved runs gone, it shows as never run. */
  clear: (p: string, file: string) => call("POST", "/api/clear", { path: p, file }),
  interrupt: (lang: Lang) => call("POST", "/api/interrupt", { lang }),
  restart: (lang: Lang) => call("POST", "/api/restart", { lang }),
  /** Manage runtimes…: the Paperboat Launcher on its Runtimes page. */
  manageRuntimes: () => call("POST", "/api/launcher", {}),
  /** The examples Paperboat has for Malachite (paperboat example list); [] without the CLI. */
  examples: () => call<Example[]>("GET", "/api/examples"),
  /** Open example: where it is, in a new Paperboat window whose banner offers to copy it to `to` (left out: the
   *  open hub's parent folder; null: none, the banner asks where). */
  openExample: (id: string, to?: string | null) => call("POST", "/api/examples/open", { id, to }),
  /** The banner's Copy: into <to>/<its folder>, a hub of its own, opened in a new window. */
  copyExample: (id: string, to: string) => call<{ path: string }>("POST", "/api/examples/copy", { id, to }),
  runtimes: () => call<Peek>("GET", "/api/runtimes"),
  ask: (lang: Lang, op: string, args: Record<string, unknown>) => call<unknown>("POST", "/api/ask", { lang, op, args }),
  /** A file's bytes; `v` (its mtime) makes a changed file load again. */
  raw: (p: string, v?: number) => `/api/raw?path=${q(p)}${v ? `&v=${Math.round(v)}` : ""}`,
  /** Bytes into the hub: a new file gets a free name; `replace` sends the old one to the trash first. */
  upload: async (p: string, body: Blob, replace = false) => {
    const r = await fetch(`/api/upload?path=${q(p)}${replace ? "&replace=1" : ""}`, { method: "POST", body });
    const j = await r.json().catch(() => ({ error: r.statusText }));
    if (!r.ok) throw new Error(j.error ?? r.statusText);
    return j as { path: string };
  },
};

/** The index with a watcher event's changes: items updated or added, paths gone; the order stays the server's. */
/** settings.json (every app's settings, the kit's schema), live: the server pushes it as it changes anywhere. */
export const settingsIO: SettingsIO = {
  get: () => call("GET", "/api/settings"),
  put: (patch) => call("PUT", "/api/settings", patch),
  // the page going (a morph, a close): what is picked and not yet written, in a request that outlives the page
  flush: (patch) => void fetch("/api/settings", { method: "PUT", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(patch) }).catch(() => {}),
  watch: (on) => listen((e) => { if (e.type === "settings") on(e.settings); }),
  // malachite.toml's [editor], [themes.*] and [files] show, what the user set there: moved into settings.json once
  legacy: () => api.config().then((c) => ({ ...editorFromToml(c.text), ...(c.text && /^\s*\[files\]/m.test(c.text) ? { "malachite.files": shownIn(c.text) } : {}) })),
  legacyName: "malachite.toml",   // moved once, then never read again
};


export function patchItems(items: Item[], updated: Item[], gone: string[]): Item[] {
  const upd = new Map(updated.map((i) => [i.path, i])), out = new Set(gone);
  const next = items.filter((i) => !out.has(i.path)).map((i) => { const u = upd.get(i.path); upd.delete(i.path); return u ?? i; });
  return upd.size ? [...next, ...upd.values()].sort((a, b) => a.path.localeCompare(b.path)) : next;
}

/** Server-Sent Events: files, cells, runtimes, the log. Reconnects by itself (EventSource does). */
export function listen(on: (e: any) => void): () => void {
  handlers.add(on);
  if (!source) {   // one stream for the page, however many listen (a browser allows six to a host)
    source = new EventSource("/events");
    source.onmessage = (m) => { let e: unknown; try { e = JSON.parse(m.data); } catch { return; /* not ours */ } for (const h of handlers) h(e); };
  }
  return () => { handlers.delete(on); if (!handlers.size) { source?.close(); source = undefined; } };
}
let source: EventSource | undefined;
const handlers = new Set<(e: any) => void>();
