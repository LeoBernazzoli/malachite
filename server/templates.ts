// Templates (paperboat#259, P7; malachite#204): notes a package brings, the add-on kind `template` (addons.toml,
// `make = [".md"]`). Kept for every hub in `$PAPERBOAT_HOME/templates/<add-on name>/`: only its .md files, never a link,
// copied whole each install (an update leaves nothing from before). New note › From a template lists them.
import fs from "node:fs";
import path from "node:path";
import { paperboatHome } from "./hub.ts";
import { HubError } from "./hub.ts";

export const templatesDir = () => path.join(paperboatHome(), "templates");
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const MAX = 1024 * 1024;   // a note bigger than this isn't a template

function dirOf(name: string): string {
  if (!NAME.test(name)) throw new HubError(`'${name}' isn't a template name (letters, digits, . _ -)`);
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
  const first = body.split("\n").map((l) => l.trim()).find(Boolean);
  return (h?.[1] ?? first ?? path.basename(file, ".md")).slice(0, 200);
}

export function install(name: string, from: string): string[] {
  const to = dirOf(name);
  if (!fs.statSync(from, { throwIfNoEntry: false })?.isDirectory()) throw new HubError(`${from} isn't a folder`);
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
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && NAME.test(e.name) && !e.name.includes(".new-")).map((e) => e.name).sort()
    .map((name) => ({ name, installed: true as const, notes: notesIn(path.join(dir, name)).map((file) => ({ file, title: titleOf(fs.readFileSync(path.join(dir, name, file), "utf8"), file) })) }));
}

/** A template's text, by its add-on's name and its file there: only a note it has (never a path out of it). */
export function read(name: string, file: string): string {
  const dir = dirOf(name);
  if (!fs.existsSync(dir) || !notesIn(dir).includes(file)) throw new HubError(`no template ${name}/${file} · malachite template list`, 404);
  return fs.readFileSync(path.join(dir, file), "utf8");
}
