// What the server sends the page: the types of its answers, declared once. The server's modules build these values
// and client/api.ts types its calls with them.
import type { Props } from "./frontmatter.ts";
import type { Lang } from "./langs.ts";

export type { Lang, Props };

/** A file or folder in the hub's tree. `minor`: not one of the user's own files (`Hub.minor`): All files shows it,
 *  Important files leaves it out. */
export type Entry = {
  path: string;
  name: string;
  kind: "dir" | "file";
  size?: number;
  mtime?: number;
  minor?: true;
  children?: Entry[];
};

/** A file in the index. */
export type Item = {
  path: string;
  name: string; // the file name without .md
  type: string; // the extension: md, pst, mo, jl, mx, csv, …
  title: string;
  props: Props;
  tags: string[];
  links: string[]; // as written: [[name]]
  cells: number;
  mtime: number;
  size: number; // bytes
  minor?: true; // not one of the user's own files (Hub.minor): Search leaves it out in Important files
  diagrams?: string[]; // a note's: the .diagram.svg files its image lines show (hub paths), so Search finds their labels
  labels?: string[]; // a .diagram.svg's: the text of its shapes and arrows
};

/** A cell of a note. `file`: a run card, a `.jl` or `.py` file the note embeds (`![[models/step.jl]]`): its code is
 *  the file's, `mtime` when the file last changed; `big`: its size, when it is too big to run in a note (no code then). */
export type Cell = {
  lang: Lang;
  code: string;
  hash: string;
  line: number;
  file?: string;
  mtime?: number;
  big?: number;
};

/** One piece of a cell's output. */
export type Output =
  | { type: "stream"; name: string; text: string }
  | { type: "display"; data: Record<string, string> }
  | { type: "result"; data: Record<string, string> }
  | { type: "error"; error: { type?: string; message: string; traceback?: string } };

/** A cell's run. `file`: a run card's file (its outputs for an older text of the file are its stale result). */
export type Run = {
  note: string;
  hash: string;
  lang: Lang;
  file?: string;
  state: "queued" | "running" | "done" | "failed" | "skipped";
  ran?: string;
  ms?: number;
  outputs: Output[];
  runtime?: { name: string; version: string; backend: string; digest?: string; verified?: string };
};

/** Something in the hub's trash. */
export type Trashed = { id: string; path: string; kind: "file" | "folder"; time: string; actor: string };

/** What a station package (.pst) holds. `graph`: its starter flow (descriptor.toml `[graph]`) as written; the page
 *  checks it with the kit's `graphProblem`. */
export type StationInfo = {
  name: string;
  version?: string;
  language?: string;
  objects: { id: string; type: string }[];
  toolkits: string[];
  graph?: unknown;
};

/** A package made from hub files: where it was written, and that folder as the page shows it. */
export type Made = { name: string; version: string; folder: string; shown: string };
