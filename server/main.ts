// The Malachite app server: `malachite [<hub>] [--port N]`. Serves the page (dist/), a JSON API over the
// hub it works in (switched at runtime: open, new, close; none is the Start page), the shared store
// (`recent.json`, `settings.json`), and Server-Sent Events for what changes (files, cells, runtimes). It listens on 127.0.0.1 only
// and answers only requests addressed to it (Host) from its own page (Origin), so a web page elsewhere
// can't drive it.
import fs from "node:fs";
import os from "node:os";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serverHello } from "@paperboatlab/ui/app-server";
import { Control, ControlError, paperboatVersion } from "./control.ts";
import { Index } from "./index.ts";
import { NoSession, Sessions } from "./sessions.ts";
import { History } from "./history.ts";
import { Hub, HubError, SCHEMA, exampleAbove, launched } from "./hub.ts";
import {
  addRecent,
  defaultFolder,
  dropRecent,
  forget,
  hubAbove,
  infos,
  known,
  recent,
  readConfigFile,
  remember,
  settings,
  tilde,
  watchSettings,
} from "./hubs.ts";
import { broughtBy, removeBrought } from "./hubPackages.ts";
import { untrust } from "./trust.ts";
import { say } from "../shared/messages.ts";
import { refusal, send, stream, TYPES } from "./responses.ts";
import { ANSWERED, type Ctx, type Handler, type HubCtx, type Open, Reply, type Workspace } from "./routes/context.ts";
import { cellRoutes } from "./routes/cellRoutes.ts";
import { fileRoutes } from "./routes/fileRoutes.ts";
import { hubRoutes } from "./routes/hubRoutes.ts";
import { exampleRoutes } from "./routes/exampleRoutes.ts";
import { makeRoutes } from "./routes/makeRoutes.ts";
import { paperboat, registryApps } from "./paperboatCli.ts";

export const DEFAULT_PORT = 30474; // Malachite's home port (paperboat/apps.toml); other hubs get --port from the CLI (30500–30599)
const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
/** The API, by `"METHOD /path"`: what works without a hub, and what works in the open one. */
const WITHOUT_HUB = new Map(Object.entries<Handler<Ctx>>({ ...exampleRoutes }));
const IN_HUB = new Map(Object.entries<Handler<HubCtx>>({ ...cellRoutes, ...makeRoutes, ...hubRoutes, ...fileRoutes }));
const UPLOAD_MAX = 2 ** 31; // 2 GiB: a video from a lab camera, not a disk image

export type { Workspace };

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
      // what works without a hub: the workspace, the hubs, the shared store, About, the examples; the rest needs one
      const c: Ctx = {
        body,
        url,
        q,
        req,
        res,
        route,
        emit,
        workspace,
        switchTo,
        need,
        current: () => cur,
        ask,
        madeHere,
        madeFolder,
        real,
      };
      const free = WITHOUT_HUB.get(route);
      if (free) return respond(res, await free(c));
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
      }
      const open = need(),
        inHub = IN_HUB.get(route);
      if (inHub) return respond(res, await inHub({ ...c, ...open }));
      return send(res, 404, refusal(say("malachite.msg.bad-request", { why: `no ${route}` })));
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

/** A route's result as the response: its JSON (200 unless a `Reply` says otherwise), or nothing when the route has
 *  answered itself. */
function respond(res: http.ServerResponse, out: unknown) {
  if (out === ANSWERED) return;
  return out instanceof Reply ? send(res, out.status, out.body) : send(res, 200, out);
}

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
