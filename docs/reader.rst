Malachite reader
================

Malachite reader shows a hub as a book: its notes in the order its contents give, with a sidebar of
contents, previous and next, and search. Nothing in it edits, and no cell runs: a cell shows its code
and its saved output. It is installed with Malachite and has no shortcut or icon of its own.

Opening it
----------

In a hub, **Ctrl K › Open in reader** opens the reader in a window of its own, at the note shown (or
at the start of the contents when the note shown isn't one). It reads the hub live: a note changed in
Malachite, or by anyone, shows in the reader as soon as it is saved, and the reader takes your theme
from Settings › General.

The contents
------------

The contents come from the hub's ``toctree`` blocks (:doc:`notes`, A hub's contents: the toctree block): the start
note (``index.md`` unless Settings › Hub › Reader says another) is the root, each line of its
``toctree`` is a chapter, and a chapter that is a folder's ``index.md`` has the pages of its own
``toctree`` as sections, numbered as they are read (2, 2.1, 2.2). Each row is the note's title, never
its file name. Previous and next, at the foot of each page, follow that order; the foot says where the
page is ("page 9 of 17").

The notes in no ``toctree`` are the **Other pages**: listed apart at the end of the contents, in muted
ink, and found by search, but never in previous and next ("not in the contents" at their foot).
Settings › Hub › Reader › Other pages set to Hidden leaves them out of the reader altogether
(:doc:`hubs`, How Malachite reader shows the hub).

The window
----------

- **The bar**: "Malachite reader" with Malachite's mark and the hub's name, or the hub's own title and
  icon when Settings › Hub › Reader sets them; then Search and the Contents key.
- **Contents**, at the left: the chapters fold and unfold; the page being read is marked. Ctrl B
  shows and hides them.
- **The page**, in the middle: its place in the contents above it (the chapters as links) and
  "read only"; a link to another page moves the reader there, Back goes back, and a link to a file
  that isn't a note opens it in a new tab.
- **On this page**, at the right: the page's headings, the one being read in ink; a click scrolls to
  it.

**Search** (Ctrl K, or the Search key) finds pages by their titles and headings, then by the words in
them.

**A narrow window**: On this page goes first; then the contents fold to a slim bar at the left, and a
click on it, the Contents key or Ctrl B lays them over the page until you pick a page (or press Esc).
