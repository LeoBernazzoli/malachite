// Stable help URLs (malachite#346): the export writes help/<id>.html for every help id, the address released apps
// open for F1 and Learn more (the kit's helpUrl, /docs/<app>/<version>/help/<id>.html). A fixture hub documents Julix
// 0.3.0's help ids (test/exports/julix/help-ids.json, Julix's docs/export/ at 4519b8d) in its notes' front matter: each
// id gets a page that goes on to a page and heading of the export, and a kit message's id no note documents goes to the
// platform guide's help page. Pages keep their hub paths, so a note that replaces guides/run-code.rst keeps its URL.
// Needs the build's renderer (dist/render.js), as site.test.ts.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { RENDER_JS } from "../server/reader.ts";
import { MARK, siteOf } from "../server/site.ts";
import { guideBase } from "../shared/reader/guides.ts";
import { tempDir } from "./browser.ts";

const skip = fs.existsSync(RENDER_JS) ? false : "no dist/render.js (npm run build)";
const HELP_IDS = path.join(import.meta.dirname, "exports", "julix", "help-ids.json");
type Id = { id: string; kind: string; title: string };
const IDS: Id[] = JSON.parse(fs.readFileSync(HELP_IDS, "utf8")).ids;
const KIT = "kit.msg.";
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Julix's docs as a hub: a note per kind of help id, each id a section of it (`id#heading`), the page and the panels
 *  the note itself; the first kit message documented here too, the rest left to the platform's guide. */
function julixDocs(dir: string) {
  const kinds = [...new Set(IDS.map((e) => e.kind))];
  const files: Record<string, string> = {
    ".malachite/hub.toml": 'id = "h_julixdocs"\nname = "Julix"\nschema = 3\n',
    "index.md": `# Julix\n\n\`\`\`toctree\n${kinds.map((k) => `[[guides/${k}]]`).join("\n")}\n[[guides/run-code]]\n\`\`\`\n`,
    "guides/run-code.md": "# Run code\n\nA note that replaces guides/run-code.rst.\n",
  };
  const firstKit = IDS.find((e) => e.id.startsWith(KIT))!.id;
  for (const kind of kinds) {
    const ids = IDS.filter((e) => e.kind === kind && (!e.id.startsWith(KIT) || e.id === firstKit));
    const whole = kind === "page" || kind === "panel"; // the note itself, no heading
    const help = ids.map((e) => (whole ? e.id : `"${e.id}#${e.id}"`)); // the heading named as the id: titles have commas
    files[`guides/${kind}.md`] =
      `---\nhelp: [${help.join(", ")}]\n---\n# ${kind}\n\n` +
      (whole ? "" : ids.map((e) => `## ${e.id}\n\n${e.title}: what it is.\n\n`).join(""));
  }
  for (const [f, t] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), t);
  }
  fs.mkdirSync(path.join(dir, "export"));
  fs.copyFileSync(HELP_IDS, path.join(dir, "export", "help-ids.json"));
  return { root: dir, kinds, firstKit };
}

const filesIn = (dir: string) =>
  fs
    .readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((f) => f.split(path.sep).join("/"))
    .filter((f) => fs.statSync(path.join(dir, f)).isFile())
    .sort();

