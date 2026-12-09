// A linked Simplicial file drawn in a note, read-only (malachite#103): `![[flows/x.psf]]` its flow, `![[x.pst]]` the
// station package (what it holds, its starter flow), `![[x.pss]]` a subsystem or story file as its block with its
// parameters (its mask), Expand to see inside (simplicial#235); `#name` one group, subsystem or story of any. Opened fitted
// to the card; zoom and drag to look closer. Nothing runs or changes here: Open in Simplicial does that.
import { formatBytes, Icon, Key, MenuKey } from "@paperboatlab/ui";
import { FlowPreview, GROUP_KIND as KIND, SubsystemPlate } from "@paperboatlab/ui/canvas";
import {
  graphProblem,
  parseFlow,
  parsePss,
  type FlowFile,
  type FlowFileGraph,
  type FlowFileGroup,
} from "@paperboatlab/ui/flowfile";
import { baseName } from "@paperboatlab/ui/workspace";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { api, type Station } from "./api.ts";
import { FileGlyph } from "./files.tsx";
import { blockOf, findPart, partName, trail, type SubsystemFile } from "./flow.ts";

export type FlowActs = {
  /** Simplicial, when it is installed: Open in it (an example: as the example), or in an example Copy to it too. */
  app?: { name: string; label: string };
  onApp: (copy: boolean) => void;
  /** Opens a file here (the path, the hub's flows on a station). */
  open: (p: string) => void;
};

const FLOW_MAX = 1 << 20;
const num = (v: unknown) => (typeof v === "number" ? String(+v.toFixed(4)) : JSON.stringify(v));
type Loaded =
  | { kind: "psf"; file: FlowFile }
  | { kind: "pss"; file: SubsystemFile }
  | { kind: "pst"; station: Station; problem: string | null }
  | { kind: "error"; why: string };

