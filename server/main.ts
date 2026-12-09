// The Malachite app server: `malachite [<hub>] [--port N]`. Serves the page (dist/), a JSON API over the
// hub it works in (switched at runtime: open, new, close; none is the Start page), the shared store
// (`recent.json`, `settings.json`), and Server-Sent Events for what changes (files, cells, runtimes). It listens on 127.0.0.1 only
// and answers only requests addressed to it (Host) from its own page (Origin), so a web page elsewhere
// can't drive it.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { reveal, serverHello } from "@paperboatlab/ui/app-server";
import { Control, ControlError, paperboatVersion } from "./control.ts";
import { Index } from "./index.ts";
import { bodyHash, parse, type Lang } from "./note.ts";
import { NoSession, Sessions } from "./sessions.ts";
import { flowStation, stationInfo, type StationInfo } from "./station.ts";
import { History } from "./history.ts";
import { Hub, HubError, SCHEMA, detach, exampleAbove, launched, type Example, type HubKey } from "./hub.ts";
import {
  addRecent,
  conflictsIn,
  defaultFolder,
  dropRecent,
  forget,
  hubAbove,
  infos,
  known,
  placeOf,
  recent,
  readConfigFile,
  remember,
  settings,
  tilde,
  watchSettings,
} from "./hubs.ts";
import { answer, askAgain, broughtBy, needsOf, openHub, ownFolder, removeBrought } from "./hubPackages.ts";
import { isTrusted, trust, untrust } from "./trust.ts";
import * as templates from "./templates.ts";
import { installMade, make, makeDry, makeFiles } from "./make.ts";
import { say } from "../shared/messages.ts";

export const DEFAULT_PORT = 30474; // Malachite's home port (paperboat/apps.toml); other hubs get --port from the CLI (30500–30599)
const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".json": "application/json",
  ".pdf": "application/pdf",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".ogv": "video/ogg",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".oga": "audio/ogg",
  ".flac": "audio/flac",
};
const UPLOAD_MAX = 2 ** 31; // 2 GiB: a video from a lab camera, not a disk image

/** What is open: one hub with its history, index and sessions; `close` ends them (and saves the history). */
type Open = {
  hub: Hub;
  history: History;
  index: Index;
  sessions: Sessions;
  saveSoon: () => void;
  holdSave: () => void;
  close: () => void;
};
/** What the page works in (the kit's `Workspace`): Malachite works in hubs only; null is the Start page. */
export type Workspace = { kind: "hub"; root: string; name: string; hub: string; example?: Example } | null;

