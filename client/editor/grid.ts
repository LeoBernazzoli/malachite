// A table in place (malachite#147): Malachite's grid, its cells edited where they are, Tab to the next, Enter down
// a column (on the last row, a new row); while the caret is in it, the table toolbar Live has: the size, + Row,
// + Column, the column's alignment, delete the row or the column. On disk: table.ts's aligned GFM pipe table.
import { keymap } from "prosemirror-keymap";
import type { Node } from "prosemirror-model";
import { Plugin, TextSelection, type Command, type EditorState } from "prosemirror-state";
import { TableMap, addColumnAfter, addRowAfter, deleteColumn, deleteRow, goToNextCell, isInTable, selectedRect, tableEditing } from "prosemirror-tables";
import { Decoration, DecorationSet, type EditorView, type NodeView } from "prosemirror-view";
import { registerBlock } from "./blocks.ts";
import { schema } from "./markdown.ts";

const S = schema.nodes;
/** The table the caret is in: [its position, the node], or null. */
function tableAt(state: EditorState): [number, Node] | null {
  const $f = state.selection.$from;
  for (let d = $f.depth; d > 0; d--) if ($f.node(d).type === S.table) return [$f.before(d), $f.node(d)];
  return null;
}
/** The caret's column's alignment, set on every cell of the column (GFM aligns a column). */
const alignColumn = (a: string): Command => (state, dispatch) => {
  if (!isInTable(state)) return false;
  const rect = selectedRect(state), tr = state.tr;
  for (let r = 0; r < rect.map.height; r++) {
    const pos = rect.tableStart + rect.map.map[r * rect.map.width + rect.left], cell = state.doc.nodeAt(pos)!;
    tr.setNodeMarkup(pos, undefined, { ...cell.attrs, align: cell.attrs.align === a ? "" : a });
  }
  dispatch?.(tr);
  return true;
};
/** Enter in a cell: the cell below; on the last row, a new row first (Live's). */
const down: Command = (state, dispatch) => {
  if (!isInTable(state)) return false;
  const rect = selectedRect(state);
  let st = state, tr = state.tr;
  if (rect.bottom >= rect.map.height) { addRowAfter(state, (t) => { tr = t; }); st = state.apply(tr); }
  const r2 = selectedRect(st), map = TableMap.get(r2.table), cell = r2.tableStart + map.map[Math.min(rect.bottom, map.height - 1) * map.width + rect.left];
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, cell + 1 + st.doc.nodeAt(cell)!.content.size)));
  return true;
};
/** `a`, then `b`'s selection on the result, as one transaction: + Column puts the caret in the new column (Live's). */
const then = (a: Command, b: Command): Command => (state, dispatch) => {
  let tr = state.tr;
  if (!a(state, (t) => { tr = t; })) return false;
  b(state.apply(tr), (t) => { tr.setSelection(t.selection.map(tr.doc, t.mapping)); });
  dispatch?.(tr);
  return true;
};
const rowBelow: Command = (state, dispatch) => {
  const rect = selectedRect(state), map = rect.map, cell = rect.tableStart + map.map[Math.min(rect.bottom, map.height - 1) * map.width + rect.left];
  dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, cell + 1)));
  return true;
};
export const gridKeys = keymap({ Tab: goToNextCell(1), "Shift-Tab": goToNextCell(-1), Enter: down });
/** The table the caret is in shows its toolbar. */
export const gridPlugins = [tableEditing(), new Plugin({
  props: {
    decorations(state) {
      const at = tableAt(state);
      return at ? DecorationSet.create(state.doc, [Decoration.node(at[0], at[0] + at[1].nodeSize, {}, { gridOn: true })]) : DecorationSet.empty;
    },
  },
})];

