// A note: Markdown with a front matter in a YAML subset (what GitHub and Obsidian
// show): `---`, `key: value`, `[a, b]` lists, "quoted" strings. Cells are fenced blocks in a runtime's
// language; a cell is known by the hash of its language and code, so changing the code
// leaves no stale output behind.
import { createHash } from "node:crypto";
import { cellHashInput, fenceAt } from "../shared/cells.ts";
import { join, split, type Props } from "../shared/frontmatter.ts";
import { LANGS, type Lang } from "../shared/langs.ts";
import { toctreeLines } from "../shared/reader/contents.ts";
import { REFERENCE_KINDS, referenceOf } from "../shared/reader/reference.ts";
import type { Cell } from "../shared/types.ts";

export { join, split, type Cell, type Lang, type Props };

/** `embeds`: the `.jl` and `.py` files the note embeds, as written, with their line (its run cards). */
export type Note = {
  props: Props;
  body: string;
  title: string;
  tags: string[];
  links: string[];
  cells: Cell[];
  embeds: { target: string; line: number }[];
};

/** A cell's hash (`webCellHash` in the page). */
export const cellHash = (lang: Lang, code: string, file?: string) =>
  createHash("sha256")
    .update(cellHashInput(lang, code, file))
    .digest("hex")
    .slice(0, 16);
const FILE_LANG: Record<string, Lang> = { jl: "julia", py: "python" };
/** The language of a file a run card runs, else undefined. */
export const fileLang = (p: string): Lang | undefined => FILE_LANG[/\.(\w+)$/.exec(p)?.[1].toLowerCase() ?? ""];
export const bodyHash = (body: string) => createHash("sha256").update(body).digest("hex");

/** Everything the index needs from a note. `name` is its file name without .md, the last resort for a title. */
export function parse(text: string, name = ""): Note {
  const { props, body } = split(text);
  const cells: Cell[] = [],
    links: string[] = [],
    tags = new Set<string>(),
    embeds: Note["embeds"] = [];
  const ptags = props.tags;
  for (const t of Array.isArray(ptags) ? ptags : ptags ? [ptags] : []) tags.add(t.replace(/^#/, ""));
  let title = typeof props.title === "string" ? props.title : "";
  const lines = body.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const fence = fenceAt(lines, i);
    if (fence) {
      const lang = LANGS[fence.info.toLowerCase()];
      // a toctree block's lines are links (the reader's contents): backlinks, the graph and Create all missing see them
      if (fence.info.toLowerCase() === "toctree")
        for (const l of toctreeLines(lines.slice(i, fence.close + 1).join("\n"))) if (l.target) links.push(l.target);
      // a reference block's file is a link too (`export/keys.json` by default), from the hub's root
      const ref = referenceOf(lines[i].replace(/^(`{3,}|~{3,})/, ""));
      if (ref && (REFERENCE_KINDS as readonly string[]).includes(ref.kind)) links.push(ref.file);
      if (lang) {
        const code = lines.slice(i + 1, fence.close).join("\n");
        cells.push({ lang, code, hash: cellHash(lang, code), line: i });
      }
      i = fence.close;
      continue;
    }
    const line = lines[i].replace(/`[^`]*`/g, "");
    if (!title) {
      const h = /^#\s+(.+)$/.exec(line);
      if (h) title = h[1].trim();
    }
    for (const l of line.matchAll(/(!?)\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
      links.push(l[2].trim());
      if (l[1] && fileLang(l[2].trim())) embeds.push({ target: l[2].trim(), line: i });
    }
    for (const t of line.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu)) tags.add(t[1]);
  }
  return { props, body, title: title || name, tags: [...tags], links: [...new Set(links)], cells, embeds };
}

/** The note's cells and run cards in the note's order: each embed `read` finds (its hub path and text) is a
 *  cell of the file's language whose code is the file's; one it doesn't find (not written yet) is none, and a
 *  file embedded twice is one card. */
export function withFiles(
  n: Note,
  read: (target: string) => { path: string; text: string; mtime?: number; big?: number } | null,
): Cell[] {
  const seen = new Set<string>(); // a file embedded twice runs once
  const cards = n.embeds.flatMap(({ target, line }): Cell[] => {
    const f = read(target),
      lang = f && fileLang(f.path);
    return f && lang && !seen.has(f.path) && seen.add(f.path)
      ? [
          {
            lang,
            code: f.text,
            hash: cellHash(lang, f.text, f.path),
            line,
            file: f.path,
            ...(f.mtime !== undefined && { mtime: f.mtime }),
            ...(f.big !== undefined && { big: f.big }),
          },
        ]
      : [];
  });
  return [...n.cells, ...cards].sort((a, b) => a.line - b.line);
}

/** A note's diagrams: the `diagrams/….diagram.svg` its image lines show, as written from the note's
 *  folder and decoded (`%20`, `<…>`); a destination that doesn't decode is left out, never thrown. */
export function diagramLinks(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(
    /!\[[^\]\n]*\]\(\s*(?:<(diagrams\/[^>/\n]+\.diagram\.svg)>|(diagrams\/[^)\s/]+\.diagram\.svg))/g,
  )) {
    // the name decoded whole (%23 #, %3F ? too), never into another folder
    try {
      const l = m[1] ?? m[2],
        name = decodeURIComponent(l.slice("diagrams/".length));
      if (!/[/\\]/.test(name)) out.add(`diagrams/${name}`);
    } catch {
      /* a stray % */
    }
  }
  return [...out];
}
