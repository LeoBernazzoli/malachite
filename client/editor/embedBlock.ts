// An embed in place (malachite#148, #149, #150): a line that is only ![[file]] or ![alt](path) is drawn whole by the
// app, as Live draws it: a diagram (its surface opens in place to edit), a flow card, a note's section, a run card,
// media; a draft (a new diagram from '/') is the drawing surface until Done writes the file.
import type { Node } from "prosemirror-model";
import { TextSelection } from "prosemirror-state";
import type { EditorView, NodeView } from "prosemirror-view";
import { schema } from "./noteDocument.ts";

/** `accept`: a new media embed's kind ("image", "video", "audio"), what its picker offers; never written. */
export type EmbedAttrs = {
  wiki: boolean;
  target: string;
  part: string;
  alt: string;
  title: string | null;
  draft: boolean;
  accept: string | null;
};
/** What the app draws: the embed's parts, and how it changes it (a draft written, a caption) or takes it out. */
/** `inline`: a picture, a video or a sound embedded mid-sentence (drawn in its line, as Read drew it; no caption field). */
export type EmbedSlot = EmbedAttrs & {
  set: (attrs: Partial<EmbedAttrs>) => void;
  remove: () => void;
  inline?: boolean;
};
/** `pick`: the picker opened under the block (a new embed from '/', or a click on one that links a note or a file). */
export type EmbedSlots = {
  mount: (el: HTMLElement, e: EmbedSlot) => void;
  unmount: (el: HTMLElement) => void;
  pick?: (el: HTMLElement, e: EmbedSlot) => void;
};

export class EmbedView implements NodeView {
  dom: HTMLElement;
  node: Node;
  view: EditorView;
  getPos: () => number | undefined;
  slots?: EmbedSlots;
  constructor(node: Node, view: EditorView, getPos: () => number | undefined, slots?: EmbedSlots) {
    this.node = node;
    this.view = view;
    this.getPos = getPos;
    this.slots = slots;
    this.dom = document.createElement("div");
    this.dom.className = "pm-embed";
    this.dom.contentEditable = "false";
    this.mount();
    if (this.picking()) setTimeout(() => this.slots?.pick?.(this.dom, this.slot()));
    // a click on an embed (not on what is in it: a button, a link, a player, the caption, a diagram) picks another
    this.dom.addEventListener("click", (e) => {
      const a = this.node.attrs as EmbedAttrs;
      if (
        !this.view.editable ||
        a.draft ||
        (e.target as Element).closest(
          "button, a, input, textarea, select, video, audio, iframe, .dg-fig, .dg-surf, .media:not(.img)",
        )
      )
        return;
      this.slots?.pick?.(this.dom, this.slot());
    });
  }
  /** A new note-or-file or media embed: nothing picked yet. */
  picking() {
    const a = this.node.attrs as EmbedAttrs;
    return a.draft && !a.target && (a.wiki || !!a.accept);
  }
  mount() {
    this.slots?.mount(this.dom, this.slot());
  }
  slot(): EmbedSlot {
    const at = () => this.getPos();
    return {
      ...(this.node.attrs as EmbedAttrs),
      // a draft written is no step of its own: one undo takes back the '/' pick that made it, as any kind's. Another
      // pick for one drawn is a step (malachite#235: Ctrl Z brings back what it embedded)
      set: (attrs) => {
        const p = at();
        if (p !== undefined)
          this.view.dispatch(
            this.view.state.tr
              .setNodeMarkup(p, undefined, { ...this.node.attrs, ...attrs })
              .setMeta("addToHistory", !this.node.attrs.draft),
          );
      },
      // a draft taken away (nothing drawn or picked) isn't a step either: the undo of its '/' pick leaves the '/'
      remove: () => {
        const p = at();
        if (p !== undefined)
          this.view.dispatch(
            this.view.state.tr.delete(p, p + this.node.nodeSize).setMeta("addToHistory", !this.node.attrs.draft),
          );
        this.view.focus();
      },
    };
  }
  update(node: Node) {
    if (node.type !== schema.nodes.embed) return false;
    const changed = JSON.stringify(node.attrs) !== JSON.stringify(this.node.attrs);
    this.node = node;
    if (changed) this.mount();
    return true;
  }
  /** What is in it is the app's (a player, a drawing surface, its keys): ProseMirror leaves its events alone. */
  stopEvent() {
    return true;
  }
  ignoreMutation() {
    return true;
  }
  destroy() {
    this.slots?.unmount(this.dom);
  }
}

/** An embed block in place of the empty line the caret is on (else under the line), the caret after it. */
export function insertEmbed(view: EditorView, attrs: Partial<EmbedAttrs>) {
  const E = schema.nodes.embed,
    { $from } = view.state.selection,
    para = $from.parent,
    at = $from.before();
  const node = E.create(attrs),
    empty = !para.content.size;
  const tr = empty
    ? view.state.tr.replaceWith(at, at + para.nodeSize, [node, schema.nodes.paragraph.create()])
    : view.state.tr.insert($from.after(), [node, schema.nodes.paragraph.create()]);
  const after = (empty ? at : $from.after()) + node.nodeSize + 1;
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, after)));
  view.focus();
}

/** A media file a line names mid-sentence (`![[pic.png]]`, `![alt](clip.mp4)`): drawn there by the app, as Read drew it. */
export function inlineMedia(
  slots: EmbedSlots | undefined,
  e: { wiki: boolean; target: string; alt: string },
): NodeView {
  const dom = document.createElement("span");
  dom.className = "pm-inline-embed";
  dom.contentEditable = "false";
  slots?.mount(dom, {
    wiki: e.wiki,
    target: e.target,
    part: "",
    alt: e.alt,
    title: null,
    draft: false,
    accept: null,
    set: () => {},
    remove: () => {},
    inline: true,
  });
  return { dom, stopEvent: () => true, ignoreMutation: () => true, destroy: () => slots?.unmount(dom) };
}
