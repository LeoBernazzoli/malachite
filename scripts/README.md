# scripts

| script | what | when |
| --- | --- | --- |
| `lint-workflows.sh [<workflow>...]` | lint `.github/workflows/*.yml`: actionlint when installed, else a YAML parse | CI, on every pull request; before you push a workflow change |
| `build.ts` | the page into `dist/` (`--watch` rebuilds on change) | `npm run build`, `npm run dev` |
| `pack.sh <out dir>` | the built app (`npm run build` first) as `<out dir>/malachite-<version>.tar.gz`, the release asset: `bin/`, `server/`, `dist/` and the one kit module the server imports (`@paperboatlab/ui/trash-server`); fails if the server imports a package the tarball lacks | CI's `tarball` job on every pull request; the release (`release.yml`) |
| `pack-check.sh <tarball>` | under `sandbox.sh --`: unpacks the tarball alone in a fresh folder, makes a hub with its CLI, starts its server there and checks the page, the workspace and the trash answer | after `pack.sh`, in CI and in the release before journeys |
| `sandbox.sh -- <command>...` | a command against a private podman store, paperboatd (`PAPERBOAT_RUNTIME_DIR`), `PAPERBOAT_HOME`, `XDG_DATA_HOME`, `XDG_STATE_HOME`, `XDG_CONFIG_HOME`, `TMPDIR` and `HOME` (new hubs' `~/Documents/paperboat`, `XDG_DOCUMENTS_DIR`): the sandbox you are in, else this checkout's own in `~/.cache/pbs/<id>`, with its `XDG_RUNTIME_DIR` in `/run/user/<uid>/pb-sandbox` (paperboat's `scripts/sandbox.sh`, kept the same) | `npm test` runs in it; a test that starts paperboatd refuses to run outside one (`sandbox.sh --check`) |
| `sandbox-test.sh` | the guard's own test: with nothing set, `--check` refuses and `--` makes a sandbox where nothing is yours | `npm test` (`test/sandbox.test.ts`) |
