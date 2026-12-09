// Export note as HTML (Ctrl K, owner 2026-12-09: a report is a note exported this way): one self-contained page of a
// note, drawn by the one renderer as Malachite reader draws it. Nothing outside the file: the pictures, video and
// sound it shows are inside it (data: URLs), its styles and fonts too (the build's dist/note.css, fonts inlined), a
// cell is its code and its saved output, a flow, a CSV's plot or a quick diagram its static SVG (a `.pbr` results
// file its static form, once the renderer has one). No script at all: the note's own HTML shows as text
// (ARCHITECTURE.md rule 10), and a link to another of the hub's files is its text only, as nothing else goes with it.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withHeadingIds } from "../shared/reader/book.ts";
import type { Hub } from "./hub.ts";
import type { Index } from "./noteIndex.ts";
import { readerPage } from "./reader.ts";
import { TYPES } from "./responses.ts";
import type { Sessions } from "./sessions.ts";

export const NOTE_CSS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist", "note.css");
/** A file bigger than this (a long video) is not put inside the page: it shows as missing, and the page stays one
 *  that a mail or a chat takes. */
export const INLINE_MAX = 25 << 20;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The note's styles: the build's, with KaTeX's fonts only when the page has math. */
function styles(html: string, file: string): string {
  let css = "";
  try {
    css = fs.readFileSync(file, "utf8");
  } catch {
    return ""; // no build: the page reads in the browser's own type
  }
  return html.includes('class="katex') ? css : css.replace(/@font-face\{[^}]*font-family:KaTeX_[^}]*\}/g, "");
}

/** The note `rel` as one page: its title, and the whole HTML. */
export async function noteHtml(
  o: { hub: Hub; index: Pick<Index, "resolve">; sessions: Pick<Sessions, "cells" | "outputs"> },
  rel: string,
  css = NOTE_CSS,
): Promise<{ title: string; html: string }> {
  const inline = new Map<string, string>();
  const src = (p: string) => {
    if (inline.has(p)) return inline.get(p)!;
    let url = "";
    try {
      if (p.split("/").some((s) => s.startsWith("."))) throw new Error("a dot folder's file");
      const abs = o.hub.resolve(p),
        st = fs.statSync(abs);
      if (st.isFile() && st.size <= INLINE_MAX) {
        const type = TYPES[path.extname(p).toLowerCase()] ?? "application/octet-stream";
        url = `data:${type};base64,${fs.readFileSync(abs).toString("base64")}`;
      }
    } catch {
      /* not in the hub: shown as missing */
    }
    inline.set(p, url);
    return url;
  };
  const page = await readerPage(o, rel, { src, href: () => undefined });
  const body = withHeadingIds(page.html).html;
  return {
    title: page.title,
    html: `<!doctype html>
<html lang="en" data-app="malachite">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Malachite">
<title>${esc(page.title)}</title>
<style>${styles(body, css)}</style>
<style>html,body{height:auto}body{margin:0}.doc a.wl:not([href]){color:inherit;text-decoration:none;cursor:text}</style>
</head>
<body>
<article class="doc reader-doc">
${body}
</article>
</body>
</html>
`,
  };
}
