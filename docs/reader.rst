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

Exporting the hub as a site
---------------------------

In a hub, **Ctrl K › Export hub as a site…** writes the hub as a folder of pages that any static server
shows, from any path. The first time, it asks for the folder (outside the hub); the next export of this
hub on this computer goes to the same folder, replacing the last one. Its toast says how many pages it
wrote and where, with **Open in browser** (Malachite shows the last export at ``/site/``, read-only, as a
static server would) and **Show folder**. ``paperboat hub site <hub> <folder>`` does the same without a
window, for a release build or a docs site. The folder holds:

.. code-block:: text

   <folder>/
     index.html                  the start note
     getting-started.html        one page per note, at its hub path, .md made .html
     stations/wiring.html
     glossary.html               an Other page (left out when Other pages are Hidden)
     stations/images/rig.png     each file a page shows (pictures, video, sound, diagrams), at its hub path
     reader.js, reader.css       the reader: search, folding, the narrow fit, moving between pages
     reader/contents.json        the contents, the title and the icon
     reader/search.json          each page's title, headings and words, for search
     reader/help.json            help ids to a page and a heading, from the notes' front matter
     reader/fonts/, reader/icon.png
     README.txt                  how to serve it
     .malachite-site             says the folder is an export, so the next one may replace it

Each page is whole HTML that reads without script: the contents as a list of links, previous and next
as links, a cell as its code and its saved output. Links are relative. Nothing else of the hub goes
out: no ``.malachite/``, no note the reader doesn't show, no file no page shows (a link to such a file
is its text only).

The folder must be outside the hub, and empty or an earlier export: an export replaces what the last
one wrote there and keeps any file you added beside it (a ``CNAME``, say), and it refuses a folder with
files no export made.

**Help ids.** A note says which of the app's help ids it documents in its front matter, and the export
gathers them into ``reader/help.json`` for F1:

.. code-block:: yaml

   ---
   help: [simplicial.panel.flow, "simplicial.dialog.run#Running a flow"]
   ---

An id alone points at the page; ``id#heading`` at one of its sections.

Exporting a note as HTML
------------------------

**Ctrl K › Export note as HTML…** saves the note shown as one HTML file with everything inside it: a
report is a note exported this way. Its pictures, video, sound and quick diagrams are in the file, its
plots and flows are drawn as pictures, a cell shows its code and its saved output, and the note reads in
Malachite's type, its fonts in the file too. It has no script, and nothing it needs is beside it: it
opens in any browser, offline, and a mail or a chat takes it as it is. A link to another note of the hub
is its text only (the other note doesn't go with it); a link to the web stays a link. A file over 25 MB
(a long video) is left out of the page.

In a Paperboat window it asks where to save the page; in a browser it downloads it.