/** `ask`: a plain folder the page offers to make a hub (NotAHub) instead of making it one unasked. */
export function serve(hubDir: string | null, port = DEFAULT_PORT, control = new Control(), ask?: string) {
  const clients = new Set<http.ServerResponse>();
  const emit = (e: Record<string, unknown>) => {
    const s = `data: ${JSON.stringify(e)}\n\n`;
    for (const c of clients) c.write(s);
  };
  // who this server is, first on each /events connection (the kit's ServerHello; ServerGone in the page, QA U2)
  const hello = serverHello();
  // the folders this server's make wrote, by their real path: Install it for me now and Save as .pbpkg… take only these,
  // so the page installs or packs nothing but what it just made (malachite#226, as Simplicial's and Articula's servers)
  const madeHere = new Set<string>();
  const real = (p: string) => {
    try {
      return fs.realpathSync(p);
    } catch {
      return path.resolve(p);
    }
  };
  const madeFolder = (p: string) => {
    if (!path.isAbsolute(p) || !madeHere.has(real(p)))
      throw new HubError(say("malachite.msg.not-made-here", { path: p }), 400);
    return real(p);
  };

  /** Opens a hub: its settings (made on a plain folder), the history, the index, the sessions, the watcher. */
  const work = (dir: string): Open => {
    // what the open does, for the page's Start (its words show past 2 s; sent before each long step, which
    // holds the event loop)
    const doing = (detail: string) => emit({ type: "opening", detail });
    const hub = new Hub(dir);
    remember(hub.id, hub.root); // $PAPERBOAT_HOME/hubs.toml: every app's list of hubs (an example: never)
    // while this serves the hub, `paperboat hub move` refuses to move it from under us (an example is no hub to move)
    const serving = path.join(hub.root, ".malachite", "serving.pid");
    if (!hub.example) fs.writeFileSync(serving, String(process.pid));
    // the history: other machines' pasts first, then what changed while no Malachite was watching
    doing("Reading the history");
    const history = new History(hub);
    history.merge();
    history.save(history.versions(".", 1).length ? "Changes while Malachite was closed" : undefined);
    let packTimer: NodeJS.Timeout | undefined, saveTimer: NodeJS.Timeout | undefined;
    const pack = () => {
      clearTimeout(packTimer);
      try {
        history.pack();
      } catch (e) {
        console.error(`malachite: history: ${(e as Error).message}`);
      }
    };
    const saveSoon = () => {
      // a version a few seconds after the last change; the bundle every few minutes
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        try {
          if (history.save() && !packTimer)
            packTimer = setTimeout(() => {
              packTimer = undefined;
              pack();
            }, 5 * 60_000).unref();
        } catch (e) {
          console.error(`malachite: history: ${(e as Error).message}`);
        }
      }, 3000).unref(); // never what keeps the process up: closing saves and packs anyway
    };
    // what was trashed longer ago than the hub's keep leaves (Settings › Hub › Keep history)
    try {
      hub.clearTrash();
    } catch (e) {
      console.error(`malachite: trash: ${(e as Error).message}`);
    }
    const index = new Index(hub);
    index.build((n) => doing(`Indexing ${n.toLocaleString("en").replace(/,/g, " ")} files`));
    hub.onEvent = (e) => emit({ type: "log", event: e });
    const sessions = new Sessions(hub, control, emit, (l, from) => index.resolve(l, from));

    // the index follows the files: whoever changed them (this server, an editor, git)
    let pending = new Set<string>(),
      timer: NodeJS.Timeout | undefined;
    const watcher = hub.watch((rel) => {
      pending.add(rel);
      clearTimeout(timer);
      timer = setTimeout(() => {
        const changed = [...pending];
        pending = new Set();
        // what changed, with its items: the page patches its tree and index instead of asking for them again
        emit({ type: "files", changed, ...index.apply(changed) });
        saveSoon();
      }, 120);
    });
    const close = () => {
      watcher.close();
      clearTimeout(timer);
      clearTimeout(saveTimer);
      clearTimeout(packTimer);
      sessions.stop(); // this hub's sessions end; the daemon connection stays for the next hub
      try {
        history.save();
        history.pack();
      } catch {
        /* the next open saves it */
      }
      try {
        if (!hub.example && fs.readFileSync(serving, "utf8") === String(process.pid)) fs.rmSync(serving);
      } catch {
        /* gone */
      }
    };
    return { hub, history, index, sessions, saveSoon, holdSave: () => clearTimeout(saveTimer), close };
  };

  let cur: Open | null = null;
  process.on("exit", () => cur?.close());
  // an example says so: the page is read-only there and shows its banner, however it was opened
  const workspace = (): Workspace =>
    cur
      ? {
          kind: "hub",
          root: cur.hub.root,
          name: cur.hub.name,
          hub: cur.hub.id,
          ...(cur.hub.example ? { example: cur.hub.example } : {}),
        }
      : null;
  /** Switches the hub at runtime (null: none, the Start page): the new one opens before the old one closes,
   *  so a hub that can't open leaves the page where it was. */
  const switchTo = (dir: string | null) => {
    if (dir && cur && fs.realpathSync(dir) === cur.hub.root) return;
    const next = dir ? work(dir) : null;
    cur?.close();
    cur = next;
    ask = undefined;
    if (cur) addRecent({ kind: "hub", path: cur.hub.root, hub: cur.hub.id });
    emit({ type: "workspace" });
  };
  const need = (): Open => {
    if (!cur) throw new HubError(say("malachite.msg.no-hub-open"), 409);
    return cur;
  };
  if (hubDir) switchTo(hubDir);

  const host = () => [
    `127.0.0.1:${server.address() && (server.address() as any).port}`,
    `localhost:${(server.address() as any)?.port}`,
  ];

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    try {
      if (!host().includes(req.headers.host ?? "")) return send(res, 421, refusal(say("malachite.msg.wrong-host")));
      if (req.method !== "GET" && req.headers.origin && !host().some((h) => req.headers.origin === `http://${h}`))
        return send(res, 403, refusal(say("malachite.msg.wrong-origin")));
      if (!url.pathname.startsWith("/api/") && url.pathname !== "/events") return file(res, url.pathname);
      if (url.pathname === "/events") {
        res.writeHead(200, {
          "content-type": "text/event-stream",
          "cache-control": "no-cache",
          connection: "keep-alive",
        });
        res.write(": malachite\n\n");
        res.write(hello);
        clients.add(res);
        req.on("close", () => clients.delete(res));
        return;
      }
      const q = (k: string) => {
        const v = url.searchParams.get(k);
        if (v === null) throw new HubError(say("malachite.msg.bad-request", { why: `missing ${k}` }));
        return v;
      };
      // a file's bytes (a picture dropped in a note, an edited picture): before the JSON body is read
      if (req.method === "POST" && url.pathname === "/api/upload") {
        const { hub, index } = need();
        hub.writable();
        const p = await upload(req, hub, q("path"), url.searchParams.get("replace") === "1");
        index.update(p);
        return send(res, 200, { path: p });
      }
      const body = req.method === "GET" ? {} : await json(req);
      const route = `${req.method} ${url.pathname}`;
      // what works without a hub: the workspace, the hubs, the shared store, About
      switch (route) {
        case "GET /api/workspace":
          return send(res, 200, {
            workspace: workspace(),
            home: os.homedir(),
            ...(ask && { notHub: { name: path.basename(ask), path: ask } }),
          });
        // { id }: a known hub; { path }: a folder or a file (its hub), { path, make: true }: a plain folder made a hub; {}: close
        case "POST /api/workspace": {
          if (typeof body.id === "string") {
            const h = infos().find((x) => x.id === body.id);
            if (!h) throw new HubError(say("malachite.msg.no-such-hub"), 404);
            if (h.missing)
              throw new HubError(say("malachite.msg.hub-folder-missing", { name: h.name, path: h.shown }), 410);
            switchTo(h.path);
            return send(res, 200, { workspace: workspace() });
          }
          if (typeof body.path !== "string") {
            switchTo(null);
            return send(res, 200, { workspace: null });
          }
          const typed = body.path.trim();
          if (!/^(\/|~(\/|$)|[A-Za-z]:[\\/])/.test(typed)) throw new HubError(say("malachite.msg.whole-path"));
          const abs = path.resolve(typed.replace(/^~(?=$|[\\/])/, os.homedir()));
          if (!fs.existsSync(abs)) {
            dropRecent({ kind: "hub", path: abs });
            dropRecent({ kind: "file", path: abs });
            throw new HubError(say("malachite.msg.path-not-there", { path: tilde(abs) }), 404);
          }
          const isFile = fs.statSync(abs).isFile(),
            folder = isFile ? path.dirname(abs) : abs;
          const inExample = exampleAbove(folder);
          if (!hubAbove(folder) && body.make === true && inExample)
            throw new HubError(
              say("malachite.msg.folder-in-example", { name: path.basename(folder), example: inExample.id }),
              403,
            );
          const root = hubAbove(folder) ?? (body.make === true ? folder : null);
          // Malachite works in hubs only: a plain folder asks to become one (the page's NotAHub)
          if (!root)
            return send(res, 409, {
              ...refusal(say("malachite.msg.folder-not-a-hub", { name: path.basename(folder) })),
              notHub: { name: path.basename(folder), path: folder },
            });
          switchTo(root);
          const open = isFile
            ? path.relative(cur!.hub.root, fs.realpathSync(abs)).split(path.sep).join("/")
            : undefined;
          if (open) addRecent({ kind: "file", path: path.join(cur!.hub.root, open), hub: cur!.hub.id });
          return send(res, 200, { workspace: workspace(), open });
        }
        case "GET /api/hubs":
          return send(res, 200, infos());
        // removing a hub from the list (malachite#204): what only it brought is offered first; the removal forgets it,
        // takes back its trust (as `malachite hub remove` does), and removes the packages ticked
        case "POST /api/hubs/brought": {
          const id = String(body.id),
            k = known().find((h) => h.id === id);
          return send(
            res,
            200,
            k ? await broughtBy(id, k.path, (a) => paperboat(a, undefined, 60_000)) : { remove: [], stays: [] },
          );
        }
        case "POST /api/hubs/remove": {
          const id = String(body.id),
            k = known().find((h) => h.id === id);
          const names = Array.isArray(body.packages) ? body.packages.map(String) : [];
          const done =
            k && names.length
              ? await removeBrought(id, k.path, (a) => paperboat(a, undefined, 30 * 60_000), names)
              : { removed: [], failed: [] };
          forget(id);
          if (k) untrust(k.path, id);
          return send(res, 200, done);
        }
        case "POST /api/hubs/new": {
          // New hub…: in ~/Documents/paperboat/<name>, and Malachite works in it
          const name = String(body.name ?? "").trim();
          const dir = defaultFolder(name);
          if (fs.existsSync(dir)) throw new HubError(say("malachite.msg.hub-folder-exists", { path: dir }), 409);
          fs.mkdirSync(dir, { recursive: true });
          switchTo(dir);
          return send(res, 200, { workspace: workspace() });
        }
        case "GET /api/recent":
          return send(res, 200, { version: 1, recent: recent() });
        case "POST /api/recent": {
          // a file the page opened, in the open hub
          const { hub } = need();
          addRecent({ kind: "file", path: hub.resolve(String(body.path)), hub: hub.id });
          return send(res, 200, {});
        }
        case "POST /api/recent/clear": {
          dropRecent();
          return send(res, 200, {});
        }
        case "GET /api/settings":
          return send(res, 200, settings());
        // a patch, the keys that changed: `paperboat settings set` merges it under the lock every app's writes share
        // (another app's keys stay; last writer wins per key); the kit's schema checks the values as the page reads them
        case "PUT /api/settings": {
          if (!body || typeof body !== "object" || Array.isArray(body))
            throw new HubError(say("malachite.msg.bad-request", { why: "a patch: the settings that changed" }));
          return send(res, 200, await paperboat(["settings", "set"], JSON.stringify(body), 10_000));
        }
        case "GET /api/config":
          return send(res, 200, readConfigFile()); // malachite.toml: the editor settings and Files' choice as kept before settings.json, read once to move them
        // About: the hub format and Paperboat's version (null: not installed); never starts paperboatd
        case "GET /api/about":
          return send(res, 200, { format: SCHEMA, paperboat: await paperboatVersion() });
        case "POST /api/launcher": {
          // Manage runtimes… (paperboat#69); Show in Packages (a package made, malachite#204)
          await paperboat(["launcher", "--page", body.page === "packages" ? "packages" : "runtimes"]);
          return send(res, 200, {});
        }
        case "GET /api/apps":
          return send(res, 200, await registryApps().catch(() => []));
        case "GET /api/sessions":
          return send(res, 200, await paperboat(["session", "list"], undefined, 10_000).catch(() => [])); // what runs now: Switch app… (paperboat-ui#129)
        // Ctrl+K's Open example: <name> (paperboat#72, #75): none without the CLI. It opens where it is (the
        // examples checkout or GitHub's cache) in a new window, whose banner offers to copy it to `to`: the page's
        // (an example's window passes its own on, null: none), else the open hub's parent folder, where the
        // user keeps hubs (into the hub itself would nest one hub in another)
        // The examples of packages you don't have come too (--index, paperboat#296; a paperboat without it: the rest).
        // Opening one answers 409 with the install the CLI says; /plan says what that install would add (its dry run)
        // and /install installs it for you (as the Launcher would), then lists the examples again.
        case "GET /api/examples":
          return send(res, 200, await examples());
        case "POST /api/examples/open": {
          const to = "to" in body ? body.to : cur && !cur.hub.example && path.dirname(cur.hub.root); // never into the examples' folder
          try {
            return send(
              res,
              200,
              await paperboat(["example", "open", exampleId(body.id), ...(to == null ? [] : ["--to", folderArg(to)])]),
            );
          } catch (e) {
            const install = (e as { extra?: { install?: unknown } }).extra?.install;
            if (install && typeof install === "object")
              return send(res, 409, {
                ...refusal(say("malachite.msg.example-needs-package", { error: (e as Error).message })),
                install,
              });
            throw e;
          }
        }
        case "POST /api/examples/plan":
          return send(
            res,
            200,
            await paperboat(["package", "install", packageName(body.package), "--dry-run"], undefined, 120_000),
          );
        case "POST /api/examples/install": {
          const name = packageName(body.package),
            version = String(body.version ?? "");
          if (version && !/^[0-9A-Za-z.+-]{1,64}$/.test(version))
            throw new HubError(say("malachite.msg.not-a-version", { version }), 400);
          await paperboat(["package", "install", version ? `${name}@${version}` : name], undefined, 30 * 60_000);
          return send(res, 200, await examples());
        }
        // the banner's Copy: into <to>/<its folder>, made a hub of its own, then opened in a new window
        case "POST /api/examples/copy": {
          const to = folderArg(body.to),
            within = exampleAbove(to);
          if (within) throw new HubError(say("malachite.msg.not-into-example", { example: within.id }));
          const copy = await paperboat(["example", "copy", exampleId(body.id), "--to", to]);
          detach(copy.path);
          return send(res, 200, { ...copy, session: await paperboat(["app", "open", "malachite", copy.path]) });
        }
      }
      const { hub, history, index, sessions, saveSoon, holdSave } = need();
      const hubInfo = () => ({
        ...hub.conf,
        root: hub.root,
        shown: tilde(hub.root),
        place: placeOf(hub.root),
        conflicts: conflictsIn(hub.root),
        ...(hub.example ? { example: hub.example } : {}),
      });
      switch (route) {
        case "GET /api/hub":
          return send(res, 200, hubInfo());
        case "POST /api/hub/config": {
          const key = String(body.key) as HubKey,
            was = hub.conf.ignore;
          hub.set(key, String(body.value ?? ""));
          history.excludes();
          saveSoon();
          if (hub.conf.ignore !== was) {
            index.build();
            emit({ type: "files", changed: [] });
          } // the tree and index as ignore now says (the page reloads them)
          return send(res, 200, hubInfo());
        }
        // the hub's packages as it opens (paperboat#259, malachite#204: hubPackages.ts); an example installs nothing
        case "POST /api/hub/packages/open": {
          if (hub.example)
            return send(res, 200, {
              hub: hub.conf.name,
              author: hub.conf.author,
              trusted: false,
              installed: [],
              failed: [],
              ask: [],
              clash: [],
              notice: [],
            });
          return send(res, 200, await openHub(hub.root, (a) => paperboat(a, undefined, 30 * 60_000)));
        }
        case "POST /api/hub/packages/check": {
          // the NeedsNotice's rows again, after its installs; Settings › Hub › Packages
          if (hub.example) return send(res, 200, { notice: [], trusted: false });
          const id = hub.conf.id;
          return send(res, 200, {
            notice: await needsOf(hub.root, (a) => paperboat(a, undefined, 60_000)),
            trusted: !!id && isTrusted(id, hub.root),
          });
        }
        case "POST /api/hub/trust": {
          // Trust this hub (Settings › Hub › Packages): kept in your settings, never in the hub
          hub.writable();
          const id = hub.conf.id;
          if (!id) throw new HubError(say("malachite.msg.hub-no-id", { hub: hub.name }), 409);
          if (body.trusted === true) trust(id, hub.root);
          else untrust(hub.root, id);
          return send(res, 200, { trusted: isTrusted(id, hub.root) });
        }
        case "POST /api/hub/packages/answer": {
          hub.writable();
          const list = (x: unknown) => (Array.isArray(x) ? x : []);
          return send(
            res,
            200,
            await answer(hub.root, (a) => paperboat(a, undefined, 30 * 60_000), {
              install: list(body.install).map(String),
              trust: body.trust === true,
              asked: list(body.asked).map((x: any) => ({ name: String(x?.name), version: String(x?.version) })),
            }),
          );
        }
        case "POST /api/hub/packages/ask": {
          // Install all's hub packages in a hub you don't trust: the question again
          hub.writable();
          const names = Array.isArray(body.packages) ? body.packages.map(String) : [];
          return send(res, 200, await askAgain(hub.root, (a) => paperboat(a, undefined, 60_000), names));
        }
        case "POST /api/hub/packages/install": {
          // the NeedsNotice's Install: the hub's own from its folder, else from an index
          hub.writable();
          const name = String(body.package ?? ""),
            version = String(body.version ?? ""),
            from = typeof body.path === "string" ? body.path : "";
          if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name) || (!from && !/^[0-9A-Za-z.+-]{1,64}$/.test(version)))
            throw new HubError(say("malachite.msg.not-a-package", { spec: `${name}@${version}` }), 400);
          // the row's path as the CLI says it (absolute), or one relative to the hub: inside the hub with links followed
          const folder = from ? ownFolder(hub.root, from) : null;
          if (from && !folder) throw new HubError(say("malachite.msg.package-not-in-folder", { path: from }), 400);
          // the hub's own in a hub you don't trust: the question again (a toolkit unticked), never a straight install
          if (folder) {
            const again = await askAgain(hub.root, (a) => paperboat(a, undefined, 60_000), [name]);
            if (!again.trusted) return send(res, 200, { ask: again });
          }
          const args = folder
            ? ["package", "install", "--from", folder, "--hub", hub.root]
            : ["package", "install", `${name}@${version}`];
          return send(res, 200, await paperboat(args, undefined, 30 * 60_000));
        }
        // Settings › Hub › Packages, Add to this hub… and × (malachite#204): the packages you have; one added goes in
        // hub.toml [packages] at ^ the version you have; × takes an entry off, never uninstalling (the Launcher's Packages page)
        case "GET /api/packages/installed": {
          const all: { name?: unknown; version?: unknown }[] = await paperboat(["package", "list"], undefined, 60_000);
          return send(
            res,
            200,
            (Array.isArray(all) ? all : [])
              .map((p) => ({ name: String(p.name ?? ""), version: String(p.version ?? "") }))
              .filter((p) => p.name),
          );
        }
        case "POST /api/hub/packages/add":
        case "POST /api/hub/packages/takeoff": {
          const name = String(body.package ?? "");
          if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name))
            throw new HubError(say("malachite.msg.package-name", { name }), 400);
          if (route.endsWith("/add")) {
            const all: { name?: unknown; version?: unknown }[] = await paperboat(
              ["package", "list"],
              undefined,
              60_000,
            );
            const have = (Array.isArray(all) ? all : []).find((p) => p.name === name);
            if (!have) throw new HubError(say("malachite.msg.package-not-yours", { name }), 404);
            if (name in hub.packages())
              throw new HubError(say("malachite.msg.package-in-hub", { name, hub: hub.name }), 409);
            hub.setPackage(name, JSON.stringify(`^${String(have.version)}`));
          } else if (!hub.setPackage(name, null))
            throw new HubError(say("malachite.msg.package-not-in-hub", { name, hub: hub.name }), 404);
          return send(res, 200, { notice: await needsOf(hub.root, (a) => paperboat(a, undefined, 60_000)) });
        }
        // Make a package (malachite#204, #226; server/make.ts): the files something takes, the dry run (the kit's MakePackage
        // words it), the make, its install
        case "POST /api/make/files": {
          // the asked ones (a note, or a folder's files), else the hub's; each inside the hub, else refused
          const asked: string[] | undefined = Array.isArray(body.paths) ? body.paths.map(String) : undefined;
          const files = new Set<string>(),
            list: string[] = [];
          for (const p of asked ?? [""]) {
            const at = hub.resolve(p);
            if (p && !fs.statSync(at, { throwIfNoEntry: false })?.isDirectory()) {
              files.add(p);
              list.push(p);
            } else list.push(...hub.files(p).map((f) => f.path));
          }
          return send(res, 200, await makeFiles((a) => paperboat(a, undefined, 60_000), [...new Set(list)], files));
        }
        case "POST /api/make/dry":
        case "POST /api/make": {
          const name = String(body.name ?? ""),
            files: string[] = Array.isArray(body.files) ? body.files.map(String) : [];
          if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name))
            throw new HubError(say("malachite.msg.package-name", { name }), 400);
          if (!files.length) throw new HubError(say("malachite.msg.no-files-to-make"), 400);
          const abs = files.map((f) => hub.resolve(f));
          const run = (a: string[]) => paperboat(a, undefined, route === "POST /api/make" ? 30 * 60_000 : 60_000);
          if (route === "POST /api/make/dry") return send(res, 200, await makeDry(run, hub.root, name, abs));
          const licence = String(body.licence ?? "");
          if (!/^[A-Za-z0-9.+-]{1,64}( (AND|OR|WITH) [A-Za-z0-9.+-]{1,64}){0,7}$/.test(licence))
            throw new HubError(say("malachite.msg.not-a-licence", { licence }), 400);
          const inHub = body.where === "hub",
            folder = typeof body.folder === "string" ? body.folder : "";
          if (inHub) hub.writable();
          else if (!path.isAbsolute(folder) || !fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory())
            throw new HubError(say("malachite.msg.which-folder"), 400);
          const made = await make(run, {
            name,
            files: abs,
            licence,
            ...(inHub ? { hub: { root: hub.root, name: hub.name } } : { folder }),
          });
          madeHere.add(real(made.folder));
          return send(res, 200, made);
        }
        case "POST /api/make/install": {
          // Install it for me now: a folder this server made, from the hub when it is in it
          const from = madeFolder(String(body.folder ?? ""));
          const inHub = from.startsWith(`${path.join(real(hub.root), "packages")}${path.sep}`) ? hub.root : null; // --hub takes only the hub's packages/
          const installed = await installMade((a) => paperboat(a, undefined, 30 * 60_000), from, inHub);
          return send(res, 200, { installed });
        }
        case "POST /api/make/pack": {
          // Save as .pbpkg… (`package pack`): the made package's folder, into a folder
          const folder = madeFolder(String(body.folder ?? "")),
            to = String(body.to ?? "");
          for (const f of [folder, to])
            if (!path.isAbsolute(f) || !fs.statSync(f, { throwIfNoEntry: false })?.isDirectory())
              throw new HubError(say("malachite.msg.not-a-folder", { path: f }), 400);
          return send(res, 200, await paperboat(["package", "pack", folder, "--to", to], undefined, 5 * 60_000));
        }
        case "GET /api/versions":
          return send(res, 200, {
            ok: history.ok,
            example: !!hub.example,
            versions: history.versions(url.searchParams.get("path") ?? ""),
          });
        case "POST /api/versions/restore": {
          holdSave();
          const id = history.restore(String(body.id), String(body.path ?? ""));
          for (const f of hub.files()) index.update(f.path);
          return send(res, 200, { id });
        }
        // a file another app draws: open it there on this hub (the app works in the hub), or copy it out. On an example
        // too: `paperboat app open` on the example's folder starts that app on it as the example, read-only with its
        // banner (paperboat#464; QA of Morph mode, X2)
        case "POST /api/apps/open": {
          const app = String(body.app),
            rel = String(body.path),
            copy = !!body.copy;
          if (!(await registryApps()).some((a) => a.name === app && a.installed))
            throw new HubError(say("malachite.msg.app-not-installed", { app }), 409);
          if (!fs.statSync(hub.resolve(rel)).isFile())
            throw new HubError(say("malachite.msg.not-a-file", { path: rel }));
          let folder = hub.root,
            open = rel;
          if (copy) {
            folder = copyFolder(app);
            fs.mkdirSync(folder, { recursive: true });
            const ext = path.extname(rel),
              stem = path.basename(rel, ext);
            open = `${stem}${ext}`;
            for (let n = 2; fs.existsSync(path.join(folder, open)); n++) open = `${stem} (${n})${ext}`;
            fs.copyFileSync(hub.resolve(rel), path.join(folder, open), fs.constants.COPYFILE_EXCL);
            hub.log("file.copied", rel, { app, to: path.join(folder, open) });
          }
          const s = await paperboat(["app", "open", app, folder, "--no-open"]);
          return send(res, 200, {
            url: `${s.url.replace(/\/?$/, "/")}?open=${encodeURIComponent(open)}`,
            folder: tilde(folder),
            file: open,
          });
        }
        case "GET /api/tree":
          return send(res, 200, hub.shown());
        case "GET /api/index":
          return send(res, 200, index.list());
        case "GET /api/note": {
          const p = q("path"),
            text = hub.read(p),
            n = parse(text, path.basename(p, ".md"));
          const id = typeof n.props.id === "string" ? n.props.id : p;
          const intact = n.props.hash ? `sha256:${bodyHash(n.body)}` === n.props.hash : undefined;
          return send(res, 200, {
            path: p,
            text,
            props: n.props,
            body: n.body,
            title: n.title,
            cells: sessions.cells(p, n),
            sealed: !!n.props.sealed,
            intact,
            outputs: sessions.outputs(id),
          });
        }
        case "PUT /api/note": {
          hub.write(q("path"), String(body.text ?? ""));
          return send(res, 200, { mtime: index.update(q("path"))?.mtime });
        }
        // a new note, file or folder says what it left (`expect`), so undoing it can tell whether it changed since;
        // From a template (malachite#204): an installed template's note, by name and file
        case "POST /api/note": {
          const t =
            body.template && typeof body.template === "object"
              ? templates.read(String(body.template.name), String(body.template.file))
              : undefined;
          const p = hub.create(
            String(body.dir ?? ""),
            String(body.title ?? "Untitled"),
            String(body.kind ?? "note"),
            t,
          );
          index.update(p);
          return send(res, 200, { path: p, expect: hub.stamp(p) });
        }
        case "GET /api/templates":
          return send(res, 200, await templates.shelf((a) => paperboat(a, undefined, 30_000))); // the picker: by package, each note's look
        case "POST /api/create": {
          const made = hub.createFile(String(body.path));
          index.update(made.path);
          return send(res, 200, { ...made, expect: hub.stamp(made.path) });
        }
        case "POST /api/create/undo": {
          const paths = (body.paths ?? []).map(String),
            dirs = (body.dirs ?? []).map(String);
          hub.uncreate(paths, dirs);
          index.apply([...paths, ...dirs]);
          return send(res, 200, {});
        }
        case "POST /api/folder": {
          hub.mkdir(String(body.path));
          return send(res, 200, { path: String(body.path), expect: hub.stamp(String(body.path)) });
        }
        // undo in Files (paperboat-ui#205): `expect` the stamp the step left, `undone` an undo or redo (the log says so);
        // a refusal is 404 (gone), 409 (in the way) or 410 (not in the trash any more), and nothing changes
        case "POST /api/move": {
          const from = String(body.from),
            to = String(body.to),
            r = hub.rename(from, to, body.expect, body.undone === true);
          index.apply([
            from,
            to,
            ...r.carried.moved.flatMap((m) => [m.from, m.to]),
            ...r.carried.copied.map((c) => c.path),
          ]);
          return send(res, 200, r);
        }
        case "POST /api/trash": {
          const prune = Array.isArray(body.prune) ? body.prune.map(String) : [];
          const r = hub.trash(String(body.path), body.expect, prune, body.undone === true);
          index.apply([r.path, ...prune]);
          return send(res, 200, r);
        }
        case "GET /api/trash":
          return send(res, 200, hub.trashed());
        case "POST /api/trash/restore": {
          const p = hub.restore(
            String(body.id),
            body.undone === true,
            typeof body.to === "string" ? body.to : undefined,
          );
          index.apply([p]);
          return send(res, 200, { path: p, expect: hub.stamp(p) });
        }
        case "POST /api/trash/delete": {
          hub.purge(String(body.id));
          return send(res, 200, {});
        }
        case "POST /api/trash/empty": {
          hub.purge();
          return send(res, 200, {});
        }
        case "POST /api/prop": {
          hub.setProp(String(body.path), String(body.key), String(body.value ?? ""));
          index.update(String(body.path));
          return send(res, 200, {});
        }
        case "POST /api/seal": {
          hub.seal(String(body.path));
          index.update(String(body.path));
          return send(res, 200, {});
        }
        case "GET /api/links": {
          const p = q("path");
          return send(res, 200, {
            links: index.links(p),
            backlinks: index
              .backlinks(p)
              .map((b) => ({ path: b, title: index.items.get(b)?.title ?? b, context: index.context(b, p) })),
            history: hub.events(20, p),
          });
        }
        case "POST /api/reveal": {
          // the folder in the OS file manager (this server runs on the user's machine)
          const abs = hub.resolve(String(body.path)),
            dir = fs.statSync(abs).isDirectory() ? abs : path.dirname(abs);
          reveal(dir); // the kit's: without the session's tag, so its stop leaves the file manager alone
          return send(res, 200, {});
        }
        case "GET /api/log":
          return send(res, 200, hub.events(Number(url.searchParams.get("limit") ?? 200)));
        case "GET /api/raw": {
          const abs = hub.resolve(q("path"));
          return stream(
            res,
            abs,
            {
              "content-type": TYPES[path.extname(abs).toLowerCase()] ?? "application/octet-stream",
              "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
              "x-content-type-options": "nosniff",
              "cache-control": "no-cache",
            },
            req.headers.range,
          );
        }
        case "GET /api/station": {
          // a .pst a note embeds: what it holds, and the hub's flows on it (malachite#103)
          const p = q("path"),
            abs = hub.resolve(p);
          if (!fs.existsSync(abs) || !fs.statSync(abs).isFile())
            throw new HubError(say("malachite.msg.file-not-found", { path: p }), 404);
          let info: StationInfo;
          try {
            info = stationInfo(abs);
          } catch (e) {
            throw new HubError(say("malachite.msg.bad-request", { why: (e as Error).message }), 422);
          }
          const flows = hub
            .files()
            .filter(
              (e) => e.path.endsWith(".psf") && (e.size ?? 0) < 1 << 20 && flowStation(hub.read(e.path)) === info.name,
            )
            .map((e) => e.path);
          return send(res, 200, { ...info, flows });
        }
        case "POST /api/run":
          return send(res, 200, sessions.run(String(body.path), String(body.hash)));
        case "POST /api/clear": {
          // a run card's Clear output; an example's is in its state folder, as its runs are
          const p = String(body.path),
            n = parse(hub.read(p), path.basename(p, ".md"));
          if (n.props.sealed) throw new HubError(say("malachite.msg.sealed-cards", { path: p }), 409);
          sessions.clear(typeof n.props.id === "string" ? n.props.id : p, String(body.file));
          return send(res, 200, {});
        }
        case "POST /api/run-all":
          return send(res, 200, sessions.runAll(String(body.path)));
        case "POST /api/interrupt":
          return send(res, 200, await sessions.interrupt(lang(body.lang)));
        case "POST /api/restart":
          return send(res, 200, sessions.restart(lang(body.lang)));
        case "GET /api/runtimes":
          return send(res, 200, await sessions.peek());
        case "POST /api/ask":
          return send(res, 200, await sessions.ask(lang(body.lang), String(body.op), body.args ?? {}));
        default:
          return send(res, 404, refusal(say("malachite.msg.bad-request", { why: `no ${route}` })));
      }
    } catch (e) {
      // a refusal names its catalogue message (shared/messages.ts): the page's toast offers Learn more on its page
      if (e instanceof HubError) return send(res, e.status, { error: e.message, id: e.id });
      if (e instanceof ControlError) return send(res, 503, { error: e.message, id: e.id });
      if (e instanceof NoSession) return send(res, 409, { error: e.message, id: e.id });
      console.error(e);
      return send(res, 500, refusal(say("malachite.msg.server-failed", { error: String((e as Error).message ?? e) })));
    }
  });

  server.listen(port, "127.0.0.1");
  // settings.json changed (another app, the Launcher, another window): every page takes it at once
  const unwatch = watchSettings(() => emit({ type: "settings", settings: settings() }));
  server.on("close", () => {
    unwatch();
    cur?.close();
    cur = null;
    control.close();
    for (const c of clients) c.end();
  });
  return {
    server,
    get hub() {
      return cur?.hub;
    },
    workspace,
  };
}

