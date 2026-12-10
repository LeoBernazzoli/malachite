// The open hub's files: the tree and index, notes, new files and folders, moves, the trash, versions, links,
// a file's bytes, a station's contents, and opening a file in another app.
import fs from "node:fs";
import path from "node:path";
import * as templates from "../templates.ts";
import { HubError } from "../hub.ts";
import { type StationInfo, flowStation, stationInfo } from "../station.ts";
import { TYPES, stream } from "../responses.ts";
import { bodyHash, parse } from "../note.ts";
import { copyFolder, paperboat, registryApps } from "../paperboatCli.ts";
import { reveal } from "@paperboatlab/ui/app-server";
import { say } from "../../shared/messages.ts";
import { tilde } from "../knownHubs.ts";
import { TEXT_MAX, asText } from "../history.ts";
import type { VersionDiffResponse } from "../../shared/types.ts";
import { type HubCtx, type Routes, ANSWERED } from "./context.ts";

export const fileRoutes: Routes<HubCtx> = {
  "GET /api/versions": async ({ url, hub, history }) => ({
    ok: history.ok,
    example: !!hub.example,
    versions: history.versions(url.searchParams.get("path") ?? ""),
  }),
  /** What a version would bring back, against the files on disk now: the changed files with their lines added and
   *  removed, and the text of one (the named file; else the first changed one that is text) on both sides. */
  "GET /api/version-diff": async ({ url, q, hub, history }) => {
    const id = q("id"),
      rel = url.searchParams.get("path") ?? "";
    if (!/^[0-9a-f]{7,40}$/.test(id)) throw new HubError(say("malachite.msg.bad-request", { why: `no version ${id}` }));
    const abs = hub.resolve(rel),
      onDisk = fs.existsSync(abs) ? (fs.statSync(abs).isFile() ? "file" : "folder") : null;
    const files = await history.diffSummary(id, rel || undefined);
    // a file's text on disk now: null when it is not there, or is not text
    const now = (p: string) => {
      const a = hub.resolve(p);
      if (!fs.existsSync(a) || !fs.statSync(a).isFile() || fs.statSync(a).size > TEXT_MAX) return null;
      return asText(fs.readFileSync(a));
    };
    // a file on disk, or one the version has and is gone now (Restore would bring it back)
    if (onDisk === "file" || (onDisk === null && (await history.isFileAt(id, rel)))) {
      const before = await history.show(id, rel);
      return { id, path: rel, before, after: now(rel), files } satisfies VersionDiffResponse;
    }
    // a folder, or the hub: the first changed file that is text on the side it has (a new file has no before, a
    // deleted one no after)
    for (const f of files) {
      const before = f.status === "added" ? null : await history.show(id, f.path);
      if (f.status !== "added" && before === null) continue; // not text then
      const after = f.status === "deleted" ? null : now(f.path);
      if (f.status !== "deleted" && after === null) continue; // not text now
      return { id, path: rel, before, after, files } satisfies VersionDiffResponse;
    }
    return { id, path: rel, before: null, after: null, files } satisfies VersionDiffResponse;
  },
  /** A version now, whatever the idle time left pending: the page's note switch and explicit save. */
  "POST /api/versions/checkpoint": async (c) => ({ id: c.flushHistory() }),
  "POST /api/versions/restore": async (c) => {
    const { body, hub, history, index, flushHistory } = c;
    flushHistory(); // edits not a version yet become one first: nothing is lost when the old one comes back
    const id = history.restore(String(body.id), String(body.path ?? ""));
    flushHistory(); // and the restore is committed before the page hears of it
    for (const f of hub.files()) index.update(f.path);
    return { id };
  },
  // a file another app draws: open it there on this hub (the app works in the hub), or copy it out. On an example
  // too: `paperboat app open` on the example's folder starts that app on it as the example, read-only with its
  // banner
  "POST /api/apps/open": async ({ body, hub }) => {
    const app = String(body.app),
      rel = String(body.path),
      copy = !!body.copy;
    if (!(await registryApps()).some((a) => a.name === app && a.installed))
      throw new HubError(say("malachite.msg.app-not-installed", { app }), 409);
    if (!fs.statSync(hub.resolve(rel)).isFile()) throw new HubError(say("malachite.msg.not-a-file", { path: rel }));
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
    return {
      url: `${s.url.replace(/\/?$/, "/")}?open=${encodeURIComponent(open)}`,
      folder: tilde(folder),
      file: open,
    };
  },
  "GET /api/tree": async ({ hub }) => hub.shown(),
  "GET /api/index": async ({ index }) => index.list(),
  "GET /api/note": async ({ q, hub, sessions }) => {
    const p = q("path"),
      text = hub.read(p),
      n = parse(text, path.basename(p, ".md"));
    const id = typeof n.props.id === "string" ? n.props.id : p;
    const intact = n.props.hash ? `sha256:${bodyHash(n.body)}` === n.props.hash : undefined;
    return {
      path: p,
      text,
      props: n.props,
      body: n.body,
      title: n.title,
      cells: sessions.cells(p, n),
      sealed: !!n.props.sealed,
      intact,
      outputs: sessions.outputs(id),
    };
  },
  "PUT /api/note": async ({ body, q, hub, index }) => {
    hub.write(q("path"), String(body.text ?? ""));
    return { mtime: index.update(q("path"))?.mtime };
  },
  // a new note, file or folder says what it left (`expect`), so undoing it can tell whether it changed since;
  // From a template: an installed template's note, by name and file
  "POST /api/note": async ({ body, hub, index }) => {
    const t =
      body.template && typeof body.template === "object"
        ? templates.read(String(body.template.name), String(body.template.file))
        : undefined;
    const p = hub.create(String(body.dir ?? ""), String(body.title ?? "Untitled"), String(body.kind ?? "note"), t);
    index.update(p);
    return { path: p, expect: hub.stamp(p) };
  },
  "GET /api/templates": async () => {
    return await templates.shelf((a) => paperboat(a, undefined, 30_000)); // the picker: by package, each note's look
  },
  "POST /api/create": async ({ body, hub, index }) => {
    const made = hub.createFile(String(body.path));
    index.update(made.path);
    return { ...made, expect: hub.stamp(made.path) };
  },
  "POST /api/create/undo": async ({ body, hub, index }) => {
    const paths = (body.paths ?? []).map(String),
      dirs = (body.dirs ?? []).map(String);
    hub.uncreate(paths, dirs);
    index.apply([...paths, ...dirs]);
    return {};
  },
  "POST /api/folder": async ({ body, hub }) => {
    hub.mkdir(String(body.path));
    return { path: String(body.path), expect: hub.stamp(String(body.path)) };
  },
  // undo in Files: `expect` the stamp the step left, `undone` an undo or redo (the log says so);
  // a refusal is 404 (gone), 409 (in the way) or 410 (not in the trash any more), and nothing changes
  "POST /api/move": async ({ body, hub, index }) => {
    const from = String(body.from),
      to = String(body.to),
      r = hub.rename(from, to, body.expect, body.undone === true);
    index.apply([from, to, ...r.carried.moved.flatMap((m) => [m.from, m.to]), ...r.carried.copied.map((c) => c.path)]);
    return r;
  },
  "POST /api/trash": async ({ body, hub, index }) => {
    const prune = Array.isArray(body.prune) ? body.prune.map(String) : [];
    const r = hub.trash(String(body.path), body.expect, prune, body.undone === true);
    index.apply([r.path, ...prune]);
    return r;
  },
  "GET /api/trash": async ({ hub }) => hub.trashed(),
  "POST /api/trash/restore": async ({ body, hub, index }) => {
    const p = hub.restore(String(body.id), body.undone === true, typeof body.to === "string" ? body.to : undefined);
    index.apply([p]);
    return { path: p, expect: hub.stamp(p) };
  },
  "POST /api/trash/delete": async ({ body, hub }) => {
    hub.purge(String(body.id));
    return {};
  },
  "POST /api/trash/empty": async ({ hub }) => {
    hub.purge();
    return {};
  },
  "POST /api/prop": async ({ body, hub, index }) => {
    hub.setProp(String(body.path), String(body.key), String(body.value ?? ""));
    index.update(String(body.path));
    return {};
  },
  "POST /api/seal": async ({ body, hub, index }) => {
    hub.seal(String(body.path));
    index.update(String(body.path));
    return {};
  },
  "GET /api/links": async ({ q, hub, index }) => {
    const p = q("path");
    return {
      links: index.links(p),
      backlinks: index
        .backlinks(p)
        .map((b) => ({ path: b, title: index.items.get(b)?.title ?? b, context: index.context(b, p) })),
      history: hub.events(20, p),
    };
  },
  "POST /api/reveal": async ({ body, hub }) => {
    // the folder in the OS file manager (this server runs on the user's machine)
    const abs = hub.resolve(String(body.path)),
      dir = fs.statSync(abs).isDirectory() ? abs : path.dirname(abs);
    reveal(dir); // the kit's: without the session's tag, so its stop leaves the file manager alone
    return {};
  },
  "GET /api/log": async ({ url, hub }) => hub.events(Number(url.searchParams.get("limit") ?? 200)),
  "GET /api/raw": async ({ q, req, res, hub }) => {
    const abs = hub.resolve(q("path"));
    stream(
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
    return ANSWERED;
  },
  "GET /api/station": async ({ q, hub }) => {
    // a .pst a note embeds: what it holds, and the hub's flows on it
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
      .filter((e) => e.path.endsWith(".psf") && (e.size ?? 0) < 1 << 20 && flowStation(hub.read(e.path)) === info.name)
      .map((e) => e.path);
    return { ...info, flows };
  },
};
