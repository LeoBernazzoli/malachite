// A note: Markdown with a front matter in a YAML subset (pb#415 decision 3: what GitHub and Obsidian
// show): `---`, `key: value`, `[a, b]` lists, "quoted" strings. Cells are fenced blocks in a runtime's
// language (decision 16); a cell is known by the hash of its language and code, so changing the code
// leaves no stale output behind.
import { createHash } from "node:crypto";
import { join, split, type Props } from "./frontmatter.ts";
import { LANGS } from "./langs.ts";

export { join, split, type Props };

export type Lang = "julia" | "python";
/** `file`: a run card, a `.jl` or `.py` file the note embeds (`![[models/step.jl]]`, malachite#91): its code is the file's,
 *  `mtime` when the file last changed; `big`: its size, when it is too big to run in a note (no code then). */
export type Cell = {
  lang: Lang;
  code: string;
  hash: string;
  line: number;
  file?: string;
  mtime?: number;
  big?: number;
};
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

/** A run card's hash has its file's path too: two files of the same text keep their own outputs. */
export const cellHash = (lang: Lang, code: string, file?: string) =>
  createHash("sha256")
    .update(file ? `${lang}\n${file}\n${code}` : `${lang}\n${code}`)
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
    const fence = /^(`{3,}|~{3,})\s*([\w+-]*)/.exec(lines[i]);
    if (fence) {
      let j = i + 1;
      while (j < lines.length && !(/^(`{3,}|~{3,})\s*$/.test(lines[j]) && lines[j][0] === fence[1][0])) j++; // a bare fence closes
      const lang = LANGS[fence[2].toLowerCase()];
      if (lang) {
        const code = lines.slice(i + 1, j).join("\n");
        cells.push({ lang, code, hash: cellHash(lang, code), line: i });
      }
      i = j;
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

/** A note's diagrams (malachite#45): the `diagrams/….diagram.svg` its image lines show, as written from the note's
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
