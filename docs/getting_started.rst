Getting started
===============

Install and open it with the Paperboat CLI (or the Launcher's Apps page). Installing pulls the Julia
and Python runtimes too.

.. code-block:: sh

   paperboat app install malachite
   paperboat app open malachite [<folder>]      # http://127.0.0.1:30474
   paperboat app stop malachite

A folder named on the command line opens as a hub: its settings are written on first open.

To try it on an example hub, press Ctrl K and pick **Open example: Tank Lab** (or run
``paperboat example open malachite/tank-lab``): it opens where it is, in a new window, with a line at the
top saying it is an example. An example is read-only: its notes don't take typing, and nothing saves,
renames, moves, deletes or adds a file in it; its cells run but write nothing into it, and their outputs are kept
outside it (in Paperboat's cache), so the example stays exactly as it came. It keeps no versions and isn't added to the
hubs Paperboat knows. Click **copy it to <folder>** to change it: the copy goes next to the hub you opened
it from (with no hub open, Malachite asks for a folder), becomes a hub of your own and opens in a new window.
The examples are those of
`paperboat-examples <https://github.com/paperboatlab/paperboat-examples>`_ that Malachite opens, and those
of your Paperboat packages; the list needs the Paperboat CLI.

An example that came with a package shows the package's name beside it, in the search and on that line. The examples
of packages you don't have yet are listed after the rest, under **Examples in packages to install**
(``paperboat example list --app malachite --index``; it needs Paperboat 0.5.0 or later). Opening one says what its
package adds and offers **Install and open**: the package installs for you, then the example opens.

Without a folder, Malachite opens on the **Start** page: Open a hub… (the hubs this machine knows),
New hub…, Open folder… and Open file…, and the hubs and notes you opened last. Malachite works in hubs
only: a plain folder asks whether to make it a hub (its files stay where they are) or to open one of
your hubs. A note opened from outside the hub switches to the hub it lies in.

The window
----------

The bar holds the menus (File, Edit, View, Note, Help; every item is in the command search too, Ctrl K)
and, after them, the hub you work in: its menu switches to another hub, makes a new one or closes this
one (back to Start). Below it, the Files panel on the left, the note in the middle and the links on the right;
Ctrl B and Ctrl Alt B hide or show the side panels, and focus mode (Ctrl Shift F, View › Focus mode) collapses both
at once, leaving the note, until the same key opens them again as they were. In a window narrower than 860 px
the rail's pages and tools move to a bar along the bottom, and the panels take the whole width. The note keeps at
least 360 px: in a window too narrow for Files and Links beside it, they fold to their slim bars, Links first, the
one you opened last kept while it fits. A folded panel opened again (its slim bar, its key, View or the Panels key)
lies over the note without squeezing it; :kbd:`Escape` or a click in the note folds it again. Widen the window and
the panels come back as you left them.

When the bar's keys no longer fit (it is measured, not set at a fixed width), they show their icons only: **New note**
loses its label, the hub's well shows its glyph, and each key names itself and its keys in a tooltip when the pointer
rests on it. The menus become one **Menu** key, each menu a submenu of it; :kbd:`Alt` alone or :kbd:`F10` opens it,
its first item focused. Still short of room, the word *Malachite* goes too and Malachite's mark stays. In a window wide
enough for the full bar nothing changes. The keys:

.. list-table::
   :header-rows: 1

   * - Keys
     - Does
   * - Ctrl N
     - New note: a blank one (the New note key's caret has From a template…); what you type right after the name's
       Enter goes into the new note's title (Notes › New note from a template)
   * - Ctrl O
     - Open file…: a picker over the hub
   * - Ctrl Shift O
     - Open folder…: a hub, or a folder to make one
   * - Ctrl S, Ctrl Shift S
     - Save (notes save themselves as you type), Save as…
   * - Ctrl W
     - Close file
   * - Ctrl Z, Ctrl Shift Z
     - Undo, redo: in a note its own steps; with the focus in Files, the last rename, move, trash or new file
       (Notes › Undo and redo)
   * - Del, F2
     - In Files: Move to trash (no question: Ctrl Z brings it back), Rename…
   * - Ctrl Enter
     - Run the cell the caret is in (Cells › Running cells), as Ctrl Enter runs the cell in Julix
   * - Ctrl Shift Enter
     - Run all cells: every cell of the note, from the top (Note › Run all cells), as Ctrl Shift Enter runs the whole
       script in Julix
   * - Ctrl K
     - Search the hub, run a command or open an example (on Start too)
   * - Ctrl B, Ctrl Alt B
     - Show or hide the files and the links
   * - Alt, F10
     - Open the Menu key, in a bar too narrow for the menus (Alt pressed and released alone)
   * - Ctrl Shift F
     - Focus mode (View › Focus mode; Cmd Shift F on a Mac): the files and the links collapse, the note stays; the same
       key opens them again as they were. It works with the focus in a note too; Esc doesn't leave it
   * - Ctrl Shift E
     - Show files: the Files panel, shown if hidden, the focus in it (also the hub key in the bar's well)
   * - Alt A
     - Switch app…: the apps running on this hub, and its recent files
   * - :kbd:`Alt S`
     - Screenshot and annotate… (View; :kbd:`Option S` on a Mac): see Screenshots, below. From the release after 0.3.0
   * - Alt Left
     - Back to the app a morph came from (also the mouse's back button)
   * - Ctrl ,
     - Settings
   * - Ctrl /
     - Keyboard shortcuts: every key, in Settings › Shortcuts

In a browser, Open folder… and Open file… take a typed path; in a Paperboat window they open the
system's dialog.

**Screenshots** (from the release after 0.3.0). **View › Screenshot and annotate…** (:kbd:`Alt S`, or :kbd:`Ctrl K`)
takes a screenshot of the window, a panel or a region, light, dark or both, to mark up in the annotate window and copy
(**Copy**, :kbd:`Ctrl C`) or save (**Save…**, :kbd:`Ctrl S`). **View** also has **Screenshot the window to the
clipboard** and **Retake the last screenshot**. In a browser, it asks to share the tab at each capture; in a Paperboat
window opened from the Launcher it doesn't. What is Malachite's own:

- **Save…** writes into the hub's ``screenshots/``: ``<name>-light.webp``, ``<name>-dark.webp`` (or ``.png``) and
  ``<name>.scene.toml``, the scene Shots reads (``shots run``) to take it again. They show in Files at once.
- **Saving a name that is there already** replaces its files, and the old ones go to the hub's trash, so they can
  come back (Notes › Undo and redo).
- **Save…** is greyed on Start, with no hub open, and in an example hub, which is read-only; **Copy** still works.
- **With the Helix keys** (Settings › Editor › Keys), :kbd:`Alt S` in a code editor (Edit source, a cell) is Helix's
  own: use :kbd:`Ctrl K` there.

The capture dialog, the tools and their keys, Retake and the scene file are the same in every Paperboat app:
`Take and annotate a screenshot <https://paperboatlab.org/paperboat/dev/user/screenshots.html>`_ in Paperboat's user
manual.

**When Malachite stops.** A window whose Malachite stopped (``paperboat app stop malachite``, or its session ended)
and that nothing answers for any more, or whose address another server answers now (Malachite started again, or
another Paperboat's), says so at once with a card, *Malachite stopped*. The other server knows nothing of the hub the
window shows, so the window doesn't carry on: while the card shows, no key, menu, search or click of the window runs.
The card has two keys only, **Reload** (the page as the server then serves it) and, in a Paperboat window, **Close
window**; :kbd:`Escape` doesn't close it. Reload once Malachite runs again.

Settings (File › Settings…, the rail's Settings, Ctrl ,) is one window with a page per subject:
General (the theme, Light, Dark or System, and the interface scale, Compact (75 %), Default or Large (125 %), which sizes text, icons and keys alike;
both apply to every Paperboat app; View › Theme sets the theme too), Malachite (how notes open and where cells run), Editor (the code's colours, font,
size, tabs, wrapping, completion and lint, for notes, cells and other files; a note's text always
wraps; Preview tabs, on by default (Notes › Tabs and previews); and the Keys, Standard, Vim or Helix), Hub (the open hub's name, author, history and folder; with no hub open, Connect to a hub…)
and Shortcuts.

Settings are kept in Paperboat's ``settings.json`` (Hubs › What every app shares),
so every Malachite window has them, whatever its port, and keeps them after a restart. The Editor page
applies to every Paperboat app with an editor. A change made in another window, another app or by hand
shows at once. With Vim or Helix, the mode and the ``:`` line show under the text, ``:w``
saves the note (in an example it says the example is read-only), and Malachite's keys still work in every
mode: :kbd:`Ctrl S` saves, :kbd:`Ctrl Enter` runs the cell the cursor is in and
:kbd:`Ctrl Shift Enter` runs all the note's cells.

**The Files panel.** Its head has keys for New file, New folder and the trash (the hub's trash, listed in the
panel). A right click on a file or folder, or the Edit menu for the open file, renames it, moves it to the trash
or copies its link or path; a drag moves it. Each of these is a step that :kbd:`Ctrl Z` in Files takes back
(Notes › Undo and redo). A right click on a file or folder, or on a tab, also has **Make a package from these…**: the
file, or the folder's files, made into a package (Hubs › A hub's packages).

**Important files and All files.** The Files panel shows your own files: notes, scripts, data, figures
and models. Its filter key (or View › Show all files, or Ctrl K) shows the rest too: the hub's settings
(``.malachite/hub.toml``, read-only there: change it in Settings › Hub), a Julia environment (``Project.toml``,
``Manifest.toml``), a station's settings (``station.toml``, ``descriptor.toml``), the views' files, an example's
manifest and goldens, and what a build or an app makes (a ``build/`` or ``out/`` folder at any depth, caches, lock
files). Search follows the same choice; a file you open stays in the tree, marked *hidden*. The hub's ``ignore`` hides what it names either way.
The choice is kept in ``settings.json`` (``"malachite.files": "important"`` or ``"all"``).

.. note:: Not written yet: a first note with a cell, a link and a property, with a screenshot.