const KEY = (label: string, title: string, run: Command, icon = "") => ({ label, title, run, icon });
export class GridView implements NodeView {
  dom: HTMLElement; contentDOM: HTMLElement; bar: HTMLElement; wrap: HTMLElement; node: Node; view: EditorView;
  constructor(node: Node, view: EditorView, _getPos: () => number | undefined, decorations: readonly Decoration[] = []) {
    this.node = node; this.view = view;
    this.dom = document.createElement("div"); this.dom.className = "cm-table pm-grid";
    this.wrap = document.createElement("div"); this.wrap.className = "tbw ed";
    this.bar = document.createElement("div"); this.bar.className = "tbar"; this.bar.contentEditable = "false"; this.bar.setAttribute("role", "toolbar"); this.bar.setAttribute("aria-label", "Table");
    this.bar.addEventListener("mousedown", (e) => e.preventDefault());   // the caret stays in its cell
    const table = document.createElement("table"); table.className = "gt ed";
    this.contentDOM = document.createElement("tbody"); table.appendChild(this.contentDOM);
    this.wrap.append(this.bar, table); this.dom.appendChild(this.wrap);
    this.draw(decorations);
  }
  draw(decorations: readonly Decoration[]) {
    const on = this.view.editable && decorations.some((d) => (d.spec as { gridOn?: boolean }).gridOn);
    this.wrap.classList.toggle("on", on);
    if (!on) { this.bar.replaceChildren(); return; }
    const st = this.view.state, rect = isInTable(st) ? selectedRect(st) : null, align = rect ? (st.doc.nodeAt(rect.tableStart + rect.map.map[rect.top * rect.map.width + rect.left])?.attrs.align as string) : "";
    const keys = [
      KEY("Row", "Add a row below this one (Enter on the last row)", then(addRowAfter, rowBelow), "+"),
      KEY("Column", "Add a column right of this one", then(addColumnAfter, goToNextCell(1)), "+"),
      null,
      KEY("Left", "Align the column left  :---", alignColumn("l")), KEY("Center", "Center the column  :---:", alignColumn("c")), KEY("Right", "Align the column right  ---:", alignColumn("r")),
      null,
      KEY("Row", "Delete this row", deleteRow, "×"), KEY("Column", "Delete this column", deleteColumn, "×"),
    ];
    const size = document.createElement("span"); size.className = "tsz"; size.textContent = `${this.node.childCount} × ${this.node.firstChild?.childCount ?? 0}`;
    this.bar.replaceChildren(size, ...keys.map((k) => {
      if (!k) { const s = document.createElement("span"); s.className = "sep"; return s; }
      const b = document.createElement("button");
      b.type = "button"; b.className = "key quiet sm"; b.title = k.title; b.textContent = `${k.icon ? `${k.icon} ` : ""}${k.label}`;
      if (["Left", "Center", "Right"].includes(k.label)) b.setAttribute("aria-pressed", String(align === k.label[0].toLowerCase()));
      b.onclick = () => { k.run(this.view.state, (tr) => this.view.dispatch(tr)); this.view.focus(); };
      return b;
    }));
  }
  update(node: Node, decorations: readonly Decoration[]) {
    if (node.type !== S.table) return false;
    this.node = node; this.draw(decorations);
    return true;
  }
  ignoreMutation(m: { target: globalThis.Node; type: string }) { return this.bar.contains(m.target) || (m.type === "attributes" && m.target === this.wrap); }
  stopEvent(e: Event) { return this.bar.contains(e.target as globalThis.Node); }
}

registerBlock({
  id: "table", label: "Table", group: "Insert", icon: "table", is: (n) => n.type === S.table, shortcut: "|", keys: "grid gfm",
  insert(view) {
    const cells = (header: boolean) => [1, 2, 3].map((c) => (header ? S.table_header.create(null, schema.text(`Column ${c}`)) : S.table_cell.create()));
    const table = S.table.create(null, [S.table_row.create(null, cells(true)), S.table_row.create(null, cells(false)), S.table_row.create(null, cells(false))]);
    const { $from } = view.state.selection, para = $from.parent, at = $from.before();
    const tr = para.content.size ? view.state.tr.insert($from.after(), table) : view.state.tr.replaceWith(at, at + para.nodeSize, table);
    const start = (para.content.size ? $from.after() : at) + 3;   // the first header cell's text
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc, start, start + "Column 1".length)));
    view.focus();
  },
});
