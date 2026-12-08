Cells
=====

A cell is a fenced ``julia`` or ``python`` block in a note. It runs in the hub's session for that
language, on a lease from ``paperboatd``; the runtime runs in a container and pulls its image the
first time ("Downloading the Julia runtime" while it does). Outputs are kept under ``.malachite/out/``
(an example's in Paperboat's cache, so the example stays as it is).

Running cells
-------------

**Run** on a cell runs it in the note's folder. Cells of one language run one after another, and every
note of the hub shares the language's session: a variable set in one note is there in the next.
In the note, :kbd:`Ctrl Enter` runs the cell the caret is in, as its **Run** does (in **Edit source** too, where the
cell is text). **Note › Run all cells** (:kbd:`Ctrl Shift Enter`, in the note or in Edit source) runs the note's cells
from the top, in order whatever their language; once a
cell fails or is stopped, the cells after it are skipped and keep the outputs they had.

**Stop** interrupts the running cell. A cell that doesn't stop within 3 s (a Julia loop that never
allocates or yields) restarts its session, and says so. **Note › Restart the Julia session** (or
Python) starts afresh: the variables are gone.

Where a cell's files go
-----------------------

A cell runs in its note's folder, and a run card in its file's, so a relative path lands beside the note:
``plt.savefig("figure.svg")`` or ``CSV.write("results.csv", df)`` in ``notes/tank.md`` writes
``notes/figure.svg`` or ``notes/results.csv``, and ``out/data.csv`` writes ``notes/out/data.csv``. An absolute
path, or ``../``, reaches any folder of the hub. The files are yours: written as you, in the hub you opened, and they
show in the file tree as they appear. The hub's history keeps a version of each a few seconds later, as of a note you
save; a new hub's ``ignore`` leaves ``out/`` out of the history and the tree, so write what a run makes again
into an ``out/`` folder (:doc:`hubs`).

A cell can't write the hub's own folder, ``.malachite/``: its settings, the history bundles, the kept outputs, the
trash. Writing, adding, removing or renaming anything there fails with *Read-only file system*. Paperboat
mounts the folder read-only over the hub in the runtime's container, which needs Paperboat 0.6.0 or later. With an
older Paperboat, a cell writes nothing in the hub, as before, and the first write it refuses says so. Natively, with no
container engine, the runtime is your own process: a cell writes the hub, and nothing keeps it out of ``.malachite/``.

In an example, a cell writes nothing. A write into it fails with *is read-only: it is an example; copy it to change
it*, whatever path it names. The runtime's working folder and the temporary folder can still be written. Click
**copy it** to make a hub of your own, where cells write as above.

Run cards
---------

A ``.jl`` or ``.py`` file the note embeds, ``![[models/tank_step.jl]]``, shows as a **run card**: the
file's path (it opens the file, a ``.jl`` in Julix when it is installed), its language, its source folded,
and **Run** (:kbd:`Ctrl Enter` in the card, or on its line in Edit source). It runs as a cell does, in the hub's
session, but in the file's folder (as Julix runs it, so its relative paths are its own), its output below the card, and **Note › Run all cells** runs it in its place
in the note. Its result is kept against the file's text: the pill says *cached* with the time it ran,
*stale · file changed* once the file has changed since (a banner says when, the last output stays, dimmed,
and **Rerun** runs it again), *not run*, or *failed*. A run that fails or is stopped shows its error above
the last good result, which is kept until a run works or **Clear output** forgets it. A file over 1 MB
isn't read: its card says it is too big to run in a note.
Its menu has **Open**, **Copy path**, **Rerun** and **Clear output**. In an example a card runs, and its
output is kept outside the example, as a cell's.

Outputs
-------

Text, values, errors with their traceback, and pictures (PNG, SVG) show under the cell. A JulixPlot
figure shows as its SVG. HTML from a runtime shows as its text.

Packages
--------

A package is added with ``paperboat addon add julia-package <name>`` (or ``python-package``), or in the
Launcher: its **Packages** page, or **Runtimes › Packages** (**Note › Manage runtimes…**). It is installed
once, for you, and every hub has it; there is no install for one hub only. A package a hub had from
before stays in that hub; ``paperboat package doctor --fix`` installs it for you, for every hub. A new
package works in a running session with no restart; an update takes effect after a session restart (see
below). A hub's own ``Project.toml`` and ``Manifest.toml`` are Julia's and still come first in that hub:
when the hub was copied, moved or synced from another machine, the first Julia session installs what the
Manifest records first ("Installing 37 packages from the hub's Manifest.toml") and leaves the Manifest as
it is.

A package installed for you while Malachite is open (Paperboat Launcher › **Packages**, ``paperboat package
install`` in a terminal, another app) is ready in the running sessions with no restart: a notification
says so, for example *ControlSystems 1.10.2 is ready · from control 0.3.1 · Julia cells can use it now, no restart*.
(For Python, Malachite clears the session's import caches when the news comes, so the next ``import``
finds it.) An update is different: a session keeps a package it already imported, so the new version
takes effect after that language's session restarts, and the notification offers **Restart Julia** (or
Python). A package removed stays loaded in a session that already imported it, until the session restarts. A
package Malachite installs says *from Malachite* in the Launcher's notifications.
