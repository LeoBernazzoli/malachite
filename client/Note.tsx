// A note: its properties (the front matter, time and author set by the app), then the body. Read shows
// it rendered with its cells runnable in place; Edit is the Markdown itself.
import { Icon, Key, RemoveKey, Spinner, loadMath, mathLoaded, type IconName, type MenuEntry } from "@paperboatlab/ui";
import { Editor, julia, python, type EditorSettings } from "@paperboatlab/ui/editor";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Cell, NoteData, Output, Props, Run } from "./api.ts";
import { renderer, type Resolve } from "./markdown.ts";
import { MenuChip } from "./MenuChip.tsx";

const PROPS: Record<string, [IconName, string]> = {
  created: ["calendar", "created"], author: ["person", "author"], project: ["symbol-namespace", "project"], kind: ["symbol-class", "kind"],
  status: ["pass", "status"], tags: ["tag", "tags"], run: ["pulse", "run"], sealed: ["lock", "sealed"],
};
const HIDE = new Set(["id", "title", "hash", "sealed_by"]);
/** "2026-11-17T14:03:00Z" as "2026-11-17 14:03 UTC"; anything else as written. */
const when = (v: string) => (/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?Z$/.test(v) ? `${v.slice(0, 10)} ${v.slice(11, 16)} UTC` : v);

function Properties({ props, intact }: { props: Props; intact?: boolean }) {
  const keys = Object.keys(props).filter((k) => !HIDE.has(k));
  if (!keys.length) return null;
  return (
    <dl className="props">
      {keys.map((k) => {
        const v = props[k];
        const [icon, label] = PROPS[k] ?? ["info", k];
        return [
          <dt key={`${k}-t`}><Icon name={icon} size={14} />{label}</dt>,
          <dd key={`${k}-d`}>
            {Array.isArray(v) ? v.map((x) => <span key={x} className="tg">{k === "tags" ? `#${x}` : x}</span>)
              : k === "kind" || k === "status" ? <span className="st">{v}</span>
              : k === "sealed" ? <><span className="v">{when(v)}</span><span className="auto">by {String(props.sealed_by ?? "")}{intact === false ? " · the body no longer matches its hash" : ""}</span></>
              : <span className="v">{when(v)}</span>}
            {(k === "created") && <span className="auto">set by Malachite</span>}
          </dd>,
        ];
      })}
    </dl>
  );
}

// the properties Malachite sets itself (they show, they don't edit), and the ones offered to add
const SYSTEM = new Set(["created", "author", "sealed"]);
const COMMON = ["kind", "status", "project", "tags", "due", "assignee"];
const today = () => new Date().toISOString().slice(0, 10);
export type AskFn = (title: string, value: string, ok: string, run: (v: string) => void) => void;

