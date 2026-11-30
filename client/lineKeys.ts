// Live's keys on a note's lines (malachite#45): a + in the left margin of the line under the pointer (Table, Diagram,
// a cell: the note's menu), a place under a line where a new diagram is drawn before it is written, and a Mermaid
// fence's "Convert to a drawing" (Malachite draws no Mermaid: the fence shows its source).
import { Facet, StateEffect, StateField, type EditorState, type Extension, type Range } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet } from "@codemirror/view";

export type LineKeyOptions = {
  /** The + pressed beside the line starting at `pos`; `at` is the key, for the menu to hang from. */
  plus: (pos: number, at: DOMRect) => void;
  /** The drawing surface for a new diagram goes into `el` (a React portal); `pos` is the end of its line. */
  draw: { mount: (el: HTMLElement, pos: number) => void; unmount: (el: HTMLElement) => void };
  /** A Mermaid fence's Convert: its lines (from, to) and its source between the fences. */
  convert: (from: number, to: number, src: string) => void;
};

/** Where a new diagram is being drawn (the end of its line), or null: none. */
export const drawAt = StateEffect.define<number | null>();
const opts = Facet.define<LineKeyOptions>();
/** Where the new diagram is being drawn now (its line's end, mapped through the edits since), or null. */
export const drawPos = (s: EditorState) => s.field(drawing, false)?.pos ?? null;

class Slot extends WidgetType {
  readonly o: LineKeyOptions["draw"];
  constructor(o: LineKeyOptions["draw"]) { super(); this.o = o; }
  eq() { return true; }
  toDOM(view: EditorView) {
    const el = document.createElement("div");
    el.className = "cm-draw";
    queueMicrotask(() => this.o.mount(el, view.state.field(drawing).pos ?? 0));
    return el;
  }
  destroy(el: HTMLElement) { this.o.unmount(el); }
  ignoreEvent() { return true; }
}

class Convert extends WidgetType {
  readonly run: () => void;
  readonly key: string;
  constructor(key: string, run: () => void) { super(); this.key = key; this.run = run; }
  eq(o: Convert) { return o.key === this.key; }
  toDOM() {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "cm-lp-run cm-convert";
    b.textContent = "Convert to a drawing";
    b.title = "Draw it as a diagram you can edit: a .diagram.svg beside the note, and one image line in place of the fence";
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => this.run();
    return b;
  }
  ignoreEvent() { return true; }
}

const drawing: StateField<{ pos: number | null; deco: DecorationSet }> = StateField.define<{ pos: number | null; deco: DecorationSet }>({
  create: () => ({ pos: null, deco: Decoration.none }),
  update: (v, tr) => {
    let pos = v.pos === null ? null : tr.changes.mapPos(v.pos, 1);
    for (const e of tr.effects) if (e.is(drawAt)) pos = e.value;
    if (pos === v.pos && !tr.docChanged) return v;
    const o = tr.state.facet(opts)[0];
    return { pos, deco: pos === null || !o ? Decoration.none : Decoration.set([Decoration.widget({ widget: new Slot(o.draw), block: true, side: 1 }).range(pos)]) };
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});


/** The ```mermaid fences, each with its Convert key on its opening line. */
function fences(state: EditorState, o: LineKeyOptions): DecorationSet {
  const out: Range<Decoration>[] = [], doc = state.doc;
  for (let n = 1; n <= doc.lines; n++) {
    const first = doc.line(n), open = /^\s*(`{3,}|~{3,})\s*([\w-]*)/.exec(first.text);
    if (!open) continue;
    let m = n + 1;
    while (m <= doc.lines && !doc.line(m).text.trim().startsWith(open[1])) m++;
    if (open[2].toLowerCase() === "mermaid" && m <= doc.lines) {
      const last = doc.line(m), src = m > n + 1 ? state.sliceDoc(doc.line(n + 1).from, doc.line(m - 1).to) : "";
      const from = first.from, to = last.to;
      out.push(Decoration.widget({ widget: new Convert(`${from}:${src}`, () => o.convert(from, to, src)), side: 1 }).range(first.to));
    }
    n = m;
  }
  return Decoration.set(out);
}

/** The + beside the line under the pointer, while the note can be changed. */
const plus = (o: LineKeyOptions) => ViewPlugin.fromClass(class {
  key: HTMLButtonElement;
  pos = 0;
  readonly view: EditorView;
  constructor(view: EditorView) {
    this.view = view;
    this.key = document.createElement("button");
    this.key.type = "button";
    this.key.className = "cm-plus";
    this.key.title = "Add a table, a diagram or a cell on this line";
    this.key.setAttribute("aria-label", "Add on this line");
    this.key.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M14 7v1H8v6H7V8H1V7h6V1h1v6h6z"/></svg>';
    this.key.onmousedown = (e) => e.preventDefault();
    this.key.onclick = () => o.plus(this.pos, this.key.getBoundingClientRect());
    view.dom.appendChild(this.key);
    view.dom.addEventListener("mousemove", this.move);
    view.dom.addEventListener("mouseleave", this.leave);
  }
  move = (e: MouseEvent) => {
    const v = this.view;
    if (v.state.readOnly || (e.target as Element).closest(".cm-plus")) return;
    if ((e.target as HTMLElement).closest(".cm-draw, .cm-table, .dg-surf")) { this.key.classList.remove("on"); return; }
    // the line under the pointer as drawn: its element (CodeMirror's height map lags a picture that just loaded)
    const line = (e.target as Element).closest(".cm-line, .cm-lp-embed, .cm-lp-cell, .cm-table");
    if (!line || !v.contentDOM.contains(line)) return;
    const r = line.getBoundingClientRect();
    this.pos = v.state.doc.lineAt(v.posAtDOM(line)).from;
    this.key.style.top = `${r.top - v.dom.getBoundingClientRect().top + Math.min(r.height, 28) / 2 - 11}px`;
    this.key.classList.add("on");
  };
  leave = (e: MouseEvent) => { if (!this.key.contains(e.relatedTarget as Node | null)) this.key.classList.remove("on"); };
  destroy() { this.key.remove(); this.view.dom.removeEventListener("mousemove", this.move); this.view.dom.removeEventListener("mouseleave", this.leave); }
});

/** Live's line keys (pass with the live preview, memoised). */
export function lineKeys(o: LineKeyOptions): Extension {
  const mermaid = StateField.define<DecorationSet>({
    create: (s) => fences(s, o),
    update: (d, tr) => (tr.docChanged ? fences(tr.state, o) : d),
    provide: (f) => EditorView.decorations.from(f),
  });
  return [opts.of(o), drawing, mermaid, plus(o)];
}