const lang = (l: unknown): Lang => {
  if (l === "julia" || l === "python") return l;
  throw new HubError(say("malachite.msg.bad-request", { why: "lang is julia or python" }));
};

/** A refusal's body: the catalogue's words and its id. */
const refusal = (s: { id: string; title: string }) => ({ error: s.title, id: s.id });

function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

function json(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let s = "";
    req.setEncoding("utf8");
    req.on("data", (d) => {
      s += d;
      if (s.length > 32 << 20) {
        reject(new HubError(say("malachite.msg.too-large"), 413));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(s ? JSON.parse(s) : {});
      } catch {
        reject(new HubError(say("malachite.msg.bad-request", { why: "bad JSON" })));
      }
    });
    req.on("error", reject);
  });
}

function file(res: http.ServerResponse, p: string) {
  const rel = p === "/" ? "index.html" : decodeURIComponent(p).replace(/^\/+/, "");
  const abs = path.resolve(DIST, rel);
  if (!abs.startsWith(DIST + path.sep) || !fs.existsSync(abs) || !fs.statSync(abs).isFile())
    return send(res, 404, refusal(say("malachite.msg.file-not-found", { path: rel })));
  // the page's first frame in the user's theme (a picked light or dark; system: the browser's own), before its script
  if (rel === "index.html") {
    const t = settings().theme,
      html = fs.readFileSync(abs, "utf8");
    res.writeHead(200, { "content-type": TYPES[".html"], "cache-control": "no-store" });
    return res.end(t === "light" || t === "dark" ? html.replace(/<html\b/, `<html data-theme="${t}"`) : html);
  }
  stream(res, abs, { "content-type": TYPES[path.extname(abs)] ?? "application/octet-stream" });
}

