// reader.js's pure half (client/reader/siteModel.ts): `?embed`'s keys, a page's file and the page a URL is, the
// contents cut to one chapter, and reader.css made a shadow root's.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chapterContents,
  contentsPages,
  embedOptions,
  pageFile,
  pageOfUrl,
  rootOf,
  shadowCss,
} from "../client/reader/siteModel.ts";
import type { ReaderContents } from "../shared/reader/book.ts";

const ROOT = "https://docs.example.org/simplicial/guide/";

test("?embed's keys: embed, bare, title, icon, chapter", () => {
  assert.deepEqual(embedOptions(""), {
    embed: false,
    bare: false,
    title: undefined,
    icon: undefined,
    chapter: undefined,
  });
  assert.deepEqual(embedOptions("?embed&chapter=stations&title=Rig%20docs&icon=logo.png"), {
    embed: true,
    bare: false,
    title: "Rig docs",
    icon: "logo.png",
    chapter: "stations",
  });
  assert.equal(embedOptions("?embed&bare").bare, true);
  assert.equal(embedOptions("?embed&title=%20").title, undefined, "an empty title is reader.toml's");
});

test("a page's file, and the page a URL is", () => {
  assert.equal(pageFile("stations/wiring"), "stations/wiring.html");
  assert.equal(pageFile("notes/a b"), "notes/a%20b.html");
  assert.deepEqual(pageOfUrl(`${ROOT}stations/wiring.html#ports`, ROOT), { page: "stations/wiring", hash: "#ports" });
  assert.deepEqual(pageOfUrl(`${ROOT}notes/a%20b.html?embed`, ROOT), { page: "notes/a b", hash: "" });
  assert.deepEqual(pageOfUrl(ROOT, ROOT), { page: "index", hash: "" });
  assert.deepEqual(pageOfUrl(`${ROOT}stations/`, ROOT), { page: "stations/index", hash: "" });
  assert.equal(pageOfUrl(`${ROOT}stations/images/rig.png`, ROOT), null, "a file, not a page");
  assert.equal(pageOfUrl("https://docs.example.org/other/page.html", ROOT), null, "out of the export");
  assert.equal(pageOfUrl("https://elsewhere.org/simplicial/guide/x.html", ROOT), null, "another site");
  assert.equal(pageOfUrl("mailto:someone@example.org", ROOT), null);
  assert.equal(pageOfUrl(`${ROOT}reader/help.html`, ROOT), null, "the export's own files");
  assert.equal(rootOf(`${ROOT}stations/wiring.html?embed`, "../"), ROOT);
  assert.equal(rootOf(`${ROOT}index.html`, ""), ROOT);
});

const CONTENTS: ReaderContents = {
  root: {
    id: "index",
    title: "Rig guide",
    kids: [
      { id: "getting-started", title: "Getting started", number: "1" },
      {
        id: "stations/index",
        title: "Stations",
        number: "2",
        kids: [
          { id: "stations/placing", title: "Placing blocks", number: "2.1" },
          { id: "stations/wiring", title: "Wiring a station", number: "2.2" },
        ],
      },
    ],
  },
  other: [
    { id: "glossary", title: "Glossary" },
    { id: "stations/notes", title: "Bench notes" },
  ],
};

test("chapter: the contents cut to one chapter's folder, its Other pages with it", () => {
  const c = chapterContents(CONTENTS, "stations");
  assert.equal(c.root.id, "stations/index");
  assert.deepEqual(contentsPages(c), ["stations/index", "stations/placing", "stations/wiring", "stations/notes"]);
  assert.equal(chapterContents(CONTENTS, "stations/").root.id, "stations/index");
  assert.equal(chapterContents(CONTENTS, "nowhere"), CONTENTS, "a chapter the contents don't have: all of them");
  assert.equal(chapterContents(CONTENTS, undefined), CONTENTS);
  assert.deepEqual(contentsPages(CONTENTS), [
    "index",
    "getting-started",
    "stations/index",
    "stations/placing",
    "stations/wiring",
    "glossary",
    "stations/notes",
  ]);
});

test("reader.css in a shadow root: :root, html and body are the host; fonts go to the page; urls made whole", () => {
  const css = [
    ':root{--accent:green}:root[data-theme="dark"]{--accent:lime}',
    '@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--x:1}}',
    "html[data-window] .frame>.bar{a:b}html.pb-shooting *{c:d}",
    "html, body, #root{height:100%}body{background:red}body:has(>.morph) .notch{e:f}",
    ".pb-reader-body{overflow:auto}table tbody tr{g:h}.help-html h1{i:j}",
    '@font-face{font-family:Funnel Display;src:url("reader/fonts/f.woff2") format("woff2")}',
    ".x{background:url(data:image/png;base64,AAAA)}.y{mask:url(icons/a.svg)}",
  ].join("");
  const { shadow, fonts } = shadowCss(css, "https://docs.example.org/guide/reader.css");
  assert.equal(
    fonts,
    '@font-face{font-family:Funnel Display;src:url("https://docs.example.org/guide/reader/fonts/f.woff2") format("woff2")}',
  );
  assert.ok(!shadow.includes("@font-face"));
  for (const want of [
    ":host{--accent:green}",
    ':host([data-theme="dark"]){--accent:lime}',
    ':host(:not([data-theme="light"])){--x:1}',
    ":host([data-window]) .frame>.bar{a:b}",
    ":host(.pb-shooting) *{c:d}",
    ":host, :host, #root{height:100%}",
    ":host{background:red}",
    ":host:has(>.morph) .notch{e:f}",
    ".pb-reader-body{overflow:auto}",
    "table tbody tr{g:h}",
    ".help-html h1{i:j}",
    ".x{background:url(data:image/png;base64,AAAA)}",
    ".y{mask:url(https://docs.example.org/guide/icons/a.svg)}",
  ])
    assert.ok(shadow.includes(want), `${want} in\n${shadow}`);
});
