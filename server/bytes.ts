// A byte size as the kit's formatBytes says it (@paperboatlab/ui src/format.ts, paperboat-ui#166): the server runs
// without a bundle, and Node won't strip a package's types, so it can't load the kit. Keep the two the same; test/
// sizes.test.ts holds this to the kit's own cases.
const step = (x: number) => String(x < 10 ? Number(x.toFixed(1)) : Math.round(x));

/** A byte size in decimal SI steps (1 kB is 1000 B), one decimal under ten: "512 B", "1.5 kB", "310 MB", "1.2 GB";
 *  "–" for an unknown (negative) one. */
export function formatBytes(b: number): string {
  if (!(b >= 0)) return "–";
  if (b < 1e3) return `${Math.round(b)} B`;
  if (b < 1e6) return `${step(b / 1e3)} kB`;
  if (b < 1e9) return `${step(b / 1e6)} MB`;
  return `${step(b / 1e9)} GB`;
}
