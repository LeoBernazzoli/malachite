// Templates (paperboat#259, P7; malachite#204): notes a package brings, the add-on kind `template` (addons.toml,
// `make = [".md"]`). Kept for every hub in `$PAPERBOAT_HOME/templates/<add-on name>/`: only its .md files, never a link,
// copied whole each install (an update leaves nothing from before). New note › From a template lists them.
import fs from "node:fs";
import path from "node:path";
import { HubError, NOTE_OWN, paperboatHome } from "./hub.ts";
import { split } from "../shared/frontmatter.ts";
import { say } from "../shared/messages.ts";

export const templatesDir = () => path.join(paperboatHome(), "templates");
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const MAX = 1024 * 1024; // a note bigger than this isn't a template

function dirOf(name: string): string {
  if (!NAME.test(name)) throw new HubError(say("malachite.msg.template-name", { name }));
  return path.join(templatesDir(), name);
}

/** The .md files under `dir` (relative, "/"), links and anything else left out. */
function notesIn(dir: string, under = ""): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(path.join(dir, under), { withFileTypes: true })) {
    const rel = under ? `${under}/${e.name}` : e.name;
    if (e.isSymbolicLink() || e.name.startsWith(".")) continue;
    if (e.isDirectory()) out.push(...notesIn(dir, rel));
    else if (e.isFile() && e.name.endsWith(".md") && fs.statSync(path.join(dir, rel)).size <= MAX) out.push(rel);
  }
  return out.sort();
}

/** A note's title: its first heading, past its front matter; else its first line; else its file's name. */
export function titleOf(text: string, file: string): string {
  const body = text.replace(/^---\n[\s\S]*?\n---\n?/, "");
  const h = /^#{1,6}\s+(.+?)\s*#*\s*$/m.exec(body);
  const first = body
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean);
  return (h?.[1] ?? first ?? path.basename(file, ".md")).slice(0, 200);
}

export function install(name: string, from: string): string[] {
  const to = dirOf(name);
  if (!fs.statSync(from, { throwIfNoEntry: false })?.isDirectory())
    throw new HubError(say("malachite.msg.not-a-folder", { path: from }));
  const notes = notesIn(from);
  const stage = `${to}.new-${process.pid}`;
  fs.rmSync(stage, { recursive: true, force: true });
  for (const n of notes) {
    fs.mkdirSync(path.dirname(path.join(stage, n)), { recursive: true });
    fs.copyFileSync(path.join(from, n), path.join(stage, n));
  }
  fs.mkdirSync(stage, { recursive: true });
  fs.rmSync(to, { recursive: true, force: true });
  fs.renameSync(stage, to);
  return notes;
}

export function uninstall(name: string) {
  fs.rmSync(dirOf(name), { recursive: true, force: true });
}

export type Template = { name: string; installed: true; notes: { file: string; title: string }[] };
export function list(): Template[] {
  const dir = templatesDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && NAME.test(e.name) && !e.name.includes(".new-"))
    .map((e) => e.name)
    .sort()
    .map((name) => ({
      name,
      installed: true as const,
      notes: notesIn(path.join(dir, name)).map((file) => ({
        file,
        title: titleOf(fs.readFileSync(path.join(dir, name, file), "utf8"), file),
      })),
    }));
}

/** A template's text, by its add-on's name and its file there: only a note it has (never a path out of it). */
export function read(name: string, file: string): string {
  const dir = dirOf(name);
  if (!fs.existsSync(dir) || !notesIn(dir).includes(file))
    throw new HubError(say("malachite.msg.no-template", { name, file }), 404);
  return fs.readFileSync(path.join(dir, file), "utf8");
}

/** A note's look in the picker, how it starts: its properties but those a new note never takes (`NOTE_OWN`: its own
 *  id, time, author and title, no seal), on one line, then its first lines, the blank ones at its end left. */
const LOOK = 8;
export function lookOf(text: string): string {
  const { props, body } = split(text);
  const said = Object.entries(props)
    .filter(([k, v]) => !NOTE_OWN.has(k) && !(k === "status" && v === "sealed"))
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
    .join(" · ");
  const lines = body
    .replace(/^\s*\n/, "")
    .split("\n")
    .slice(0, LOOK);
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return [...(said ? [said] : []), ...lines].join("\n");
}

/** What New note › From a template… lists: each template add-on with the package that brought it (its owner, `paperboat
 *  addon list template`), that package's version and the hub it came from (`paperboat package list`), each note with
 *  its look. A CLI that can't say leaves the package unknown (null); the templates are listed all the same. */
export type Shelf = {
  name: string;
  package: string | null;
  version: string | null;
  hub: string | null;
  notes: { file: string; title: string; look: string }[];
};
export async function shelf(run: (args: string[]) => Promise<any>): Promise<Shelf[]> {
  const kept = list();
  if (!kept.length) return [];
  const [addons, packages] = await Promise.all([
    run(["addon", "list", "template"]).catch(() => []),
    run(["package", "list"]).catch(() => []),
  ]);
  const owner = new Map<string, string>();
  for (const a of Array.isArray(addons) ? addons : [])
    if (a?.name && a.owner && a.owner !== "loose") owner.set(String(a.name), String(a.owner));
  const pkg = new Map<string, { version?: string; hub?: string | null }>();
  for (const p of Array.isArray(packages) ? packages : []) if (p?.name) pkg.set(String(p.name), p);
  return kept.map((t) => {
    const by = owner.get(t.name) ?? null,
      p = by ? pkg.get(by) : undefined;
    return {
      name: t.name,
      package: by,
      version: p?.version || null,
      hub: p?.hub || null,
      notes: t.notes.map((n) => ({
        ...n,
        look: lookOf(fs.readFileSync(path.join(templatesDir(), t.name, n.file), "utf8")),
      })),
    };
  });
}
