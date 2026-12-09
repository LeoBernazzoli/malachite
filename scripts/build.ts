// Builds the page into dist/: the bundle (esbuild), Malachite reader's (dist/reader/) and a site export's script
// (dist/site/reader.js), its fonts, the app mark's frames (AppMark loads them
// beside the bundle) and index.html; and the note renderer (shared/reader/render.ts) for Node, dist/render.js, which
// the server imports: it keeps no runtime dependency, the kit, marked and KaTeX are in the bundle; and a note's
// styles with their fonts inside, dist/note.css, for Export note as HTML. `--watch` rebuilds
// on change.
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { docsVersion } from "@paperboatlab/ui/export/files";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
fs.cpSync(path.join(root, "node_modules/@paperboatlab/ui/src/marks/malachite"), path.join(dist, "marks/malachite"), {
  recursive: true,
});
fs.writeFileSync(
  path.join(dist, "index.html"),
  `<!doctype html>
<html lang="en" data-app="malachite">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Malachite</title>
<link rel="icon" href="marks/malachite/rest.webp">
<link rel="stylesheet" href="main.css">
</head>
<body><div id="root"></div><script type="module" src="main.js"></script></body>
</html>
`,
);
// Malachite reader (Read mode, /reader/): its own page, the same fonts and marks
fs.cpSync(path.join(dist, "marks"), path.join(dist, "reader", "marks"), { recursive: true }); // AppMark: beside the page
fs.writeFileSync(
  path.join(dist, "reader", "index.html"),
  `<!doctype html>
<html lang="en" data-app="malachite">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Malachite reader</title>
<link rel="icon" href="../marks/malachite/rest.webp">
<link rel="stylesheet" href="main.css">
</head>
<body><div id="root"></div><script type="module" src="main.js"></script></body>
</html>
`,
);
// About shows the version and, from a git checkout, the commit
const version = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
let commit = "";
try {
  commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
} catch {
  /* not a checkout */
}
// the docs F1 and Learn more open (client/help.ts): this release's, when the commit is its tag, else next (the kit's docsVersion)
const docs = docsVersion(root, version);
const options: esbuild.BuildOptions = {
  entryPoints: { main: path.join(root, "client/main.tsx"), "reader/main": path.join(root, "client/reader/main.tsx") },
  bundle: true,
  format: "esm",
  outdir: dist,
  jsx: "automatic",
  target: "es2022",
  minify: !process.argv.includes("--watch"),
  sourcemap: true,
  loader: { ".woff2": "file", ".woff": "file", ".ttf": "file" },
  assetNames: "fonts/[name]-[hash]",
  logLevel: "warning",
  define: { __VERSION__: JSON.stringify(version), __COMMIT__: JSON.stringify(commit), __DOCS__: JSON.stringify(docs) },
};
// the renderer as the server runs it: one ES module with everything in it, nothing of the page's (no DOM, no CSS)
const render: esbuild.BuildOptions = {
  entryPoints: [path.join(root, "shared/reader/render.ts")],
  bundle: true,
  format: "esm",
  platform: "neutral",
  mainFields: ["module", "main"],
  outfile: path.join(dist, "render.js"),
  target: "es2022",
  minify: !process.argv.includes("--watch"),
  jsx: "automatic",
  loader: { ".css": "empty", ".woff2": "empty", ".woff": "empty", ".ttf": "empty" },
  logLevel: "warning",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
};
// a note's styles for Export note as HTML (server/noteHtml.ts): the page's, its fonts inside (woff2 only: every
// browser reads it), so the one file needs nothing beside it
const note: esbuild.BuildOptions = {
  entryPoints: [path.join(root, "client/noteExport.css")],
  bundle: true,
  outfile: path.join(dist, "note.css"),
  minify: true,
  loader: { ".woff2": "dataurl", ".woff": "empty", ".ttf": "empty" },
  logLevel: "warning",
};
// reader.js, the script of a site export, and its reader.css (client/reader/site.tsx): one file each, the fonts and
// Malachite's mark in reader/ beside them, as the export takes dist/site/ (server/site.ts)
// (the bar's still mark only: the reader's lockup doesn't fold), and every app's, for a docs site's guides (GuideMark)
const marks = path.join(root, "node_modules/@paperboatlab/ui/src/marks");
for (const app of fs.readdirSync(marks)) {
  if (!fs.existsSync(path.join(marks, app, "rest.webp"))) continue;
  fs.mkdirSync(path.join(dist, "site", "reader", "marks", app), { recursive: true });
  fs.copyFileSync(path.join(marks, app, "rest.webp"), path.join(dist, "site", "reader", "marks", app, "rest.webp"));
}
const site: esbuild.BuildOptions = {
  ...options,
  entryPoints: { reader: path.join(root, "client/reader/site.tsx") },
  outdir: path.join(dist, "site"),
  assetNames: "reader/fonts/[name]-[hash]",
  sourcemap: false,
};
if (process.argv.includes("--watch")) {
  await (await esbuild.context(options)).watch();
  await (await esbuild.context(render)).watch();
  await (await esbuild.context(note)).watch();
  await (await esbuild.context(site)).watch();
  console.log("watching client/ and shared/ → dist/");
} else {
  await esbuild.build(options);
  await esbuild.build(render);
  await esbuild.build(note);
  await esbuild.build(site);
}
