// The one-mode editor (malachite#141): a note drawn as it reads and edited in place, no Markdown syntax showing.
// ProseMirror over the document of markdown.ts: every change is the note's text again (`serialize`), untouched
// blocks byte for byte. Blocks Malachite can't draw yet are `raw`, a quiet card kept as written.
import { Search, loadMath, mathHtml, mathLoaded, type SearchItem } from "@paperboatlab/ui";
import type { Node } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { EditorView, type NodeView } from "prosemirror-view";
import { useEffect, useRef, useState } from "react";
import { blockKinds } from "./blocks.ts";
import { parse, serialize } from "./markdown.ts";
import { plugins } from "./rules.ts";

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
  if (kind === "math") { el.className = "pm-math"; math(el, src.slice(1, -1), false); }
  else if (kind === "wiki") {
    const m = /^(!?)\[\[([^\]|#]*)(#[^\]|]*)?(?:\|([^\]]*))?\]\]$/.exec(src);
    el.className = m?.[1] ? "pm-embed-link" : "cm-lp-link cm-lp-wiki";
    el.textContent = m ? (m[4] ?? (m[3] ? `${m[2]} › ${m[3].slice(1)}` : m[2])).trim() : src;
  } else if (kind === "escape") el.textContent = src.slice(1);
  else { el.className = "pm-bracket"; el.textContent = src; }
  return { dom: el };
}
const views = {
  lit: (node: Node, view: EditorView, getPos: () => number | undefined) => litView(node, view, getPos),
  raw: (node: Node): NodeView => {
    const el = document.createElement("div");
    el.className = "pm-raw"; el.contentEditable = "false";
    el.innerHTML = `<span class="pm-raw-tag">kept as written</span><pre>${esc(node.attrs.src as string)}</pre>`;
    el.title = "Malachite doesn't draw this block yet: it is kept exactly as written (Ctrl K › Edit source to change it)";
    return { dom: el };
  },
  math_block: (node: Node): NodeView => {
    const el = document.createElement("div");
    el.className = "pm-math-block"; el.contentEditable = "false";
    math(el, node.textContent, true);
    return { dom: el };
  },
};

/** The note's text, edited in one mode. `onChange` gets the whole text again after every change. */
export function BlockEditor({ text, readOnly, ariaLabel, onChange }: { text: string; readOnly: boolean; ariaLabel: string; onChange: (text: string) => void }) {
  const host = useRef<HTMLDivElement>(null), change = useRef(onChange), viewRef = useRef<EditorView | null>(null);
  change.current = onChange;
  // the '/' menu: typed at a line's start or after a space, it opens on the line; a pick removes the '/' and makes the
  // block; Esc keeps the '/' as typed
  const [slash, setSlash] = useState<{ at: number; line: ReturnType<typeof lineAt> } | null>(null);
  useEffect(() => {
    const view = new EditorView(host.current!, {
      state: EditorState.create({ doc: parse(text), plugins: plugins() }),
      editable: () => !readOnly,
      nodeViews: views,
      attributes: { class: "pm-doc doc", "aria-label": ariaLabel, role: "textbox", "aria-multiline": "true" },
      handleTextInput(v, from, _to, text) {
        if (text !== "/" || readOnly) return false;
        const $from = v.state.doc.resolve(from), before = $from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc");
        if (before && !/\s$/.test(before)) return false;   // a/b, a URL: just a slash
        setTimeout(() => { if (viewRef.current) setSlash({ at: from, line: lineAt(viewRef.current, from) }); });
        return false;
      },
      dispatchTransaction(tr) {
        const next = view.state.apply(tr);
        view.updateState(next);
        if (tr.docChanged) change.current(serialize(next.doc));
      },
    });
    viewRef.current = view;
    return () => { viewRef.current = null; view.destroy(); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- the note's key remounts it
  const items: SearchItem[] = blockKinds().map((k) => ({
    id: k.id, label: k.label, group: k.group, icon: k.icon, shortcut: k.shortcut,
    glyph: k.glyph ? <span className="pm-glyph">{k.glyph}</span> : undefined,
    run: () => {
      const v = viewRef.current, at = slash?.at;
      if (!v || at === undefined) return;
      if (v.state.doc.textBetween(at, at + 1) === "/") v.dispatch(v.state.tr.delete(at, at + 1));
      k.insert(v);
    },
  }));
  return <>
    <div ref={host} className="pm-editor" />
    {slash && <Search items={items} line={slash.line} action="insert" placeholder="Type to filter blocks" onClose={() => { setSlash(null); viewRef.current?.focus(); }} />}
  </>;
}