test("Julix 0.3.0's help ids: a help page for each, landing on a page and heading of the export", {
  skip,
}, async () => {
  const tmp = tempDir("malachite-help-");
  const { root, kinds, firstKit } = julixDocs(path.join(tmp, "docs"));
  const out = path.join(tmp, "site");
  const r = await siteOf(root, out, "/no-dist");
  // the check: only the kit messages left to the platform's guide, as warnings
  assert.deepEqual(
    r.problems.filter((p) => p.level === "error"),
    [],
  );
  const left = IDS.filter((e) => e.id.startsWith(KIT) && e.id !== firstKit).map((e) => e.id);
  assert.equal(r.problems.length, left.length);

  // the export's files: the pages at their hub paths, a help page per id
  const pages = ["index.html", ...kinds.map((k) => `guides/${k}.html`), "guides/run-code.html"];
  assert.deepEqual(
    filesIn(out),
    [
      ...pages,
      ...IDS.map((e) => `help/${e.id}.html`),
      "reader/contents.json",
      "reader/search.json",
      "reader/help.json",
      "README.txt",
      MARK,
    ].sort(),
  );

  for (const e of IDS) {
    const html = fs.readFileSync(path.join(out, "help", `${e.id}.html`), "utf8");
    const refresh = /<meta http-equiv="refresh" content="0; url=([^"]*)">/.exec(html)?.[1];
    assert.ok(refresh, `${e.id}: a meta refresh`);
    // a link for a reader that doesn't follow it, to the same place, named as the app names the id
    assert.ok(html.includes(`<a href="${refresh}">${esc(e.title)}</a>`), `${e.id}: its link`);
    assert.match(html, /<meta name="robots" content="noindex">/);
    if (left.includes(e.id)) {
      assert.equal(refresh, `${guideBase("paperboat")}help/${e.id}.html`, `${e.id}: the platform's guide`);
      continue;
    }
    const [file, heading] = refresh.split("#");
    const page = path.join(out, "help", decodeURIComponent(file));
    assert.ok(fs.existsSync(page), `${e.id}: ${file} is a page of the export`);
    const text = fs.readFileSync(page, "utf8");
    if (heading) assert.ok(text.includes(` id="${decodeURIComponent(heading)}"`), `${e.id}: #${heading} is on it`);
    else assert.ok(["page", "panel"].includes(e.kind), `${e.id}: a whole page`);
  }
  // the kit message documented here stays here
  assert.match(fs.readFileSync(path.join(out, "help", `${firstKit}.html`), "utf8"), /url=\.\.\/guides\/message\.html#/);
});

test("a help id that isn't a help id's shape gets no help page, and fails the check", { skip }, async () => {
  const tmp = tempDir("malachite-help-");
  const root = path.join(tmp, "docs");
  fs.mkdirSync(path.join(root, ".malachite"), { recursive: true });
  fs.writeFileSync(path.join(root, ".malachite", "hub.toml"), 'id = "h_badhelp"\nname = "Bad"\nschema = 3\n');
  fs.writeFileSync(path.join(root, "index.md"), '---\nhelp: ["../../escape", rig.page.start]\n---\n# Start\n');
  const out = path.join(tmp, "site");
  const r = await siteOf(root, out, "/no-dist");
  assert.deepEqual(
    r.problems.map((p) => [p.level, p.kind]),
    [["error", "help-id-name"]],
  );
  assert.deepEqual(fs.readdirSync(path.join(out, "help")), ["rig.page.start.html"]);
  assert.ok(!fs.existsSync(path.join(tmp, "escape.html")));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, "reader/help.json"), "utf8")).help, {
    "rig.page.start": "index",
  });
});

test("a kit message's help page goes to the platform guide's address for this build, as a pb: link does", {
  skip,
}, async () => {
  const tmp = tempDir("malachite-help-guides-");
  const { root, firstKit } = julixDocs(path.join(tmp, "docs"));
  const kit = IDS.find((e) => e.id.startsWith(KIT) && e.id !== firstKit)!.id;
  const refresh = async (name: string, guides: Parameters<typeof siteOf>[3]) => {
    await siteOf(root, path.join(tmp, name), "/no-dist", guides);
    const html = fs.readFileSync(path.join(tmp, name, "help", `${kit}.html`), "utf8");
    return /<meta http-equiv="refresh" content="0; url=([^"]*)">/.exec(html)?.[1];
  };
  assert.equal(await refresh("released", {}), `https://paperboatlab.org/docs/paperboat/help/${kit}.html`);
  assert.equal(
    await refresh("next", { guides: { unreleased: true } }),
    `https://paperboatlab.org/docs/paperboat/next/help/${kit}.html`,
  );
  assert.equal(
    await refresh("given", { guides: { urls: { paperboat: "https://example.org/pb/0.4" } } }),
    `https://example.org/pb/0.4/help/${kit}.html`,
  );
});
