// A Simplicial station package (`.pst`, simplicial scripts/package_station.py): a zip of the station's folder with
// PACKAGE.json. A note's embed of one shows what is in it (malachite#103): its name, version, language, objects,
// toolkits and the starter flow its descriptor.toml holds, and the hub's flows made on it. Read only; nothing runs.
import fs from "node:fs";
import zlib from "node:zlib";

const MAX = 4 << 20; // a member read whole: PACKAGE.json and descriptor.toml are a few kB
// shortcut: the package is read whole to find its two members; a bigger one is refused rather than read. Read the
// zip's directory and the members through a file handle if packages this big turn up in hubs
const PACKAGE_MAX = 64 << 20;
/** A descriptor bigger than this isn't parsed: the largest in the examples is a few kB. */
const DESCRIPTOR_MAX = 256 << 10;

/** The named members of a zip, as text (stored or deflated); one that isn't there is absent. Throws on what isn't a zip. */
export function unzip(buf: Buffer, names: string[]): Record<string, string> {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("it isn't a station package (not a zip)");
  const count = buf.readUInt16LE(end + 10),
    out: Record<string, string> = {};
  for (let i = 0, at = buf.readUInt32LE(end + 16); i < count; i++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error("it is damaged (its zip directory)");
    const method = buf.readUInt16LE(at + 10),
      size = buf.readUInt32LE(at + 20),
      full = buf.readUInt32LE(at + 24);
    const nameLen = buf.readUInt16LE(at + 28),
      extra = buf.readUInt16LE(at + 30),
      comment = buf.readUInt16LE(at + 32),
      local = buf.readUInt32LE(at + 42);
    const name = buf.toString("utf8", at + 46, at + 46 + nameLen);
    at += 46 + nameLen + extra + comment;
    if (!names.includes(name)) continue;
    if (full > MAX || buf.readUInt32LE(local) !== 0x04034b50) throw new Error(`it is damaged (${name})`);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28),
      raw = buf.subarray(start, start + size);
    if (method !== 0 && method !== 8) throw new Error(`it packs ${name} in a way Malachite doesn't read`);
    out[name] = (method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: MAX }) : raw).toString("utf8");
  }
  return out;
}

type Value = string | number | boolean | Value[] | { [k: string]: Value };
type Table = { [k: string]: Value };
const UNSAFE = new Set(["__proto__", "constructor", "prototype"]);
// a package is anyone's file: tables have no prototype, so no key (toString, hasOwnProperty.call…) reaches a built-in,
// and a key's walk steps only into the tables and [[ ]] lists the reader made itself, never into a value (a string's
// `at`, an array's `map`) the file wrote
const tables = new WeakSet<object>(),
  lists = new WeakSet<object>();
const fresh = (): Table => {
  const t = Object.create(null) as Table;
  tables.add(t);
  return t;
};
const list = (): Table[] => {
  const l: Table[] = [];
  lists.add(l);
  return l;
};

/** TOML as a station descriptor writes it: tables, dotted keys, strings, numbers, booleans, arrays and inline tables
 *  over several lines. shortcut: no dates and no multi-line strings (descriptors have neither); upgrade to a full
 *  TOML reader if a descriptor needs them. Not the kit's parseToml: that reads one scalar per line (no arrays of
 *  inline tables, no [[tables]], which every starter [graph] uses), and this server can't load the kit's TypeScript. */
