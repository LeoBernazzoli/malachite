// Live's table (malachite#64): a GFM pipe table drawn as a grid in the note's editor, edited in place. A block
// widget over the table's lines (a field, as block decorations must be); every edit writes the table back as an
// aligned pipe table (table.ts) through the editor, as the smallest change, so Ctrl Z is the editor's history.
// A note the editor can't change (an example, a sealed note) draws the grid plainly: no toolbar, no inputs.
import { redo, undo } from "@codemirror/commands";
import { StateField, type EditorState, type Extension } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";
import { Key, Menu, type MenuEntry } from "@paperboatlab/ui";
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as T from "./table.ts";

export type TableOptions = {
  /** A cell's Markdown as HTML (links, code, emphasis), for the cells not being typed in. */
  inline: (md: string) => string;
  /** A toast (a paste, a copy) or why the table can't be edited. */
  say: (title: string, detail?: string) => void;
  /** Why the note can't be changed (an example), for a click on its table. */
  locked: () => string | undefined;
};

type Cur = { r: number; c: number };
/** A cell to focus once its table is drawn (a table just inserted, a grid drawn again after an edit). */
const wanted = new WeakMap<EditorView, { from: number; cur: Cur }>();
export const focusTable = (view: EditorView, from: number, cur: Cur) => wanted.set(view, { from, cur });

/** The table's text into the editor, as the smallest change, so the caret and the history map through it. */
/** `event`: a key typed in a cell is "input.type.table", which CodeMirror's history joins like typed text; a row,
 *  a column, a sort or a paste is one step of its own. */
export function write(view: EditorView, from: number, old: string, next: string, event = "input.table") {
  if (old === next) return;
  let a = 0, b = 0;
  while (a < old.length && a < next.length && old[a] === next[a]) a++;
  while (b < old.length - a && b < next.length - a && old[old.length - 1 - b] === next[next.length - 1 - b]) b++;
  view.dispatch({ changes: { from: from + a, to: from + old.length - b, insert: next.slice(a, next.length - b) }, userEvent: event });
}

