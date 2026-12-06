// A hub's packages when it opens (paperboat#259, P7; malachite#204). `paperboat package check <hub>` reads
// `.malachite/hub.toml [packages]` and answers a row each: an index package (`optimization = "^0.2"`), or one of the
// hub's own (`mytools = { path = "packages/mytools" }`, its row's `install.path`, the folder made absolute). The hub's own install for you,
// recorded "from hub <name>" (`package install --from <hub>/packages/<name> --hub <hub>`): silently in a hub you
// trust (trust.ts), else after one question per new version, with what each adds and a toolkit unticked (native code).
// A clash (that name from elsewhere: `clash`) changes nothing until you choose. Index packages are never installed by
// opening: the NeedsNotice offers them, with Install all.
import path from "node:path";
import { peek } from "./hub.ts";
import { askedBefore, canonical, isTrusted, markAsked, trust } from "./trust.ts";

/** The paperboat CLI with --json (main.ts's `paperboat`): its answer, or its words thrown. */
export type Run = (args: string[]) => Promise<any>;

/** A row of `package check`. */
export type HubRow = {
  kind: string; name: string; range: string; state: string; have: string | null; from: string | null;
  install: { package: string; version: string; update: boolean; path?: string } | null; clash?: boolean; why?: string;
};
/** One of the hub's own packages the question lists. */
export type Ask = { name: string; version: string; update: boolean; adds: string; native: boolean; ticked: boolean; folder: string };
export type Installed = { name: string; version: string; update: boolean; addons: number };
export type Failed = { name: string; version: string; why: string };
export type Opened = {
  hub: string; author: string; trusted: boolean;
  installed: Installed[]; failed: Failed[]; ask: Ask[]; clash: HubRow[];
  /** For the NeedsNotice: index packages not met, and the hub's own not installed (asked before, or declined). */
  notice: HubRow[];
};

const unmet = (r: HubRow) => r.state !== "ok" && r.state !== "newer";
const ownOf = (r: HubRow) => !!r.install?.path;

/** An add-on kind in the question's words ("subsystems for Simplicial", "a Julia package"): the app's own words for its
 *  kinds, else the label its handler gives. A toolkit is native code. */
function addsWords(addons: { kind: string; handler?: { label?: string } | null }[]): { adds: string; native: boolean } {
  const WORDS: Record<string, string> = {
    toolkit: "a toolkit for Simplicial", "subsystem-library": "subsystems for Simplicial", template: "templates for Malachite",
    "julia-package": "a Julia package", "python-package": "a Python package", "modelica-library": "a Modelica library",
  };
  const words = [...new Set(addons.map((a) => WORDS[a.kind] ?? a.handler?.label ?? a.kind))];
  return { adds: words.join(", "), native: addons.some((a) => a.kind === "toolkit") };
}

/** A hub's own package folder, as the CLI says it (absolute) or relative to the hub, with links followed: inside the
 *  hub, else null. The CLI checks this too; nothing is read from outside the hub, not even for a dry run. */
export function ownFolder(root: string, p: string): string | null {
  const at = canonical(path.resolve(root, p)), hub = canonical(root);
  return at.startsWith(hub + path.sep) ? at : null;
}
const OUTSIDE = "its folder isn't in the hub";

async function install(root: string, run: Run, r: HubRow): Promise<Installed> {
  const from = ownFolder(root, r.install!.path!);
  if (!from) throw new Error(OUTSIDE);
  const done = await run(["package", "install", "--from", from, "--hub", root]);
  return { name: r.name, version: r.install!.version, update: r.install!.update, addons: Array.isArray(done?.addons) ? done.addons.length : 0 };
}

async function installAll(root: string, run: Run, rows: HubRow[]) {
  const installed: Installed[] = [], failed: Failed[] = [];
  for (const r of rows) {  // one at a time: each goes through the resolve check with the ones before it in
    try { installed.push(await install(root, run, r)); } catch (e) { failed.push({ name: r.name, version: r.install!.version, why: String((e as Error).message ?? e) }); }
  }
  return { installed, failed };
}

/** The hub opened: what its packages are, its own installed for you when you trust it, the rest to ask or offer. */
export async function openHub(root: string, run: Run): Promise<Opened> {
  const conf = peek(root) ?? { schema: 0 }, id = conf.id ?? "";
  const rows: HubRow[] = await run(["package", "check", root]);
  const trusted = !!id && isTrusted(id, root);
  const own = rows.filter((r) => ownOf(r) && unmet(r));
  const clash = own.filter((r) => r.clash);
  const wanted = own.filter((r) => !r.clash);
  const out: Opened = { hub: conf.name ?? path.basename(root), author: conf.author ?? "", trusted, installed: [], failed: [], ask: [], clash, notice: rows.filter((r) => !ownOf(r) && unmet(r)) };
  if (trusted) return { ...out, ...(await installAll(root, run, wanted)) };
  for (const r of wanted) {
    const from = ownFolder(root, r.install!.path!);
    if (!from) { out.failed.push({ name: r.name, version: r.install!.version, why: OUTSIDE }); continue; }
    if (askedBefore(id, root, r.name, r.install!.version)) { out.notice.push(r); continue; }
    const plan = await run(["package", "install", "--from", from, "--hub", root, "--dry-run"]).catch(() => ({ addons: [] }));
    const { adds, native } = addsWords(Array.isArray(plan?.addons) ? plan.addons : []);
    out.ask.push({ name: r.name, version: r.install!.version, update: r.install!.update, adds, native, ticked: !native, folder: path.relative(canonical(root), from) });
  }
  return out;
}

/** The question answered: what was asked is remembered (not asked again until a new version), Trust this hub trusts
 *  it, and the ticked ones install, each only at the version asked about (a newer one the hub got meanwhile asks). */
export async function answer(root: string, run: Run, a: { install: string[]; trust: boolean; asked: { name: string; version: string }[] }) {
  const id = peek(root)?.id ?? "";
  if (id) markAsked(id, root, a.asked);
  if (a.trust && id) trust(id, root);
  const rows: HubRow[] = await run(["package", "check", root]);
  return installAll(root, run, rows.filter((r) => ownOf(r) && unmet(r) && !r.clash && a.install.includes(r.name)
    && a.asked.some((x) => x.name === r.name && x.version === r.install!.version)));
}
