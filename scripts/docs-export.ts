// npm run docs:export [-- --check]: what the docs build reads (paperboat-ui docs/export.md), from the code Malachite
// runs: the help ids (client/help.ts and the catalogue), the keys and Ctrl K commands (client/commands.ts, with no hub
// open), the settings Malachite shows (the kit's schema: every app's and Malachite's own) and the messages
// (shared/messages.ts, then the kit's), written to docs/export/ and committed. --check (CI): fails when a file differs
// from what the code makes now, is missing or is left over, and writes nothing. The kit bundles the page's modules
// (esbuild), as the browser gets them, and writes or checks the files.
import fs from "node:fs";
import path from "node:path";
import { runDocsExport } from "@paperboatlab/ui/export/files";

const root = path.join(import.meta.dirname, "..");
const entry = `
import { KIT_MESSAGES } from "@paperboatlab/ui";
import { docsExport } from "@paperboatlab/ui/export";
import { screenshotCommands } from "@paperboatlab/ui/annotate";
import { DEFAULT_EDITOR_SETTINGS } from "@paperboatlab/ui/editor";
import { EDITOR_KEYS, MENUS, malachiteCommands } from "./client/commands.ts";
import { APP, INTERFACE } from "./client/help.ts";
import { MESSAGES } from "./shared/messages.ts";
const version = JSON.parse(${JSON.stringify(fs.readFileSync(path.join(root, "package.json"), "utf8"))}).version;
const none = () => {};
const on = new Proxy({}, { get: () => none });
// a window with no hub open: what each command is called and needs then
const commands = malachiteCommands({
  ws: null, current: null, preview: null, recent: [], note: null, own: false,
  undo: { files: false, undo: "Undo", redo: "Redo", canUndo: false, canRedo: false },
  editor: DEFAULT_EDITOR_SETTINGS, setEditor: none, page: "notes", source: false, shown: () => true, focus: { on: false, onToggle: none },
  files: "important", theme: "system", templates: null, missing: 0, hub: false, examples: [], inserts: [
    { id: "jl", label: "Insert Julia cell", run: none }, { id: "py", label: "Insert Python cell", run: none },
    { id: "table", label: "Insert table", run: none }, { id: "diagram", label: "Insert diagram", run: none },
  ], on,
}).concat(screenshotCommands({ onAnnotate: none, onCopy: none, onRetake: none })); // the kit's, as App.tsx adds them
export const files = docsExport({ app: APP, version, commands: [...commands, ...EDITOR_KEYS], menus: MENUS, ids: [...INTERFACE],
  messages: [...MESSAGES], kitMessages: KIT_MESSAGES, pages: { malachite: "Malachite" } });
`;
process.exit(await runDocsExport({ root, entry }));
