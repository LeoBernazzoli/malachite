// Files in contents order (malachite#378): the hub's rows as the reader's contents walk them (shared/reader/contents.ts),
// index.md's toctree first and its nested toctrees after it. A file takes its place in the reading order; a folder sits
// where its first listed note sits; inside a folder, what the contents don't list comes after, as the tree had it
// (folders, then files, by name), and a note there is tagged "other page". A toctree line that names no note is a ghost
// row (FileEntry.ghost) where the line stands: no such note, renamed, or a folder; its menu holds the fixes. An index
// note whose toctree lists a note twice, its parent, or something that is no link says so on its row. Pure: tested
// in test/treeOrder.test.ts.
import type { FileEntry } from "@paperboatlab/ui/files";
import type { Contents, Problem } from "../shared/reader/contents.ts";

/** Files' order (the setting `malachite.files.order`). */
export type FilesOrder = "contents" | "name";

/** A toctree line to no note: the row Files draws for it. */
export type Ghost = Extract<Problem, { kind: "no-such-note" | "names-a-folder" }>;

const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");

/** Whether the contents start anywhere: the start note is there and has a toctree (Contents order is then the default). */
export function hasToctree(c: Contents | null): c is Contents & { start: NonNullable<Contents["start"]> } {
  if (!c?.start) return false;
  const start = c.start.path;
  return c.order.length > 1 || c.problems.some((p) => p.note === start && "line" in p);
}

/** What a ghost row says, at its right. */
export function ghostSays(g: Ghost): string {
  return g.kind === "names-a-folder" ? "a folder" : g.renamed ? "renamed" : "no such note";
}

/** What an index note's row warns of: its toctree's lines the contents leave out (listed twice, its parent, no link). */
function warnings(c: Contents): Map<string, string> {
  const says = new Map<string, string[]>();
  for (const p of c.problems) {
    const say =
      p.kind === "listed-twice"
        ? "listed twice"
        : p.kind === "lists-a-parent"
          ? "lists its parent"
          : p.kind === "not-a-link"
            ? "not a link"
            : null;
    if (say) says.set(p.note, [...(says.get(p.note) ?? []), say]);
  }
  return new Map([...says].map(([note, s]) => [note, s.length > 1 ? `${s.length} lines to check` : s[0]]));
}

/**
 * The rows in contents order, with a ghost row for each toctree line that names no note (`ghosts`: each ghost row's
 * path to its line). `entries`: the tree's rows by name (depth first, a folder before what it holds), as Files draws
 * them By name; what they leave out (a minor file in Important files) stays out, and so does a ghost in a folder not
 * shown.
 */
export function inContentsOrder(
  entries: readonly FileEntry[],
  c: Contents,
): { entries: FileEntry[]; ghosts: Map<string, Ghost> } {
  type Node = { e: FileEntry; key: number; kids: Node[] };
  const placed = new Map(c.order.map((p, i) => [p, i]));
  // a folder's place: its first listed note's
  const firstIn = new Map<string, number>();
  c.order.forEach((p, i) => {
    for (let d = dirOf(p); d; d = dirOf(d)) if (!firstIn.has(d)) firstIn.set(d, i);
  });
  const roots: Node[] = [],
    folders = new Map<string, Node>(),
    stack: Node[] = [];
  for (const e of entries) {
    const key = (e.kind === "folder" ? firstIn.get(e.path) : placed.get(e.path)) ?? Infinity;
    const n: Node = { e, key, kids: [] };
    stack.length = e.depth;
    (e.depth > 0 && stack[e.depth - 1] ? stack[e.depth - 1].kids : roots).push(n);
    if (e.kind === "folder") {
      stack[e.depth] = n;
      folders.set(e.path, n);
    }
  }
  // the ghosts, each just before the note that comes after it in the walk (`at`), in the order the walk met them
  const ghosts = new Map<string, Ghost>(),
    taken = new Set(entries.map((e) => e.path));
  let seq = 0;
  for (const p of c.problems) {
    if (p.kind !== "no-such-note" && p.kind !== "names-a-folder") continue;
    const dir = dirOf(p.note),
      holder = dir ? folders.get(dir) : undefined;
    if (dir && !holder) continue;
    const t = p.target.replace(/\\/g, "/").replace(/\/+$/, "");
    const name = p.kind === "names-a-folder" || /\.md$/i.test(t) ? t : `${t}.md`;
    // a path no file has: where the note would be (the folder's, with a slash)
    let path = `${dir ? `${dir}/` : ""}${name}${p.kind === "names-a-folder" ? "/" : ""}`;
    for (let n = 2; taken.has(path); n++) path = `${path.replace(/ \(\d+\)$/, "")} (${n})`;
    taken.add(path);
    ghosts.set(path, p);
    const e: FileEntry = {
      path,
      name,
      depth: holder ? holder.e.depth + 1 : 0,
      kind: "file",
      ghost: true,
      warn: ghostSays(p),
    };
    (holder ? holder.kids : roots).push({ e, key: p.at - 0.5 + seq++ * 1e-6, kids: [] });
  }
  const warn = warnings(c);
  const out: FileEntry[] = [];
  const draw = (ns: Node[]) => {
    // listed ones by their place; the rest after, as they came (by name), stable
    ns.sort((a, b) => (a.key === b.key ? 0 : a.key === Infinity ? 1 : b.key === Infinity ? -1 : a.key - b.key));
    for (const n of ns) {
      let e = n.e;
      const w = warn.get(e.path);
      const other = !e.ghost && e.kind === "file" && /\.md$/i.test(e.path) && n.key === Infinity && !e.badge;
      if (w || other) e = { ...e, ...(w ? { warn: w } : {}), ...(other ? { badge: "other page" } : {}) };
      out.push(e);
      draw(n.kids);
    }
  };
  draw(roots);
  return { entries: out, ghosts };
}

/** By name: no ghosts (one map, so a tree can tell the order from it). */
export const NO_GHOSTS: ReadonlyMap<string, Ghost> = new Map();

/** Files' rows in the order chosen: contents order when the start note has a toctree, else by name (no ghosts). */
export function ordered(
  entries: FileEntry[],
  c: Contents | null,
  order: FilesOrder,
): { entries: FileEntry[]; ghosts: ReadonlyMap<string, Ghost> } {
  return order === "contents" && hasToctree(c) ? inContentsOrder(entries, c) : { entries, ghosts: NO_GHOSTS };
}
