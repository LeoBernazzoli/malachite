// The one-mode editor's line shortcuts (malachite#143), Notion's: at a line's start, # ## ### then a space make a
// heading, - * + a bulleted list, 1. or 1) a numbered one, [] a to-do, > a quote, and the characters go. Backspace
// right after one brings the characters back as text (written escaped, \#, so the file reads as the note looks).
import {
  InputRule,
  inputRules,
  textblockTypeInputRule,
  undoInputRule,
  wrappingInputRule,
} from "prosemirror-inputrules";
import { keymap } from "prosemirror-keymap";
import { history, redo, undo } from "prosemirror-history";
import {
  baseKeymap,
  chainCommands,
  joinBackward,
  lift,
  selectNodeBackward,
  deleteSelection,
  setBlockType,
} from "prosemirror-commands";
import { liftListItem, sinkListItem, splitListItem } from "prosemirror-schema-list";
import { TextSelection, type Command, type Plugin } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { wrapIn } from "prosemirror-commands";
import { schema } from "./noteDocument.ts";
import { registerBlock } from "./blocks.ts";

const s = schema.nodes;
/** `[] ` at a line's start: a to-do, a bulleted list whose item opens with the `[ ]` box (a lit node, a checkbox). */
const todo = new InputRule(/^\[\]\s$/, (state, _m, start, end) => {
  const $start = state.doc.resolve(start);
  if ($start.depth > 1 && $start.node(-1).type === s.list_item)
    return state.tr.replaceWith(start, end, s.lit.create({ src: "[ ]", kind: "bracket" })).insertText(" ");
  const item = s.list_item.create(
    null,
    s.paragraph.create(null, [s.lit.create({ src: "[ ]", kind: "bracket" }), schema.text(" ")]),
  );
  const from = $start.before(),
    to = $start.after();
  const rest = $start.parent.content.cut(end - $start.start());
  const para = item.firstChild!.copy(item.firstChild!.content.append(rest));
  const tr = state.tr.replaceWith(
    from,
    to,
    s.bullet_list.create({ tight: true, bullet: "-" }, s.list_item.create(null, para)),
  );
  return tr.setSelection(TextSelection.create(tr.doc, from + 5)); // after the box and its space
});

/** Ctrl A: the block's text first (Notion's), then, pressed again, the whole note. */
const blockFirst: Command = (state, dispatch) => {
  const { $from, $to } = state.selection;
  if (!$from.sameParent($to) || !$from.parent.isTextblock) return false;
  const a = $from.start(),
    b = $from.end();
  if ($from.pos === a && $to.pos === b) return false; // the block already: the note (baseKeymap's selectAll)
  if (dispatch) dispatch(state.tr.setSelection(TextSelection.create(state.doc, a, b)));
  return true;
};

/** Backspace at the start of a heading, a list item or a quote: its kind goes, its words stay (Notion's). */
const toText: Command = (state, dispatch) => {
  const { $cursor } = state.selection as { $cursor?: import("prosemirror-model").ResolvedPos };
  if (!$cursor || $cursor.parentOffset > 0) return false;
  if ($cursor.parent.type === s.heading) return setBlockType(s.paragraph)(state, dispatch);
  for (let d = $cursor.depth - 1; d > 0; d--) {
    const t = $cursor.node(d).type;
    if (t === s.list_item) return liftListItem(s.list_item)(state, dispatch);
    if (t === s.blockquote) return lift(state, dispatch);
  }
  return false;
};

