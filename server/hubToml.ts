// A hub's `[packages]` (paperboat#259, P7; malachite#204), changed from Settings › Hub › Packages: Add to this hub…
// writes `name = "^<version>"`, × takes an entry off. Changed as text, as paperboat's `package make --hub` adds its entry,
// so the rest of hub.toml stays as it was (the hub's settings, its comments, other tables). Only the plain form is
// edited: a `[packages]` table of one-line `name = value` entries. One written otherwise (inline, dotted keys, a
// sub-table, a value over several lines) is refused with words, never half changed; and the result is read back.

const PACKAGE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const HEADER = /^\s*\[\s*packages\s*\]\s*(#.*)?$/;
const OTHER_PACKAGES = /^\s*\[\[?\s*"?packages"?\s*[.\]]/; // [packages.x], [[packages]]
const ANY_HEADER = /^\s*\[/;
const KEY = /^(\s*(?:"([a-z0-9][a-z0-9-]*)"|([a-z0-9][a-z0-9-]*))\s*=\s*)(.*)$/;

const REFUSED = "hub.toml's [packages] is written in a way Malachite doesn't change: edit it by hand";
const refuse = (): never => {
  throw new Error(REFUSED);
};

/** Where a value ends on its line (before a comment), or -1 when it doesn't end there (an inline table or array, or a
 *  string, left open). */
function valueEnd(v: string): number {
  let depth = 0,
    quote = "";
  for (let i = 0; i < v.length; i++) {
    const c = v[i];
    if (quote) {
      if (c === "\\" && quote === '"') i++;
      else if (c === quote) quote = "";
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") depth--;
    else if (c === "#" && depth === 0) return v.slice(0, i).trimEnd().length;
  }
  return quote || depth !== 0 ? -1 : v.trimEnd().length;
}

type Entry = { line: number; name: string; prefix: string; value: string; rest: string };
/** The [packages] table: its header's line, where it ends (the next header, or the end), and its entries. */
function tableOf(lines: string[]): { start: number; end: number; entries: Entry[] } | null {
  let start = -1,
    tables = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!tables && /^\s*"?packages"?\s*[.=]/.test(l)) refuse(); // a top-level `packages = {…}` or `packages.x = …`
    if (HEADER.test(l)) {
      if (start >= 0) refuse();
      start = i;
    } else if (OTHER_PACKAGES.test(l)) refuse();
    if (ANY_HEADER.test(l)) tables = true;
  }
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && !ANY_HEADER.test(lines[end])) end++;
  const entries: Entry[] = [];
  for (let i = start + 1; i < end; i++) {
    const l = lines[i];
    if (!l.trim() || l.trim().startsWith("#")) continue;
    const m = KEY.exec(l);
    if (!m) refuse();
    const at = valueEnd(m![4]);
    if (at <= 0) refuse();
    entries.push({ line: i, name: m![2] ?? m![3], prefix: m![1], value: m![4].slice(0, at), rest: m![4].slice(at) });
  }
  return { start, end, entries };
}

/** The entries of hub.toml's [packages], each name to its value as written (`"^0.3.1"`, `{ path = "packages/x" }`). */
export function packagesIn(text: string): Record<string, string> {
  const t = tableOf(text.split("\n"));
  return Object.fromEntries((t?.entries ?? []).map((e) => [e.name, e.value]));
}

function checked(text: string, name: string, value: string | null): string {
  const now = packagesIn(text);
  if (value === null ? name in now : now[name] !== value) refuse();
  return text;
}

/** hub.toml with `name = value` in [packages] (`value` as TOML text): in its place if it is there, else after the
 *  table's last entry, else in a new table at the end. */
export function withPackage(text: string, name: string, value: string): string {
  if (!PACKAGE.test(name)) throw new Error(`${name} isn't a package name`);
  if (valueEnd(value) !== value.length) throw new Error(`${value} isn't a value Malachite writes`);
  const lines = text.split("\n"),
    t = tableOf(lines);
  if (!t)
    return checked(`${text}${text.endsWith("\n") || !text ? "" : "\n"}\n[packages]\n${name} = ${value}\n`, name, value);
  const e = t.entries.find((x) => x.name === name);
  if (e) lines[e.line] = e.prefix + value + e.rest;
  else {
    let after = t.end - 1;
    while (after > t.start && !lines[after].trim()) after--;
    lines.splice(after + 1, 0, `${name} = ${value}`);
  }
  return checked(lines.join("\n"), name, value);
}

/** hub.toml without [packages]'s `name` (its line only; the table and its comments stay), or null when it isn't there. */
export function withoutPackage(text: string, name: string): string | null {
  const lines = text.split("\n"),
    e = tableOf(lines)?.entries.find((x) => x.name === name);
  if (!e) return null;
  lines.splice(e.line, 1);
  return checked(lines.join("\n"), name, null);
}
