// The block kinds the '/' menu offers (malachite#144): each part of the editor registers its own (rules.ts the line
// kinds, the equation, the table, …), so adding or removing one is that part alone, never an edit to a list here.
import type { IconName } from "@paperboatlab/ui";
import type { EditorView } from "prosemirror-view";

export type BlockKind = {
  id: string;
  label: string;
  /** The menu's group: Basic, Math & code, Insert, Embed, Inline. */
  group: string;
  /** A short mono glyph (H1, ∑) or a kit icon. */
  glyph?: string;
  icon?: IconName;
  /** The Markdown shortcut that makes the same (shown in the key column). */
  shortcut?: string;
  /** More words it is found by (latex, math). */
  keys?: string;
  /** Whether a block in the note is of this kind (its handle shows this kind's glyph; a Basic one is a Turn into). */
  is?: (node: import("prosemirror-model").Node) => boolean;
  /** Makes the block where the caret is (the '/' already removed). */
  insert: (view: EditorView) => void;
};

const kinds: BlockKind[] = [];
export const registerBlock = (...k: BlockKind[]) => {
  for (const x of k) if (!kinds.some((y) => y.id === x.id)) kinds.push(x);
};
export const blockKinds = (): readonly BlockKind[] => kinds;
