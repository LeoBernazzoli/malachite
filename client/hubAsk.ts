// The words of a hub's packages as it opens (paperboat#259, malachite#204; the server's side is hubPackages.ts), as
// the approved mockup says them (hub-packages-p7-3a9f.html): the question for a hub that isn't yours, a row per
// package with what it adds and "unverified" (it comes from the hub's folder, not an index), a toolkit's native-code
// line, Trust this hub; and the toasts for what installed, a clash that changed nothing, and a refusal.

export type Ask = { name: string; version: string; update: boolean; adds: string; native: boolean; ticked: boolean; folder?: string };
export type Installed = { name: string; version: string; update: boolean; addons: number };
export type ToastWords = { title: string; detail: string; state: "done" | "failed" };

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The question's words: `picked` are the names ticked now. */
export function askLines(hub: string, author: string, ask: Ask[], picked: string[]) {
  const n = ask.filter((a) => picked.includes(a.name)).length;
  return {
    title: `${hub} brings ${count(ask.length, "package")}`,
    text: `This hub was made ${author ? `by ${author}` : "elsewhere"}. Its packages install for you, like any package, and stay after the hub closes. They come from the hub's folder, not an index, so nobody has checked them.`,
    rows: ask.map((a) => ({ name: a.name, head: `${a.name} ${a.version}`, sub: `${a.folder ?? `packages/${a.name}`} · ${a.adds ? `${a.adds} · ` : ""}unverified` })),
    native: ask.some((a) => a.native)
      ? `A toolkit is native code: it is built and runs on this computer with your rights. Install it only if you trust ${author || "who made this hub"}.` : undefined,
    trust: "Trust this hub: install and update its packages without asking",
    foot: "The hub opens either way.",
    skip: "Open without them",
    go: n ? `Install ${n} and open` : "Open",
  };
}

/** Where a package you have came from, in words: its source as the record says it. */
export function fromWords(from: string | null): string {
  if (!from) return "elsewhere";
  if (from.startsWith("git:")) return `git (${from.slice(4).replace(/^https?:\/\//, "").replace(/\.git$/, "")})`;
  if (from.startsWith("index:")) return `the index ${from.slice(6)}`;
  return from;
}

export const installedToast = (hub: string, x: Installed): ToastWords => x.update
  ? { title: `${x.name} updated to ${x.version} from hub ${hub}`, detail: `the hub changed it · ${count(x.addons, "add-on")}`, state: "done" }
  : { title: `${x.name} ${x.version} installed from hub ${hub}`, detail: count(x.addons, "add-on"), state: "done" };

export const clashToast = (hub: string, x: { name: string; have: string | null; from: string | null }): ToastWords =>
  ({ title: `${x.name} from ${hub} isn't installed`, detail: `you have ${x.name}${x.have ? ` ${x.have}` : ""} from ${fromWords(x.from)} · nothing was changed`, state: "failed" });

/** A refusal in the CLI's words, without its "paperboat package install:" lead-in. */
export const failedToast = (hub: string, x: { name: string; version: string; why: string }): ToastWords =>
  ({ title: `${x.name} ${x.version} from hub ${hub} isn't installed`, detail: `${x.why.replace(/^paperboat [\w-]+ [\w-]+: /, "").trim()} · nothing was changed`, state: "failed" });

/** The hub's [packages] that `paperboat package check` can't read (a range it doesn't take, malachite#233): said, in its
 *  words, rather than nothing at all, since none of the hub's needs can be checked then. */
export const unreadToast = (hub: string, e: unknown): ToastWords =>
  ({ title: `${hub}'s packages can't be read`, state: "failed",
    detail: `${String((e as Error)?.message ?? e).replace(/^paperboat [\w-]+ [\w-]+: /, "").trim()} · fix [packages] in .malachite/hub.toml; the hub opens without them` });

/** What removing a hub from your list offers (hub-packages-p7-3a9f.html, section 2): the server's broughtBy. */
export type Brought = { remove: { name: string; version: string }[]; stays: { name: string; why: string }[] };
export function removeLines(hub: string, b: Brought) {
  return {
    title: `Remove ${hub} from your hubs?`,
    text: "Its folder stays on disk; only Malachite's list forgets it.",
    rows: b.remove.map((p) => ({ name: p.name, head: `Also remove ${p.name} ${p.version}`, sub: "only this hub brought it; nothing else you have needs it" })),
    stays: b.stays.map((s) => `${s.name} stays: ${s.why}.`),
    go: "Remove",
  };
}
