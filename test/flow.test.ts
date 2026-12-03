// A linked flow drawn in a note (malachite#103): which part `#name` names, and what the card draws.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FlowFileGraph } from "@paperboatlab/ui/flowfile";
import { blockOf, findPart, layout, parseSubsystem, partName, trail } from "../client/flow.ts";

// a recipe as a Step flow: start → a frame of two pours → a Shake subsystem (its two blocks inside) → a story; a monitor
const g: FlowFileGraph = {
  flow: "step",
  nodes: [
    { id: "start-1", type: "start", pos: [0, 0] }, { id: "pour-1", type: "dispense", pos: [200, 0] }, { id: "pour-2", type: "dispense", pos: [400, 0] },
    { id: "shake", type: "shake_chill", pos: [600, 0] }, { id: "ice", type: "constant", pos: [600, 120] },
    { id: "serve", type: "serve", pos: [800, 0] }, { id: "cup", type: "cup_sensor", pos: [0, 200] }, { id: "show", type: "display", pos: [200, 200] },
  ],
  edges: [
    { from: ["start-1", "next"], to: ["pour-1", "in"] }, { from: ["pour-1", "next"], to: ["pour-2", "in"] }, { from: ["pour-2", "next"], to: ["shake", "in"] },
    { from: ["ice", "y"], to: ["shake", "ice"] }, { from: ["shake", "next"], to: ["serve", "in"] }, { from: ["cup", "fill_ml"], to: ["show", "in"] },
  ],
  groups: [
    { id: "pour", kind: "visual", label: "Pour Base", nodes: ["pour-1", "pour-2"] },
    { id: "mix", kind: "subsystem", label: "Shake & Chill", nodes: ["shake", "ice"] },
    { id: "s1", kind: "story", label: "Story", nodes: ["serve"] },
    { id: "s2", kind: "story", label: "Story", nodes: [], parent: "mix" },
  ],
};

test("#name: a label (any case) that one part has, else an id; a label two share names them all", () => {
  assert.equal((findPart(g, "shake & chill") as { id: string }).id, "mix");
  assert.equal((findPart(g, " Pour Base ") as { id: string }).id, "pour");
  assert.equal((findPart(g, "s1") as { id: string }).id, "s1");
  assert.deepEqual((findPart(g, "Story") as { id: string }[]).map((x) => x.id), ["s1", "s2"]);
  assert.equal(findPart(g, "Shake and Chill"), null);
  assert.equal(findPart({ nodes: [], edges: [] }, "x"), null);
  // what a link writes for each: the label when it is unique, else the id
  assert.deepEqual((g.groups ?? []).map((x) => partName(g, x)), ["Pour Base", "Shake & Chill", "s1", "s2"]);
  assert.deepEqual(trail(g, g.groups![3]).map((x) => x.id), ["mix", "s2"]);
});

test("the whole flow: a subsystem is one block, ports come from the wires, step wires known by their port", () => {
  const l = layout(g);
  assert.deepEqual(l.plates.map((p) => p.id), ["start-1", "pour-1", "pour-2", "mix", "s1", "cup", "show"]);
  const mix = l.plates.find((p) => p.id === "mix")!;
  assert.deepEqual([mix.group, mix.label, mix.ins, mix.outs], ["subsystem", "Shake & Chill", ["in"], ["next"]]);   // `ice` is inside it: no port
  assert.deepEqual([l.plates.find((p) => p.id === "s1")!.group, l.plates.find((p) => p.id === "s1")!.label], ["story", "Story"]);
  assert.deepEqual(l.wires.map((w) => `${w.from.join(".")}>${w.to.join(".")}${w.step ? " step" : ""}`),
    ["start-1.next>pour-1.in step", "pour-1.next>pour-2.in step", "pour-2.next>mix.in step", "mix.next>s1.in step", "cup.fill_ml>show.in"]);
  assert.deepEqual(l.frames, [{ id: "pour", label: "Pour Base", plates: ["pour-1", "pour-2"] }]);
  assert.deepEqual(l.stubs, []);
  // a block with more ports than fit its least height grows
  assert.equal(layout({ nodes: [{ id: "a", type: "t" }, { id: "b", type: "t" }], edges: ["u", "v", "w", "x"].map((p) => ({ from: ["a", "y"] as [string, string], to: ["b", p] as [string, string] })) }).plates[1].h, 72);
});

test("a part: only its blocks, its own subsystem opened, wires to the rest as stubs naming the block", () => {
  const mix = layout(g, g.groups![1]);
  assert.deepEqual(mix.plates.map((p) => p.id), ["shake", "ice"]);
  assert.deepEqual(mix.wires.map((w) => `${w.from.join(".")}>${w.to.join(".")}`), ["ice.y>shake.ice"]);
  assert.deepEqual(mix.stubs, [{ at: ["shake", "in"], out: false, other: "pour-2.next" }, { at: ["shake", "next"], out: true, other: "Story.in" }]);
  const pour = layout(g, g.groups![0]);
  assert.deepEqual(pour.plates.map((p) => p.id), ["pour-1", "pour-2"]);
  // the block outside a subsystem is named by the subsystem
  assert.deepEqual(pour.stubs.map((s) => s.other), ["start-1.next", "Shake & Chill.in"]);
  assert.deepEqual(pour.frames, []);
});

test("a starter flow without places still draws: in rows", () => {
  const l = layout({ nodes: Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, type: "t" })), edges: [] });
  assert.deepEqual(l.plates.map((p) => [p.x, p.y]).slice(5, 7), [[800, 0], [0, 120]]);
});

// a subsystem file (simplicial#235): its block from outside and its parameters
const pss = {
  paperboat: 1, kind: "subsystem", name: "pid", version: "0.1.0",
  params: [{ name: "kp", type: "number", label: "Gain", value: 2, min: 0, max: 50, group: "Controller" }],
  flow: {
    nodes: [{ id: "b", type: "inport", params: { name: "" }, pos: [0, 80] }, { id: "a", type: "inport", params: { name: "setpoint" }, pos: [0, 0] },
      { id: "k", type: "pid", params: { kp: { var: "kp" } }, pos: [100, 40] }, { id: "o", type: "outport", pos: [200, 40] }],
    edges: [{ from: ["a", "y"], to: ["k", "r"] }],
  },
};

test("a .pss reads as Simplicial reads it, and says why it can't", () => {
  const f = parseSubsystem(JSON.stringify(pss));
  assert.equal(f.params?.[0].label, "Gain");
  const why = (d: unknown) => { try { parseSubsystem(typeof d === "string" ? d : JSON.stringify(d)); } catch (e) { return (e as Error).message; } return ""; };
  assert.match(why("{"), /not JSON/);
  assert.match(why({ ...pss, paperboat: 2 }), /newer Simplicial/);
  assert.match(why({ ...pss, kind: "frame" }), /kind must be/);
  assert.match(why({ ...pss, flow: { nodes: [] } }), /damaged: flow.edges/);
});

test("its block from outside: its In and Out blocks top to bottom, named or numbered; a story's step ports first", () => {
  const f = parseSubsystem(JSON.stringify(pss));
  assert.deepEqual(blockOf(f), { ins: ["setpoint", "In 2"], outs: ["Out 1"] });
  assert.deepEqual(blockOf({ ...f, kind: "story" }), { ins: ["in", "setpoint", "In 2"], outs: ["next", "Out 1"] });
});
