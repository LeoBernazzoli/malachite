# Architecture

The plan and the decisions the spec left open: `plans/2026-11-24_21-50_malachite_v0_1.md` in the
workspace (pb#415). This page is the map.

## 1. Overview

Malachite is an app server and a page. The server owns the hub it works in (a folder; one at a time,
switched at runtime; none is the page's Start) and speaks two protocols of the platform: `paperboat-control/0` to `paperboatd` for leases, and `paperboat-runtime/0` to the
session runtimes the leases start. The page is a client of the server only.

```mermaid
flowchart LR
  P[page: React + @paperboatlab/ui] -- "HTTP JSON + SSE (127.0.0.1)" --> S
  subgraph S[malachite server]
    V[Hub: files, log, seal] --- I[Index: titles, links, tags]
    X[Sessions: one lease per language] --> C[Control client]
    X --> R[Runtime client]
  end
  C -- paperboat-control/0 --> D[paperboatd]
  R -- paperboat-runtime/0 --> K[(julia / python session)]
  D --> K
  V --- F[(the hub folder)]
```

## 2. Codemap

- `server/note.ts`: a note's parts: front matter (a YAML subset), title, tags, `[[links]]`, cells and
  their hashes, and its run cards (malachite#91): an embedded `.jl` or `.py` (`withFiles`) is a cell whose code is
  the file's, hashed with its path; `Sessions.cells` reads them, so Run, Run all and the outputs are a cell's. A card
  keeps its last run only: one of an older text of the file is the page's *stale*. Pure functions.
- `server/starters.ts` (malachite#98): what a linked file not written yet starts with, for our apps' files only (`.md`, `.diagram.svg`,
  `.jl`, `.py`, `.psf`, `.mo`, `.csv`); `Hub.createFile` writes one at the link's path (`POST /api/create`). The page's `client/create.ts`
  says where a link puts its file and which of a note's links could be created (Note › Create all missing; never in an example).
- `server/hub.ts`: `Hub`: its settings in `.malachite/hub.toml` (schema 3: id, name, author, created, keep,
  ignore; a schema 1 `hub.toml` at the root moves there on open, a schema 2 root `log/` into `.malachite/log/`), set only through `set` (the Settings
  pane, `paperboat hub config`); every path through `resolve` (inside the hub, symlinks too), the tree,
  read/write (atomic), create (id, time, author set here), one property set (a board move), move, the trash (`.malachite/trash/<id>/` with `trashed.json`: list,
  restore beside a newcomer, delete for good, empty), seal, and
  the activity log (`.malachite/log/<machine>/YYYY-MM.jsonl`: a file per machine, so a sync never conflicts).
- **Examples** (paperboat#75, #91): an example of paperboat-examples opened where it is is read-only. `hub.ts`
  `exampleAt` knows one as paperboat says: the folder the server was started on with `PAPERBOAT_EXAMPLE=<id>`
  (`paperboat example open`; `launched` at the start, and then the folder opens as the hub even with no
  `.malachite/`), else `<root>/<group>/<example>/` with its `example.toml`, `<root>` being one that `paperboat
  example list --json` names (its entries' `root`). Only with an older paperboat, which names none, it falls back
  to `$PAPERBOAT_EXAMPLES_DIR` and GitHub's copy (`<home>/cache/examples`). Its id is `<group>/<example>` and its
  name `example.toml`'s; a copy of it (the banner's Copy) is none. Its
  `Hub` writes nothing in its folder: every change refuses (`writable()`, 403: rename, move, trash, seal, a
  property, a setting, a save, an upload, a version restored), its settings are read and never upgraded, its
  state (`Hub.state`: the log, the cells' outputs) is `<home>/cache/malachite/examples/<id>/` instead of
  `.malachite/`, its `History` is off, no `serving.pid`, and it joins neither `hubs.toml` nor `recent.json`
  (an entry an earlier Malachite wrote leaves both when read). `GET /api/workspace` says `example: { id, name }`:
  the page shows the banner (with Copy) and is read-only (editors, file menu, tree drag and drop, Views,
  Settings › Hub), however it was opened, with or without `?example=`. Every lease on it (the cells' sessions,
  the Julia packages' exec) asks for `readonly: true`, which paperboatd keeps on every backend (`:ro` in a
  container, Landlock natively on Linux, `sandbox-exec` on macOS, else that backend is refused): a cell's write
  into the example fails with the runtime's "is read-only: it is an example; copy it" whatever path it names,
  while its working folder and the temporary folder stay writable.
- `server/hubs.ts`: the hubs this machine knows, `$PAPERBOAT_HOME/hubs.toml` (id, path, place): every
  app and the Launcher read it; a hub is found by its id, so a rename or a move keeps it.
  Cloud hubs v1 are synced folders, as in Obsidian: the provider's desktop app keeps the folder in sync,
  `placeOf` names it from the path (Dropbox, OneDrive, Google Drive, iCloud Drive), and `conflictsIn`
  finds the copies a sync client leaves when two machines change a file (marked in the tree, told on
  open). Paperboat syncs nothing itself; the per-machine history bundles make that safe.
  Also `malachite.toml` under `$XDG_CONFIG_HOME/paperboat` (as Julix's `julix.toml`), the editor settings
  the kit's `useEditorSettings` reads and writes (`GET`/`PUT /api/config`), one file for every Malachite
  window whatever its port; a window's older localStorage copy (`malachite.editor`) seeds a first file.
  It also keeps Malachite's side of the shared store (plans/2026-11-26_11-05_one_file_workflow.md, "The
  contract every app follows"): `recent.json` (hubs and notes as they open, newest first, 40 at most, every
  app's entries kept) and `settings.json` (the theme), both written whole to a temporary file, then renamed;
  `hubAbove` finds the hub a path lies in.
- `server/history.ts`: `History`: Git underneath, never shown. The Git folder lives outside the hub
  (`$PAPERBOAT_HOME/hubs/<id>/git`, work tree = the hub); a version a few seconds after files change
  (described in words), `versions` (the hub's or one file's), `restore` (the version before is kept);
  this machine's history packed in `.malachite/history/<machine>.bundle` (every few minutes and on
  close, written whole then renamed) and every other machine's bundle merged in on open (their past,
  the files as they are).
- `server/cli.ts`: `paperboat hub …` (through `commands.toml`, `bin/malachite hub …`): list, show, new,
  add, rename, config, move, history, restore, trust, untrust, remove. `move` refuses a hub a Malachite serves (`.malachite/serving.pid`).
- `server/trust.ts`: the hubs you trust (paperboat#259, malachite#204), `$PAPERBOAT_HOME/trusted-hubs.json`, never
  in the hub: each its canonical folder and its id together (a hub.toml can claim any id). `hub new` trusts what it
  makes, `move` carries trust, `remove` forgets it; `infos()` gives each hub's `trusted`.
- `server/templates.ts` and `addons.toml`: the add-on kind `template` (malachite#204): `malachite template
  install|uninstall|list` (server/cli.ts) keeps a package's notes in `$PAPERBOAT_HOME/templates/<name>/`; `GET /api/templates`
  lists them (`shelf`: each with its package, version and hub from `paperboat addon list template` and `package list`,
  each note with its look), and `POST /api/note` with `template: {name, file}` makes a note from one (`Hub.create`; never the
  template's `NOTE_OWN`: id, time, author, title, seal).
  The page's picker: `client/TemplatePicker.tsx` (the kit Dialog), its words `client/templateWords.ts`; the command
  `note.fromTemplate` in App, greyed with `NO_TEMPLATES` when there are none, then the kit AskDialog for the name;
  the head's New note is the kit `SplitKey` (its press a blank note, its caret Blank note and From a template…).
- `server/hubPackages.ts`: a hub's packages as it opens (malachite#204): `paperboat package check <hub>`'s rows; the
  hub's own (`install.path`) installed from its folder (`package install --from … --hub`; a newer version of one installed from it, `package update <name>`, as `install --hub` refuses an installed package; `ownFolder`: inside the hub, links followed) when it is trusted, else
  asked once per version (`trust.ts`'s `asked`); clashes said; index rows for the notice. Routes
  `/api/hub/packages/open|answer|check|ask|install` (`install` of the hub's own in a hub you don't trust returns its question, `askAgain`, instead), `/api/hub/trust` and `/api/hubs/brought|remove` (`broughtBy`: what only a hub brought); the page's question is `client/HubQuestion.tsx`, its words `client/hubAsk.ts`;
  its NeedsNotice is the kit's (`@paperboatlab/ui/packages`), Settings › Hub › Packages `client/HubPackagesSettings.tsx` (Add to this hub… `client/AddToHub.tsx`), their rows' words `client/hubNotice.ts`.
- `server/hubToml.ts`: `hub.toml [packages]` changed as text (`withPackage`, `withoutPackage`, `packagesIn`), the rest of
  the file as written; a form it doesn't edit is refused. `Hub.setPackage` and `Hub.packages`; routes `GET /api/packages/installed`,
  `/api/hub/packages/add|takeoff` (× never uninstalls). `Hub.save` keeps the file's tables after its settings.
- `server/make.ts`: Make a package (malachite#204, #226): the files something takes (each kind's `make` endings from
  `paperboat addon kinds`), the dry run as the kit takes it (`package make --dry-run`, with `installed`, `package list`'s
  row of that name: the CLI's own since paperboat#375, else asked of `package list`), the make (`--hub` or `--to`; its version from make's answer, else the made manifest's: `madeVersion`) and, as its own call, its install (`--hub` only for one made in the hub's `packages/`, the only folder `--hub` takes). Routes `/api/make/files|dry|install|pack`,
  `POST /api/make`; install and pack take only a folder this server's make wrote; `/api/launcher` with `page: "packages"`.
  The page: `client/MakePackage.tsx` (the kit's MakePackage over Malachite's calls; Settings' is its `pick`), words
  `client/makeWords.ts`, the Files menu's item in `fileMenu.ts`.
- **Important files** (malachite#95): `NOT_IMPORTANT` in `hub.ts` (`ignore`'s pattern meaning) and an example's goldens
  (`example.toml`'s `golden =`) say which files are minor; `Hub.minor` marks them in the tree (`shown()`, with
  `.malachite/hub.toml`) and the index. The page hides them unless `[files] show = "all"` in `malachite.toml`.
- `server/index.ts`: `Index`: built from the files at start, then kept by `apply(changed)` from `fs.watch`:
  only the paths a change batch names (a file read again, a folder that appeared walked, one that went
  taking what was under it), never the whole hub (a synced folder's every stat is the network); link
  resolution (path, name, the nearest of several) through a map of names, so a `[[name]]` never scans every
  item; backlinks with their line.
- `server/control.ts`: `Control`: one connection to `paperboatd` (started on demand, as the CLI does);
  leases belong to it, so closing it releases them.
- `server/runtime.ts`: `Runtime`: the framed client of a runtime's socket; requests in order, `stream`
  and `display` notifications by request id.
- `server/changes.ts` (paperboat#258): paperboatd's `packages.changed` that touch a kind Malachite uses (`PAPERBOAT_USES`,
  which `paperboat app open` sets from apps.toml; Julia and Python packages otherwise; paperboat's `eventForApp`
  rule), sent to the page by `Sessions` as `packages` events with the toast's words. No restart for a new package: the
  runtimes' paths have the user's environment, and for a Python one `Sessions` clears the running session's import
  caches (`importlib.invalidate_caches()`, queued behind its cells). An update takes effect after a session restart,
  which the toast offers (`restart`: the languages). The server sets `PAPERBOAT_FROM=malachite` when `app open` didn't, so its own
  changes reach the Launcher's bell as from Malachite.
- `server/sessions.ts`: `Sessions`: one session lease per language for the hub; cells queue per
  language, run in their note's folder (a run card in its file's), and write into the hub: a hub the user opened
  is the user's (the owner, 2026-12-08), so its lease asks for `policy.writable_project` and for `.malachite`
  read-only over it (`sessionAccess`: `readonly_paths`, kept in a container, not natively), and a
  relative path lands beside the note, the file the user's own. Only when paperboatd keeps `readonly_paths` (0.6.0 on:
  `hello`'s `features`, and the lease lists `.malachite`); otherwise the hub stays read-only to cells, and the first
  write refused says why. An example's asks for `readonly`. Their outputs are written to
  `.malachite/out/<note id>/<cell hash>.json` with the runtime, image digest and backend that made them.
  Interrupt answers at once: SIGINT through the daemon, and no answer within 3 s restarts the session; a
  cell still waiting for its session stops the start. A start also stops when its lease's runtime ends,
  instead of waiting out the connect. Note › Run all cells (`runAll`) queues a note's cells in order across languages (each waits for the one
  before it); after one fails or is stopped the rest are `skipped`, keeping the outputs they had. A cell whose
  session ends says why (a restart, an interrupt it didn't heed, the hub closing, else the runtime's last log
  lines). A closed hub's `Sessions` (`stop`: the hub switched) starts no session again and runs none of its
  queued cells. A JulixPlot figure (`application/vnd.paperboat.figure+json`, no picture) gets its SVG asked of
  the session (`ans`), as Malachite draws pictures, not scenes. While a session starts, the `session` event's
  `detail` says what it does (the runtime downloaded, the hub's packages installed): the page's toast.
- `server/packages.ts`: before a hub's first Julia session, the packages its `Manifest.toml` records that its
  deps volume lacks (a hub copied, moved or synced, a fresh install, an example) are instantiated, as Julix
  does (julix#47): an exec lease with the network, the project read-only. A failure lets the session start,
  its first cell saying why.
- `server/main.ts`: the HTTP server. The workspace is switched at runtime (`POST /api/workspace`: a known
  hub by id, a folder or a file by path, which opens the hub it lies in, `make` turning a plain folder into a
  hub, or nothing: the Start page); a plain folder answers 409 with `notHub`, as Malachite works in hubs
  only. Opening a hub builds its `Hub`, `History`, `Index`, `Sessions` and watcher (its `files` event says
  what changed, with the items: `changed`, `items`, `gone`, and `tree` when a file came or went, so the page
  patches its index and asks for the tree only then; while it opens, `opening` events say what it does, "Reading
  the history", "Indexing 4 812 files", which the page's Start shows through the kit's `useOpening`); the one before closes
  after (its sessions end, its history is saved, `serving.pid` goes), so a hub that can't open leaves the
  old one open. Every hub route answers 409 while none is open. Another app's file opens there (`paperboat app open <app> <hub> --no-open`,
  then `?open=<path>`: the app works in the hub) or is copied out to `~/Documents/paperboat/<app>/` (no tie
  to the hub); the page from `dist/`, the JSON API, Server-Sent Events, a file's bytes
  with byte ranges (a video seeks), and uploads (to a temporary name, then renamed; a replaced file goes to
  the trash, a taken name becomes "<name> (2)"). The examples (paperboat#72) are the CLI's: `GET /api/examples` is
  `paperboat example list --app malachite` (`[]` without the CLI or when it fails), `POST /api/examples/open { id, to? }` is
  `paperboat example open <id> [--to <folder>]` (paperboat#75: the example where it is, its checkout or GitHub's
  cache, in a new window). `--to` is where its Copy goes: the page's `to` (an example's window passes its own on,
  null: none), else the open hub's parent folder, where the user keeps hubs (never the hub itself: one hub
  would nest in another, its index, history and watcher taking in the example's notes). `POST /api/examples/copy
  { id, to }` is the banner's Copy: `paperboat example copy <id> --to <to>` (no `--open`), then `hub.ts` `detach`
  makes the copy a hub of its own (a new id, else it is a second root of the example's id, which hubs.toml keeps
  one root for and the history's Git folder is named by; and none of the example's `.malachite/` state but
  `hub.toml`), then `paperboat app open malachite <copy>`. An id or a folder that could be an option is a 400
  and never reaches the CLI; the CLI's failure is the page's toast. Malachite ships no example hub of its own:
  Tank Lab is `malachite/tank-lab` in paperboat-examples.
- `client/`: `App.tsx` (the shell: bar with the menu bar and the hub's workspace well, rail, cards, tabs,
  search, dialogs; one command list (`Command[]`: the kit's `fileMenu` with `hubOnly`, then Edit, View, Note,
  Help, then the kit's `exampleCommands`: Open example: <name>, in menu "examples", which is no menu of the bar, so
  only Ctrl K lists them; Ctrl K works on Start too; an example's window (the kit's `exampleFromUrl`, read once
  at load) has the kit's `ExampleBanner` first in `.pages`, its Copy to `?to=`, else a folder asked for as Open
  folder… asks: the shell's picker or `TypedPath`) read by `MenuBar`, the command search and `useShortcuts`, chords such as Ctrl Shift O included; Settings (the kit's `Settings`: General, Malachite, Editor, Hub,
  Shortcuts; Help › Keyboard shortcuts opens it on Shortcuts); the
  Start page with no hub; Open a hub (`ConnectHub`), our picker over the hub for Open file… and Save as…,
  `NotAHub`, `Unsaved` (the autosave waits while it asks), `TypedPath` in a browser and
  `window.paperboatShell`'s dialogs in a Paperboat window; tabs kept per hub; what is typed held outside the page's state (a key redraws the editor, not the page) and saved 700 ms after the last key; the index patched from the `files` events; a note as Read, Live (the kit
  editor with its `livePreview`, a cell's Run key saving then running it) or Edit; files that aren't notes, a CSV
  plotted), `Note.tsx` (properties, the Read view, cells and outputs), `fileMenu.ts` (the brand file menu
  for the kit's tree), `Graph.tsx` (the hub graph and the local graph, the kit's note graph), `Trash.tsx` (the hub card's trash), `Media.tsx` (pictures, videos, sounds: the kit's player and image
  editor; Read draws them into `.media-slot`s, Live through the kit's `embeds`), `Views.tsx` and `views.ts`
  (board, list, timeline over `views/*.toml`), `Side.tsx` (the Links card, the
  rows for the kit's runtimes key from `GET /api/runtimes`; Note › Manage runtimes…: `POST /api/launcher`, `paperboat launcher --page runtimes`, the Launcher on its Runtimes page, paperboat#69), `markdown.ts` (marked with wikilinks, embeds and callouts), `callouts.ts` (the callout kinds: aliases, icon, colour role), `noteSize.ts` (the note text's size: the foot's − size +, Ctrl = and Ctrl -, `--note-scale` on the note card), `files.tsx`, `api.ts`.
- **The one-mode editor's document** (malachite#141, #142): `client/editor/markdown.ts` reads a note into a
  ProseMirror document (prosemirror-markdown's schema plus a `$$` math block and a `raw` block) and writes it back
  with block-level write-back: each top-level block keeps the exact text it was read from (by node, so an edit
  that replaces the node drops it) and an untouched block is written as it was; only an edited block goes through
  the serializer. The blank lines after a block are its `gap`; the front matter and what precedes the first block
  are the document's. What the schema can't hold (a table, HTML, a link reference definition) is a `raw` block kept
  as written. The golden rule, `test/roundtrip.test.ts`: every `.md` in paperboat-examples (and `test/roundtrip/`)
  opened and saved unchanged is byte-identical.
- **Tables** (malachite#64): `client/table.ts` reads a GFM pipe table (outside code fences) into a grid and writes it
  back aligned (padded columns, the delimiter row's colons, `\|` in a cell; a blank header row is "no header"; widths
  in one `<!-- table widths: … -->` comment after it, which Read hides); `client/TableGrid.tsx` draws each table in Live
  as a block widget, edited in place (Tab, Shift Tab, Enter, a tab-separated paste, the column's menu, its edge
  dragged, the toolbar), every edit the smallest change to the editor's text, so Ctrl Z is the editor's history. An
  example's or a sealed note's table is drawn plainly. Note › Insert table. `client/tableEdit.tsx`: in Edit, the cell under
  the cursor is marked and the same toolbar (`TableBar`) sits over the table; Tab, Shift Tab and Enter move between cells
  and write the table back aligned.
- **Quick diagrams** (malachite#45): `server/diagram.ts` (pure, so the server's starters write with it and the page draws with it) is a diagram's file, `diagrams/<note>-<n>.diagram.svg` beside
  the note: the SVG is the picture (any viewer draws it; its own `<style>` has a `prefers-color-scheme: dark` block), and
  `<metadata id="malachite-diagram">` holds the shapes and arrows as JSON, one line each, written the same every time;
  also the arrows' routing (one or two right-angle bends), align, distribute, and a Mermaid flowchart converted.
  `client/Diagram.tsx` is the drawing surface on React Flow (the kit's undo), the note's figure in Live with Edit
  (`DiagramEmbed`), and a `.svg` opened on its own (`DiagramFile`: the surface when it has the metadata, read-only in
  an example; else a picture). `client/lineKeys.ts`: Live's + beside the line under the pointer (the note's menu:
  Insert table, Insert diagram, the cells), the place a new diagram is drawn before Done writes it with one image line
  (nothing drawn, nothing written), and a ```mermaid fence's Convert to a drawing. `Hub.rename` moves a note's
  `diagrams/….diagram.svg` along when the note changes folder, so its lines still show them (a copy when another
  note shows it too; everything put back if one can't follow). `fromSvg` keeps a file's numbers in bounds and drops
  arrows to nothing or to their own shape, and labels lose control characters, as a hub can come from anyone.
  The index (`server/index.ts`) reads a `.diagram.svg`'s labels from its metadata (`labels`) and a note's diagram lines
  (`diagrams`), so Search finds a note by its diagram's text. The line's + menu picks a table's size on a grid
  (`TableSize`); the surface's Arrow tool (A) joins two shapes dragged across, its drop snapping to the shape under it.
- **Flow cards** (malachite#103): a note's `![[x.psf]]` or `![[x.pst]]` draws the Simplicial file read-only
  (`client/FlowCard.tsx`). A `.psf` is read with the kit's `parseFlow` (`@paperboatlab/ui/flowfile`, Simplicial's own
  check), so a damaged file says what Simplicial says. A `.pst` is a zip: `server/station.ts` reads its PACKAGE.json
  and descriptor.toml (a small zip reader, and a TOML reader for what descriptors use) for `GET /api/station`: name,
  version, language, objects, toolkits, the starter `[graph]` (checked by the page with the kit's `graphProblem`) and
  the hub's `.psf` files on that station. A `.pss` (a subsystem or story file, simplicial#235) draws as its block
  from outside (its In and Out blocks as ports, `blockOf`) with its parameters (its mask), and Expand draws its inside;
  the kit's `parsePss` (`@paperboatlab/ui/flowfile`) says what Simplicial says of a damaged one. The drawing is the kit's `FlowPreview` and `SubsystemPlate`
  (`@paperboatlab/ui/canvas`, paperboat-ui#163): blocks at their places, ports from the wires (a flow file has no
  catalog), subsystems and stories as one block, frames, and a part with stubs for the wires leaving it. `client/flow.ts`
  (pure, tested) finds the part (`#name`: a group's label when one group has it, else its id) and a `.pss`'s block. The `#part` comes
  from the link parsers, which already split it off before resolving (Read: `markdown.ts`; Live: the kit's embed
  widget hands it over). A link `[[x.psf#part]]` stays a link and names the part in its text. Open in Simplicial is
  `openApp`, Copy to Simplicial in an example.
- **Embeds of other files** (malachite#104): `![[note]]` (`#Heading`: its section), `![[x.csv]]` and `![[x.mo]]`
  are drawn by `client/Embeds.tsx` (pure parts in `client/embeds.ts`: the section, the CSV's first rows, what a `.mo`
  declares, read with patterns). Read leaves a `file-slot` for them as for a flow (`markdown.ts`), Live's embed widget
  the same; App's `embedFor` picks the card. A note shown inside another renders `flat`: its embeds are links, so
  nothing nests. The card's Open is its app's (`OWNER`), or a tab here.
- **Help ids, messages and the docs export** (paperboat-ui `docs/export.md`): `client/help.ts` names every panel, page
  and dialog (`INTERFACE`, `HELP.<name>`, in window order): the kit's `Panel` and `Dialog` take it as `data-help` (a kit
  dialog or an `AskDialog` through `HelpScope` or `help`, the rail through its `help`, the notices through a
  `display: contents` wrapper), and F1 opens `https://paperboatlab.org/docs/malachite/<docs>/help/<id>.html` for the one around the focus
  (the kit's `helpAtFocus`), else Malachite's docs (`/docs/malachite/<docs>/`, as Help › Malachite docs). F1's entry (`help.docs`' `keyDoes`) says so in Settings › Shortcuts
  and `keys.json`. `<docs>` is `__DOCS__` (`scripts/build.ts`, the kit's `docsVersion`): a release's version when the commit is its
  tag, else `next`. `shared/messages.ts` is the message catalogue, run by the page and the server alike: every toast the page
  shows (`toast(id, values)`, or `news(said)` for one the server worded) and every refusal the server sends
  (`HubError`, `ControlError`, `NoSession`, the packages news: `say(id, values)`, sent as `{error, id}`), each with what
  it means and what to do; a toast of one has Learn more on its page. Malachite declares the ids and the messages;
  the behaviour is the kit's: `appDocs` (`HELP`, `docsAt`, `toast`, `news`, `f1Key`, `openDocs`) and `catalogue`
  (`say`, which the server runs too, from `@paperboatlab/ui/messages-server`). The window is in the kit's `DocsScope`
  (`docsAt()`), so the kit's own toasts (Files' undo history, a failure) link to their entries in Malachite's docs.
  `client/commands.ts` is the command registry (`malachiteCommands`), pure, so `npm run docs:export`
  (`scripts/docs-export.ts`) writes the keys, the Ctrl K commands, the settings, the messages and the help ids to
  `docs/export/` from the code (committed; CI fails when it is stale), where the docs build reads them.
- **From the kit** (`@paperboatlab/ui`): the shell's parts (the bar `.win > .bar`, MenuBar and the command
  registry, WindowKeys, Rail, Panel, PanelsKey, Search, Menu, Dialog, Settings, ThemeSetting, ShortcutList, Toasts, Notifications,
  RuntimesKey), the one file workflow (`/workspace`: Start, WorkspaceWell, fileMenu, recentMenu, NotAHub,
  Unsaved, TypedPath, shell; `/hub`: ConnectHub, OpenFile, SaveFile, HubSettings), the file tree (`/files`), the editor with its
  languages, themes, tab strip and settings (`/editor`, `EditorTabs`, `EditorSettingsPane`:
  notes as Markdown, cells read-only; the note's keys `Mod-s` (what Vim's and Helix's `:w` runs),
  `Mod-Enter` (the cell at the cursor) and `Mod-Shift-Enter` (Run all) go in its `keys`, ahead of the mode; code files linted and completed by the hub's session through
  `POST /api/ask`), the plot (`/plot`), the graph layout (`/canvas`, drawn with React Flow). Malachite
  draws none of these itself.

## 3. Invariants

1. **The files are the record.** The index and `.malachite/` (but its `hub.toml`, the hub's id and
   settings, and `history/`, the versions) can be deleted; they come back from the files.
6. **No Git inside a hub.** No `.git` in the folder, no Git word on the page: versions and Restore. Nothing lives only in the server's memory.
2. **One writer for the log.** Every mutation through the API appends one event; the log is never
   rewritten. A damaged line is shown, not repaired.
3. **Sealed is final.** A sealed note refuses writes (409); its body hash is in its front matter and the
   page says when the body no longer matches.
4. **Paths stay in the hub.** Every path from the page goes through `Hub.resolve`.
   Dot folders (`.malachite/` with `hub.toml`) never show in the tree (paperboat#16).
5. **Malachite runs no code.** Cells run in runtimes leased from `paperboatd`; the server only speaks
   the protocols (paperboat ARCHITECTURE invariant 9).
6. **Formats it doesn't own are not parsed.** A `.pst`, `.mo` or `.mx` is indexed by name and type until
   its app publishes an index manifest; its embed says which app will draw it.
7. **Local only.** The server listens on 127.0.0.1 and answers only its own Host and Origin.
10. **One hub at a time, only hubs.** The server works in one hub or none; switching closes the old one's
   sessions and saves its history. A plain folder is never worked in: it becomes a hub first.
8. **A note's text is not trusted as HTML.** Raw HTML in Markdown is shown as text, links go to
   http(s), mailto or the hub, and runtime HTML output is shown as its text.

9. **No Git inside a hub.** No `.git` in the folder, no Git word on the page: versions and Restore.