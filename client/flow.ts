// A Simplicial flow drawn read-only in a note (malachite#103), pure: which part `#name` names, and a subsystem file's
// block. The kit's FlowPreview draws the flow (paperboat-ui#163).
import type { FlowFileGraph, FlowFileGroup, SubsystemFile } from "@paperboatlab/ui/flowfile";

/** A subsystem or story file (`x.pss`, simplicial#235), read with the kit's parsePss: what Simplicial says of a damaged one. */
export type { SubsystemFile };

export type Group = FlowFileGroup;

/** The part `#name` names: the group whose label is `name` (any case) when only one has it, else the one whose id
 *  is; several groups sharing that label and none with that id: all of them (the link must use an id). */
export function findPart(g: FlowFileGraph, name: string): Group | Group[] | null {
  const all = g.groups ?? [],
    want = name.trim().toLowerCase();
  const byLabel = all.filter((x) => (x.label ?? "").trim().toLowerCase() === want);
  if (byLabel.length === 1) return byLabel[0];
  return all.find((x) => x.id === name.trim()) ?? (byLabel.length ? byLabel : null);
}

/** What a link writes after `#` for a part: its label when no other part has it, else its id. */
export const partName = (g: FlowFileGraph, x: Group) =>
  x.label &&
  (g.groups ?? []).filter((y) => y.label?.trim().toLowerCase() === x.label!.trim().toLowerCase()).length === 1
    ? x.label
    : x.id;

/** A part's trail: the groups it sits in, outermost first, then the part. */
export function trail(g: FlowFileGraph, x: Group): Group[] {
  const out = [x],
    seen = new Set([x.id]);
  for (let p = x.parent; p && !seen.has(p); ) {
    const q = (g.groups ?? []).find((y) => y.id === p);
    if (!q) break;
    out.unshift(q);
    seen.add(p);
    p = q.parent;
  }
  return out;
}

/** Its block as a flow shows it from outside: its In and Out blocks, top to bottom (a tie, left to right), each by its
 *  name or as Simplicial numbers it (In 1, Out 2); a story's step ports first. */
export function blockOf(f: SubsystemFile): { ins: string[]; outs: string[] } {
  const side = (type: string, word: string) =>
    f.flow.nodes
      .filter((n) => n.type === type)
      .sort((a, b) => (a.pos?.[1] ?? 0) - (b.pos?.[1] ?? 0) || (a.pos?.[0] ?? 0) - (b.pos?.[0] ?? 0))
      .map((n, i) => (typeof n.params?.name === "string" && n.params.name.trim()) || `${word} ${i + 1}`);
  const story = f.kind === "story";
  return {
    ins: [...(story ? ["in"] : []), ...side("inport", "In")],
    outs: [...(story ? ["next"] : []), ...side("outport", "Out")],
  };
}