/** A file to the response. One that is gone (moved, deleted, mid-checkout) is a 404, never a crash. */
/** A file, whole or (a video seeking) the byte range asked for. */
function stream(res: http.ServerResponse, abs: string, headers: http.OutgoingHttpHeaders, range?: string) {
  let size: number;
  try {
    const st = fs.statSync(abs);
    if (!st.isFile()) throw new Error("not a file");
    size = st.size;
  } catch {
    return send(res, 404, refusal(say("malachite.msg.file-not-found", { path: path.basename(abs) })));
  }
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  let start = 0,
    end = size - 1,
    status = 200;
  if (m && (m[1] || m[2])) {
    if (m[1] === "") {
      start = Math.max(0, size - Number(m[2]));
    } else {
      start = Number(m[1]);
      if (m[2]) end = Math.min(Number(m[2]), size - 1);
    }
    if (start > end || start >= size) {
      res.writeHead(416, { "content-range": `bytes */${size}` });
      return res.end();
    }
    status = 206;
  }
  const s = fs.createReadStream(abs, size ? { start, end } : {});
  s.once("open", () => {
    res.writeHead(status, {
      ...headers,
      "accept-ranges": "bytes",
      "content-length": size ? end - start + 1 : 0,
      ...(status === 206 ? { "content-range": `bytes ${start}-${end}/${size}` } : {}),
    });
    s.pipe(res);
  });
  s.once("error", () => {
    if (!res.headersSent) send(res, 404, refusal(say("malachite.msg.file-not-found", { path: path.basename(abs) })));
    else res.destroy();
  });
}

