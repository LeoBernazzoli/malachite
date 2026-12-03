// A linked Simplicial file drawn in a note, read-only (malachite#103): `![[flows/x.psf]]` its flow, `![[x.pst]]` the
// station package (what it holds, its starter flow), `![[x.pss]]` a subsystem or story file as its block with its
// parameters (its mask), Expand to see inside (simplicial#235); `#name` one group, subsystem or story of any. Opened fitted
// to the card; zoom and drag to look closer. Nothing runs or changes here: Open in Simplicial does that.
import { Icon, Key } from "@paperboatlab/ui";
import { graphProblem, parseFlow, type FlowFile, type FlowFileGraph } from "@paperboatlab/ui/flowfile";
import { baseName } from "@paperboatlab/ui/workspace";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, type Station } from "./api.ts";
import { FileGlyph } from "./files.tsx";
import { blockOf, findPart, KIND, layout, parseSubsystem, partName, portY, trail, type Group, type SubsystemFile } from "./flow.ts";
import { MenuChip } from "./MenuChip.tsx";

export type FlowActs = {
  /** Simplicial, when it is installed: Open in it, or (an example) Copy to it. */
  app?: { name: string; label: string };
  onApp: (copy: boolean) => void;
  /** Opens a file here (the path, the hub's flows on a station). */
  open: (p: string) => void;
};

const FLOW_MAX = 1 << 20;
const num = (v: unknown) => (typeof v === "number" ? String(+v.toFixed(4)) : JSON.stringify(v));
type Loaded = { kind: "psf"; file: FlowFile } | { kind: "pss"; file: SubsystemFile } | { kind: "pst"; station: Station; problem: string | null } | { kind: "error"; why: string };

