// A hub's NeedsNotice (paperboat#259, malachite#204): the rows of `paperboat package check <hub>` (the server's
// notice, hubPackages.ts) as the approved mockup words them (needs-notice-p7-3a9f.html, sections 3 and 4). The kit's
// NeedsNotice draws them; what only a hub knows is said here: where each comes from (an index, or this hub's folder),
// the hub's own installed for you, the version that fits, why nothing is offered, and each install's work.
// Pure, and only the kit's types: the tests run it as Node does, which can't load the kit's code.
import type { NeedRow } from "@paperboatlab/ui/packages";

/** A row as the server sends it: the check's, a hub's own with its folder (`path`, absolute; `folder`, in the hub). */
export type HubNeedRow = NeedRow & {
  install: (NonNullable<NeedRow["install"]> & { index?: string }) | null;
  path?: string; folder?: string; why?: string; clash?: boolean;
};
type Work = NonNullable<NeedRow["work"]>;

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The rows with what the hub adds to the kit's words: `sub` (where it comes from) and `detail` where they differ. */
export function hubNeedRows(rows: HubNeedRow[]): HubNeedRow[] {
  return rows.map((r) => {
    const own = !!(r.path ?? r.install?.path), i = r.install;
    const index = i?.index ?? /^index:(\S+)/.exec(r.from ?? "")?.[1];
    const sub = own ? `from this hub${r.folder ? ` · ${r.folder}` : ""}` : index ? `from ${index}` : r.sub;
    let detail = r.detail;
    if (own && r.state === "ok") detail = "installed for you, from this hub";
    else if (i && i.package === r.name && r.state === "missing") detail = `isn't installed: ${i.version} fits`;
    else if (i && i.package === r.name && r.state === "old") detail = `you have ${r.have}, older: ${i.version} fits`;
    else if (!i && r.why && (r.state === "missing" || r.state === "old")) detail = `${r.state === "old" ? `you have ${r.have}, older` : "isn't installed"} · ${r.why}`;
    return { ...r, sub, detail };
  });
}

/** The notice's head: "Pump study needs 2 packages." and what happens meanwhile. */
export function noticeWords(hub: string, n: number) {
  return {
    title: `${hub} needs ${count(n, "package")}.`,
    text: "From its settings (hub.toml [packages]). Notes open; a cell that uses one runs once it is installed.",
  };
}

export function working(r: HubNeedRow): Work {
  return { state: "working", text: `installing ${r.install!.package} ${r.install!.version}: checking it fits…` };
}
export function workDone(r: HubNeedRow): Work {
  return { state: "done", text: `installed ${r.install!.version}` };
}

/** A refusal: the CLI's reason (after "…; nothing was changed:", else its first line), and the whole for Details. */
export function workFailed(why: string): Work {
  let lines = why.split("\n").map((l) => l.trim().replace(/^paperboat( package install)?: /, "")).filter(Boolean);
  const at = lines.findIndex((l) => /nothing was changed[:.]?$/.test(l));
  if (at >= 0 && lines.length > at + 1) lines = lines.slice(at + 1, at + 3);
  const reason = lines.join("; ").replace(/[;:,]?\s*nothing was changed[:.]?$/, "").replace(/:$/, "");
  return { state: "failed", text: `can't be installed${reason ? ` · ${reason}` : ""} · nothing was changed`, why };
}

/** A row of Settings › Hub › Packages (hub-packages-p7-3a9f.html, section 2): what the hub wants and where from, what
 *  you have (a tick when it is met), and the install known to fit when it isn't. */
export type PackageRow = { name: string; wants: string; from: string; have: string; ok: boolean; offer: HubNeedRow | null };
export function packageRows(rows: HubNeedRow[]): PackageRow[] {
  return rows.map((r) => {
    const own = !!(r.path ?? r.install?.path);
    const index = r.install?.index ?? /^index:(\S+)/.exec(r.from ?? "")?.[1] ?? "an index";
    const ok = r.state === "ok" || r.state === "newer";
    return {
      name: r.name, wants: r.range, from: own ? `this hub${r.folder ? ` · ${r.folder}` : ""}` : index,
      have: r.have ?? "not installed", ok, offer: !ok && r.install ? r : null,
    };
  });
}

/** Under the table: × takes an entry off hub.toml and nothing else. */
export const TAKE_OFF = "Taking one off the hub never uninstalls it: that is the Launcher's Packages page.";

/** Add to this hub…'s words (hub-packages-p7-3a9f.html, section 2). `none`: what it says when there is nothing to add. */
export const addWords = (hub: string) => ({
  title: `Add a package to ${hub}`,
  text: "Everyone who opens the hub is offered it. It goes in hub.toml [packages] at ^ the version you have.",
  none: (have: number) => (have ? "Every package you have is in the hub already." : "You have no packages yet: the Launcher's Packages page installs them."),
});
export type AddChoice = { name: string; version: string; line: string };
/** The packages you have that the hub doesn't ask for (`inHub`), matching `filter` (any case); the chosen one says the
 *  entry it would write. */
export function addChoices(have: { name: string; version: string }[], inHub: string[], filter: string, chosen: string | null): AddChoice[] {
  const f = filter.trim().toLowerCase();
  return have.filter((p) => !inHub.includes(p.name) && (!f || p.name.toLowerCase().includes(f)))
    .map((p) => ({ name: p.name, version: p.version, line: p.name === chosen ? `${p.version} installed · would add ${p.name} = ^${p.version}` : `${p.version} installed` }));
}