/** An example's id for the CLI, never an option. */
function exampleId(v: unknown): string {
  if (typeof v !== "string" || !v || v.startsWith("-"))
    throw new HubError(say("malachite.msg.bad-request", { why: "which example: { id }" }));
  return v;
}
/** A folder for the CLI: a whole path (~ is home), never an option. */
function folderArg(v: unknown): string {
  const p = typeof v === "string" ? v.trim().replace(/^~(?=$|[\\/])/, os.homedir()) : "";
  if (!path.isAbsolute(p) || p.startsWith("-") || p.includes("\0"))
    throw new HubError(say("malachite.msg.bad-request", { why: "a folder: a whole path, from / or ~" }));
  return p;
}

/** The paperboat CLI with --json: its answer, or its words as an error. */
/** The examples for Malachite, with those of packages you don't have (paperboat#296); [] without the CLI. */
const examples = () =>
  paperboat(["example", "list", "--app", "malachite", "--index"])
    .catch(() => paperboat(["example", "list", "--app", "malachite"]))
    .catch(() => []);
/** A package's name as the page sends it, never a flag for the CLI. */
function packageName(v: unknown): string {
  const name = String(v ?? "");
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) throw new HubError(say("malachite.msg.package-name", { name }), 400);
  return name;
}

function paperboat(args: string[], input?: string, timeout = 120_000): Promise<any> {
  return new Promise((resolve, reject) => {
    const p = spawn(process.env.PAPERBOAT_BIN ?? "paperboat", [...args, "--json"], {
      stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    });
    // a CLI that never answers (a lock its holder never lets go) fails the call, never hangs it
    const late = setTimeout(() => {
      p.kill("SIGKILL");
      reject(
        new HubError(
          say("malachite.msg.cli-no-answer", { command: args.slice(0, 2).join(" "), seconds: timeout / 1000 }),
          504,
        ),
      );
    }, timeout);
    p.on("close", () => clearTimeout(late));
    if (input !== undefined) {
      p.stdin!.on("error", () => {});
      p.stdin!.end(input);
    } // a patch of any size (no argv limit)
    let out = "",
      err = "";
    p.stdout!.on("data", (d) => (out += d));
    p.stderr!.on("data", (d) => (err += d));
    p.on("error", () => reject(new HubError(say("malachite.msg.no-cli"), 501)));
    p.on("close", (code) => {
      let j: any;
      try {
        j = JSON.parse(out);
      } catch {
        /* not JSON */
      }
      if (code === 0 && j !== undefined) return resolve(j);
      // its JSON goes with the error: an example's `install` (paperboat#296)
      reject(
        Object.assign(
          new HubError(
            say("malachite.msg.cli-refused", {
              command: args.slice(0, 2).join(" "),
              error: (j?.error ?? (err || out)).toString().trim() || `exit ${code}`,
            }),
            502,
          ),
          { extra: j },
        ),
      );
    });
  });
}

