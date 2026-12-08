<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/banner-dark.webp">
    <img src=".github/readme/banner-light.webp" width="413" alt="Paperboat Malachite">
  </picture>
</h1>

The hub of your work: notes, models, flows, scripts and results in one folder that every Paperboat app
opens, with Julia and Python cells run by Paperboat's runtimes. Part of
[Paperboat](https://github.com/paperboatlab/paperboat).

A **hub** is a folder of Markdown notes and the files around them. Notes link with `[[name]]`, carry
their properties in a front matter, and hold cells (fenced `julia` or `python` blocks) that run in the
hub's session through `paperboatd`. Every change lands in an append-only log; a note can be sealed.

**Status:** 0.3.0, the first app on the new platform. Runs and the Log page come next; Julix's plots and
the other apps' embeds when those apps are rebuilt.

**Docs:** <https://paperboatlab.org/apps/malachite/> (sources in [`docs/`](docs/))

**Docs fixes after a release:** the site's default docs come from the `release` branch: the latest release tag,
plus docs fixes for it. A fix for the released version is a PR against `release`, and lands on `main` too. Docs for
what is on `main` but not released stay on `main`, and no code goes on `release`. At each release, `release` moves to
the new tag. The routine: [Release branches](https://github.com/paperboatlab/paperboatlab.github.io#release-branches-docs-fixes-after-a-release).

**Design:** [ARCHITECTURE.md](ARCHITECTURE.md) · **Spec:** pb#415 (paperboat-legacy) · **Look:**
[@paperboatlab/ui](https://github.com/paperboatlab/paperboat-ui) and the rebrand mockup
(`UI kit and design system/files/rebrand/apps/malachite` in the
[design hub](https://github.com/cyyth/paperboat_design_documents))

## Layout

```text
server/       the app server (Node 22, TypeScript, no dependencies): hub, index, sessions, the API
docs/         the manual (reStructuredText)
client/       the page (React, @paperboatlab/ui: tree, editor, plot, canvas; React Flow, marked), built into dist/
bin/malachite the command
test/         unit tests; e2e.test.ts runs a real cell when paperboatd is there
```

## Build

```sh
npm ci
npm run build        # the page into dist/
npm run typecheck
npm test             # e2e.test.ts too, when paperboatd is on PATH or $PAPERBOATD is set
```

What CI runs besides npm, and when to run it: [scripts/README.md](scripts/README.md).

## Run

```sh
bin/malachite                            # http://127.0.0.1:30474/: Start; Ctrl+K › Open example: Tank Lab
bin/malachite ~/notes --port 30500       # any folder becomes a hub (.malachite/hub.toml) on first open
bin/malachite hub list                   # the hubs this machine knows: paperboat hub … once installed
paperboat example open malachite/tank-lab   # the example hub where it is; its banner copies it to a folder of yours
bin/malachite hub history ~/notes        # a hub's versions (Git underneath, outside the hub)
```

Cells need the Paperboat runtime daemon: `paperboatd` on PATH (the `paperboat-cli` package) or
`PAPERBOATD=/path/to/paperboatd`; it starts on demand and pulls the Julia or Python image the first
time. `/?open=<path>&mode=edit` opens a file.

## Licence

GNU General Public License version 3 (see [LICENSE](LICENSE)).