export function parseToml(text: string): Table {
  const root = fresh();
  let i = 0,
    cur = root;
  const fail = (why: string): never => {
    throw new Error(`descriptor.toml, line ${text.slice(0, i).split("\n").length}: ${why}`);
  };
  const space = (lines: boolean) => {
    for (;;) {
      while (
        i < text.length &&
        (text[i] === " " || text[i] === "\t" || (lines && (text[i] === "\n" || text[i] === "\r")))
      )
        i++;
      if (text[i] === "#") {
        while (i < text.length && text[i] !== "\n") i++;
        if (!lines) return;
      } else return;
    }
  };
  const key = (): string[] => {
    const parts: string[] = [];
    for (;;) {
      space(false);
      if (text[i] === '"' || text[i] === "'") parts.push(str());
      else {
        const m = /^[\w-]+/.exec(text.slice(i));
        if (!m) fail("a key");
        parts.push(m![0]);
        i += m![0].length;
      }
      // and the names of an object's own machinery are refused outright, with their line
      if (UNSAFE.has(parts[parts.length - 1])) fail(`a key named ${parts[parts.length - 1]}`);
      space(false);
      if (text[i] !== ".") return parts;
      i++;
    }
  };
  const str = (): string => {
    const q = text[i++];
    let s = "";
    while (i < text.length && text[i] !== q) {
      if (text[i] === "\n") fail("a string that doesn't end");
      if (q === '"' && text[i] === "\\") {
        const c = text[++i];
        if (c === "u" || c === "U") {
          const n = c === "u" ? 4 : 8;
          s += String.fromCodePoint(parseInt(text.slice(i + 1, i + 1 + n), 16));
          i += n + 1;
          continue;
        }
        s +=
          ({ n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", '"': '"', "\\": "\\" } as Record<string, string>)[c] ??
          fail(`\\${c}`);
        i++;
      } else s += text[i++];
    }
    i++;
    return s;
  };
  const value = (): Value => {
    space(false);
    const c = text[i];
    if (c === '"' || c === "'") return str();
    if (c === "[") {
      i++;
      const out: Value[] = [];
      for (;;) {
        space(true);
        if (text[i] === "]") {
          i++;
          return out;
        }
        out.push(value());
        space(true);
        if (text[i] === ",") i++;
        else if (text[i] !== "]") fail("a , or ] in a list");
      }
    }
    if (c === "{") {
      i++;
      const out = fresh();
      for (;;) {
        space(false);
        if (text[i] === "}") {
          i++;
          return out;
        }
        const k = key();
        if (text[i++] !== "=") fail("an =");
        put(out, k, value());
        space(false);
        if (text[i] === ",") i++;
      }
    }
    const m = /^(true|false|[+-]?(?:inf|nan)|[+-]?[\d_]+(?:\.[\d_]+)?(?:[eE][+-]?\d+)?|0x[\da-fA-F_]+)/.exec(
      text.slice(i),
    );
    if (!m) return fail("a value");
    i += m[0].length;
    if (m[0] === "true" || m[0] === "false") return m[0] === "true";
    const n = m[0].replace(/_/g, "");
    return /inf/.test(n) ? (n.startsWith("-") ? -Infinity : Infinity) : n.endsWith("nan") ? NaN : Number(n);
  };
  /** The table at `p` in `o`, made if absent: one of the reader's tables, or the last of a [[ ]] list it made. */
  const step = (o: Table, p: string): Table => {
    const x = (o[p] ??= fresh()) as object;
    if (lists.has(x)) return (x as Table[])[(x as Table[]).length - 1];
    return tables.has(x) ? (x as Table) : fail(`${p} is already a value`);
  };
  const put = (t: Table, k: string[], v: Value) => {
    let o = t;
    for (const p of k.slice(0, -1)) o = step(o, p);
    o[k[k.length - 1]] = v;
  };
  const table = (k: string[], many: boolean): Table => {
    let o = root;
    for (const [n, p] of k.entries()) {
      if (n < k.length - 1 || !many) {
        o = step(o, p);
        continue;
      }
      const l = (o[p] ??= list()) as Table[];
      if (!lists.has(l)) fail(`${p} is already a value`);
      const t = fresh();
      l.push(t);
      return t;
    }
    return o;
  };
  for (;;) {
    space(true);
    if (i >= text.length) return root;
    if (text[i] === "[") {
      const many = text[i + 1] === "[";
      i += many ? 2 : 1;
      const k = key();
      if (text.slice(i, i + (many ? 2 : 1)) !== (many ? "]]" : "]")) fail("a ] after the table's name");
      i += many ? 2 : 1;
      cur = table(k, many);
      continue;
    }
    const k = key();
    if (text[i++] !== "=") fail("an =");
    put(cur, k, value());
    space(false);
    if (i < text.length && text[i] !== "\n" && text[i] !== "\r") fail("the end of the line");
  }
}

export type StationInfo = {
  name: string;
  version?: string;
  language?: string;
  objects: { id: string; type: string }[];
  toolkits: string[];
  /** The starter flow (descriptor.toml `[graph]`) as written; the page checks it with the kit's `graphProblem`. */
  graph?: unknown;
};

/** What a .pst holds, or an error that says why it can't be read. */
export function stationInfo(abs: string): StationInfo {
  const size = fs.statSync(abs).size;
  if (size > PACKAGE_MAX)
    throw new Error(
      `it is ${(size / 1e6).toFixed(0)} MB; Malachite reads station packages up to ${PACKAGE_MAX >> 20} MB`,
    );
  const m = unzip(fs.readFileSync(abs), ["PACKAGE.json", "station.toml", "descriptor.toml"]);
  if (!m["PACKAGE.json"]) throw new Error("it isn't a station package (no PACKAGE.json)");
  let pkg: { name?: unknown; version?: unknown; language?: unknown };
  try {
    pkg = JSON.parse(m["PACKAGE.json"]);
  } catch {
    throw new Error("it is damaged (PACKAGE.json isn't JSON)");
  }
  if ((m["descriptor.toml"]?.length ?? 0) > DESCRIPTOR_MAX)
    throw new Error(`its descriptor.toml is over ${DESCRIPTOR_MAX >> 10} kB; Malachite reads up to that`);
  const d = m["descriptor.toml"] ? parseToml(m["descriptor.toml"]) : {};
  const text = (v: unknown) => (typeof v === "string" ? v : undefined);
  const st = d.station as Table | undefined,
    objects = Array.isArray(st?.objects) ? st.objects : [];
  return {
    name: text(pkg.name) ?? "station",
    version: text(pkg.version),
    language: text(pkg.language),
    objects: objects.flatMap((o) =>
      o && typeof o === "object" && !Array.isArray(o) && typeof o.id === "string" && typeof o.type === "string"
        ? [{ id: o.id, type: o.type }]
        : [],
    ),
    toolkits: Array.isArray(d.import) ? d.import.filter((x): x is string => typeof x === "string") : [],
    ...(d.graph !== undefined ? { graph: d.graph } : {}),
  };
}

/** The station a flow file says it was made on, by name; null for one that isn't a flow file. */
export function flowStation(text: string): string | null {
  try {
    const f = JSON.parse(text);
    return typeof f?.station === "string" ? f.station : typeof f?.station?.name === "string" ? f.station.name : null;
  } catch {
    return null;
  }
}
