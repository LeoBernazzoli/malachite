// Malachite reader's routes: only GETs, so the reader page can't change the hub. The reader's settings
// (`.malachite/reader.toml`, readerConf.ts); the hub's contents from its toctree blocks (reader.ts), as the reader
// builds them and the editor's Contents card checks them, from the settings' `start`; a page and search come with the
// reader page.
import { readerContents } from "../reader.ts";
import { readerConf } from "../readerConf.ts";
import type { HubCtx, Routes } from "./context.ts";

const notes = (index: HubCtx["index"]) => index.list().map((i) => i.path);

export const readerRoutes: Routes<HubCtx> = {
  "GET /api/reader/conf": async ({ hub, index }) => readerConf(hub, notes(index)),
  "GET /api/reader/contents": async ({ hub, index }) =>
    readerContents({ hub, index }, readerConf(hub, notes(index)).start || undefined),
};
