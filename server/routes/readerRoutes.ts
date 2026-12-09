// Malachite reader's routes: only GETs, so the reader page can't change the hub. The reader's settings
// (`.malachite/reader.toml`, readerConf.ts); the contents, a page and search come with the reader page.
import { readerConf } from "../readerConf.ts";
import type { HubCtx, Routes } from "./context.ts";

export const readerRoutes: Routes<HubCtx> = {
  "GET /api/reader/conf": async ({ hub, index }) =>
    readerConf(
      hub,
      index.list().map((i) => i.path),
    ),
};