/** The card for `path` (a .psf or .pst), or for its part `part`; `version` reloads it when the file changes. */
export function FlowCard({
  path,
  part,
  version,
  size,
  example,
  acts,
}: {
  path: string;
  part?: string;
  version?: number;
  size?: number;
  example: boolean;
  acts: FlowActs;
}) {
  const [got, setGot] = useState<Loaded | null>(null);
  const [inside, setInside] = useState(false); // a .pss: its inside, else its block
  const pst = path.toLowerCase().endsWith(".pst"),
    pss = path.toLowerCase().endsWith(".pss");
  useEffect(() => {
    let live = true;
    const load: Promise<Loaded> = pst
      ? api.station(path).then((station) => ({
          kind: "pst" as const,
          station,
          problem: station.graph === undefined ? null : graphProblem(station.graph),
        }))
      : // as a run card: a flow file over 1 MB is named, never fetched or parsed (the size is the file listing's)
        size !== undefined && size > FLOW_MAX
        ? Promise.reject(new Error(`it is ${formatBytes(size)}; a note draws flow files up to 1 MB`))
        : fetch(api.raw(path, version)).then(async (r): Promise<Loaded> => {
            if (!r.ok) throw new Error(`it can't be read (${r.status})`);
            const text = await r.text();
            if (text.length > FLOW_MAX)
              throw new Error(`it is ${formatBytes(text.length)}; a note draws flow files up to 1 MB`);
            return pss
              ? { kind: "pss" as const, file: parsePss<SubsystemFile>(text) }
              : { kind: "psf" as const, file: parseFlow<FlowFile>(text) };
          });
    load.then(
      (x) => live && setGot(x),
      (e: Error) => live && setGot({ kind: "error", why: e.message }),
    );
    return () => {
      live = false;
    };
  }, [path, pst, pss, version, size]);

  const graph: FlowFileGraph | undefined =
    got?.kind === "psf" || got?.kind === "pss"
      ? got.file.flow
      : got?.kind === "pst" && !got.problem
        ? (got.station.graph as FlowFileGraph | undefined)
        : undefined;
  const found = part && graph ? findPart(graph, part) : part ? null : undefined;
  const scope = found && !Array.isArray(found) ? found : undefined;
  const name = part ? `${path}#${part}` : path;
  const keys = (
    <span className="row-end">
      {acts.app && (
        <Key
          size="sm"
          icon="link-external"
          onClick={() => acts.onApp(false)}
          title={`${acts.app.label} opens this ${example ? "example" : "hub"} and this file`}
        >
          Open in {acts.app.label}
        </Key>
      )}
      {acts.app && example && (
        <Key
          size="sm"
          icon="copy"
          onClick={() => acts.onApp(true)}
          title={`A copy in ${acts.app.label}'s own folder, outside the example`}
        >
          Copy to {acts.app.label}
        </Key>
      )}
      <MenuKey
        menu={`${baseName(path)} actions`}
        size="sm"
        kind="quiet"
        round
        icon="kebab-vertical"
        label={`${baseName(path)} actions`}
        align="end"
        items={[
          { id: "open", label: "Open here", icon: "link-external", run: () => acts.open(path) },
          {
            id: "copy",
            label: "Copy link",
            icon: "copy",
            run: () => {
              navigator.clipboard?.writeText(`![[${name}]]`).catch(() => {});
            },
          },
        ]}
      />
    </span>
  );
  const head = (tag: ReactNode, state?: ReactNode) => (
    <div className="chd">
      <FileGlyph path={path} size={14} />
      <button type="button" className="rpath" title={`Open ${path}`} onClick={() => acts.open(path)}>
        {part ? baseName(path) : path}
      </button>
      {scope &&
        trail(graph!, scope).map((g) => (
          <span key={g.id} className="fcrumb">
            <span aria-hidden="true">›</span>
            <b>{g.label ?? g.id}</b>
          </span>
        ))}
      {part && !scope && (
        <span className="fcrumb">
          <span aria-hidden="true">›</span>
          <b className="gone">{part}</b>
        </span>
      )}
      {tag && <span className="tag">{tag}</span>}
      {state}
      {keys}
    </div>
  );
  const card = (body: ReactNode, tag?: ReactNode, state?: ReactNode, bad = false) => (
    <div className={`cell runcard flowcard${bad ? " bad" : ""}`} role="group" aria-label={`Flow ${name}`}>
      {head(tag, state)}
      {body}
    </div>
  );
  const nudge = (text: ReactNode) => (
    <div className="nudge" role="status">
      <Icon name="warning" size={14} />
      <span>{text}</span>
    </div>
  );

  if (!got) return card(<div className="fwait">Reading {baseName(path)}…</div>);
  if (got.kind === "error")
    return card(
      nudge(
        <>
          Can't draw <b>{path}</b>: {got.why}.{acts.app ? ` ${acts.app.label} says the same when it opens it.` : ""}
        </>,
      ),
      undefined,
      <span className="rstate error">can't read</span>,
      true,
    );
  if (got.kind === "pst" && got.problem)
    return card(
      nudge(
        <>
          Can't draw the starter flow of <b>{path}</b>: it is damaged: <code>{got.problem}</code>.
        </>,
      ),
      "station",
      <span className="rstate error">can't read</span>,
      true,
    );

  if (part && !scope) {
    const all = graph?.groups ?? [];
    return card(
      <>
        {nudge(
          Array.isArray(found) ? (
            <>
              {found.length} parts of <b>{path}</b> are called “{part}”: name one by its id.
            </>
          ) : (
            <>
              <b>{path}</b> has no group, subsystem or story called “{part}”.
              {all.length ? " It has:" : graph ? " It has none." : " It has no flow."}
            </>
          ),
        )}
        {all.length > 0 && (
          <ul className="fnames" aria-label={`Parts of ${baseName(path)}`}>
            {all.map((g) => (
              <li key={g.id}>
                <b>{g.label ?? g.id}</b>{" "}
                <small>
                  {KIND[g.kind]} · #{partName(graph!, g)}
                </small>
              </li>
            ))}
          </ul>
        )}
      </>,
      undefined,
      <span className="rstate never">{Array.isArray(found) ? "names several" : "not found"}</span>,
      true,
    );
  }

  if (scope) {
    const secs = scope.kind === "story" ? scope.params?.seconds : undefined;
    return card(
      <>
        <FlowView graph={graph!} scope={scope} />
        <div className="ofoot">
          {got.kind === "psf"
            ? `on ${stationOf(got.file)} · `
            : got.kind === "pss"
              ? `${got.file.name} · `
              : `${got.kind === "pst" ? `${got.station.name} · ` : ""}`}
          {scope.nodes.length} of {graph!.nodes.length} blocks · dashed: wires to the rest of the flow · read-only
        </div>
      </>,
      `${KIND[scope.kind]}${typeof secs === "number" ? ` · ${secs ? `${secs} s` : "once"}` : ""}`,
    );
  }

  if (got.kind === "pss") {
    const f = got.file,
      needs = (f.toolkits ?? []).map((t) => `${t.name}${t.version ? ` ${t.version}` : ""}`);
    return card(
      <>
        {inside ? <FlowView graph={f.flow} /> : <SubsystemBlock file={f} />}
        {(f.params?.length ?? 0) > 0 && <Mask params={f.params!} />}
        <div className="ofoot">
          {f.note ? `${f.note} · ` : ""}
          {f.flow.nodes.length} blocks inside{needs.length ? ` · needs ${needs.join(", ")}` : ""} · read-only
          <Key size="sm" kind="quiet" onClick={() => setInside((x) => !x)}>
            {inside ? "Collapse" : "Expand"}
          </Key>
        </div>
      </>,
      `${KIND[f.kind]}${f.version ? ` · ${f.version}` : ""}`,
    );
  }

  if (got.kind === "psf") {
    const f = got.file,
      sets = Object.entries(f.overrides?.objects ?? {}).flatMap(([id, o]) =>
        Object.entries(o.props ?? {}).map(([k, v]) => `${id}.${k} = ${num(v)}`),
      );
    return card(
      <>
        <FlowView graph={f.flow} />
        <div className="ofoot">
          on {stationOf(f)} · {f.flow.nodes.length} blocks · {f.flow.edges.length} wires
          {sets.length ? ` · sets ${sets.join(", ")}` : ""} · read-only
        </div>
      </>,
      `${f.flow.flow ?? (f.flow.edges.some((e) => e.from[1] === "next") ? "step" : "signal")} flow`,
    );
  }

  const s = got.station;
  return card(
    <>
      <div className="fmeta">
        <span>
          <b>
            {s.name}
            {s.version ? ` ${s.version}` : ""}
          </b>
          {s.language ? ` ${s.language}` : ""}
        </span>
        {s.objects.length > 0 && (
          <span>
            <b>Objects</b>{" "}
            {s.objects.map((o, i) => (
              <span key={o.id}>
                {i ? ", " : ""}
                <code>{o.id}</code> {o.type}
              </span>
            ))}
          </span>
        )}
        {s.toolkits.length > 0 && (
          <span>
            <b>Toolkits</b> {s.toolkits.join(", ")}
          </span>
        )}
      </div>
      {graph ? (
        <>
          <div className="olabel">its starter flow</div>
          <FlowView graph={graph} />
        </>
      ) : (
        <div className="rnever">
          <b>No starter flow</b>
          <span>
            This station starts on an empty Flow.
            {s.flows.length
              ? ` The hub has ${s.flows.length === 1 ? "one flow" : `${s.flows.length} flows`} on ${s.name}:`
              : ""}
          </span>
        </div>
      )}
      {s.flows.length > 0 && !graph && (
        <div className="fflows">
          {s.flows.map((p) => (
            <button key={p} type="button" className="link" onClick={() => acts.open(p)}>
              <FileGlyph path={p} size={12} /> {p}
            </button>
          ))}
        </div>
      )}
      <div className="ofoot">{graph ? `${graph.nodes.length} blocks · ` : ""}read from the package, nothing runs</div>
    </>,
    "station",
  );
}

