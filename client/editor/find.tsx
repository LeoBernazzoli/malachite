// Find and replace in the note (Ctrl F, as the source's and Live's CodeMirror had it): a bar over the note with
// CodeMirror's search panel's look and parts (find, next, previous, all; match case, regexp, by word; replace,
// replace all), every match marked as the editor marks one (--code-match), the current one outlined. It finds in
// every text of the note (paragraphs, headings, cells, code, equations); a replace is one undo step.
import type { Node } from "prosemirror-model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import { useEffect, useRef, useState } from "react";

export type Query = { text: string; caseSensitive: boolean; regexp: boolean; word: boolean };
type Match = { from: number; to: number; groups: RegExpExecArray };

/** The query as a regular expression, or null (nothing typed, or a regexp that doesn't read). */
export function regexOf(q: Query): RegExp | null {
  if (!q.text) return null;
  let src = q.regexp ? q.text : q.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (q.word) src = `\\b(?:${src})\\b`;
  try {
    return new RegExp(src, q.caseSensitive ? "gu" : "giu");
  } catch {
    return null;
  }
}
/** Every match, in order: within each textblock (an inline atom counts as one character, so offsets are positions). */
export function matchesOf(doc: Node, re: RegExp | null): Match[] {
  const out: Match[] = [];
  if (!re) return out;
  doc.descendants((n, pos) => {
    if (!n.isTextblock) return true;
    const text = n.textBetween(0, n.content.size, undefined, "￼");
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (!m[0].length) {
        re.lastIndex++;
        continue;
      } // an empty match finds nothing
      out.push({ from: pos + 1 + m.index, to: pos + 1 + m.index + m[0].length, groups: m });
    }
    return false;
  });
  return out;
}

const key = new PluginKey<{ re: RegExp | null; at: number }>("find");
/** The matches marked; `at` the current one's index. */
export const findMarks = new Plugin<{ re: RegExp | null; at: number }>({
  key,
  state: {
    init: () => ({ re: null, at: -1 }),
    apply: (tr, v) => (tr.getMeta(key) as { re: RegExp | null; at: number } | undefined) ?? v,
  },
  props: {
    decorations(state) {
      const { re, at } = key.getState(state)!;
      if (!re) return null;
      return DecorationSet.create(
        state.doc,
        matchesOf(state.doc, re).map((m, i) =>
          Decoration.inline(m.from, m.to, { class: i === at ? "pm-match pm-match-on" : "pm-match" }),
        ),
      );
    },
  },
});
const mark = (state: EditorState, re: RegExp | null, at: number) => state.tr.setMeta(key, { re, at });

/** The bar. `onClose` returns the caret to the note. */
export function FindBar({ view, readOnly, onClose }: { view: EditorView; readOnly: boolean; onClose: () => void }) {
  // the selection, when there is one on a line, is what to find (as CodeMirror starts its panel)
  const [q, setQ] = useState<Query>(() => {
    const { from, to, empty } = view.state.selection;
    return {
      text: empty ? "" : view.state.doc.textBetween(from, to, "\n", "").split("\n")[0],
      caseSensitive: false,
      regexp: false,
      word: false,
    };
  });
  const [with_, setWith] = useState(""),
    [at, setAt] = useState(-1),
    [, redraw] = useState(0);
  const find = useRef<HTMLInputElement>(null);
  const re = regexOf(q),
    all = matchesOf(view.state.doc, re);
  // the marks follow the query (and the note as it changes); gone when the bar closes
  useEffect(() => {
    view.dispatch(mark(view.state, re, at));
  }, [q.text, q.caseSensitive, q.regexp, q.word, at]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    find.current?.select();
    return () => {
      if (!view.isDestroyed) view.dispatch(mark(view.state, null, -1));
    };
  }, [view]);
  /** The next (or previous) match after the caret, selected and in view. */
  const go = (dir: 1 | -1) => {
    const ms = matchesOf(view.state.doc, re);
    if (!ms.length) return;
    const head = view.state.selection.from,
      i =
        dir > 0
          ? ms.findIndex((m) => m.from > head - (at >= 0 ? 0 : 1))
          : ms.map((m) => m.from < head).lastIndexOf(true);
    const k = i < 0 ? (dir > 0 ? 0 : ms.length - 1) : i;
    view.dispatch(
      mark(view.state, re, k)
        .setSelection(TextSelection.create(view.state.doc, ms[k].from, ms[k].to))
        .scrollIntoView(),
    );
    setAt(k);
  };
  const expand = (m: Match) =>
    q.regexp ? m.groups[0].replace(new RegExp(re!.source, re!.flags.replace("g", "")), with_) : with_;
  const replace = () => {
    const ms = matchesOf(view.state.doc, re),
      sel = view.state.selection,
      m = ms.find((x) => x.from === sel.from && x.to === sel.to);
    if (!m) {
      go(1);
      return;
    }
    view.dispatch(view.state.tr.insertText(expand(m), m.from, m.to));
    go(1);
    redraw((n) => n + 1);
  };
  const replaceAll = () => {
    const ms = matchesOf(view.state.doc, re),
      tr = view.state.tr;
    for (const m of [...ms].reverse()) tr.insertText(expand(m), m.from, m.to);
    if (ms.length) view.dispatch(tr);
    setAt(-1);
    redraw((n) => n + 1);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if ((e.target as HTMLElement).getAttribute("name") === "replace") replace();
      else go(e.shiftKey ? -1 : 1);
    }
  };
  const flag = (name: keyof Query, label: string) => (
    <label>
      <input
        type="checkbox"
        checked={q[name] as boolean}
        onChange={(e) => {
          setQ({ ...q, [name]: e.target.checked });
          setAt(-1);
        }}
      />
      {label}
    </label>
  );
  return (
    <div className="pb-editor pm-find" role="search" aria-label="Find in the note" onKeyDown={keys} data-own-keys>
      <div className="cm-panel cm-search">
        <input
          ref={find}
          type="text"
          name="search"
          placeholder="Find"
          aria-label="Find"
          value={q.text}
          spellCheck={false}
          onChange={(e) => {
            setQ({ ...q, text: e.target.value });
            setAt(-1);
          }}
        />
        <button type="button" onClick={() => go(1)}>
          next
        </button>
        <button type="button" onClick={() => go(-1)}>
          previous
        </button>
        <span className="pm-find-count" aria-live="polite">
          {q.text ? (re ? `${at >= 0 ? `${at + 1} of ` : ""}${all.length}` : "not a regexp") : ""}
        </span>
        {flag("caseSensitive", "match case")}
        {flag("regexp", "regexp")}
        {flag("word", "by word")}
        {!readOnly && (
          <>
            <input
              type="text"
              name="replace"
              placeholder="Replace"
              aria-label="Replace"
              value={with_}
              spellCheck={false}
              onChange={(e) => setWith(e.target.value)}
            />
            <button type="button" onClick={replace}>
              replace
            </button>
            <button type="button" onClick={replaceAll}>
              replace all
            </button>
          </>
        )}
        <button type="button" name="close" aria-label="close" onClick={onClose}>
          ×
        </button>
      </div>
    </div>
  );
}