/** The card for `path` (a .psf or .pst), or for its part `part`; `version` reloads it when the file changes. */
export function FlowCard({ path, part, version, size, example, acts }: { path: string; part?: string; version?: number; size?: number; example: boolean; acts: FlowActs }) {
  const [got, setGot] = useState<Loaded | null>(null);
  const [inside, setInside] = useState(false);  // a .pss: its inside, else its block
  const pst = path.toLowerCase().endsWith(".pst"), pss = path.toLowerCase().endsWith(".pss");
  useEffect(() => {
    let live = true;
    const load: Promise<Loaded> = pst
      ? api.station(path).then((station) => ({ kind: "pst" as const, station, problem: station.graph === undefined ? null : graphProblem(station.graph) }))
      // as a run card: a flow file over 1 MB is named, never fetched or parsed (the size is the file listing's)
      : size !== undefined && size > FLOW_MAX ? Promise.reject(new Error(`it is ${(size / 1e6).toFixed(1)} MB; a note draws flow files up to 1 MB`))
      : fetch(api.raw(path, version)).then(async (r): Promise<Loaded> => {
        if (!r.ok) throw new Error(`it can't be read (${r.status})`);
        const text = await r.text();
        if (text.length > FLOW_MAX) throw new Error(`it is ${(text.length / 1e6).toFixed(1)} MB; a note draws flow files up to 1 MB`);
        return pss ? { kind: "pss" as const, file: parseSubsystem(text) } : { kind: "psf" as const, file: parseFlow<FlowFile>(text) };
      });
    load.then((x) => live && setGot(x), (e: Error) => live && setGot({ kind: "error", why: e.message }));
    return () => { live = false; };
  }, [path, pst, pss, version, size]);

  const graph: FlowFileGraph | undefined = got?.kind === "psf" || got?.kind === "pss" ? got.file.flow : got?.kind === "pst" && !got.problem ? got.station.graph as FlowFileGraph | undefined : undefined;
  const found = part && graph ? findPart(graph, part) : part ? null : undefined;
  const scope = found && !Array.isArray(found) ? found : undefined;
  const name = part ? `${path}#${part}` : path;
  const keys = (
    <span className="row-end">
      {acts.app && (example
        ? <Key size="sm" icon="copy" onClick={() => acts.onApp(true)} title={`A copy in ${acts.app.label}'s own folder, outside the example`}>Copy to {acts.app.label}</Key>
        : <Key size="sm" icon="link-external" onClick={() => acts.onApp(false)} title={`${acts.app.label} opens this hub and this file`}>Open in {acts.app.label}</Key>)}
      <MenuChip label={`${baseName(path)} actions`} title={`${baseName(path)} actions`} className="key sm quiet round" menu={[
        { id: "open", label: "Open here", icon: "link-external", run: () => acts.open(path) },
        { id: "copy", label: "Copy link", icon: "copy", run: () => { navigator.clipboard?.writeText(`![[${name}]]`).catch(() => {}); } },
      ]}><Icon name="kebab-vertical" size={14} /></MenuChip>
    </span>
  );
  const head = (tag: ReactNode, state?: ReactNode) => (
    <div className="chd">
      <FileGlyph path={path} size={14} />
      <button type="button" className="rpath" title={`Open ${path}`} onClick={() => acts.open(path)}>{part ? baseName(path) : path}</button>
      {scope && trail(graph!, scope).map((g) => <span key={g.id} className="fcrumb"><span aria-hidden="true">›</span><b>{g.label ?? g.id}</b></span>)}
      {part && !scope && <span className="fcrumb"><span aria-hidden="true">›</span><b className="gone">{part}</b></span>}
      {tag && <span className="tag">{tag}</span>}
      {state}
      {keys}
    </div>
  );
  const card = (body: ReactNode, tag?: ReactNode, state?: ReactNode, bad = false) => (
    <div className={`cell runcard flowcard${bad ? " bad" : ""}`} role="group" aria-label={`Flow ${name}`}>{head(tag, state)}{body}</div>
  );
  const nudge = (text: ReactNode) => <div className="nudge" role="status"><Icon name="warning" size={14} /><span>{text}</span></div>;

  if (!got) return card(<div className="fwait">Reading {baseName(path)}…</div>);
  if (got.kind === "error") return card(nudge(<>Can't draw <b>{path}</b>: {got.why}.{acts.app ? ` ${acts.app.label} says the same when it opens it.` : ""}</>), undefined, <span className="rstate error">can't read</span>, true);
  if (got.kind === "pst" && got.problem) return card(nudge(<>Can't draw the starter flow of <b>{path}</b>: it is damaged: <code>{got.problem}</code>.</>), "station", <span className="rstate error">can't read</span>, true);

  if (part && !scope) {
    const all = graph?.groups ?? [];
    return card(<>
      {nudge(Array.isArray(found)
        ? <>{found.length} parts of <b>{path}</b> are called “{part}”: name one by its id.</>
        : <><b>{path}</b> has no group, subsystem or story called “{part}”.{all.length ? " It has:" : graph ? " It has none." : " It has no flow."}</>)}
      {all.length > 0 && <ul className="fnames" aria-label={`Parts of ${baseName(path)}`}>
        {all.map((g) => <li key={g.id}><b>{g.label ?? g.id}</b> <small>{KIND[g.kind]} · #{partName(graph!, g)}</small></li>)}
      </ul>}
    </>, undefined, <span className="rstate never">{Array.isArray(found) ? "names several" : "not found"}</span>, true);
  }

  if (scope) {
    const secs = scope.kind === "story" ? scope.params?.seconds : undefined;
    return card(<>
      <FlowView graph={graph!} scope={scope} />
      <div className="ofoot">{got.kind === "psf" ? `on ${stationOf(got.file)} · ` : got.kind === "pss" ? `${got.file.name} · ` : `${got.kind === "pst" ? `${got.station.name} · ` : ""}`}{scope.nodes.length} of {graph!.nodes.length} blocks · dashed: wires to the rest of the flow · read-only</div>
    </>, `${KIND[scope.kind]}${typeof secs === "number" ? ` · ${secs ? `${secs} s` : "once"}` : ""}`);
  }

  if (got.kind === "pss") {
    const f = got.file, needs = (f.toolkits ?? []).map((t) => `${t.name}${t.version ? ` ${t.version}` : ""}`);
    return card(<>
      {inside ? <FlowView graph={f.flow} /> : <SubsystemBlock file={f} />}
      {(f.params?.length ?? 0) > 0 && <Mask params={f.params!} />}
      <div className="ofoot">
        {f.note ? `${f.note} · ` : ""}{f.flow.nodes.length} blocks inside{needs.length ? ` · needs ${needs.join(", ")}` : ""} · read-only
        <Key size="sm" kind="quiet" onClick={() => setInside((x) => !x)}>{inside ? "Collapse" : "Expand"}</Key>
      </div>
    </>, `${KIND[f.kind]}${f.version ? ` · ${f.version}` : ""}`);
  }

  if (got.kind === "psf") {
    const f = got.file, sets = Object.entries(f.overrides?.objects ?? {}).flatMap(([id, o]) => Object.entries(o.props ?? {}).map(([k, v]) => `${id}.${k} = ${num(v)}`));
    return card(<>
      <FlowView graph={f.flow} />
      <div className="ofoot">on {stationOf(f)} · {f.flow.nodes.length} blocks · {f.flow.edges.length} wires{sets.length ? ` · sets ${sets.join(", ")}` : ""} · read-only</div>
    </>, `${f.flow.flow ?? (f.flow.edges.some((e) => e.from[1] === "next") ? "step" : "signal")} flow`);
  }

  const s = got.station;
  return card(<>
    <div className="fmeta">
      <span><b>{s.name}{s.version ? ` ${s.version}` : ""}</b>{s.language ? ` ${s.language}` : ""}</span>
      {s.objects.length > 0 && <span><b>Objects</b> {s.objects.map((o, i) => <span key={o.id}>{i ? ", " : ""}<code>{o.id}</code> {o.type}</span>)}</span>}
      {s.toolkits.length > 0 && <span><b>Toolkits</b> {s.toolkits.join(", ")}</span>}
    </div>
    {graph ? <><div className="olabel">its starter flow</div><FlowView graph={graph} /></>
      : <div className="rnever"><b>No starter flow</b><span>This station starts on an empty Flow.{s.flows.length ? ` The hub has ${s.flows.length === 1 ? "one flow" : `${s.flows.length} flows`} on ${s.name}:` : ""}</span></div>}
    {s.flows.length > 0 && !graph && <div className="fflows">{s.flows.map((p) => <button key={p} type="button" className="link" onClick={() => acts.open(p)}><FileGlyph path={p} size={12} /> {p}</button>)}</div>}
    <div className="ofoot">{graph ? `${graph.nodes.length} blocks · ` : ""}read from the package, nothing runs</div>
  </>, "station");
}

/** A subsystem file from outside, as a flow shows its block: its name, its ports by name. */
function SubsystemBlock({ file }: { file: SubsystemFile }) {
  const { ins, outs } = blockOf(file);
  return (
    <div className="pss-block" aria-label={`${file.label ?? file.name}: ${KIND[file.kind]}`}>
      <ul className="pss-ports in">{ins.map((p) => <li key={p}>{p}</li>)}</ul>
      <div className="pss-plate"><b>{file.label ?? file.name}</b><small>{KIND[file.kind]}</small></div>
      <ul className="pss-ports out">{outs.map((p) => <li key={p}>{p}</li>)}</ul>
    </div>
  );
}

/** Its parameters, as an instance's card in Simplicial lists them: under their headings, a default, unit and limits. */
function Mask({ params }: { params: NonNullable<SubsystemFile["params"]> }) {
  return (
    <table className="pss-mask" aria-label="Its parameters">
      <tbody>
        {params.map((p, i) => <Fragment key={p.name}>
          {p.group && p.group !== params[i - 1]?.group && <tr><th colSpan={3}>{p.group}</th></tr>}
          <tr title={p.note}>
            <td>{p.label ?? p.name}{p.label && <small> {p.name}</small>}</td>
            <td><code>{p.expr ?? (typeof p.value === "string" ? p.value : num(p.value))}</code>{p.unit ? ` ${p.unit}` : ""}</td>
            <td>{p.min !== undefined || p.max !== undefined ? `${p.min ?? "−∞"} … ${p.max ?? "∞"}` : p.options ? p.options.join(" · ") : ""}</td>
          </tr>
        </Fragment>)}
      </tbody>
    </table>
  );
}

const stationOf = (f: FlowFile) => (typeof f.station === "string" ? f.station : `${f.station.name}${f.station.version ? ` ${f.station.version}` : ""}`);

const MAX_H = 360, CAP = 14;

/** How big plates draw at zoom `k`: as big as their names need (0.85), but never into a neighbour, and never
 *  smaller than the flow's own scale. A dense flow opens with small plates: zoom in to read them. */
function plateScale(ps: { x: number; y: number; w: number; h: number }[], k: number): number {
  let most = 0.85;
  for (const a of ps) for (const b of ps) {
    if (a === b) continue;
    const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
    if (dy < (a.h + b.h) / 2 && dx > 0) most = Math.min(most, (0.75 * k * dx) / ((a.w + b.w) / 2));   // side by side
    if (dx < (a.w + b.w) / 2 && dy > 0) most = Math.min(most, (k * dy - CAP) / ((a.h + b.h) / 2));   // one above the other, a caption between
  }
  return Math.max(k, most);
}

/** The flow (or its part) at a zoom: fitted to the card's width and height when it opens. Blocks never shrink past
 *  what their names need (they are placed at the flow's scale, drawn at their own); drag to pan, keys to zoom. */
function FlowView({ graph, scope }: { graph: FlowFileGraph; scope?: Group }) {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(640), [zoom, setZoom] = useState(1);
  const drag = useRef<{ x: number; y: number; l: number; t: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => setWidth(el.clientWidth || 640));
    o.observe(el);
    setWidth(el.clientWidth || 640);
    return () => o.disconnect();
  }, []);
  const l = useMemo(() => layout(graph, scope), [graph, scope]);
  if (!l.plates.length) return <div className="rnever"><b>Nothing to draw</b><span>{scope ? "This part has no blocks." : "The flow has no blocks."}</span></div>;
  // room on screen, whatever the zoom: a stub's name beside its port, a frame's title and a caption under a block
  const side = l.stubs.length ? 48 + 7.4 * Math.max(...l.stubs.map((x) => x.other.length)) : 24, over = 34, under = 30;
  const x0 = Math.min(...l.plates.map((p) => p.x)), y0 = Math.min(...l.plates.map((p) => p.y));
  const fw = Math.max(...l.plates.map((p) => p.x + p.w)) - x0, fh = Math.max(...l.plates.map((p) => p.y + p.h)) - y0;
  const fit = Math.min(1, (width - 2 * side) / fw, (MAX_H - over - under) / fh), k = fit * zoom, kp = plateScale(l.plates, k);
  const X = (x: number) => (x - x0) * k + side, Y = (y: number) => (y - y0) * k + over;
  const by = new Map(l.plates.map((p) => [p.id, p]));
  const mid = (p: (typeof l.plates)[number]) => [X(p.x + p.w / 2), Y(p.y + p.h / 2)] as const;
  const port = (id: string, name: string, out: boolean): [number, number] => {
    const p = by.get(id)!, side = out ? p.outs : p.ins, [cx, cy] = mid(p);
    return [cx + (out ? 1 : -1) * (p.w * kp) / 2, cy + portY(side.indexOf(name), side.length) * kp];
  };
  const sheetW = Math.max(width - 2, Math.ceil(fw * k + 2 * side)), sheetH = Math.ceil(fh * k + over + under + (kp - k) * Math.max(...l.plates.map((p) => p.h)) / 2);
  const frames = l.frames.map((f) => {
    const bs = f.plates.map((id) => { const p = by.get(id)!, [cx, cy] = mid(p); return [cx - (p.w * kp) / 2, cy - (p.h * kp) / 2, cx + (p.w * kp) / 2, cy + (p.h * kp) / 2 + 16]; });
    const left = Math.min(...bs.map((b) => b[0])) - 10, top = Math.min(...bs.map((b) => b[1])) - 20;
    return { ...f, left, top, w: Math.max(...bs.map((b) => b[2])) + 10 - left, h: Math.max(...bs.map((b) => b[3])) + 4 - top };
  });
  return (
    <div className="fwrap">
      <div ref={box} className="fcanvas" style={{ height: Math.min(sheetH, MAX_H) }}
        onPointerDown={(e) => { const el = box.current!; drag.current = { x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop }; el.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const d = drag.current, el = box.current!; if (d) { el.scrollLeft = d.l - (e.clientX - d.x); el.scrollTop = d.t - (e.clientY - d.y); } }}
        onPointerUp={() => { drag.current = null; }}>
        <div className="fsheet" style={{ width: sheetW, height: sheetH }}>
          {frames.map((f) => <div key={f.id} className="fframe" style={{ left: f.left, top: f.top, width: f.w, height: f.h }}><span>{f.label}</span></div>)}
          <svg className="fwires" width={sheetW} height={sheetH} aria-hidden="true">
            {l.wires.map((w, i) => {
              const [ax, ay] = port(w.from[0], w.from[1], true), [bx, by] = port(w.to[0], w.to[1], false);
              const d = bx > ax + 4 ? `M${ax} ${ay}H${(ax + bx) / 2}V${by}H${bx}` : `M${ax} ${ay}h8V${Math.max(ay, by) + 30 * kp}H${bx - 8}V${by}H${bx}`;
              return <g key={i} className={w.step ? "step" : undefined}><path d={d} />{w.step && <path className="arrow" d={`M${bx - 6} ${by - 4}L${bx} ${by}L${bx - 6} ${by + 4}z`} />}</g>;
            })}
            {l.stubs.map((s, i) => { const [x, y] = port(s.at[0], s.at[1], s.out); return <path key={i} className="stub" d={s.out ? `M${x} ${y}h36` : `M${x - 36} ${y}H${x}`} />; })}
          </svg>
          {l.plates.map((p) => {
            const [cx, cy] = mid(p), w = p.w * kp, h = p.h * kp;
            return (
              <div key={p.id} className={`fblock${p.group ? " grp" : ""}`} style={{ left: cx - w / 2, top: cy - h / 2, width: w, fontSize: Math.max(5.5, 12 * kp) }} aria-label={`${p.label}: ${p.type}`} title={`${p.label}: ${p.type}`}>
                <div className="fplate" style={{ height: h }}>
                  {p.ins.map((x, i) => <i key={`i${x}`} className="fport fin" style={{ top: h / 2 + portY(i, p.ins.length) * kp }} title={x} />)}
                  {p.outs.map((x, i) => <i key={`o${x}`} className="fport fout" style={{ top: h / 2 + portY(i, p.outs.length) * kp }} title={x} />)}
                  <b>{p.group ? KIND[p.group] : p.type.split("_").flatMap((s, i, all) => [...(i ? [<br key={i} />] : []), i < all.length - 1 ? `${s}_` : s])}</b>
                </div>
                <span className="fcap">{p.label}</span>
              </div>
            );
          })}
          {l.stubs.map((s, i) => { const [x, y] = port(s.at[0], s.at[1], s.out); return <span key={i} className={`fstub ${s.out ? "out" : "in"}`} style={s.out ? { left: x + 40, top: y } : { right: sheetW - x + 40, top: y }}>{s.other}</span>; })}
        </div>
      </div>
      <div className="ftools">
        <Key size="sm" kind="quiet" round icon="zoom-out" label="Zoom out" onClick={() => setZoom((z) => Math.max(0.25, z / 1.25))} />
        <Key size="sm" kind="quiet" round icon="zoom-in" label="Zoom in" onClick={() => setZoom((z) => Math.min(8, z * 1.25))} />
        <Key size="sm" kind="quiet" round icon="screen-full" label="Fit" onClick={() => { setZoom(1); box.current?.scrollTo(0, 0); }} />
        <span className="fzoom">{Math.round(k * 100)}%</span>
      </div>
    </div>
  );
}