/** A subsystem file from outside, as a flow shows its block: its name, its ports by name. */
function SubsystemBlock({ file }: { file: SubsystemFile }) {
  return <SubsystemPlate label={file.label ?? file.name} kind={file.kind} {...blockOf(file)} />;
}

/** Its parameters, as an instance's card in Simplicial lists them: under their headings, a default, unit and limits. */
function Mask({ params }: { params: NonNullable<SubsystemFile["params"]> }) {
  return (
    <table className="pss-mask table dense" aria-label="Its parameters">
      <tbody>
        {params.map((p, i) => (
          <Fragment key={p.name}>
            {p.group && p.group !== params[i - 1]?.group && (
              <tr>
                <th colSpan={3}>{p.group}</th>
              </tr>
            )}
            <tr title={p.note}>
              <td>
                {p.label ?? p.name}
                {p.label && <small> {p.name}</small>}
              </td>
              <td>
                <code>{p.expr ?? (typeof p.value === "string" ? p.value : num(p.value))}</code>
                {p.unit ? ` ${p.unit}` : ""}
              </td>
              <td>
                {p.min !== undefined || p.max !== undefined
                  ? `${p.min ?? "−∞"} … ${p.max ?? "∞"}`
                  : p.options
                    ? p.options.join(" · ")
                    : ""}
              </td>
            </tr>
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}

const stationOf = (f: FlowFile) =>
  typeof f.station === "string" ? f.station : `${f.station.name}${f.station.version ? ` ${f.station.version}` : ""}`;

/** The flow (or its part), read-only: the kit's FlowPreview, and what the card says when it has no block. */
function FlowView({ graph, scope }: { graph: FlowFileGraph; scope?: FlowFileGroup }) {
  return (
    <FlowPreview
      graph={graph}
      scope={scope}
      empty={
        <div className="rnever">
          <b>Nothing to draw</b>
          <span>{scope ? "This part has no blocks." : "The flow has no blocks."}</span>
        </div>
      }
    />
  );
}
