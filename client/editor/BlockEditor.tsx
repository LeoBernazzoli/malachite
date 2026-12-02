// The one-mode editor (malachite#141): a note drawn as it reads and edited in place, no Markdown syntax showing.
// ProseMirror over the document of markdown.ts: every change is the note's text again (`serialize`), untouched
// blocks byte for byte. Blocks Malachite can't draw yet are `raw`, a quiet card kept as written.
import { loadMath, mathHtml, mathLoaded } from "@paperboatlab/ui";
import type { Node } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { EditorView, type NodeView } from "prosemirror-view";
import { useEffect, useRef } from "react";
import { parse, serialize } from "./markdown.ts";
import { plugins } from "./rules.ts";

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
  const host = useRef<HTMLDivElement>(null), change = useRef(onChange);
  change.current = onChange;
  useEffect(() => {
    const view = new EditorView(host.current!, {
      state: EditorState.create({ doc: parse(text), plugins: plugins() }),
      editable: () => !readOnly,
      nodeViews: views,
      attributes: { class: "pm-doc doc", "aria-label": ariaLabel, role: "textbox", "aria-multiline": "true" },
      dispatchTransaction(tr) {
        const next = view.state.apply(tr);
        view.updateState(next);
        if (tr.docChanged) change.current(serialize(next.doc));
      },
    });
    return () => view.destroy();
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- the note's key remounts it
  return <div ref={host} className="pm-editor" />;
}
