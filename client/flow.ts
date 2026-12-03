// A Simplicial flow drawn read-only in a note (malachite#103), pure: which part `#name` names, and what the card
// draws. A flow file has no block catalog, so a block shows its type and id, and its ports are the ones its wires
// use (inputs left, outputs right). A subsystem or story is one block (as Simplicial shows it from outside), a frame
// an outline round its blocks. Drawn at a part, the wires to the rest of the flow end in stubs that name the block.
import type { FlowFileGraph, FlowFileGroup } from "@paperboatlab/ui/flowfile";

export type Group = FlowFileGroup;
export const KIND: Record<Group["kind"], string> = { visual: "frame", subsystem: "subsystem", story: "story" };

/** The part `#name` names: the group whose label is `name` (any case) when only one has it, else the one whose id
 *  is; several groups sharing that label and none with that id: all of them (the link must use an id). */
export function findPart(g: FlowFileGraph, name: string): Group | Group[] | null {
  const all = g.groups ?? [], want = name.trim().toLowerCase();
  const byLabel = all.filter((x) => (x.label ?? "").trim().toLowerCase() === want);
  if (byLabel.length === 1) return byLabel[0];
  return all.find((x) => x.id === name.trim()) ?? (byLabel.length ? byLabel : null);
}

/** What a link writes after `#` for a part: its label when no other part has it, else its id. */
export const partName = (g: FlowFileGraph, x: Group) => (x.label && (g.groups ?? []).filter((y) => y.label?.trim().toLowerCase() === x.label!.trim().toLowerCase()).length === 1 ? x.label : x.id);

/** A part's trail: the groups it sits in, outermost first, then the part. */
export function trail(g: FlowFileGraph, x: Group): Group[] {
  const out = [x], seen = new Set([x.id]);
  for (let p = x.parent; p && !seen.has(p);) { const q = (g.groups ?? []).find((y) => y.id === p); if (!q) break; out.unshift(q); seen.add(p); p = q.parent; }
  return out;
}

export type Plate = { id: string; type: string; label: string; group?: "subsystem" | "story"; x: number; y: number; w: number; h: number; ins: string[]; outs: string[] };
export type Wire = { from: [string, string]; to: [string, string]; step: boolean };
/** A wire that leaves the part: its end inside (`at`), which way, and the block outside (`block.port`). */
export type Stub = { at: [string, string]; out: boolean; other: string };
export type Frame = { id: string; label: string; plates: string[] };
export type Layout = { plates: Plate[]; wires: Wire[]; stubs: Stub[]; frames: Frame[] };

export const PLATE = 64, PORT = 16;
// shortcut: a step wire is told by its source port's name, as Simplicial's step blocks name them; read the port's
// type from the station's catalog if Malachite ever has one
const STEP_OUT = new Set(["next", "loop", "done"]);

/** The groups under `top` (by `parent`, itself included) and every block in them. */
function within(g: FlowFileGraph, top: Group): { groups: Set<string>; blocks: Set<string> } {
  const groups = new Set([top.id]);
  for (let grew = true; grew;) { grew = false; for (const x of g.groups ?? []) if (x.parent && groups.has(x.parent) && !groups.has(x.id)) { groups.add(x.id); grew = true; } }
  return { groups, blocks: new Set((g.groups ?? []).filter((x) => groups.has(x.id)).flatMap((x) => x.nodes)) };
}

