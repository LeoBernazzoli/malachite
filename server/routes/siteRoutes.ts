// The site export from the page (Ctrl K › Export hub as a site…): where this hub was last exported on this machine,
// the export itself (server/site.ts), and Show folder. The export is then served read-only at /site/ (main.ts).
import path from "node:path";
import { reveal } from "@paperboatlab/ui/app-server";
import { HubError } from "../hub.ts";
import { tilde } from "../knownHubs.ts";
import { exportSite, rememberSite, siteFolder } from "../site.ts";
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
};
