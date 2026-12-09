// Malachite reader over a site export (reader.js): the same reader as Read mode, on the kit's frame, reading the
// export's files instead of the server's routes: reader/contents.json, reader/search.json, and each page's own HTML
// (its note in `<article class="doc reader-doc">`). It draws an exported page (moving between pages without a reload),
// that page with `?embed` (filling an iframe, telling the window around it each page it shows) or `?embed&bare` (F1's
// docs panel: the page alone, no bar, contents, On this page or foot), and the <malachite-reader> element (element.ts).
import { Search } from "@paperboatlab/ui";
import { placeOf, Reader, ReaderPage, type ReaderHeading } from "@paperboatlab/ui/reader";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import type { BookContents, SearchPage } from "../../shared/reader/book.ts";
import { HELP } from "../help.ts";
import { inTextItems, searchItems } from "./search.ts";
import { chapterContents, contentsPages, type EmbedOptions, pageFile, pageOfUrl } from "./siteModel.ts";

/** The message an embedded page posts to the window around it on every page it shows (the kit's READER_PAGE). */
export const READER_PAGE = "malachite-reader:page";

export type SitePage = { id: string; title: string; html: string; headings: ReaderHeading[] };
export type Place = { page: string | null; hash: string };

const fetchText = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${new URL(url).pathname}: ${r.status} ${r.statusText}`);
  return r.text();
};

/** The export's contents.json. */
export const loadContents = async (root: string) =>
  JSON.parse(await fetchText(`${root}reader/contents.json`)) as BookContents;

/** A page of the export from its HTML (`doc`, at `url`): its note, with links to the export's pages marked as such
 *  (`data-page`, `data-hash`), every other link opening a new tab, and every address made whole, as the note is drawn
 *  away from its page's folder; its h2 and h3 for On this page. Null when it has no note. */
export function readPage(doc: Document, url: string, root: string, id: string): SitePage | null {
  const found = doc.querySelector("article.reader-doc");
  if (!found) return null;
  const article = found.cloneNode(true) as HTMLElement;
  const whole = (v: string) => {
    try {
      return new URL(v, url).href;
    } catch {
      return v;
    }
  };
  for (const a of article.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    const href = whole(a.getAttribute("href") ?? "");
    const to = pageOfUrl(href, root);
    a.setAttribute("href", href);
    if (to) {
      a.dataset.page = to.page;
      a.dataset.hash = to.hash;
    } else {
      a.target = "_blank";
      a.rel = "noreferrer";
    }
  }
  for (const attr of ["src", "poster"])
    for (const el of article.querySelectorAll(`[${attr}]`)) el.setAttribute(attr, whole(el.getAttribute(attr) ?? ""));
  const headings = [...article.querySelectorAll<HTMLElement>("h2[id], h3[id]")].map((h) => ({
    id: h.id,
    text: h.textContent?.trim() ?? "",
    level: h.tagName === "H2" ? 2 : 3,
  }));
  const title = article.querySelector("h1")?.textContent?.trim() || doc.title;
  return { id, title, html: article.innerHTML, headings };
}

/** A page of the export, fetched. */
async function fetchPage(root: string, id: string): Promise<SitePage> {
  const url = new URL(pageFile(id), root).href;
  const doc = new DOMParser().parseFromString(await fetchText(url), "text/html");
  const page = readPage(doc, url, root, id);
  if (!page) throw new Error(`${pageFile(id)} has no note`);
  return page;
}

export function SiteReader({
  root,
  file,
  start,
  opts,
  mode,
  host,
  initial,
}: {
  /** The export's folder, a whole URL ending in `/`. */
  root: string;
  /** Its contents.json. */
  file: BookContents;
  /** The page to show first (null: the start note) and its heading. */
  start: Place;
  /** The embed's options; `icon` a whole URL. */
  opts: EmbedOptions;
  /** "page": the export's own page (the address follows the page shown); "element": inside <malachite-reader>. */
  mode: "page" | "element";
  /** The element: its size, and the keys heard while the focus is in it. */
  host?: HTMLElement;
  /** The page already in the document (an exported page's own), not fetched again. */
  initial?: SitePage | null;
}) {
  const contents = useMemo(() => chapterContents(file.contents, opts.chapter), [file, opts.chapter]);
  const pages = useMemo(() => new Set(contentsPages(contents)), [contents]);
  const [at, setAt] = useState<Place>(start);
  useEffect(() => setAt(start), [start]);
  const shown = at.page && (pages.has(at.page) || mode === "page") ? at.page : contents.root.id;
  const cache = useRef(new Map<string, SitePage>(initial ? [[initial.id, initial]] : []));
  const [page, setPage] = useState<SitePage | null>(initial && initial.id === shown ? initial : null);
  const [failed, setFailed] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [words, setWords] = useState<SearchPage[] | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // the element's width (an exported page measures the window)
  const [width, setWidth] = useState<number | undefined>(host?.clientWidth || undefined);
  useEffect(() => {
    if (!host) return;
    const ro = new ResizeObserver(() => setWidth(host.clientWidth || undefined));
    ro.observe(host);
    return () => ro.disconnect();
  }, [host]);

  // the page shown: fetched once, kept
  useEffect(() => {
    let live = true;
    const kept = cache.current.get(shown);
    if (kept) {
      setPage(kept);
      setFailed(null);
      return;
    }
    fetchPage(root, shown).then(
      (p) => {
        cache.current.set(shown, p);
        if (!live) return;
        setPage(p);
        setFailed(null);
      },
      (e) => live && setFailed(`Malachite reader couldn't read the page: ${e.message}`),
    );
    return () => {
      live = false;
    };
  }, [root, shown]);

  // an exported page's address follows the page shown, and Back goes back; in a frame, the window around it is told
  const go = useCallback(
    (id: string, hash = "") => {
      if (mode === "page") history.pushState(null, "", `${new URL(pageFile(id), root).href}${location.search}${hash}`);
      setAt({ page: id, hash });
    },
    [mode, root],
  );
  useEffect(() => {
    if (mode !== "page") return;
    const back = () => setAt(pageOfUrl(location.href, root) ?? { page: null, hash: "" });
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, [mode, root]);
  const own = opts.title ?? file.title;
  const name = own ?? "Malachite reader";
  useEffect(() => {
    if (!page || page.id !== shown) return;
    if (mode === "page") document.title = `${page.title} · ${name}`;
    if (opts.embed && window.parent !== window) window.parent.postMessage({ type: READER_PAGE, page: shown }, "*");
  }, [page, shown, mode, name, opts.embed]);

  // a page's #heading scrolled to once it is drawn (the kit opens a new page at its top)
  useEffect(() => {
    if (!page || page.id !== shown || !at.hash) return;
    const id = decodeURIComponent(at.hash.slice(1));
    requestAnimationFrame(() => box.current?.querySelector(`#${CSS.escape(id)}`)?.scrollIntoView({ block: "start" }));
  }, [page, shown, at]);

  // Ctrl K: search; the element's only while the focus is in it
  useEffect(() => {
    const on: Pick<HTMLElement, "addEventListener" | "removeEventListener"> = host ?? window;
    const key = (e: Event) => {
      const k = e as KeyboardEvent;
      if ((k.ctrlKey || k.metaKey) && !k.altKey && !k.shiftKey && k.key.toLowerCase() === "k") {
        k.preventDefault();
        setSearching((s) => !s);
      }
    };
    on.addEventListener("keydown", key);
    return () => on.removeEventListener("keydown", key);
  }, [host]);
  useEffect(() => {
    if (searching && !words)
      fetchText(`${root}reader/search.json`).then(
        (t) => setWords((JSON.parse(t) as { pages: SearchPage[] }).pages.filter((p) => pages.has(p.page))),
        () => setWords([]),
      );
  }, [searching, words, root, pages]);
  const items = useMemo(() => searchItems(words, go), [words, go]);
  const inText = useCallback((q: string) => inTextItems(words, q, go), [words, go]);

  // a link to one of the export's pages moves the reader there; any other opens a new tab (readPage marked them)
  const click = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a");
    if (!a?.dataset.page || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    go(a.dataset.page, a.dataset.hash ?? "");
  };

  const note = failed ? (
    <p className="reader-failed" role="alert">
      {failed}
    </p>
  ) : page ? (
    // the export's HTML, made by Malachite's renderer (shared/reader/render.ts): raw HTML of the note's shown as text
    <div className="doc reader-doc" onClick={click} dangerouslySetInnerHTML={{ __html: page.html }} />
  ) : null;
  const place = placeOf(contents, shown);
  return (
    <div className="mr-root" ref={box}>
      {opts.bare ? (
        // F1's docs panel: the page alone, its crumbs and previous and next; the panel's own head and foot say the rest
        <div className="win frame pb-reader pb-reader-bare mr-bare" data-help={HELP.reader}>
          <div className="pb-reader-row">
            <div className="bay">
              <ReaderPage
                crumbs={place.crumbs}
                at={place.at}
                count={place.count}
                prev={place.prev}
                next={place.next}
                onGo={(id) => go(id)}
                foot={false}
              >
                {note}
              </ReaderPage>
            </div>
          </div>
        </div>
      ) : (
        <Reader
          contents={contents}
          current={shown}
          onGo={(id) => go(id)}
          hub={contents.root.title}
          title={own}
          icon={opts.icon ?? (file.icon ? new URL(file.icon, root).href : undefined)}
          headings={page && page.id === shown ? page.headings : []}
          onSearch={() => setSearching(true)}
          windowKeys={false}
          keysOn={mode === "element" ? "frame" : "window"}
          width={width}
          help={HELP.reader}
        >
          {note}
        </Reader>
      )}
      {searching && (
        <Search
          items={items}
          extra={inText}
          placeholder={`Search ${name}`}
          empty={words ? "No page matches" : "Reading the pages…"}
          onClose={() => setSearching(false)}
        />
      )}
    </div>
  );
}