/** What the card draws for the flow, or for one part of it. */
export function layout(g: FlowFileGraph, scope?: Group): Layout {
  const inn = scope ? within(g, scope) : null, isIn = (id: string) => !inn || inn.blocks.has(id);
  const groups = (g.groups ?? []).filter((x) => x.id !== scope?.id && (!inn || inn.groups.has(x.id)));
  // a subsystem or story is one block; nested ones fold into the outermost shown
  const folded = new Map<string, Group>();
  const level = (x: Group) => { let n = 0; for (let p = x.parent; p && n < 64; n++) p = (g.groups ?? []).find((y) => y.id === p)?.parent; return n; };
  for (const x of groups.filter((y) => y.kind !== "visual").sort((a, b) => level(b) - level(a))) {
    for (const id of within(g, x).blocks) folded.set(id, x);
  }
  const at = (id: string) => folded.get(id)?.id ?? id;
  const name = (id: string) => { const x = (g.groups ?? []).find((y) => y.kind !== "visual" && y.id !== scope?.id && y.nodes.includes(id)); return x?.label ?? id; };
  const placed = (n: { pos?: [number, number] }, i: number): [number, number] => n.pos ?? [(i % 6) * 160, Math.floor(i / 6) * 120];   // a starter graph may leave pos out
  const plates: Plate[] = [], seen = new Set<string>();
  g.nodes.forEach((n, i) => {
    if (!isIn(n.id)) return;
    const x = folded.get(n.id), [px, py] = placed(n, i);
    if (!x) plates.push({ id: n.id, type: n.type, label: n.id, x: px, y: py, w: PLATE, h: 0, ins: [], outs: [] });
    else if (!seen.has(x.id)) { seen.add(x.id); plates.push({ id: x.id, type: x.kind, label: x.label ?? x.id, group: x.kind as "subsystem" | "story", x: px, y: py, w: PLATE, h: 0, ins: [], outs: [] }); }
  });
  const by = new Map(plates.map((p) => [p.id, p]));
  const add = (l: string[], p: string) => { if (!l.includes(p)) l.push(p); };
  const wires: Wire[] = [], stubs: Stub[] = [];
  for (const e of g.edges) {
    const a = isIn(e.from[0]), b = isIn(e.to[0]);
    const from: [string, string] = [at(e.from[0]), e.from[1]], to: [string, string] = [at(e.to[0]), e.to[1]];
    if (a && b) { if (from[0] !== to[0] && by.has(from[0]) && by.has(to[0])) wires.push({ from, to, step: STEP_OUT.has(e.from[1]) }); }
    else if (b && by.has(to[0])) stubs.push({ at: to, out: false, other: `${name(e.from[0])}.${e.from[1]}` });
    else if (a && by.has(from[0])) stubs.push({ at: from, out: true, other: `${name(e.to[0])}.${e.to[1]}` });
  }
  for (const w of wires) { add(by.get(w.from[0])!.outs, w.from[1]); add(by.get(w.to[0])!.ins, w.to[1]); }
  for (const s of stubs) add(s.out ? by.get(s.at[0])!.outs : by.get(s.at[0])!.ins, s.at[1]);
  for (const p of plates) p.h = Math.max(56, PORT * Math.max(p.ins.length, p.outs.length) + 8);
  const frames = groups.filter((x) => x.kind === "visual").map((x) => ({ id: x.id, label: x.label ?? x.id, plates: [...new Set([...within(g, x).blocks].filter(isIn).map(at))].filter((id) => by.has(id)) })).filter((f) => f.plates.length);
  return { plates, wires, stubs, frames };
}

/** A port's offset from its plate's middle, down, for the `i`th of `n` on a side. */
export const portY = (i: number, n: number) => (i - (n - 1) / 2) * PORT;

/** A parameter of a subsystem file (its mask): Simplicial's Variable, with the label its inspector shows. */
export type Param = { name: string; type: string; label?: string; value?: unknown; expr?: string; unit?: string; min?: number; max?: number; options?: string[]; group?: string; note?: string };
/** A Simplicial subsystem or story file (`x.pss`, simplicial#235): one group's inside, its parameters and the toolkits
 *  its blocks need. The shape follows Simplicial's protocol schema (`SubsystemFile`). */
export type SubsystemFile = {
  paperboat: number; kind: "subsystem" | "story"; name: string; version?: string; note?: string; label?: string;
  toolkits?: { name: string; version?: string }[]; params?: Param[]; flow: FlowFileGraph; seconds?: number; reset?: boolean;
};
const PSS_FORMAT = 1;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A .pss's text as a subsystem file, or why not, in Simplicial's words. */
export function parseSubsystem(text: string): SubsystemFile {
  let d: unknown;
  try { d = JSON.parse(text); } catch { throw new Error("it isn't a subsystem file (not JSON)"); }
  if (!isObj(d) || d.paperboat === undefined) throw new Error('it isn\'t a subsystem file (no "paperboat" version)');
  if (typeof d.paperboat !== "number" || d.paperboat > PSS_FORMAT) throw new Error(`it was saved by a newer Simplicial (subsystem format ${String(d.paperboat)}; this reads ${PSS_FORMAT})`);
  const bad = d.kind !== "subsystem" && d.kind !== "story" ? 'kind must be "subsystem" or "story"'
    : typeof d.name !== "string" || !d.name ? "it needs a name"
    : d.params !== undefined && !(Array.isArray(d.params) && d.params.every((p) => isObj(p) && typeof p.name === "string")) ? "params must be a list of named parameters"
    // shortcut: what drawing it needs; the kit's graphProblem says more once tests can load the kit's code
    : !isObj(d.flow) || !Array.isArray(d.flow.nodes) ? "flow.nodes must be a list" : !Array.isArray(d.flow.edges) ? "flow.edges must be a list" : "";
  if (bad) throw new Error(`it is damaged: ${bad}`);
  return d as SubsystemFile;
}

/** Its block as a flow shows it from outside: its In and Out blocks, top to bottom (a tie, left to right), each by its
 *  name or as Simplicial numbers it (In 1, Out 2); a story's step ports first. */
export function blockOf(f: SubsystemFile): { ins: string[]; outs: string[] } {
  const side = (type: string, word: string) => f.flow.nodes.filter((n) => n.type === type)
    .sort((a, b) => (a.pos?.[1] ?? 0) - (b.pos?.[1] ?? 0) || (a.pos?.[0] ?? 0) - (b.pos?.[0] ?? 0))
    .map((n, i) => (typeof n.params?.name === "string" && n.params.name.trim()) || `${word} ${i + 1}`);
  const story = f.kind === "story";
  return { ins: [...(story ? ["in"] : []), ...side("inport", "In")], outs: [...(story ? ["next"] : []), ...side("outport", "Out")] };
}
