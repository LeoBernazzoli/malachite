// Package changes (paperboat#258): paperboatd passes on `packages.changed` after every install, update or remove,
// wherever it was made (the Launcher, a terminal, another app). Malachite acts on those that touch a kind it uses,
// with no restart for a new package: the runtimes' paths have the user's environment, so a running session imports it
// (Python once its import caches are cleared, which the sessions do on the news), and completions are asked of the
// session each time. An update is different: a session keeps a module it loaded, so the new version takes effect after
// a session restart, which the page offers.

/** The kinds Malachite uses: PAPERBOAT_USES, which `paperboat app open` sets from apps.toml; Julia and Python
 *  packages otherwise. */
export function usedKinds(env = process.env): string[] {
  const k = (env.PAPERBOAT_USES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return k.length ? k : ["julia-package", "python-package"];
}

import { say, type Said } from "../shared/messages.ts";

type Addon = { kind: string; name: string; version: string };
export type PackageNews = {
  type: "packages";
  ready: { kind: string; name: string; version: string }[];
  removed: { kind: string; name: string; version: string }[];
  /** Of those, the ones that moved to another version: a session that loaded the old one keeps it until it restarts. */
  updated: { kind: string; name: string; version: string; was: string }[];
  /** The package that brought them, and where the change was made (paperboat's `from`). */
  package: { name: string; version: string } | null;
  from: string;
};

/** A `packages.changed` that touches a kind Malachite uses (paperboat's eventForApp), as the page's news; else null. */
export function packageNews(e: Record<string, any>, kinds: string[]): PackageNews | null {
  if (e.event !== "packages.changed" || !Array.isArray(e.kinds) || !e.kinds.some((k: string) => kinds.includes(k)))
    return null;
  const mine = (l: unknown) =>
    (Array.isArray(l) ? (l as Addon[]) : [])
      .filter((a) => kinds.includes(a.kind))
      .map((a) => ({ kind: a.kind, name: a.name, version: a.version ?? "" }));
  const added = mine(e.added),
    gone = mine(e.removed);
  if (!added.length && !gone.length) return null; // its kinds meet ours, but none of our add-ons came or went
  const same = (a: { kind: string; name: string }, g: { kind: string; name: string }) =>
    a.kind === g.kind && a.name === g.name;
  const updated = added.flatMap((a) =>
    gone.filter((g) => same(a, g) && g.version !== a.version).map((g) => ({ ...a, was: g.version })),
  );
  const moved = (x: { kind: string; name: string }) => updated.some((u) => same(u, x));
  const p = Array.isArray(e.packages) ? e.packages[0] : null;
  return {
    type: "packages",
    ready: added.filter((a) => !moved(a)),
    removed: gone.filter((g) => !moved(g)),
    updated,
    package: p ? { name: p.name, version: p.version ?? "" } : null,
    from: String(e.from ?? ""),
  };
}

const LANG: Record<string, string> = { "julia-package": "Julia", "python-package": "Python" };

/** The page's toast for it: "ControlSystems 1.10.2 is ready" · "from control 0.3.1 · Julia cells can use it now". */
export function newsNote(n: PackageNews): Said & { restart: string[] } {
  const by = n.package ? `from ${n.package.name}${n.package.version ? ` ${n.package.version}` : ""} · ` : "";
  const langs = (l: { kind: string }[]) =>
    [...new Set(l.map((a) => LANG[a.kind]).filter(Boolean))].join(" and ") || "the";
  // a template is for New note › From a template, never cells, and no session loads it (malachite#232)
  const template = (a: { kind: string }) => a.kind === "template";
  const names = (l: { name: string }[]) => l.map((a) => a.name).join(", ");
  if (n.updated.length) {
    // `restart`: the languages whose session the page offers to restart
    const one = n.updated[0],
      code = n.updated.filter((u) => !template(u)),
      tmpl = n.updated.filter(template);
    const restart = [...new Set(code.map((u) => (u.kind === "python-package" ? "python" : "julia")))];
    const words = [
      ...(code.length
        ? [
            `takes effect after a ${langs(code)} session restart; a running session keeps ${code.map((u) => `${u.name} ${u.was}`).join(", ")} if it loaded it`,
          ]
        : []),
      ...(tmpl.length
        ? [`New note › From a template uses ${code.length ? names(tmpl) : n.updated.length === 1 ? "it" : "them"} now`]
        : []),
    ];
    const effect = words.join("; ");
    return {
      ...(n.updated.length === 1
        ? say("malachite.msg.package-updated", { name: one.name, version: one.version, by, effect })
        : say("malachite.msg.packages-updated", { count: n.updated.length, by, effect })),
      restart,
    };
  }
  if (n.ready.length) {
    const one = n.ready[0],
      code = n.ready.filter((a) => !template(a)),
      tmpl = n.ready.filter(template);
    const effect = !tmpl.length
      ? `${langs(code)} cells can use ${code.length === 1 ? "it" : "them"} now, no restart${code.length > 1 ? `: ${names(code)}` : ""}`
      : !code.length
        ? `New note › From a template lists ${tmpl.length === 1 ? "it now" : `them now: ${names(tmpl)}`}`
        : `${langs(code)} cells can use ${names(code)} now, no restart; New note › From a template lists ${names(tmpl)}`;
    return {
      ...(n.ready.length === 1
        ? say("malachite.msg.package-ready", { name: `${one.name}${one.version ? ` ${one.version}` : ""}`, by, effect })
        : say("malachite.msg.packages-ready", { count: n.ready.length, by, effect })),
      restart: [],
    };
  }
  const gone = n.removed.map((r) => r.name).join(", ") || "packages";
  return { ...say("malachite.msg.packages-removed", { names: gone, by }), restart: [] };
}
