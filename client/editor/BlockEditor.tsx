// The one-mode editor (malachite#141): a note drawn as it reads and edited in place, no Markdown syntax showing.
// ProseMirror over the document of markdown.ts: every change is the note's text again (`serialize`), untouched
// blocks byte for byte. Blocks Malachite can't draw yet are `raw`, a quiet card kept as written.
import { Search, loadMath, mathHtml, mathLoaded, type SearchItem } from "@paperboatlab/ui";
import type { Node } from "prosemirror-model";
import { closeHistory } from "prosemirror-history";
import { EditorState, Selection, type Transaction } from "prosemirror-state";
import { EditorView, type Decoration, type NodeView } from "prosemirror-view";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ICONS, type IconName } from "@paperboatlab/ui";
import { SnippetView, insertSnippet, snippetKeys, type CellSlots } from "./snippet.ts";
import { blockKinds, type BlockKind } from "./blocks.ts";
import { parse, serialize } from "./markdown.ts";
import { plugins } from "./rules.ts";
import { EquationView, equationKeys, equationPlugin } from "./equation.ts";
import { GridView, gridKeys, gridPlugins } from "./grid.ts";
import { EmbedView, insertEmbed, type EmbedSlot, type EmbedSlots } from "./embed.ts";

/** A note, a section of one, or a file the embed picker offers. */
export type EmbedTarget = { id: string; label: string; group: string; icon?: IconName; detail?: string; target: string; part: string };
/** Still an embed with nothing picked in the note: the picker closed without a pick takes it away. */
const pickedNothing = (v: EditorView) => { let left = false; v.state.doc.forEach((n) => { if (n.type.name === "embed" && n.attrs.draft && n.attrs.wiki && !n.attrs.target) left = true; }); return left; };

/** `fn` run against a stand-in for the view whose dispatches are gathered into one transaction: a '/' pick (the '/'
 *  removed, the kind made, in as many steps as it takes) is one change, so one undo takes it back. */
function oneStep(view: EditorView, fn: (v: EditorView) => void) {
  let state = view.state;
  const tr = state.tr;
  const stand = {
    get state() { return state; },
    dispatch(t: Transaction) {
      for (const step of t.steps) tr.step(step);
      if (t.selectionSet) tr.setSelection(Selection.fromJSON(tr.doc, t.selection.toJSON()));
      state = state.apply(t);
    },
    focus() {},
    get editable() { return view.editable; },
  } as unknown as EditorView;
  fn(stand);
  view.dispatch(closeHistory(tr).scrollIntoView());   // its own undo step, apart from the typing before it
  view.focus();
}

