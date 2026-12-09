// `paperboat hub …` (Malachite's commands.toml; bin/malachite hub …): the hubs this machine knows and
// their settings, one command per control on the Launcher's Hubs page. Words, never Git.
import fs from "node:fs";
import path from "node:path";
import { Hub, HubError, KEEP, exampleAbove, peek, type HubKey } from "./hub.ts";
import { formatBytes } from "./bytes.ts";
import { History } from "./history.ts";
import { READER_KEYS, readerFile, readerValues, setReader } from "./readerConf.ts";
import { defaultFolder, find, forget, infos, remember, tilde, type HubInfo, type Place } from "./knownHubs.ts";
import { moveTrust, trust, untrust } from "./trust.ts";
import { say } from "../shared/messages.ts";
import * as templates from "./templates.ts";
import { siteOf } from "./site.ts";
import { readGuides } from "./guides.ts";
import { problemLine } from "./siteCheck.ts";

const PLACES: Record<Place, string> = {
  local: "Local",
  "google-drive": "Google Drive",
  onedrive: "OneDrive",
  dropbox: "Dropbox",
  icloud: "iCloud Drive",
};
const placeName = (h: HubInfo) => PLACES[h.place];
/** A hub's state in words: what is wrong first, then who keeps it in sync. */
const state = (h: HubInfo) =>
  h.missing
    ? "can't find the folder"
    : h.conflicts?.length
      ? `${h.conflicts.length} conflict cop${h.conflicts.length === 1 ? "y" : "ies"}`
      : h.place === "local"
        ? "on this computer"
        : `${PLACES[h.place]}'s app syncs it`;

function table(head: string[], rows: string[][]) {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  for (const r of [head, ...rows])
    console.log(
      r
        .map((c, i) => (i === r.length - 1 ? c : c.padEnd(w[i])))
        .join("   ")
        .trimEnd(),
    );
}

/** What a hub holds, for `hub show` and the Launcher's Overview. */
function holds(root: string) {
  const hub = new Hub(root),
    files = hub.files().map((f) => f.path);
  const n = (re: RegExp) => files.filter((f) => re.test(f)).length;
  const bytes = files.reduce((s, f) => s + fs.statSync(path.join(root, f)).size, 0);
  return {
    notes: n(/\.md$/),
    runs: new Set(files.filter((f) => f.startsWith("runs/")).map((f) => f.split("/")[1])).size,
    models: n(/\.(mo|psf|pst)$/),
    files: files.length,
    bytes,
  };
}

/** An example where it is is no hub of the user's: never added to the list, nor made a hub inside. */
function notExample(dir: string) {
  const x = exampleAbove(dir);
  if (x) throw new HubError(say("malachite.msg.example-copy-first", { path: tilde(dir), example: x.id }), 403);
}

/** `malachite template install|uninstall|list` (addons.toml's commands for the kind `template`). */
function template(verb: string, rest: string[], json: boolean, flag: (name: string) => string | undefined): number {
  const dir = flag("--path");
  switch (verb) {
    case "install": {
      if (!rest[0] || !dir) throw new HubError(say("malachite.msg.template-install-usage"));
      const notes = templates.install(rest[0], path.resolve(dir));
      if (json) console.log(JSON.stringify({ name: rest[0], notes }));
      else
        console.log(
          `${rest[0]}: ${notes.length} template${notes.length === 1 ? "" : "s"} for New note › From a template`,
        );
      return 0;
    }
    case "uninstall":
      if (!rest[0]) throw new HubError(say("malachite.msg.template-uninstall-usage"));
      templates.uninstall(rest[0]);
      if (!json) console.log(`${rest[0]}: its templates are gone`);
      return 0;
    case "list": {
      const l = templates.list();
      if (json) console.log(JSON.stringify(l));
      else for (const t of l) console.log(`${t.name}  ${t.notes.map((n) => n.title).join(", ")}`);
      return 0;
    }
    default:
      throw new HubError(say("malachite.msg.template-not-a-command", { verb: verb ?? "" }));
  }
}

