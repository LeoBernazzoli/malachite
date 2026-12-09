// A cell's runtime, and a fence's language as that runtime: its name, and the short names kept until the manifest
// has them (#119).
export type Lang = "julia" | "python";
export const LANGS: Record<string, Lang> = { julia: "julia", jl: "julia", python: "python", py: "python" };