/** Live's properties: Read's table, editable. Every change is the note's front matter, rewritten. */
export function PropsEditor({ props, sealed, choices, ask, onChange }: {
  props: Props; sealed: boolean; choices: (key: string) => string[]; ask: AskFn; onChange: (next: Props) => void;
}) {
  const keys = Object.keys(props).filter((k) => !HIDE.has(k));
  const set = (k: string, v: string | string[]) => {
    const n = { ...props };
    if (v === "" || (Array.isArray(v) && !v.length)) delete n[k]; else n[k] = v;
    onChange(n);
  };
  const add = (k: string) => {
    if (k === "tags") return ask("Add a tag", "", "Add", (t) => set("tags", [t.replace(/^#/, "")]));
    if (k === "due") return set("due", today());
    const known = choices(k);
    if (known.length && (k === "kind" || k === "status")) return set(k, known[0]);
    ask(`Set ${k}`, "", "Set", (v) => set(k, v));
  };
  const other = () => ask("Add a property", "", "Add", (line) => {
    const m = /^\s*([A-Za-z_][\w-]*)\s*[:=]?\s*(.*)$/.exec(line);
    if (m && !HIDE.has(m[1]) && !SYSTEM.has(m[1])) set(m[1], m[2].trim() || today());
  });
  return (
    <dl className="props editable">
      {keys.map((k) => {
        const v = props[k], [icon, label] = PROPS[k] ?? ["info", k], fixed = sealed || SYSTEM.has(k);
        const rm = !fixed && <span className="prm"><RemoveKey label={`Remove ${k}`} onClick={() => set(k, "")} /></span>;
        return [
          <dt key={`${k}-t`}><Icon name={icon} size={14} />{label}</dt>,
          <dd key={`${k}-d`}>
            {fixed ? (Array.isArray(v) ? v.map((x) => <span key={x} className="tg">{x}</span>) : <span className="v">{when(v)}</span>)
              : Array.isArray(v) ? <>
                  {v.map((x) => <span key={x} className="tg">{k === "tags" ? `#${x}` : x}<RemoveKey label={`Remove ${x}`} onClick={() => set(k, v.filter((y) => y !== x))} /></span>)}
                  <button type="button" className="tg add" onClick={() => ask(k === "tags" ? "Add a tag" : `Add to ${k}`, "", "Add", (t) => set(k, [...v, t.replace(/^#/, "")]))}>+</button>
                </>
              : k === "kind" || k === "status" ? <MenuChip label={`Set ${k}`} className="st pick" menu={[
                  ...[...new Set([...choices(k), v])].map((x): MenuEntry => ({ id: x, label: x, checked: x === v, run: () => set(k, x) })),
                  "-", { id: "other", label: "Other…", run: () => ask(`Set ${k}`, v, "Set", (x) => set(k, x)) },
                ]}>{v}<Icon name="chevron-down" size={10} /></MenuChip>
              : <input key={v} className="pv" defaultValue={v} aria-label={k} type={/^\d{4}-\d\d-\d\d$/.test(v) ? "date" : "text"}
                  onBlur={(e) => e.target.value !== v && set(k, e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />}
            {k === "created" && <span className="auto">set by Malachite</span>}
            {rm}
          </dd>,
        ];
      })}
      {!sealed && <dd className="padd"><MenuChip label="Add a property" className="chip add" menu={[
        ...COMMON.filter((k) => !(k in props)).map((k): MenuEntry => ({ id: k, label: k, run: () => add(k) })),
        "-", { id: "other", label: "Other…", run: other },
      ]}>Add property</MenuChip></dd>}
    </dl>
  );
}

function Out({ o }: { o: Output }) {
  if (o.type === "stream") return <pre className={`stream ${o.name}`}>{o.text}</pre>;
  if (o.type === "error") return <pre className="err"><b>{o.error.type ? `${o.error.type}: ` : ""}{o.error.message}</b>{o.error.traceback ? `\n${o.error.traceback}` : ""}</pre>;
  const d = o.data;
  // a picture shows itself; HTML from a runtime is not trusted in the page, its text stands in
  if (d["image/png"]) return <div className="screen"><img alt={d["text/plain"] ?? "image"} src={`data:image/png;base64,${d["image/png"]}`} /></div>;
  if (d["image/svg+xml"]) return <div className="screen paper pb-paper-light"><img alt={d["text/plain"] ?? "image"} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(d["image/svg+xml"])}`} /></div>;
  return <pre className="val">{d["text/plain"] ?? ""}</pre>;
}

export type CodeLook = { settings: EditorSettings; appTheme: "light" | "dark" };

export function CellView({ cell, n, run, sealed, look, onRun, onStop }: { cell: Cell; n: number | string; run?: Run; sealed: boolean; look: CodeLook; onRun: () => void; onStop: () => void }) {
  const busy = run?.state === "running" || run?.state === "queued";
  return (
    <div className={`cell${busy ? " run" : ""}`}>
      <div className="chd">
        <span className="tag">{cell.lang}</span><span>[{n}]</span>
        {run?.state === "running" && <span className="runs"><Spinner size={12} /> running</span>}
        {run?.state === "queued" && <span>queued</span>}
        {run?.state === "skipped" && <span title="Run all stopped at a cell before this one">skipped</span>}
        {run?.ms !== undefined && !busy && <span title={run.ran}>· {run.ms < 1000 ? `${run.ms} ms` : `${(run.ms / 1000).toFixed(1)} s`} · {run.ran ? new Date(run.ran).toTimeString().slice(0, 5) : ""}</span>}
        <span className="row-end">
          {busy ? <Key size="sm" icon="debug-stop" onClick={onStop} title="Stop (restarts the session if it doesn't stop)">Stop</Key>
            : <Key size="sm" kind="quiet" icon="play" onClick={onRun} disabled={sealed} title={sealed ? "A sealed note's cells keep their outputs" : "Run in the hub's session"}>Run</Key>}
        </span>
      </div>
      <div className="code"><Editor value={cell.code} language={cell.lang === "julia" ? julia : python} settings={look.settings} appTheme={look.appTheme} readOnly ariaLabel={`Cell ${n}, ${cell.lang}`} /></div>
      {run && run.outputs.length > 0 && <div className={`out${busy ? " prev" : ""}`}>{run.outputs.map((o, i) => <Out key={i} o={o} />)}</div>}
      {run?.runtime && !busy && <div className="ofoot">{run.runtime.name} {run.runtime.version} · {run.runtime.backend}{run.state === "failed" ? " · failed" : ""}</div>}
    </div>
  );
}

const hhmm = (iso?: string) => (iso ? new Date(iso).toTimeString().slice(0, 5) : "");
/** A run card's state: a run of its file as it is (fresh), of an older text of it (stale), none, or failed; `good`, under
 *  a failed or a running one, the last run that worked (the server keeps it, malachite#91). */
export function cardState(cell: Cell, runs: Record<string, Run>, saved: Record<string, Run>): { run?: Run; good?: Run; state: "fresh" | "stale" | "never" | "error" | "busy" } {
  const live = runs[cell.hash], run = (live?.state === "skipped" && saved[cell.hash]) || live || saved[cell.hash];   // a Run all that skipped it: what it had
  const mine = [...Object.values(runs), ...Object.values(saved)].filter((r) => r !== run && r.file === cell.file).sort((a, b) => (b.ran ?? "").localeCompare(a.ran ?? ""));
  const good = mine.find((r) => r.state === "done");
  if (run?.state === "running" || run?.state === "queued") return { run, good, state: "busy" };
  if (run && run.state !== "skipped") return run.state === "failed" ? { run, good, state: "error" } : { run, state: "fresh" };
  const old = mine.find((r) => r.state === "done" || r.state === "failed");
  return old ? { run: old, state: "stale" } : run ? { run, state: "never" } : { state: "never" };
}

export type CardActs = { run: (c: Cell) => void; stop: (c: Cell) => void; open: (path: string) => void; clear: (c: Cell) => void };
const took = (r: Run) => (r.ms === undefined ? "" : r.ms < 1000 ? `${r.ms} ms` : `${(r.ms / 1000).toFixed(1)} s`);
const day = (t?: number | string) => (t === undefined ? "" : new Date(t).toDateString() === new Date().toDateString() ? hhmm(new Date(t).toISOString()) : new Date(t).toISOString().slice(0, 16).replace("T", " "));

/** A `.jl` or `.py` file the note embeds (malachite#91): its path (Open), its language, its source folded, Run
 *  (Ctrl Enter, Note › Run all too), and its output below, kept against the file's text: fresh, stale once the
 *  file changed (a banner says when, and Rerun), never run, or failed (the last good result kept under the error).
 *  A file over the server's limit is a card that says so. In an example it runs, and its output stays outside it. */
export function RunCard({ cell, runs, saved, sealed, look, acts }: { cell: Cell; runs: Record<string, Run>; saved: Record<string, Run>; sealed: boolean; look: CodeLook; acts: CardActs }) {
  const [src, setSrc] = useState(false);
  const { run, good, state } = cardState(cell, runs, saved), file = cell.file!, name = file.slice(file.lastIndexOf("/") + 1);
  const busy = state === "busy", lines = cell.code.replace(/\n$/, "").split("\n").length, again = state === "stale" || state === "error";
  const go = () => { if (!sealed && !cell.big) acts.run(cell); };
  const pill = { fresh: <>cached · {hhmm(run?.ran)}</>, stale: <><Icon name="warning" size={12} />stale · file changed</>, never: <>not run</>,
    error: <><Icon name="error" size={12} />failed · {hhmm(run?.ran)}</>, busy: <><Spinner size={12} />{run?.state === "queued" ? "queued" : "running"}</> }[state];
  const why = { fresh: "Kept against the file's text: the note opens with it", stale: "The file changed since this run: Rerun", never: "Not run yet", error: "The last run failed", busy: "" }[state];
  const shown = busy && !run?.outputs.length ? good : run;   // while it runs, the last result stays, dimmed, until output comes
  const head = (
    <div className="chd">
      <Icon name="file-code" size={14} />
      <button type="button" className="rpath" title="Open the file" onClick={() => acts.open(file)}>{file}</button>
      <span className="tag"><Icon name={cell.lang === "julia" ? "lang-julia" : "lang-python"} size={12} /> {cell.lang}</span>
      {cell.big ? <span className="rstate big">too big</span> : <span className={`rstate ${state}`} title={why}>{pill}</span>}
      <span className="row-end">
        {cell.big ? null : busy ? <Key size="sm" icon="debug-stop" onClick={() => acts.stop(cell)} title="Stop (restarts the session if it doesn't stop)">Stop</Key>
          : <Key size="sm" kind="quiet" icon="play" shortcut="Ctrl Enter" onClick={go} disabled={sealed} title={sealed ? "A sealed note's cards keep their outputs" : "Run the file in the hub's session"}>{again ? "Rerun" : "Run"}</Key>}
        <Key size="sm" kind="quiet" round icon="link-external" label="Open the file" onClick={() => acts.open(file)} />
        <MenuChip label={`${file} actions`} title={`${file} actions`} className="key sm quiet round" menu={[
          { id: "open", label: "Open", icon: "link-external", run: () => acts.open(file) },
          { id: "copy", label: "Copy path", icon: "copy", run: () => { navigator.clipboard?.writeText(file).catch(() => {}); } },
          "-",
          { id: "rerun", label: "Rerun", icon: "play", shortcut: "Ctrl Enter", disabled: sealed || busy || !!cell.big, run: go },
          { id: "clear", label: "Clear output", icon: "circle-slash", disabled: sealed || busy || state === "never", run: () => acts.clear(cell) },
        ]}><Icon name="kebab-vertical" size={14} /></MenuChip>
      </span>
    </div>
  );
  if (cell.big) return (
    <div className="cell runcard big" role="group" aria-label={`Run card ${file}`}>
      {head}
      <div className="rnever"><b>Too big to run in a note</b><span>{name} is {(cell.big / 1e6).toFixed(1)} MB; a run card reads files up to 1 MB. Open it to read it, or run it where it lives (Julix, a terminal).</span></div>
    </div>
  );
  return (
    <div className={`cell runcard ${state}${busy ? " run" : ""}`} role="group" aria-label={`Run card ${file}`}
      onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); go(); } }}>
      {head}
      <button type="button" className="rsrc" aria-expanded={src} onClick={() => setSrc((o) => !o)}>
        <Icon name={src ? "chevron-down" : "chevron-right"} size={12} /><b>Source</b> {lines} {lines === 1 ? "line" : "lines"}<span className="row-end">{cell.hash.slice(0, 7)}</span>
      </button>
      {src && <div className="code"><Editor value={cell.code} language={cell.lang === "julia" ? julia : python} settings={look.settings} appTheme={look.appTheme} readOnly ariaLabel={`${file}, ${cell.lang}`} /></div>}
      {state === "stale" && run && <div className="nudge" role="status"><Icon name="warning" size={14} />
        <span><b>{name} changed</b>{cell.mtime ? ` at ${day(cell.mtime)}` : ""}, after this ran. The output below is from {day(run.ran)}.</span>
        <code>{run.hash.slice(0, 7)} → {cell.hash.slice(0, 7)}</code>
        <span className="row-end"><Key size="sm" kind="primary" icon="play" shortcut="Ctrl Enter" onClick={go} disabled={sealed}>Rerun</Key></span></div>}
      {state === "never" && <div className="rnever"><b>Not run yet</b><span>Run it to see its output here. Malachite keeps the result against the file's text, so the note opens with it next time and knows when the file has changed.</span>
        <Key size="sm" icon="play" shortcut="Ctrl Enter" onClick={go} disabled={sealed}>Run</Key></div>}
      {shown && shown.outputs.length > 0 && <div className={`out${busy || state === "stale" ? " prev" : ""}`}>{shown.outputs.map((o, i) => <Out key={i} o={o} />)}</div>}
      {state === "error" && good && <>
        <div className="olabel">the last good result ({day(good.ran)}, {good.hash.slice(0, 7)}) is kept: Clear output forgets it</div>
        <div className="out prev">{good.outputs.map((o, i) => <Out key={i} o={o} />)}</div>
      </>}
      {run?.runtime && !busy && <div className="ofoot">{run.runtime.name} {run.runtime.version} · {run.runtime.backend}{run.ms !== undefined ? ` · ran ${day(run.ran)} · ${took(run)}` : ""}</div>}
    </div>
  );
}

/** The body split into Markdown and cells, in order (a run card is drawn where its embed is, in the Markdown). */
function segments(body: string, cells: Cell[]) {
  const lines = body.split("\n"), out: ({ md: string } | { cell: Cell; n: number })[] = [];
  let at = 0;
  cells.filter((c) => !c.file).forEach((c, i) => {
    out.push({ md: lines.slice(at, c.line).join("\n") });
    out.push({ cell: c, n: i + 1 });
    let j = c.line + 1;
    while (j < lines.length && !/^(`{3,}|~{3,})\s*$/.test(lines[j])) j++;   // the closing fence (server/note.ts)
    at = j + 1;
  });
  out.push({ md: lines.slice(at).join("\n") });
  return out;
}

export function ReadView({ note, runs, resolve, look, onLink, onRun, onStop, media, embed, card, create }: {
  note: NoteData; runs: Record<string, Run>; resolve: Resolve; look: CodeLook;
  /** `missing`: not written yet (`target` is where Create puts it); `embed`: drawn in place once it is. */
  onLink: (target: string, missing: boolean, embed?: boolean) => void; onRun: (c: Cell) => void; onStop: (c: Cell) => void;
  /** A run card's Open and Clear output. */
  card: Pick<CardActs, "open" | "clear">;
  /** A link to a file not written yet offers Create (not in an example). */
  create: boolean;
  /** A picture, a video or a sound the Markdown embeds (markdown.ts leaves a slot for it). */
  media: (path: string, alt: string) => ReactNode;
  /** A file of another kind the Markdown embeds, or its `#part`: a flow (FlowCard), a note, a CSV, a Modelica class (Embeds). */
  embed: (path: string, part?: string) => ReactNode;
}) {
  const doc = useRef<HTMLElement>(null), [slots, setSlots] = useState<HTMLElement[]>([]);
  // the slots of the HTML just rendered: a new body makes new ones
  useLayoutEffect(() => {
    const found = [...(doc.current?.querySelectorAll<HTMLElement>(".media-slot, .run-slot, .file-slot") ?? [])];
    setSlots((s) => (s.length === found.length && s.every((x, i) => x === found[i]) ? s : found));
  });
  const md = useMemo(() => renderer(resolve, note.path, create), [resolve, note.path, create]);
  const parts = useMemo(() => segments(note.body, note.cells), [note.body, note.cells]);
  // KaTeX comes with the first note that has math (the kit loads it then): the text waits for it rather than
  // show the TeX as written for a moment
  const [math, setMath] = useState(mathLoaded), waiting = !math && note.body.includes("$");
  useEffect(() => {
    if (!waiting) return;
    let live = true;
    loadMath().then(() => live && setMath(true), () => live && setMath(true));   // failed to load: the TeX as written
    return () => { live = false; };
  }, [waiting]);
  const click = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>("[data-wl]");
    if (a) { e.preventDefault(); onLink(a.dataset.wl!, a.classList.contains("miss"), a.classList.contains("embed-card")); }
  };
  return (
    <article ref={doc} className="doc" onClick={click}>
      <Properties props={note.props} intact={note.intact} />
      {parts.map((p, i) => "md" in p
        ? <div key={i} dangerouslySetInnerHTML={{ __html: waiting ? "" : md(p.md) }} />
        : <CellView key={`${i}-${p.cell.hash}`} cell={p.cell} n={p.n} run={runs[p.cell.hash] ?? note.outputs[p.cell.hash]} sealed={note.sealed} look={look} onRun={() => onRun(p.cell)} onStop={() => onStop(p.cell)} />)}
      {slots.map((el, i) => {
        if (el.classList.contains("file-slot")) return createPortal(embed(el.dataset.path!, el.dataset.part || undefined), el, `f${i}`);
        if (!el.classList.contains("run-slot")) return createPortal(media(el.dataset.path!, el.dataset.alt ?? ""), el, `m${i}`);
        const c = note.cells.find((x) => x.file === el.dataset.path);
        return c && createPortal(<RunCard cell={c} runs={runs} saved={note.outputs} sealed={note.sealed} look={look} acts={{ ...card, run: onRun, stop: onStop }} />, el, `r${i}-${c.hash}`);
      })}
    </article>
  );
}
