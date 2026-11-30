// A link to a file that isn't written yet (malachite#98): where Create puts it, and a note's links that could be
// created (Note › Create all missing). The starters themselves are the server's (server/starters.ts).
import { startable } from "../server/starters.ts";

export { startable };
/** A link's path decoded (`%20`, `%23` too); one that doesn't decode (a stray `%`: `results-50%.csv`) as written, never
 *  thrown (it blanked the page). Every link the page reads is decoded here. */
export const decoded = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
/** a/b/../c → a/c */
const normal = (p: string) => p.split("/").reduce<string[]>((o, s) => (s === ".." ? o.slice(0, -1) : s && s !== "." ? [...o, s] : o), []).join("/");
const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/") + 1) : "");

/** Where a link from the note `here` makes its file: `[[name]]` a note beside it (`name.md`), `[[models/plant.jl]]`
 *  that path from the hub's root (as the hub resolves it first), `[text](path)` and `![](path)` the path from the note's folder. */
export function createPath(target: string, wiki: boolean, here: string): string {
  const t = target.trim().replace(/\\/g, "/");
  if (!wiki) return normal(dirOf(here) + decoded(t));
  const named = /\.[\w]+$/.test(t.slice(t.lastIndexOf("/") + 1)) ? t : `${t}.md`;
  return normal(t.includes("/") ? named : dirOf(here) + named);
}

/** The links of a note's body that name no file yet and that Create can start, as the paths it would make (once
 *  each, in order); links in code are not links. `resolve`: a wikilink's target, or a path, to its hub path. */
export function missingIn(body: string, here: string, resolve: (link: string) => string | null): string[] {
  const out = new Set<string>();
  const text = body.replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\s*$/gm, "").replace(/`[^`\n]*`/g, "");
  for (const m of text.matchAll(/!?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]|!?\[[^\]]*\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)) {
    const wiki = m[1] !== undefined, target = (m[1] ?? m[2]).trim();
    if (!wiki && (/^[a-z][\w+.-]*:/i.test(target) || target.startsWith("#"))) continue;   // a web address, a heading
    const p = createPath(target, wiki, here);
    if (/^(\.malachite|~)(\/|$)/.test(p)) continue;   // the hub's own, a home path: never Malachite's to make
    if (startable(p) && !(wiki ? resolve(target) : resolve(p))) out.add(p);
  }
  return [...out];
}