export const lineRules = inputRules({
  rules: [
    textblockTypeInputRule(/^(#{1,3})\s$/, s.heading, (m) => ({ level: m[1].length })),
    todo,
    wrappingInputRule(/^\s*([-+*])\s$/, s.bullet_list, (m) => ({ bullet: m[1], tight: true })),
    wrappingInputRule(
      /^(\d+)([.)])\s$/,
      s.ordered_list,
      (m) => ({ order: +m[1], delim: m[2], tight: true }),
      (m, node) => node.childCount + (node.attrs.order as number) === +m[1],
    ),
    wrappingInputRule(/^\s*>\s$/, s.blockquote),
  ],
});

/** The editor's plugins: the shortcuts, history, and the keys (Enter continues a list, Tab nests an item). */
export function plugins(): Plugin[] {
  return [
    lineRules,
    history({ depth: 200 }), // kept per note across switches (paperboat-ui#205)
    keymap({
      "Mod-z": undo,
      "Mod-Shift-z": redo,
      "Mod-y": redo,
      "Mod-a": blockFirst,
      Backspace: chainCommands(undoInputRule, deleteSelection, toText, joinBackward, selectNodeBackward),
      Enter: splitListItem(s.list_item, { number: null }), // a new item counts on: it has no number of its own
      Tab: sinkListItem(s.list_item),
      "Shift-Tab": liftListItem(s.list_item),
    }),
    keymap(baseKeymap),
  ];
}

// the line kinds in the '/' menu: the line where the caret is becomes the kind (its words kept)
const toKind = (make: Command) => (view: EditorView) => {
  let st = view.state;
  // out of any list or quote first, so a heading isn't left inside a list
  while (liftListItem(s.list_item)(st, (tr) => view.dispatch(tr)) || lift(st, (tr) => view.dispatch(tr)))
    st = view.state;
  make(view.state, (tr) => view.dispatch(tr), view);
  view.focus();
};
const firstIsBox = (n: import("prosemirror-model").Node) => {
  const c = n.firstChild?.firstChild?.firstChild;
  return !!c && c.type === s.lit && /^\[[ xX]\]$/.test(c.attrs.src as string);
};
registerBlock(
  {
    id: "text",
    label: "Text",
    group: "Basic",
    glyph: "¶",
    is: (n) => n.type === s.paragraph,
    insert: toKind(setBlockType(s.paragraph)),
  },
  {
    id: "h1",
    label: "Heading 1",
    group: "Basic",
    icon: "heading-1",
    is: (n) => n.type === s.heading && n.attrs.level === 1,
    shortcut: "#",
    keys: "title",
    insert: toKind(setBlockType(s.heading, { level: 1 })),
  },
  {
    id: "h2",
    label: "Heading 2",
    group: "Basic",
    icon: "heading-2",
    is: (n) => n.type === s.heading && n.attrs.level === 2,
    shortcut: "##",
    keys: "subtitle",
    insert: toKind(setBlockType(s.heading, { level: 2 })),
  },
  {
    id: "h3",
    label: "Heading 3",
    group: "Basic",
    icon: "heading-3",
    is: (n) => n.type === s.heading && (n.attrs.level as number) >= 3,
    shortcut: "###",
    insert: toKind(setBlockType(s.heading, { level: 3 })),
  },
  {
    id: "ul",
    label: "Bulleted list",
    group: "Basic",
    icon: "list-unordered",
    is: (n) => n.type === s.bullet_list && !firstIsBox(n),
    shortcut: "-",
    keys: "bullet",
    insert: toKind(wrapIn(s.bullet_list, { tight: true, bullet: "-" })),
  },
  {
    id: "ol",
    label: "Numbered list",
    group: "Basic",
    glyph: "1.",
    is: (n) => n.type === s.ordered_list,
    shortcut: "1.",
    keys: "ordered",
    insert: toKind(wrapIn(s.ordered_list, { tight: true, order: 1, delim: "." })),
  },
  {
    id: "todo",
    label: "To-do",
    group: "Basic",
    icon: "tasklist",
    is: (n) => n.type === s.bullet_list && firstIsBox(n),
    shortcut: "[]",
    keys: "task check",
    insert: (view) => {
      toKind(wrapIn(s.bullet_list, { tight: true, bullet: "-" }))(view);
      const st = view.state;
      view.dispatch(
        st.tr.insert(st.selection.$from.start(), [s.lit.create({ src: "[ ]", kind: "bracket" }), schema.text(" ")]),
      );
    },
  },
  {
    id: "quote",
    label: "Quote",
    group: "Basic",
    icon: "quote",
    is: (n) => n.type === s.blockquote,
    shortcut: ">",
    insert: toKind(wrapIn(s.blockquote)),
  },
);