/** The registry's apps (paperboat app list): the types each opens (apps.toml `opens`, who opens a file) and whether it
 *  is installed beside Malachite; asked at most every 10 s of the same paperboat and home (another, a test's
 *  stand-in, is asked afresh). */
type AppInfo = { name: string; label: string; opens: string[]; installed: boolean };
let appsSeen: { at: number; key: string; list: AppInfo[] } | undefined;
async function registryApps() {
  const key = [process.env.PAPERBOAT_BIN, process.env.PAPERBOAT_HOME].join("\0");
  if (!appsSeen || appsSeen.key !== key || Date.now() - appsSeen.at > 10_000) {
    const all: { name: string; label: string; installed: unknown; opens?: string[] }[] = await paperboat([
      "app",
      "list",
    ]);
    appsSeen = {
      at: Date.now(),
      key,
      list: all.map((a) => ({ name: a.name, label: a.label, opens: a.opens ?? [], installed: !!a.installed })),
    };
  }
  return appsSeen.list;
}

/** Where "Copy to <app>" puts a file: the app's own folder, outside every hub. */
const copyFolder = (app: string) => path.join(os.homedir(), "Documents", "paperboat", app);

/** A file written from the request's bytes: to a temporary name, then renamed, so a cut-off upload leaves
 *  nothing half-written. `replace` sends what was there to the trash first (it can come back); otherwise
 *  a taken name becomes "<name> (2)". Returns the path written. */
