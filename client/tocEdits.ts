// A note's toctree lines changed as text (malachite#378): the fixes Files and the Contents card offer for a line to no
// note, a line moved by a drag, a line following its note. Lines are counted in the note's body, its front matter left
// out, as `toctreeLines` and the contents' problems count them. Pure: tested in test/tocEdits.test.ts.
import { fenceAt } from "../shared/cells.ts";
import { split } from "../shared/frontmatter.ts";
import { type Contents, type Entry, toctreeLines } from "../shared/reader/contents.ts";

/** How many lines of `text` come before its body (its front matter's). */
export function bodyStart(text: string): number {
  const body = split(text).body;
  return text.endsWith(body) ? text.slice(0, text.length - body.length).split("\n").length - 1 : 0;
}

/** The link a toctree line names, as written: `x` of `[[x]]`, `[[x|label]]`, `[[x#part]]`; or undefined. */
export const lineTarget = (line: string) => /^\s*\[\[([^\]|#]+)/.exec(line)?.[1]?.trim();

/** `text` with its body's line `line` changed: the link it names set to `target` (its label and part kept). */
export function setTarget(text: string, line: number, target: string): string {
  const lines = text.split("\n"),
    at = bodyStart(text) + line;
  if (at >= lines.length || lineTarget(lines[at]) === undefined) return text;
  lines[at] = lines[at].replace(/\[\[[^\]|#]+/, `[[${target}`);
  return lines.join("\n");
}

/** `text` without its body's line `line`. */
export function removeLine(text: string, line: number): string {
  const lines = text.split("\n"),
    at = bodyStart(text) + line;
  if (at >= lines.length) return text;
  lines.splice(at, 1);
  return lines.join("\n");
}

/** `text` with `words` (a line, `[[x]]`) put before or after its body's line `line`. */
export function insertLine(text: string, line: number, side: "before" | "after", words: string): string {
  const lines = text.split("\n"),
    at = bodyStart(text) + line + (side === "after" ? 1 : 0);
  if (at > lines.length) return text;
  lines.splice(at, 0, words);
  return lines.join("\n");
}

/** `text` with `words` added at the end of its last toctree block (as Add here), or in a new block at its end. */
export function appendLine(text: string, words: string): string {
  const body = split(text).body,
    start = bodyStart(text),
    lines = text.split("\n");
  // the last toctree block's closing fence
  let close = -1;
  const all = body.split("\n");
  for (let i = 0; i < all.length; i++) {
    const fence = fenceAt(all, i);
    if (!fence) continue;
    if (/^(`{3,}|~{3,})\s*toctree\s*$/i.test(all[i])) close = fence.close;
    i = fence.close;
  }
  if (close < 0) return `${text}${text.endsWith("\n") || !text ? "" : "\n"}\n\`\`\`toctree\n${words}\n\`\`\`\n`;
  lines.splice(start + close, 0, words);
  return lines.join("\n");
}

/** Moves a toctree line within one note: from body line `from` to before or after body line `to`. */
export function moveLine(text: string, from: number, to: number, side: "before" | "after"): string {
  const lines = text.split("\n"),
    s = bodyStart(text),
    words = lines[s + from];
  if (words === undefined || from === to) return text;
  const out = insertLine(text, to, side, words);
  // the line moved now sits one further down when it was below where the copy went
  return removeLine(out, from > to ? from + 1 : from);
}

const stemOf = (p: string) =>
  p
    .slice(p.lastIndexOf("/") + 1)
    .replace(/\.md$/i, "")
    .toLowerCase();
const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/") + 1) : "");

/** Whether a toctree line's link in note `from` names `path` (a note that may be gone, renamed or moved): by its path
 *  from the note's folder or the hub's root, else by its file name, as links resolve. */
export function names(target: string, from: string, path: string): boolean {
  const t = target.replace(/\\/g, "/").replace(/\.md$/i, "");
  const p = path.replace(/\.md$/i, "").toLowerCase();
  if (`${dirOf(from)}${t}`.toLowerCase() === p || t.toLowerCase() === p) return true;
  return !t.includes("/") && stemOf(path) === t.toLowerCase();
}

/** The body line of the first toctree line in `text` (note `from`) that names `path`, by `names`; or -1. */
export function lineFor(text: string, from: string, path: string): number {
  const l = toctreeLines(split(text).body).find((x) => x.target !== undefined && names(x.target, from, path));
  return l ? l.line : -1;
}

/** How a line names a note: its file name where that finds it (`resolve`, as every link resolves), else its path
 *  from the hub's root, without `.md`. */
export function targetFor(path: string, resolve: (link: string) => string | null): string {
  const name = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "");
  return resolve(name) === path ? name : path.replace(/\.md$/i, "");
}

/** The note whose toctree lists `path` (the start note for a chapter), or null when the contents don't. */
export function listedIn(c: Contents | null, path: string): string | null {
  if (!c?.start) return null;
  const find = (rows: Entry[], parent: string): string | null => {
    for (const r of rows) {
      if (r.path === path) return parent;
      const deeper = find(r.children, r.path);
      if (deeper) return deeper;
    }
    return null;
  };
  return find(c.tree, c.start.path);
}
