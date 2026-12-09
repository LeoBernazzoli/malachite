// Malachite reader over a site export (reader.js: an exported page, its `?embed`, the <malachite-reader> element), the
// pure half: where a page's file is and which page a URL is, what `?embed` asks, the contents cut to one chapter, and
// the stylesheet made to work inside a shadow root. No DOM, no React: test/siteModel.test.ts runs it in Node.
import type { ReaderEntry } from "@paperboatlab/ui/reader";
import type { ReaderContents } from "../../shared/reader/book.ts";

/** What an embed asks (the element's attributes, `?embed`'s query keys): `bare` leaves out the bar, the contents, On
 *  this page and the foot (F1's docs panel); `title` and `icon` override reader.toml's for this site; `chapter` limits
 *  the contents to one chapter's folder. */
export type EmbedOptions = { embed: boolean; bare: boolean; title?: string; icon?: string; chapter?: string };

/** `?embed&bare&title=…&icon=…&chapter=…` read from a page's query. */
export function embedOptions(search: string): EmbedOptions {
  const q = new URLSearchParams(search);
  const val = (k: string) => q.get(k)?.trim() || undefined;
  return {
    embed: q.has("embed"),
    bare: q.has("bare"),
    title: val("title"),
    icon: val("icon"),
    chapter: val("chapter"),
  };
}

/** A page's file in the export, from the folder: its id with `.html` (`stations/wiring.html`, `index.html`). */
export const pageFile = (id: string) => `${id.split("/").map(encodeURIComponent).join("/")}.html`;

/** The page a URL shows, when it is one of the export's (under `root`, an `.html` file or a folder's `index.html`),
 *  with its `#heading`; null for anything else. */
export function pageOfUrl(url: string, root: string): { page: string; hash: string } | null {
  let u: URL;
  try {
    u = new URL(url, root);
  } catch {
    return null;
  }
  const r = new URL(root);
  if (u.origin !== r.origin || !u.pathname.startsWith(r.pathname)) return null;
  let rest = u.pathname.slice(r.pathname.length);
  if (rest === "" || rest.endsWith("/")) rest += "index.html";
  if (!rest.toLowerCase().endsWith(".html")) return null;
  let page: string;
  try {
    page = decodeURIComponent(rest.slice(0, -5));
  } catch {
    return null;
  }
  return page.startsWith("reader/") ? null : { page, hash: u.hash };
}

/** The export's root folder from a page's address and the page's way back to it (its `<meta name="malachite-reader">`,
 *  `../` from `stations/wiring.html`). */
export const rootOf = (pageUrl: string, up: string) => new URL(up || "./", pageUrl).href;

const findEntry = (e: ReaderEntry, id: string): ReaderEntry | null => {
  if (e.id === id) return e;
  for (const k of e.kids ?? []) {
    const f = findEntry(k, id);
    if (f) return f;
  }
  return null;
};

/** The contents limited to one chapter (`chapter="stations"`): that folder's index note as the root, with its pages,
 *  and the Other pages in that folder. A chapter the contents don't have leaves them whole. */
export function chapterContents(c: ReaderContents, chapter?: string): ReaderContents {
  const folder = chapter?.replace(/^\/+|\/+$/g, "");
  if (!folder) return c;
  const root = findEntry(c.root, `${folder}/index`);
  if (!root) return c;
  return { root, ...(c.other ? { other: c.other.filter((o) => o.id.startsWith(`${folder}/`)) } : {}) };
}

/** Every page id the contents name, in reading order then the Other pages. */
export function contentsPages(c: ReaderContents): string[] {
  const out: string[] = [];
  const walk = (e: ReaderEntry) => {
    if (e.id) out.push(e.id);
    for (const k of e.kids ?? []) walk(k);
  };
  walk(c.root);
  for (const o of c.other ?? []) out.push(o.id);
  return out;
}

/** reader.css made for a shadow root: its `url()`s made whole (against the stylesheet's own address), `:root`, `html`
 *  and `body` made `:host` (a shadow root has neither, and the theme and the app's accent are attributes of the host),
 *  and its `@font-face` rules taken out, since a font declared in a shadow root isn't loaded: they go on the host
 *  page's document (`fonts`). */
export function shadowCss(css: string, base: string): { shadow: string; fonts: string } {
  const whole = css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (m, q: string, u: string) => {
    if (/^(data:|#)/.test(u)) return m;
    try {
      return `url(${q}${new URL(u, base).href}${q})`;
    } catch {
      return m;
    }
  });
  const fonts: string[] = [];
  const rest = whole.replace(/@font-face\s*\{[^}]*\}/g, (f) => {
    fonts.push(f);
    return "";
  });
  // attributes and :not(…) on :root or html become the host's: `:root[data-theme="dark"]` → `:host([data-theme="dark"])`
  const tail = String.raw`((?:\[[^\]]*\]|:not\([^()]*\)|\.[\w-]+)*)`;
  const host = (_m: string, before: string, attrs: string) => `${before}${attrs ? `:host(${attrs})` : ":host"}`;
  const shadow = rest
    .replace(new RegExp(String.raw`(^|[\s,{}>(]):root${tail}`, "g"), host)
    .replace(new RegExp(String.raw`(^|[\s,{}>])html${tail}(?=[\s,{>:.\[])`, "g"), host)
    .replace(/(^|[\s,{}>])body(?=[\s,{>:.[])/g, "$1:host");
  return { shadow, fonts: fonts.join("\n") };
}
