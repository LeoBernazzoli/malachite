// A CSV's plot as one SVG, for a page made without a browser (Malachite reader): its numeric columns against its
// first, as the page's CsvPlot draws them with the kit's Plot2D. Pure, no DOM. Coloured by classes (`.rd-plot`,
// the reader's stylesheet), drawn in currentColor without them.
// shortcut: lines only, no legend past the names; the kit's `resultsSvg` (the Results format, stage 8) replaces it
// once it lands, and with it the .pbr embed's static form.

/** A CSV's numeric columns against its first, or null when it has none to plot (as the page's `plotOf`). */
export function plotOf(text: string): { x: number[]; xlabel: string; series: { label: string; y: number[] }[] } | null {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 3) return null;
  const head = lines[0].split(",").map((h) => h.trim());
  const rows = lines.slice(1).map((l) => l.split(",").map(Number));
  const x = rows.map((r) => r[0]);
  if (!x.every(Number.isFinite)) return null;
  const series = head
    .slice(1)
    .map((label, i) => ({ label, y: rows.map((r) => r[i + 1]) }))
    .filter((s) => s.y.every(Number.isFinite));
  return series.length ? { x, xlabel: head[0], series } : null;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const n = (v: number) => String(Math.round(v * 100) / 100);

/** About five round steps across [lo, hi]. */
export function ticks(lo: number, hi: number, want = 5): number[] {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / want,
    mag = 10 ** Math.floor(Math.log10(raw)),
    step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}
const label = (v: number) => String(Number(v.toPrecision(6)));

/** The plot of `text`'s numeric columns as an `<svg>`'s markup, or "" when it has none. */
export function csvPlotSvg(text: string, o: { width?: number; height?: number; label?: string } = {}): string {
  const p = plotOf(text);
  if (!p) return "";
  const W = o.width ?? 640,
    H = o.height ?? 280,
    L = 52,
    R = 12,
    T = p.series.length > 1 ? 26 : 12,
    B = 34;
  const ys = p.series.flatMap((s) => s.y);
  let [x0, x1] = [Math.min(...p.x), Math.max(...p.x)],
    [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  if (x0 === x1) [x0, x1] = [x0 - 1, x1 + 1];
  if (y0 === y1) [y0, y1] = [y0 - 1, y1 + 1];
  const xAt = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - R),
    yAt = (v: number) => H - B - ((v - y0) / (y1 - y0)) * (H - T - B);
  const out: string[] = [];
  out.push(
    `<rect class="rd-plot-frame" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="none" stroke="currentColor" stroke-opacity="0.3"/>`,
  );
  for (const v of ticks(x0, x1))
    out.push(
      `<g class="rd-plot-tick"><path d="M${n(xAt(v))} ${H - B}v4" stroke="currentColor" stroke-opacity="0.5"/><text x="${n(xAt(v))}" y="${H - B + 15}" text-anchor="middle" font-size="10" fill="currentColor">${label(v)}</text></g>`,
    );
  for (const v of ticks(y0, y1))
    out.push(
      `<g class="rd-plot-tick"><path d="M${L - 4} ${n(yAt(v))}h4" stroke="currentColor" stroke-opacity="0.5"/><text x="${L - 7}" y="${n(yAt(v))}" text-anchor="end" dominant-baseline="middle" font-size="10" fill="currentColor">${label(v)}</text></g>`,
    );
  out.push(
    `<text class="rd-plot-xlabel" x="${n(L + (W - L - R) / 2)}" y="${H - 4}" text-anchor="middle" font-size="11" fill="currentColor">${esc(p.xlabel)}</text>`,
  );
  p.series.forEach((s, i) => {
    const d = s.y.map((y, j) => `${j ? "L" : "M"}${n(xAt(p.x[j]))} ${n(yAt(y))}`).join("");
    out.push(
      `<path class="rd-plot-line rd-plot-c${i % 8}" d="${d}" fill="none" stroke="currentColor" stroke-width="1.5"/>`,
    );
  });
  if (p.series.length > 1)
    out.push(
      `<g class="rd-plot-legend">${p.series
        .map(
          (s, i) =>
            `<g class="rd-plot-c${i % 8}"><path d="M${L + i * 110} 12h14" stroke="currentColor" stroke-width="2"/><text x="${L + i * 110 + 18}" y="12" dominant-baseline="middle" font-size="11" fill="currentColor">${esc(s.label)}</text></g>`,
        )
        .join("")}</g>`,
    );
  return `<svg class="rd-plot" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(o.label ?? `${p.series.map((s) => s.label).join(", ")} against ${p.xlabel}`)}">${out.join("")}</svg>`;
}