async function upload(req: http.IncomingMessage, hub: Hub, rel: string, replace: boolean): Promise<string> {
  let to = rel;
  if (!path.extname(to) || /(^|\/)\./.test(to)) throw new HubError(say("malachite.msg.upload-name", { path: rel }));
  fs.mkdirSync(path.dirname(hub.resolve(to)), { recursive: true });
  let claimed = false;
  if (replace && fs.existsSync(hub.resolve(to))) hub.trash(to);
  else {
    // the free name claimed with an exclusive create, so two uploads at once never take the same one
    const ext = path.extname(to),
      stem = to.slice(0, -ext.length);
    for (let n = 2; ; n++) {
      try {
        fs.closeSync(fs.openSync(hub.resolve(to), "wx"));
        claimed = true;
        break;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
        to = `${stem} (${n})${ext}`;
      }
    }
  }
  const abs = hub.resolve(to),
    tmp = `${abs}.${process.pid}.upload.tmp`;
  await new Promise<void>((resolve, reject) => {
    let n = 0;
    const out = fs.createWriteStream(tmp);
    req.on("data", (d: Buffer) => {
      n += d.length;
      if (n > UPLOAD_MAX) {
        req.destroy();
        out.destroy();
        reject(new HubError(say("malachite.msg.upload-too-large"), 413));
      }
    });
    req.on("error", reject);
    out.on("error", reject);
    out.on("finish", () => resolve());
    req.pipe(out);
  }).catch((e) => {
    fs.rmSync(tmp, { force: true });
    if (claimed) fs.rmSync(abs, { force: true });
    throw e;
  });
  fs.renameSync(tmp, abs);
  hub.log(replace && to === rel ? "file.replaced" : "file.added", to, { bytes: fs.statSync(abs).size });
  return to;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const args = process.argv.slice(2);
  const pi = args.indexOf("--port");
  const port = pi >= 0 ? Number(args.splice(pi, 2)[1]) : Number(process.env.MALACHITE_PORT ?? DEFAULT_PORT);
  const dir = args[0];
  if (args.includes("--help") || args.includes("-h")) {
    console.log(
      "usage: malachite [<hub folder>] [--port N]\n  Serves Malachite on 127.0.0.1, in the hub the folder is in, or on the Start page (a plain folder: it asks to make it a hub).\n       malachite hub …  the hubs this machine knows (paperboat hub …)",
    );
    process.exit(0);
  }
  if (dir) fs.mkdirSync(dir, { recursive: true });
  // the package changes Malachite makes through paperboat say so in the Launcher's bell (paperboat#258); `app open` sets it
  process.env.PAPERBOAT_FROM ||= "malachite";
  // `paperboat example open` says the folder is an example (PAPERBOAT_EXAMPLE, pb#91): it opens as the hub, as it
  // is; else a folder in a hub opens that hub, and a plain one is the Start page, asking to make it one
  const root = dir ? (launched(dir) ? path.resolve(dir) : hubAbove(dir)) : null;
  const { server, hub } = serve(root, port, undefined, dir && !root ? path.resolve(dir) : undefined);
  server.on("listening", () =>
    console.log(`Malachite: ${hub ? `${hub.name} (${hub.root})` : "no hub"} on http://127.0.0.1:${port}/`),
  );
  server.on("error", (e) => {
    console.error(`malachite: ${e.message}`);
    process.exit(1);
  });
  for (const s of ["SIGINT", "SIGTERM"])
    process.on(s, () => {
      server.close();
      process.exit(0);
    });
}