function Grid({ text, view, el, o }: { text: string; view: EditorView; el: HTMLElement; o: TableOptions }) {
  const t = T.parseTable(text.split("\n")), ro = view.state.readOnly;
  const [cur, setCur] = useState<Cur | null>(null);
  const [draft, setDraft] = useState("");
  const [menu, setMenu] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ c: number; w: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const textRef = useRef(text);
  textRef.current = text;
  const from = () => view.posAtDOM(el);

  /** The grid written back, then the cell `next` focused (in this widget, or the one the editor draws again). */
  const commit = (n: T.Table, next: Cur | null = cur, event?: string) => {
    const at = from();
    if (next) focusTable(view, at, next);
    write(view, at, textRef.current, T.formatTable(n), event);
    if (next) { setCur(next); setDraft(T.getCell(n, next.r, next.c)); }
  };
  const go = (next: Cur, n = t) => { setCur(next); setDraft(T.getCell(n, next.r, next.c)); setMenu(null); focusTable(view, from(), next); };
  // the cell asked for (an insert, a grid drawn again) takes the focus
  useLayoutEffect(() => {
    const w = wanted.get(view);
    if (w && w.from === from()) {
      wanted.delete(view);
      if (!cur || cur.r !== w.cur.r || cur.c !== w.cur.c) { setCur(w.cur); setDraft(T.getCell(t, w.cur.r, w.cur.c)); }
    }
    if (cur && document.activeElement !== input.current) input.current?.focus();
  });
  // the text changed under the cell (Ctrl Z): the cell is still in the table, and shows what the table holds
  if (cur && (cur.r >= t.rows.length || cur.c >= t.head.length)) setCur({ r: Math.min(cur.r, t.rows.length - 1), c: Math.min(cur.c, t.head.length - 1) });
  const held = cur ? T.getCell(t, cur.r, cur.c) : "";
  if (cur && held !== draft.trim() && held !== draft.replace(/[\r\n]+/g, " ").trim()) setDraft(held);

  const top = t.header ? -1 : 0, R = t.rows.length, C = t.head.length;
  const step = (dr: number, dc: number) => {
    if (!cur) return;
    let { r, c } = cur;
    if (dc) { c += dc; if (c >= C) { c = 0; r++; } if (c < 0) { c = C - 1; r--; } } else r += dr;
    if (r < top) return;
    if (r >= R) { if (dr < 0) return; commit(T.insertRow(t, R), { r, c }); return; }   // Tab past the last cell, Enter on the last row: a row more
    go({ r, c });
  };
  const leave = () => {
    const end = from() + textRef.current.length;
    setCur(null); setMenu(null);
    view.dispatch({ selection: { anchor: Math.min(end + 1, view.state.doc.length) } });
    view.focus();
  };
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (e.key === "Tab") step(0, e.shiftKey ? -1 : 1);
    else if (e.key === "Enter") step(1, 0);
    else if (e.key === "ArrowDown" && !e.shiftKey) step(1, 0);
    else if (e.key === "ArrowUp" && !e.shiftKey) step(-1, 0);
    else if (e.key === "Escape") leave();
    else if (mod && k === "z") { if (cur) focusTable(view, from(), cur); (e.shiftKey ? redo : undo)(view); }
    else if (mod && k === "y") { if (cur) focusTable(view, from(), cur); redo(view); }
    else if (mod && k === "s") return;   // the note's Save, from the window
    else { if (!mod) e.stopPropagation(); return; }   // typing stays in the cell; Ctrl K, Ctrl S reach the window
    e.preventDefault(); e.stopPropagation();
  };

  const col = cur?.c ?? 0;
  const colMenu = (c: number): MenuEntry[] => [
    { id: "asc", label: "Sort A–Z, 1–9", icon: "sort-precedence", run: () => commit(T.sortBy(t, c, 1), { r: top, c }) },
    { id: "desc", label: "Sort Z–A, 9–1", icon: "sort-precedence", run: () => commit(T.sortBy(t, c, -1), { r: top, c }) },
    "-",
    { id: "l", label: "Align left", shortcut: ":---", checked: t.align[c] === "l", run: () => commit(T.align(t, c, t.align[c] === "l" ? "" : "l")) },
    { id: "c", label: "Center", shortcut: ":---:", checked: t.align[c] === "c", run: () => commit(T.align(t, c, "c")) },
    { id: "r", label: "Align right", shortcut: "---:", checked: t.align[c] === "r", run: () => commit(T.align(t, c, "r")) },
    "-",
    { id: "left", label: "Insert a column left", icon: "add", run: () => commit(T.insertCol(t, c), { r: top, c }) },
    { id: "right", label: "Insert a column right", icon: "add", run: () => commit(T.insertCol(t, c + 1), { r: top, c: c + 1 }) },
    { id: "del", label: "Delete the column", icon: "trash", disabled: C < 2, why: "The only column", run: () => commit(T.deleteCol(t, c), { r: cur?.r ?? top, c: Math.min(c, C - 2) }) },
    ...(t.width[c] ? ["-" as const, { id: "fit", label: "Width: fit the text", run: () => commit(T.setWidth(t, c, 0)) }] : []),
  ];
  const r0 = cur?.r ?? top;
  // a column's edge dragged: its width in characters, kept in the comment after the table
  const resize = (e: RPointerEvent, c: number) => {
    e.preventDefault(); e.stopPropagation();
    const ce = (e.currentTarget as HTMLElement).parentElement!.querySelector<HTMLElement>(".ce")!, cs = getComputedStyle(ce);
    const m = document.createElement("span"); m.style.font = cs.font; m.textContent = "0".repeat(20); document.body.appendChild(m);
    const ch = m.getBoundingClientRect().width / 20; m.remove();
    const x0 = e.clientX, w0 = ce.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    let w = t.width[c] || Math.round(w0 / ch);
    const mv = (ev: PointerEvent) => { w = Math.max(3, Math.round((w0 + ev.clientX - x0) / ch)); setDrag({ c, w }); };
    const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); setDrag(null); commit(T.setWidth(t, c, w), cur); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  };
  const width = (c: number) => (drag?.c === c ? drag.w : t.width[c]) || undefined;
  const AL = { "": undefined, l: "left", c: "center", r: "right" } as const;

  const cell = (r: number, c: number) => {
    const Tag = r < 0 ? "th" : "td", me = cur?.r === r && cur.c === c, s = T.getCell(t, r, c);
    return (
      <Tag key={c} className={[me && "tg-cur", cur && cur.c === c && "tg-col"].filter(Boolean).join(" ") || undefined} style={{ textAlign: AL[t.align[c]] }}
        onMouseDown={(e) => { if (ro) { e.preventDefault(); const why = o.locked(); o.say(why ? "The table reads as it is" : "The note is sealed", why ?? "its body is frozen"); return; } if (!me && !(e.target as HTMLElement).closest(".tmenu, .rsz, .cmk")) { e.preventDefault(); go({ r, c }); } }}>
        {me && !ro
          ? <input ref={input} className="ce" value={draft} spellCheck={false} aria-label={`${r < 0 ? "Header" : `Row ${r + 1}`}, column ${c + 1}`} style={{ width: width(c) ? `${width(c)}ch` : `${Math.max(2, [...draft].length + 1)}ch` }}
            onChange={(e) => { setDraft(e.target.value); commit(T.setCell(t, r, c, e.target.value), cur, "input.type.table"); }}
            onKeyDown={keys}
            onPaste={(e) => {
              const g = T.tsv(e.clipboardData.getData("text/plain"));
              if (!g) return;
              e.preventDefault();
              const p = T.paste(t, r, c, g), w = Math.max(...g.map((x) => x.length));
              commit(p.table, { r: r + g.length - 1, c: c + w - 1 });
              o.say(`Pasted ${g.length} × ${w} from the clipboard`, [p.rows && `${p.rows} row${p.rows > 1 ? "s" : ""} added`, p.cols && `${p.cols} column${p.cols > 1 ? "s" : ""} added`, "Ctrl Z undoes it"].filter(Boolean).join(" · "));
            }} />
          : <div className="ce" style={{ width: width(c) ? `${width(c)}ch` : undefined }} dangerouslySetInnerHTML={{ __html: s ? o.inline(s) : "" }} />}
        {r < 0 && !ro && <>
          <button type="button" className="cmk" aria-label={`Column ${c + 1}: sort, align, insert, delete`} title="Column: sort, align, insert, delete"
            onMouseDown={(e) => e.preventDefault()} onClick={() => setMenu(menu === c ? null : c)}>⌄</button>
          <span className="rsz" title="Drag to resize the column" onPointerDown={(e) => resize(e, c)} />
          {menu === c && <div className="tmenu" onMouseDown={(e) => e.preventDefault()}><Menu label={`Column ${c + 1}`} items={colMenu(c)} onClose={() => setMenu(null)} /></div>}
        </>}
      </Tag>
    );
  };

  return (
    <div className={`tbw${ro ? "" : " ed"}${cur ? " on" : ""}`}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null) && !wanted.has(view)) { setCur(null); setMenu(null); } }}>
      {cur && !ro && (
        <TableBar t={t} cur={{ r: r0, c: col }} commit={commit} say={o.say} hint="Tab · Shift Tab · Enter · Esc"
          remove={() => { const at = from(), end = Math.min(at + textRef.current.length + 1, view.state.doc.length); setCur(null); view.dispatch({ changes: { from: at, to: end }, userEvent: "delete.table" }); view.focus(); }} />
      )}
      <table className={`gt${ro ? "" : " ed"}`}>
        {t.header && <thead><tr>{t.head.map((_, c) => cell(-1, c))}</tr></thead>}
        <tbody>{t.rows.map((row, r) => <tr key={r}>{row.map((_, c) => cell(r, c))}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** The toolbar over a table while a cell has the focus (Live's grid, Edit's text): its size, a row or a column
 *  more, the column's alignment, sort (again: reversed), the header, and ⋮ (rows, columns, a copy, delete). */
export function TableBar({ t, cur, commit, remove, say, hint }: { t: T.Table; cur: Cur; commit: (n: T.Table, next?: Cur) => void; remove: () => void; say: TableOptions["say"]; hint: string }) {
  const [more, setMore] = useState(false);
  const R = t.rows.length, C = t.head.length, top = t.header ? -1 : 0, r0 = Math.min(cur.r, R - 1), col = Math.min(cur.c, C - 1);
  const asc = JSON.stringify(T.sortBy(t, col, 1).rows) === JSON.stringify(t.rows) && JSON.stringify(T.sortBy(t, col, -1).rows) !== JSON.stringify(t.rows);
  const items: MenuEntry[] = [
    { id: "above", label: "Insert a row above", icon: "arrow-up", run: () => commit(T.insertRow(t, Math.max(r0, 0)), { r: Math.max(r0, 0), c: col }) },
    { id: "below", label: "Insert a row below", icon: "arrow-down", run: () => commit(T.insertRow(t, r0 + 1), { r: r0 + 1, c: col }) },
    { id: "delrow", label: "Delete the row", icon: "trash", disabled: r0 < 0 || R < 2, why: r0 < 0 ? "The header" : "The only row", run: () => commit(T.deleteRow(t, r0), { r: Math.min(r0, R - 2), c: col }) },
    "-",
    { id: "left", label: "Insert a column left", icon: "add", run: () => commit(T.insertCol(t, col), { r: r0, c: col }) },
    { id: "right", label: "Insert a column right", icon: "add", run: () => commit(T.insertCol(t, col + 1), { r: r0, c: col + 1 }) },
    { id: "delcol", label: "Delete the column", icon: "trash", disabled: C < 2, why: "The only column", run: () => commit(T.deleteCol(t, col), { r: r0, c: Math.min(col, C - 2) }) },
    "-",
    { id: "tsv", label: "Copy as tab-separated", icon: "copy", run: () => { void navigator.clipboard?.writeText(T.toTsv(t)).then(() => say(`Copied ${R + (t.header ? 1 : 0)} rows as tab-separated`, "paste them into a spreadsheet"), () => say("Couldn't copy")); } },
    { id: "deltable", label: "Delete the table", icon: "trash", run: () => { remove(); say("Deleted the table", "Ctrl Z brings it back"); } },
  ];
  const AL: [T.Align, string, string][] = [["l", "Left", "Align the column left  :---"], ["c", "Center", "Center the column  :---:"], ["r", "Right", "Align the column right  ---:"]];
  return (
    <div className="tbar" role="toolbar" aria-label="Table" onMouseDown={(e) => { if (!(e.target as HTMLElement).closest(".tmenu")) e.preventDefault(); }}>
      <span className="tsz">{R + 1} × {C}</span>
      <Key size="sm" kind="quiet" icon="add" title="Add a row below this one (Enter on the last row)" onClick={() => commit(T.insertRow(t, r0 + 1), { r: r0 + 1, c: col })}>Row</Key>
      <Key size="sm" kind="quiet" icon="add" title="Add a column right of this one" onClick={() => commit(T.insertCol(t, col + 1), { r: r0, c: col + 1 })}>Column</Key>
      <span className="tsep" />
      {AL.map(([a, label, title]) => <Key key={a} size="sm" kind="quiet" className={t.align[col] === a ? "on" : ""} aria-pressed={t.align[col] === a} title={title} onClick={() => commit(T.align(t, col, t.align[col] === a ? "" : a))}>{label}</Key>)}
      <span className="tsep" />
      <Key size="sm" kind="quiet" icon="sort-precedence" className={asc ? "on" : ""} title="Sort the rows by this column; again to reverse" onClick={() => commit(T.sortBy(t, col, asc ? -1 : 1), { r: top, c: col })}>{asc ? "Sort Z–A" : "Sort A–Z"}</Key>
      <Key size="sm" kind="quiet" className={t.header ? "on" : ""} aria-pressed={t.header} title="The first row is the header" onClick={() => commit(T.toggleHeader(t), { r: t.header ? Math.max(r0 + 1, 0) : Math.max(r0 - 1, -1), c: col })}>Header</Key>
      <span className="menuw">
        <Key size="sm" kind="quiet" icon="kebab-vertical" round label="More" onClick={() => setMore(!more)} />
        {more && <div className="tmenu"><Menu label="Table" items={items} onClose={() => setMore(false)} /></div>}
      </span>
      <span className="thint">{hint}</span>
    </div>
  );
}

const roots = new WeakMap<HTMLElement, Root>();
class GridWidget extends WidgetType {
  readonly text: string;
  readonly o: TableOptions;
  constructor(text: string, o: TableOptions) { super(); this.text = text; this.o = o; }
  eq(w: GridWidget) { return w.text === this.text; }
  private draw(el: HTMLElement, view: EditorView) { roots.get(el)!.render(<Grid text={this.text} view={view} el={el} o={this.o} />); }
  toDOM(view: EditorView) {
    const el = document.createElement("div");
    el.className = "cm-table";
    roots.set(el, createRoot(el));
    this.draw(el, view);
    return el;
  }
  // the same grid, its new text: the cell being typed in keeps the focus
  updateDOM(el: HTMLElement, view: EditorView) { if (!roots.has(el)) return false; this.draw(el, view); return true; }
  destroy(el: HTMLElement) { const r = roots.get(el); roots.delete(el); queueMicrotask(() => r?.unmount()); }
  ignoreEvent() { return true; }
}

function grids(state: EditorState, o: TableOptions): DecorationSet {
  const doc = state.doc, lines = doc.toString().split("\n");
  return Decoration.set(T.findTables(lines).map(({ from, to }) => {
    const a = doc.line(from + 1).from, b = doc.line(to + 1).to;
    return Decoration.replace({ block: true, widget: new GridWidget(state.sliceDoc(a, b), o) }).range(a, b);
  }));
}

/** Live's tables as grids (pass with the live preview, memoised). */
export function tableGrid(o: TableOptions): Extension {
  const field = StateField.define<DecorationSet>({
    create: (s) => grids(s, o),
    update: (d, tr) => (tr.docChanged ? grids(tr.state, o) : d),
    provide: (f) => [EditorView.decorations.from(f), EditorView.atomicRanges.of((v) => v.state.field(f))],
  });
  return field;
}

/** A new table on the line at `pos` (below it, unless it is blank), its first header cell focused. */
export function insertTable(view: EditorView, pos: number, rows = 3, cols = 3) {
  const line = view.state.doc.lineAt(pos), blank = !line.text.trim();
  const from = blank ? line.from : line.to, lead = blank ? "" : "\n\n", text = T.formatTable(T.newTable(rows, cols));
  const after = view.state.doc.length > (blank ? line.to : from) ? "" : "\n";
  focusTable(view, from + lead.length, { r: -1, c: 0 });
  view.dispatch({ changes: { from, to: blank ? line.to : from, insert: `${lead}${text}${after}` } });
}

/** The line's + menu's Table: a grid to pick the size from (rows with the header row, × columns), 3 × 4 at first. */
export function TableSize({ onPick }: { onPick: (rows: number, cols: number) => void }) {
  const [at, setAt] = useState({ r: 3, c: 4 });
  return (
    <div className="tsize" onMouseLeave={() => setAt({ r: 3, c: 4 })}>
      <div className="tsize-head"><b>Table</b><span>{at.r} × {at.c}</span><small>a header row and {at.r - 1} row{at.r === 2 ? "" : "s"}; pick the size</small></div>
      <div className="tgrid" role="grid" aria-label="Table size">
        {Array.from({ length: 30 }, (_, k) => {
          const r = Math.floor(k / 6) + 1, c = (k % 6) + 1;
          return <button key={k} type="button" className={r <= at.r && c <= at.c ? "on" : ""} aria-label={`${r} × ${c} table`} disabled={r < 2}
            onMouseEnter={() => r >= 2 && setAt({ r, c })} onFocus={() => r >= 2 && setAt({ r, c })} onClick={() => onPick(r, c)} />;
        })}
      </div>
    </div>
  );
}