/** The line a menu opens on, on screen: the textblock the caret is in, the text's left edge, the pane's bottom. */
export function lineAt(view: EditorView, pos: number) {
  let el = view.domAtPos(pos).node as HTMLElement | null;
  if (el && el.nodeType !== 1) el = el.parentElement;
  const block = el?.closest("p, h1, h2, h3, h4, h5, h6, li, blockquote") ?? view.dom, r = block.getBoundingClientRect();
  const left = r.left + (parseFloat(getComputedStyle(block).paddingLeft) || 0);
  return { top: r.top, bottom: r.bottom, left, limit: (view.dom.closest(".edit") ?? view.dom).getBoundingClientRect().bottom };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** KaTeX into `el`, now or once it has loaded (the kit loads it with the first math). */
function math(el: HTMLElement, tex: string, display: boolean) {
  el.innerHTML = mathHtml(tex, display);
  if (!mathLoaded()) void loadMath().then((r) => { if (el.isConnected) el.innerHTML = r(tex, display); }, () => {});
}
/** What a lit node shows: a link's words, the drawn math, the escaped character, a to-do's box; never its syntax. */
function litView(node: Node, view: EditorView, getPos: () => number | undefined): NodeView {
  const src = node.attrs.src as string, kind = node.attrs.kind as string;
  if (kind === "bracket" && /^\[[ xX]\]$/.test(src)) {
    const box = document.createElement("input");
    box.type = "checkbox"; box.className = "pm-check"; box.checked = src !== "[ ]"; box.setAttribute("aria-label", "Done");
    box.onmousedown = (e) => e.preventDefault();
    box.onclick = () => { const p = getPos(); if (p !== undefined && view.editable) view.dispatch(view.state.tr.setNodeMarkup(p, undefined, { ...node.attrs, src: box.checked ? "[x]" : "[ ]" })); };
    return { dom: box, stopEvent: () => true };
  }
  const el = document.createElement("span");
  if (kind === "math") { el.className = "pm-imath"; math(el, src.slice(1, -1), false); }
  else if (kind === "wiki") {
    const m = /^(!?)\[\[([^\]|#]*)(#[^\]|]*)?(?:\|([^\]]*))?\]\]$/.exec(src);
    el.className = m?.[1] ? "pm-embed-link" : "cm-lp-link cm-lp-wiki";
    el.textContent = m ? (m[4] ?? (m[3] ? `${m[2]} › ${m[3].slice(1)}` : m[2])).trim() : src;
  } else if (kind === "escape") el.textContent = src.slice(1);
  else { el.className = "pm-bracket"; el.textContent = src; }
  return { dom: el };
}
const views = (cells?: CellSlots, embeds?: EmbedSlots) => ({
  lit: (node: Node, view: EditorView, getPos: () => number | undefined) => litView(node, view, getPos),
  raw: (node: Node): NodeView => {
    const el = document.createElement("div");
    el.className = "pm-raw"; el.contentEditable = "false";
    el.innerHTML = `<span class="pm-raw-tag">kept as written</span><pre>${esc(node.attrs.src as string)}</pre>`;
    el.title = "Malachite doesn't draw this block yet: it is kept exactly as written (change it in the Edit view)";
    return { dom: el };
  },
  math_block: (node: Node, view: EditorView, getPos: () => number | undefined, decorations: readonly Decoration[]) => new EquationView(node, view, getPos, decorations),
  code_block: (node: Node, view: EditorView, getPos: () => number | undefined) => new SnippetView(node, view, getPos, cells),
  table: (node: Node, view: EditorView, getPos: () => number | undefined, decorations: readonly Decoration[]) => new GridView(node, view, getPos, decorations),
  embed: (node: Node, view: EditorView, getPos: () => number | undefined) => new EmbedView(node, view, getPos, embeds),
});

/** The note's text, edited in one mode. `onChange` gets the whole text again after every change. */
/** `cells`: the languages the hub runs, and how a snippet in one draws its cell (Run, output) under its code. */
export function BlockEditor({ text, readOnly, ariaLabel, onChange, cells, embeds }: {
  text: string; readOnly: boolean; ariaLabel: string; onChange: (text: string) => void;
  cells?: { langs: readonly string[]; names: readonly string[]; render: (lang: string, code: string) => ReactNode };
  /** How a line that is only an embed is drawn (as Live draws it), and where a new diagram goes ('/' Diagram). */
  embeds?: { render: (e: EmbedSlot) => ReactNode; newDiagram?: () => string; targets?: () => Promise<EmbedTarget[]>; creatable?: (name: string) => boolean; create?: (name: string) => Promise<string | null> };
}) {
  // the embed picker: under the block, the hub's notes, their sections and files, Create “…” for a name nothing has
  const [pick, setPick] = useState<{ e: EmbedSlot; line: ReturnType<typeof lineAt>; targets: EmbedTarget[] } | null>(null);
  const embedsRef = useRef(embeds); embedsRef.current = embeds;
  const choosing = useRef(false);   // a Create on its way: the picker has closed, the block waits for the file
  const [embedSlots, setEmbedSlots] = useState<{ el: HTMLElement; e: EmbedSlot }[]>([]);
  const [slots, setSlots] = useState<{ el: HTMLElement; lang: string; code: string }[]>([]);
  const host = useRef<HTMLDivElement>(null), change = useRef(onChange), viewRef = useRef<EditorView | null>(null);
  change.current = onChange;
  // the '/' menu: typed at a line's start or after a space, it opens on the line; a pick removes the '/' and makes the
  // block; Esc keeps the '/' as typed
  const [slash, setSlash] = useState<{ at: number; line: ReturnType<typeof lineAt> } | null>(null);
  useEffect(() => {
    const view = new EditorView(host.current!, {
      state: EditorState.create({ doc: parse(text), plugins: [snippetKeys, gridKeys, ...gridPlugins, equationKeys, equationPlugin, ...plugins()] }),
      editable: () => !readOnly,
      nodeViews: views(cells && {
        langs: cells.langs,
        mount: (el, c) => setSlots((l) => [...l.filter((x) => x.el !== el), { el, ...c }]),
        unmount: (el) => setSlots((l) => l.filter((x) => x.el !== el)),
      }, embeds && {
        mount: (el, e) => setEmbedSlots((l) => [...l.filter((x) => x.el !== el), { el, e }]),
        unmount: (el) => setEmbedSlots((l) => l.filter((x) => x.el !== el)),
        pick: (el, e) => {
          const r = el.getBoundingClientRect(), limit = (el.closest(".edit") ?? el).getBoundingClientRect().bottom;
          void (embedsRef.current?.targets?.() ?? Promise.resolve([])).then((targets) => setPick({ e, targets, line: { top: r.top, bottom: r.bottom, left: r.left, limit } }));
        },
      }),
      attributes: { class: "pm-doc doc", "aria-label": ariaLabel, role: "textbox", "aria-multiline": "true" },
      handleTextInput(v, from, _to, text) {
        if (text !== "/" || readOnly) return false;
        const $from = v.state.doc.resolve(from), before = $from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc");
        if ($from.parent.type.spec.code || v.state.storedMarks?.some((m) => m.type.spec.code) || $from.marks().some((m) => m.type.spec.code)) return false;   // in code or an equation: a slash
        if (before && !/\s$/.test(before)) return false;   // a/b, a URL: just a slash
        setTimeout(() => { if (viewRef.current) setSlash({ at: from, line: lineAt(viewRef.current, from) }); });
        return false;
      },
      dispatchTransaction(tr) {
        const was = view.state.doc, next = view.state.apply(tr);
        view.updateState(next);
        if (next.doc !== was) change.current(serialize(next.doc));   // a plugin's appended change counts too
      },
    });
    viewRef.current = view;
    return () => { viewRef.current = null; view.destroy(); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- the note's key remounts it
  // a snippet in each language the hub runs, by its name (not its other names: jl is julia)
  const runnable = (cells?.names ?? []).map((l) => ({
    id: `snippet-${l}`, label: `${l[0].toUpperCase()}${l.slice(1)} snippet`, group: "Math & code", shortcut: "```" + l, keys: "code cell run",
    icon: (`lang-${l}` in ICONS ? `lang-${l}` : "file-code") as IconName, insert: (v: EditorView) => insertSnippet(v, l),
  }));
  // a new diagram: a draft embed where it is asked for, its drawing surface open; Done writes the .diagram.svg
  const diagram: BlockKind[] = embeds?.newDiagram ? [{ id: "diagram", label: "Diagram", group: "Insert", icon: "edit", keys: "draw flowchart svg",
    insert: (v) => insertEmbed(v, { wiki: false, target: embeds.newDiagram!(), alt: "Diagram", draft: true }) }] : [];
  const embed: BlockKind[] = embeds?.targets ? [{ id: "embed", label: "Note or file", group: "Insert", icon: "file", keys: "embed transclude psf pst flow section link",
    insert: (v) => insertEmbed(v, { wiki: true, target: "", draft: true }) }] : [];
  const items: SearchItem[] = [...blockKinds(), ...embed, ...diagram, ...runnable].map((k: BlockKind) => ({
    id: k.id, label: k.label, group: k.group, icon: k.icon, shortcut: k.shortcut,
    glyph: k.glyph ? <span className="pm-glyph">{k.glyph}</span> : undefined,
    run: () => {
      const v = viewRef.current, at = slash?.at;
      if (!v || at === undefined) return;
      oneStep(v, (b) => {
        // the '/' goes, with the space typed before it
        if (b.state.doc.textBetween(at, at + 1) === "/") {
          const $at = b.state.doc.resolve(at), from = $at.parentOffset > 0 && b.state.doc.textBetween(at - 1, at) === " " ? at - 1 : at;
          b.dispatch(b.state.tr.delete(from, at + 1));
        }
        k.insert(b);
      });
    },
  }));
  return <>
    <div ref={host} className="pm-editor" />
    {slots.map((s) => cells && createPortal(cells.render(s.lang, s.code), s.el, `cell-${slots.indexOf(s)}`))}
    {embedSlots.map((s, i) => embeds && createPortal(embeds.render(s.e), s.el, `embed-${i}`))}
    {pick && <Search line={pick.line} action="embed" placeholder="A note, a section, a flow, a file…"
      items={pick.targets.map((t) => ({ id: t.id, label: t.label, group: t.group, icon: t.icon, detail: t.detail, run: () => { pick.e.set({ target: t.target, part: t.part, alt: "", wiki: true, draft: false }); viewRef.current?.focus(); } }))}
      extra={(q) => embeds?.create && embeds.creatable?.(q) && !pick.targets.some((t) => t.label.toLowerCase().includes(q.trim().toLowerCase()))
        ? [{ id: "create", label: `Create “${q.trim()}”`, group: "New", icon: "new-file", run: () => {
          // the line is written once the file is made, with the name it was made under; else the block goes
          choosing.current = true;
          void embeds.create!(q).then((name) => { choosing.current = false; if (name) pick.e.set({ target: name, part: "", alt: "", wiki: true, draft: false }); else if (viewRef.current && pickedNothing(viewRef.current)) pick.e.remove(); viewRef.current?.focus(); });
        } }] : []}
      onClose={() => { if (pick.e.draft && !pick.e.target) setTimeout(() => { const v = viewRef.current; if (v && !choosing.current && pickedNothing(v)) pick.e.remove(); }); setPick(null); }} />}
    {slash && <Search items={items} line={slash.line} action="insert" placeholder="Type to filter blocks" onClose={() => { setSlash(null); viewRef.current?.focus(); }} />}
  </>;
}
