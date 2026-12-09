// A linked file that isn't written yet, started from a link (malachite#98): what each of our apps' files starts
// with. Only these are offered; anything else stays "not written yet". A note's front matter is the hub's (Hub.createFile).
import { toSvg } from "./diagram.ts";

/** The starters' kinds, by the end of a file's name: `.diagram.svg` before any other `.svg`, which isn't one. */
export const STARTABLE = [".md", ".diagram.svg", ".jl", ".py", ".psf", ".mo", ".csv"] as const;
export const startable = (p: string) => STARTABLE.find((e) => p.toLowerCase().endsWith(e) && p.length > e.length);

/** "models/tank_plant.jl" → "tank_plant" */
const stem = (p: string) => {
  const b = p.slice(p.lastIndexOf("/") + 1);
  return b.slice(0, b.length - (startable(b)?.length ?? 0));
};
/** A name a module or a model can have: "tank-plant" → "TankPlant" */
const ident = (p: string) =>
  stem(p)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join("")
    .replace(/^(\d)/, "M$1") || "Untitled";

/** What a new file at `p` holds (a note's body: its front matter is added by the hub), or undefined: not ours to start. */
export function starter(p: string): string | undefined {
  const name = stem(p);
  switch (startable(p)) {
    case ".md":
      return `\n# ${name.replace(/[-_]+/g, " ").trim() || "Untitled"}\n\n`;
    case ".jl":
      return `# ${name}.jl\n\nmodule ${ident(p)}\n\nend\n`;
    case ".py":
      return `"""${name}."""\n`;
    // an empty Simplicial flow (format 1); Simplicial asks for its station on open
    case ".psf":
      return `${JSON.stringify({ paperboat: 1, station: { name: "" }, flow: { nodes: [], edges: [] } })}\n`;
    case ".mo":
      return `model ${ident(p)}\nend ${ident(p)};\n`;
    case ".csv":
      return "time,value\n";
    // an empty diagram, written by the diagram editor's own writer (malachite#45): the file it would save
    case ".diagram.svg":
      return toSvg({ shapes: [], arrows: [] });
  }
}
