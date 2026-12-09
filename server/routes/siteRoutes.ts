// The site export from the page (Ctrl K › Export hub as a site…): where this hub was last exported on this machine,
// the export itself (server/site.ts), and Show folder. The export is then served read-only at /site/ (main.ts).
// And Export note as HTML (server/noteHtml.ts): the note's page written where the shell's Save asked, or sent back
// for the browser to download.
import path from "node:path";
import { reveal } from "@paperboatlab/ui/app-server";
import { HubError } from "../hub.ts";
import { tilde } from "../knownHubs.ts";
import { noteHtml } from "../noteHtml.ts";
import { exportSite, rememberSite, siteFolder } from "../site.ts";
import fs from "node:fs";
import { say } from "../../shared/messages.ts";
import type { HubCtx, Routes } from "./context.ts";

const shown = (folder: string | null) => (folder ? { folder, shown: tilde(folder) } : { folder: null });

export const siteRoutes: Routes<HubCtx> = {
  "GET /api/reader/export": async ({ hub }) => shown(siteFolder(hub)),
  // to `folder` (absolute), else to the folder of the last export; remembered for the next
  "POST /api/reader/export": async (ctx) => {
    const asked = typeof ctx.body.folder === "string" && ctx.body.folder.trim() ? ctx.body.folder.trim() : null;
    const folder = asked ?? siteFolder(ctx.hub);
    if (!folder || !path.isAbsolute(folder))
      throw new HubError(say("malachite.msg.bad-request", { why: "the folder to export to, as a full path" }));
    const r = await exportSite(ctx, folder);
    rememberSite(ctx.hub, r.folder);
    return { ...shown(r.folder), pages: r.pages, files: r.files.length };
  },
  "POST /api/reader/export/reveal": async ({ hub }) => {
    const folder = siteFolder(hub);
    if (!folder) throw new HubError(say("malachite.msg.bad-request", { why: "the hub hasn't been exported yet" }), 404);
    reveal(folder);
    return { ok: true };
  },
  // one note as one self-contained page: written to `to` (an .html file, a full path), else sent back
  "POST /api/reader/note-html": async ({ body, ...ctx }) => {
    const rel = String(body.path ?? "");
    if (!rel.toLowerCase().endsWith(".md"))
      throw new HubError(say("malachite.msg.bad-request", { why: "a note to export, by its path" }));
    const page = await noteHtml(ctx, rel),
      name = `${path.basename(rel, path.extname(rel))}.html`;
    const to = typeof body.to === "string" ? body.to : "";
    if (!to) return { name, html: page.html };
    if (!path.isAbsolute(to) || !/\.html?$/i.test(to))
      throw new HubError(
        say("malachite.msg.bad-request", { why: "where to save the page, a full path to an .html file" }),
      );
    fs.writeFileSync(to, page.html);
    return { name, to, shown: tilde(to) };
  },
};
