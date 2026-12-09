// Malachite reader's routes: only GETs, so the reader page (client/reader/) can't change the hub. The reader's settings
// (`.malachite/reader.toml`, readerConf.ts); the hub's contents from its toctree blocks (reader.ts), as the reader
// builds them and the editor's Contents card checks them, from the settings' `start`; a page, rendered, its headings
// given ids; and every page's words for search (search.json's).
import { HubError } from "../hub.ts";
import { parse } from "../note.ts";
import { readerContents, readerPage } from "../reader.ts";
import { readerConf } from "../readerConf.ts";
import { say } from "../../shared/messages.ts";
import { pageId, pagePath, SEARCH_SCHEMA, searchPage, shownPages, withHeadingIds } from "../../shared/reader/book.ts";
import type { HubCtx, Routes } from "./context.ts";

const notes = (index: HubCtx["index"]) => index.list().map((i) => i.path);
const raw = (p: string) => `/api/raw?path=${encodeURIComponent(p)}`;

/** The pages the reader shows: those in the contents, and the Other pages unless the hub hides them. */
function shown({ hub, index }: Pick<HubCtx, "hub" | "index">): string[] {
  const conf = readerConf(hub, notes(index));
  return shownPages(readerContents({ hub, index }, conf.start || undefined), conf.other_pages);
}

export const readerRoutes: Routes<HubCtx> = {
  "GET /api/reader/conf": async ({ hub, index }) => readerConf(hub, notes(index)),
  "GET /api/reader/contents": async ({ hub, index }) =>
    readerContents({ hub, index }, readerConf(hub, notes(index)).start || undefined),
  // a page by its id (`stations/wiring`): only one the reader shows (an Other page hidden by the hub is not)
  "GET /api/reader/page": async (ctx) => {
    const id = ctx.q("page"),
      pages = shown(ctx),
      rel = pagePath(id);
    if (!pages.includes(rel)) throw new HubError(say("malachite.msg.reader-no-page", { page: id }), 404);
    const page = await readerPage(ctx, rel, {
      href: (p) => (pages.includes(p) ? `?page=${encodeURIComponent(pageId(p))}` : raw(p)),
    });
    return { id, path: rel, title: page.title, ...withHeadingIds(page.html) };
  },
  "GET /api/reader/search": async (ctx) => ({
    schema: SEARCH_SCHEMA,
    pages: shown(ctx).flatMap((rel) => {
      try {
        const n = parse(ctx.hub.read(rel));
        return [searchPage(rel, ctx.index.items.get(rel)?.title ?? n.title, n.body)];
      } catch {
        return [];
      }
    }),
  }),
};
