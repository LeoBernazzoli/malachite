// Make a package (paperboat#259, P7; malachite#204; make-package-p7-3a9f.html): Malachite gathers, the CLI does the
// work. Which files something takes comes from each kind's `make` endings (`paperboat addon kinds`: paperboat knows no
// file types, each app and runtime declares its own); what the chosen ones become from `package make --dry-run`; the
// make from `package make` (in the hub: `--hub`, which also adds the hub.toml entry; else `--to` a folder), then
// `package install --from` it when asked. Nothing here writes a package itself.
import path from "node:path";
import type { Run } from "./hubPackages.ts";

export type Kind = { kind: string; by: string; label: string; make?: string[] };
/** A file of the hub as the dialog lists it: what takes it (its kind's label), or null (greyed: nothing takes it). */
export type MakeFile = { path: string; takes: string | null; kind: string | null };
/** One add-on it becomes, in the dialog's words: "Julia package · julia", "MyTools", "fit.jl". */
export type Becomes = { goesTo: string; name: string; from: string };

/** The kind a file goes to: the longest ending some kind's `make` has (`x.runtime.toml` is a runtime's even when an
 *  app takes every `.toml`), as the CLI chooses. */
export function kindOf(file: string, kinds: Kind[]): Kind | null {
  let best: Kind | null = null, len = 0;
  for (const k of kinds) for (const e of k.make ?? []) if (file.endsWith(e) && e.length > len) { best = k; len = e.length; }
  return best;
}

/** Who takes a kind, as the dialog says it: an app by its name (Simplicial), a runtime by its own (julia). */
export function byWords(by: string): string {
  const [what, name = ""] = by.split(" ");
  return what === "app" ? name.charAt(0).toUpperCase() + name.slice(1) : what === "paperboat" ? "Paperboat" : name;
}

/** "fit.jl", "2 .pss", "3 files". */
function fromWords(files: string[]): string {
  const names = files.map((f) => path.basename(f));
  if (names.length === 1) return names[0];
  const ends = new Set(names.map((n) => path.extname(n)));
  return ends.size === 1 && [...ends][0] ? `${names.length} ${[...ends][0]}` : `${names.length} files`;
}

/** The files to list, each with what takes it: of `list`, the ones something takes, and the ones in `asked` (a note
 *  chosen in Files) even when nothing does, greyed. Never the hub's own packages (`packages/`) nor its settings. */
export async function makeFiles(run: Run, list: string[], asked: Set<string> = new Set()): Promise<MakeFile[]> {
  const kinds: Kind[] = await run(["addon", "kinds"]);
  return list.filter((p) => asked.has(p) || (!p.startsWith("packages/") && !p.startsWith(".malachite/"))).map((p) => {
    const k = kindOf(p, Array.isArray(kinds) ? kinds : []);
    return { path: p, takes: k?.label ?? null, kind: k?.kind ?? null };
  }).filter((f) => asked.has(f.path) || f.kind).sort((a, b) => a.path.localeCompare(b.path));
}

type Dry = { files: { file: string; kind: string | null; label: string | null; by: string | null }[]; addons: { kind: string; name: string; files: string[] }[] };

/** What the chosen files become (`package make --dry-run`), and where a package of that name is installed from already
 *  ("paperboat-index"), or null: warned, never refused. */
export async function makePlan(run: Run, root: string, name: string, abs: string[]): Promise<{ becomes: Becomes[]; taken: string | null }> {
  const dry: Dry = await run(["package", "make", name, ...abs, "--hub", root, "--dry-run"]);
  const becomes = (dry.addons ?? []).map((a) => {
    const row = dry.files.find((f) => f.kind === a.kind);
    return { goesTo: `${row?.label ?? a.kind} · ${byWords(row?.by ?? "")}`, name: a.name, from: fromWords(a.files ?? []) };
  });
  const have: { name: string; source?: string }[] = await run(["package", "list"]).catch(() => []);
  const same = (Array.isArray(have) ? have : []).find((p) => p.name === name);
  const taken = same ? (/^index:(\S+)/.exec(same.source ?? "")?.[1] ?? same.source ?? "elsewhere") : null;
  return { becomes, taken };
}

export type Made = { name: string; version: string; folder: string; shown: string; installed: number | null; why: string | null };

/** The make: in the hub (`hub`: its root and name) or a folder; installed for you when `install`. A make refused throws
 *  the CLI's words (nothing was written); an install refused after it is said in `why` (the package is there). */
export async function make(run: Run, o: { name: string; files: string[]; licence: string; hub?: { root: string; name: string }; folder?: string; install: boolean }): Promise<Made> {
  const where = o.hub ? ["--hub", o.hub.root] : ["--to", o.folder!];
  const done: { folder: string } = await run(["package", "make", o.name, ...o.files, ...where, "--license", o.licence]);
  const out: Made = { name: o.name, version: "0.1.0", folder: done.folder, shown: o.hub ? `${o.hub.name}/packages/${o.name}` : done.folder, installed: null, why: null };
  if (!o.install) return out;
  try {
    const r = await run(["package", "install", "--from", done.folder, ...(o.hub ? ["--hub", o.hub.root] : [])]);
    out.installed = Array.isArray(r?.installed) ? r.installed.length : 0;
  } catch (e) {
    out.why = String((e as Error).message ?? e);
  }
  return out;
}
