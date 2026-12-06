// A Simplicial flow drawn read-only in a note (malachite#103), pure: which part `#name` names, and a subsystem file's
// block. The kit's FlowPreview draws the flow (paperboat-ui#163).
import type { FlowFileGraph, FlowFileGroup } from "@paperboatlab/ui/flowfile";

export type Group = FlowFileGroup;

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