export function run(argv: string[]): number | Promise<number> {
  const json = argv.includes("--json");
  const args = argv.filter((a) => a !== "--json");
  const check = args.includes("--check");
  if (check) args.splice(args.indexOf("--check"), 1);
  const unreleased = args.includes("--unreleased");
  if (unreleased) args.splice(args.indexOf("--unreleased"), 1);
  const flag = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args.splice(i, 2)[1] : undefined;
  };
  const guidesFile = flag("--guides"); // hub site's, wherever it is on the line
  const [group, verb, ...rest] = args;
  const need = (i: number, what: string) => {
    if (!rest[i]) throw new HubError(say("malachite.msg.hub-which", { what, verb }));
    return rest[i];
  };
  const out = (data: unknown, words: () => void) => (json ? console.log(JSON.stringify(data, null, 2)) : words());
  if (group === "template") return template(verb, rest, json, flag);
  if (group !== "hub") throw new HubError(say("malachite.msg.cli-not-a-command", { group }));

  switch (verb) {
    case undefined:
    case "list": {
      const all = infos();
      out(all, () => {
        if (!all.length) return console.log("No hubs yet · paperboat hub new <name> makes one");
        table(
          ["HUB", "WHERE", "STATE"],
          all.map((h) => [h.name, `${placeName(h)} · ${tilde(h.path)}`, state(h)]),
        );
      });
      return 0;
    }
    case "show": {
      const h = find(need(0, "hub"));
      if (h.missing) throw new HubError(say("malachite.msg.hub-folder-missing", { name: h.name, path: tilde(h.path) }));
      const c = peek(h.path)!,
        x = holds(h.path);
      out({ ...h, ...c, holds: x }, () => {
        console.log(`${h.name.padEnd(9)}   ${placeName(h)} · ${tilde(h.path)}`);
        console.log(
          `holds       ${x.notes} notes · ${x.runs} runs · ${x.models} models · ${x.files} files · ${formatBytes(x.bytes)}`,
        );
        console.log(
          `history     ${new History(new Hub(h.path)).versions(".", 100_000).length} versions, kept ${c.keep === "always" ? "always" : c.keep === "1y" ? "1 year" : "90 days"}`,
        );
        console.log(`made        ${String(c.created).slice(0, 10)} by ${c.author} · hub format ${c.schema}`);
        if (h.place !== "local") console.log(`sync        ${state(h)} (Paperboat syncs nothing itself)`);
        console.log(
          h.trusted
            ? "trust       yours: its own packages install when it opens"
            : `trust       not yet: its own packages ask before they install · paperboat hub trust ${h.name}`,
        );
        for (const f of h.conflicts ?? [])
          console.log(`conflict    ${f}: a sync client's copy; keep what you want, trash the other`);
      });
      return 0;
    }
    case "new": {
      const name = need(0, "name");
      if (flag("--cloud")) throw new HubError(say("malachite.msg.cloud-hub-new"));
      const dir = path.resolve(flag("--in") ?? defaultFolder(name));
      if (peek(dir)) throw new HubError(say("malachite.msg.hub-already", { path: tilde(dir) }), 409);
      notExample(dir);
      fs.mkdirSync(dir, { recursive: true });
      const hub = new Hub(dir);
      if (hub.name !== name) hub.set("name", name);
      remember(hub.id, hub.root);
      trust(hub.id, hub.root); // made on this computer: yours
      out({ id: hub.id, name, path: hub.root }, () =>
        console.log(`made ${name} in ${tilde(hub.root)} · paperboat app open malachite ${tilde(hub.root)}`),
      );
      return 0;
    }
    case "add": {
      const dir = path.resolve(need(0, "folder"));
      if (!fs.existsSync(dir) || !peek(dir)) throw new HubError(say("malachite.msg.not-a-hub", { path: tilde(dir) }));
      notExample(dir);
      const hub = new Hub(dir);
      remember(hub.id, hub.root);
      out({ id: hub.id, name: hub.name, path: hub.root }, () => console.log(`added ${hub.name} (${tilde(hub.root)})`));
      return 0;
    }
    case "rename": {
      const h = find(need(0, "hub")),
        name = need(1, "name");
      new Hub(h.path).set("name", name);
      out({ ...h, name }, () => console.log(`${h.name} → ${name} (the folder keeps its name)`));
      return 0;
    }
    case "config": {
      const h = find(need(0, "hub")),
        [, key, value] = rest;
      const hub = new Hub(h.path),
        keys: HubKey[] = ["author", "keep", "ignore"];
      // the reader's settings (.malachite/reader.toml), as written ("" is the default), under reader.<key>
      const reader = () => {
        let text = "";
        try {
          text = fs.readFileSync(readerFile(hub.root), "utf8");
        } catch {
          /* none: the defaults */
        }
        const v = readerValues(text);
        return Object.fromEntries(READER_KEYS.map((k) => [`reader.${k}`, v[k] ?? ""]));
      };
      const all = () => ({ ...Object.fromEntries(keys.map((k) => [k, hub.conf[k]])), ...reader() });
      if (key === undefined) {
        const a = all();
        out(a, () =>
          table(
            ["KEY", "VALUE"],
            Object.entries(a).map(([k, v]) => [k, v]),
          ),
        );
        return 0;
      }
      const names = [...keys, ...READER_KEYS.map((k) => `reader.${k}`)];
      if (!names.includes(key))
        throw new HubError(say("malachite.msg.not-a-hub-key", { key, keys: names.join(", "), keep: KEEP.join(" | ") }));
      const from = (all() as Record<string, string>)[key];
      if (value === undefined) {
        out({ [key]: from }, () => console.log(from));
        return 0;
      }
      if (key.startsWith("reader.")) setReader(hub, key.slice("reader.".length), value);
      else hub.set(key as HubKey, value);
      out({ [key]: value }, () => console.log(`${key.padEnd(9)}   ${from} → ${value}`));
      return 0;
    }
    case "move": {
      const h = find(need(0, "hub")),
        to = path.resolve(need(1, "folder"));
      if (flag("--cloud")) throw new HubError(say("malachite.msg.cloud-hub-move"));
      if (h.missing) {
        // the folder was moved by hand: point the hub at where it is now
        const c = peek(to);
        if (c?.id !== h.id) throw new HubError(say("malachite.msg.hub-id-differs", { path: tilde(to), name: h.name }));
        remember(h.id, to);
        out({ ...h, path: to }, () => console.log(`${h.name} is at ${tilde(to)} now`));
        return 0;
      }
      if (fs.existsSync(to)) throw new HubError(say("malachite.msg.folder-exists", { path: tilde(to) }), 409);
      const pid = Number(
        fs.existsSync(path.join(h.path, ".malachite", "serving.pid")) &&
          fs.readFileSync(path.join(h.path, ".malachite", "serving.pid"), "utf8"),
      );
      if (pid) {
        try {
          process.kill(pid, 0);
          throw new HubError(say("malachite.msg.hub-open-elsewhere", { name: h.name }), 409);
        } catch (e) {
          if (e instanceof HubError) throw e;
        }
      }
      fs.mkdirSync(path.dirname(to), { recursive: true });
      try {
        fs.renameSync(h.path, to);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EXDEV") throw e;
        fs.cpSync(h.path, to, { recursive: true, preserveTimestamps: true }); // another disk: copy, then remove
        fs.rmSync(h.path, { recursive: true, force: true });
      }
      remember(h.id, to);
      moveTrust(peek(to)?.id || h.id, h.path, to);
      out({ ...h, path: to }, () => console.log(`moved ${h.name}: ${tilde(h.path)} → ${tilde(to)}`));
      return 0;
    }
    case "history": {
      const h = find(need(0, "hub")),
        rel = rest[1] ?? "";
      const vs = new History(new Hub(h.path)).versions(rel);
      out(vs, () => {
        if (!vs.length) return console.log(`${h.name}${rel ? ` · ${rel}` : ""} has no versions yet`);
        table(
          ["VERSION", "WHEN", "WHO", "WHAT"],
          vs.map((v) => [v.id, v.time.slice(0, 16).replace("T", " "), v.author, v.what]),
        );
      });
      return 0;
    }
    case "restore": {
      const h = find(need(0, "hub")),
        id = need(1, "version"),
        rel = rest[2] ?? "";
      const made = new History(new Hub(h.path)).restore(id, rel);
      out({ restored: rel || ".", from: id, version: made }, () =>
        console.log(`restored ${rel || h.name} from ${id}; the version before is kept`),
      );
      return 0;
    }
    case "trust":
    case "untrust": {
      const h = find(need(0, "hub"));
      if (h.missing) throw new HubError(say("malachite.msg.hub-folder-missing", { name: h.name, path: tilde(h.path) }));
      const id = peek(h.path)?.id || h.id;
      if (verb === "trust") trust(id, h.path);
      else untrust(h.path, id);
      out({ ...h, trusted: verb === "trust" }, () =>
        console.log(
          verb === "trust"
            ? `trusted ${h.name}: its own packages install when it opens, without asking`
            : `${h.name} isn't trusted now: its own packages ask before they install`,
        ),
      );
      return 0;
    }
    case "site": {
      // the hub as a folder of pages (server/site.ts), as Ctrl K › Export hub as a site… writes it. The hub is a
      // folder (a checkout's docs/, known here or not) or a hub this machine knows, by its name or id; `--check`
      // fails on what siteCheck.ts lists; `--guides <file>` and `--unreleased` place the other guides (server/guides.ts);
      // a docs build says its version, whether it is unreleased, and where the site's versions and merged search are
      // (BookBuild)
      const guides = readGuides(guidesFile, unreleased);
      const value = (name: string, what: string) => {
        if (!args.includes(name)) return undefined;
        const v = flag(name);
        if (!v || v.startsWith("--"))
          throw new HubError(say("malachite.msg.hub-which", { what, verb: `site ${name}` }));
        return v;
      };
      const build = {
        version: value("--version", "version"),
        unreleased,
        site: value("--site", "url"),
        search: value("--search", "url"),
      };
      rest.splice(0, rest.length, ...args.slice(2)); // the flags taken out, wherever they were
      const word = need(0, "hub"),
        to = path.resolve(need(1, "folder"));
      let root: string, name: string;
      if (fs.statSync(word, { throwIfNoEntry: false })?.isDirectory())
        (root = path.resolve(word)), (name = peek(root)?.name || path.basename(root));
      else {
        const h = find(word);
        if (h.missing)
          throw new HubError(say("malachite.msg.hub-folder-missing", { name: h.name, path: tilde(h.path) }));
        (root = h.path), (name = h.name);
      }
      return siteOf(root, to, undefined, { guides, ...build }).then((r) => {
        const errors = r.problems.filter((p) => p.level === "error").length,
          warnings = r.problems.length - errors;
        const { problems, ...done } = r;
        out(check ? r : done, () => {
          if (check) for (const p of problems) console.error(problemLine(p));
          console.log(`exported ${name}: ${r.pages} page${r.pages === 1 ? "" : "s"} to ${tilde(r.folder)}`);
          if (check)
            console.log(
              errors || warnings
                ? `the check: ${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}`
                : "the check: no problems",
            );
        });
        return check && errors ? 1 : 0;
      });
    }
    case "remove": {
      const h = find(need(0, "hub"));
      forget(h.id);
      untrust(h.path);
      out({ removed: h }, () => console.log(`${h.name} is off the list; its files stay in ${tilde(h.path)}`));
      return 0;
    }
    default:
      throw new HubError(say("malachite.msg.hub-not-a-command", { verb }));
  }
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const failed = (e: unknown) => {
    console.error(
      `${process.argv[2] === "template" ? "malachite template" : "paperboat hub"}: ${(e as Error).message}`,
    );
    process.exit(e instanceof HubError ? 2 : 1);
  };
  try {
    Promise.resolve(run(process.argv.slice(2))).then((code) => process.exit(code), failed);
  } catch (e) {
    failed(e);
  }
}
