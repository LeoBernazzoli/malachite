// A fence's language as the cell's runtime: its name, and the short names kept until the manifest has them (#119).
import type { Lang } from "./note.ts";
export const LANGS: Record<string, Lang> = { julia: "julia", jl: "julia", python: "python", py: "python" };
