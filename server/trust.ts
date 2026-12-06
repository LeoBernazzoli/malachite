// Hubs you trust (paperboat#259, P7; malachite#204): a hub's own packages (`hub.toml [packages]`, `{ path =
// "packages/<name>" }`) install silently when it opens only in a hub you trust: one made on this computer (`hub new`),
// or one you marked trusted (`hub trust`, Settings › Hub). Kept in your settings, `$PAPERBOAT_HOME/trusted-hubs.json`,
// never in the hub, so a hub can't trust itself. Keyed on the hub's canonical folder together with its id: a hub.toml
// can claim any id (review of paperboat#335), and a copy of a trusted hub in another folder is not trusted.
import fs from "node:fs";
import path from "node:path";
import { paperboatHome } from "./hub.ts";

export type Trusted = { id: string; path: string; at: number };

const file = () => path.join(paperboatHome(), "trusted-hubs.json");

/** A folder as trust keys it: links resolved, no trailing separator; as it is when it doesn't exist (yet). */
export function canonical(p: string): string {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
}

/** The hubs you trust, as kept. */
export function trustedHubs(): Trusted[] {
  try {
    const list = JSON.parse(fs.readFileSync(file(), "utf8"))?.hubs;
    return Array.isArray(list) ? list.filter((h): h is Trusted => !!h && typeof h.id === "string" && typeof h.path === "string") : [];
  } catch {
    return [];
  }
}

function save(hubs: Trusted[]) {
  const f = file(), tmp = `${f}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(tmp, `${JSON.stringify({ version: 1, hubs }, null, 2)}\n`);
  fs.renameSync(tmp, f);
}

/** The hub in `root` claiming `id` is one you trust: both match, the folder as it really is. */
export function isTrusted(id: string, root: string): boolean {
  const at = canonical(root);
  return trustedHubs().some((h) => h.id === id && h.path === at);
}

/** Trust the hub in `root` claiming `id` (once). */
export function trust(id: string, root: string) {
  const at = canonical(root);
  save([...trustedHubs().filter((h) => !(h.id === id && h.path === at)), { id, path: at, at: Math.floor(Date.now() / 1000) }]);
}

/** Trust the hub in `root` no more; `id` given, only its entry for that folder. */
export function untrust(root: string, id?: string) {
  const at = canonical(root);
  save(trustedHubs().filter((h) => !(h.path === at && (id === undefined || h.id === id))));
}

/** A hub Malachite moved: its trust goes with it, from its old folder to its new one. */
export function moveTrust(id: string, from: string, to: string) {
  const was = path.resolve(from);
  const list = trustedHubs();
  if (!list.some((h) => h.id === id && (h.path === was || h.path === canonical(from)))) return;
  save([...list.filter((h) => !(h.id === id && (h.path === was || h.path === canonical(from)))), { id, path: canonical(to), at: Math.floor(Date.now() / 1000) }]);
}
