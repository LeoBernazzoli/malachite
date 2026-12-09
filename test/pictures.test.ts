// Light and dark pictures (malachite#349): a `-light` picture with its `-dark` twin is drawn as the pair, each shown
// in its theme, embedding either name; a picture alone, or one whose twin is missing, is the picture. The renderer by
// the server's bundle (dist/render.js, as reader.test.ts); then Malachite reader in a browser, switching the theme:
// the system's, then the user's in settings.json, live.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pairOf, sideOf, twinOf } from "../shared/reader/pairs.ts";
import { RENDER_JS, renderModule } from "../server/reader.ts";
import { makeHub, skip, startApp, tempDir } from "./browser.ts";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a pair by its name: the twin of -light is -dark and back; any other name has none", () => {
  assert.equal(twinOf("shots/julix-run-code-controls-light.webp"), "shots/julix-run-code-controls-dark.webp");
  assert.equal(twinOf("shots/run-dark.png"), "shots/run-light.png");
  assert.equal(twinOf("pictures/dot.png"), null);
  assert.equal(twinOf("pictures/light.png"), null, "the theme is a suffix after a dash");
  assert.equal(twinOf("a-light/b.png"), null, "the file's name, not its folder");
  assert.equal(sideOf("shots/run-dark.png"), "dark");
  const has = (p: string) => ["shots/run-light.webp", "shots/run-dark.webp"].includes(p);
  const pair = { light: "shots/run-light.webp", dark: "shots/run-dark.webp" };
  assert.deepEqual(pairOf("shots/run-light.webp", has), pair);
  assert.deepEqual(pairOf("shots/run-dark.webp", has), pair);
  assert.equal(pairOf("shots/lone-light.webp", has), null, "a missing twin: no pair");
});

const built = fs.existsSync(RENDER_JS) ? false : "no dist/render.js (npm run build)";
const FILES = [
  "guide/index.md",
  "guide/inside.md",
  "shots/run-light.webp",
  "shots/run-dark.webp",
  "shots/lone-light.webp",
  "pictures/dot.png",
];

test("the renderer: a pair, a picture, a missing twin; in an embedded note too", { skip: built }, async () => {
  const r = await renderModule();
  const srcs: string[] = [];
  const hub = {
    resolve: (l: string) => (FILES.includes(l) ? l : (FILES.find((f) => f.endsWith(`/${l}`)) ?? null)),
    file: (p: string) =>
      p === "guide/inside.md" ? { size: 40, text: "# Inside\n\n![[shots/run-dark.webp|Run]]\n" } : undefined,
    src: (p: string) => (srcs.push(p), `/f/${p}`),
  };
  const page = (md: string) => r.renderNote(hub, "guide/index.md", md);
  const PAIR =
    '<img class="rd-media pair-light" src="/f/shots/run-light.webp" alt="Run">' +
    '<img class="rd-media pair-dark" src="/f/shots/run-dark.webp" alt="Run">';
  // either name draws the pair, the light one first; both files are asked for (the export copies both)
  assert.equal(page("![[shots/run-light.webp|Run]]\n"), `<p>${PAIR}</p>\n`);
  assert.equal(page("![[shots/run-dark.webp|Run]]\n"), `<p>${PAIR}</p>\n`);
  assert.equal(page("![Run](../shots/run-light.webp)\n"), `<p>${PAIR}</p>\n`);
  assert.deepEqual(new Set(srcs), new Set(["shots/run-light.webp", "shots/run-dark.webp"]));
  // a picture alone, and one whose twin is missing: the picture
  assert.equal(
    page("![[pictures/dot.png|A dot]]\n"),
    '<p><img class="rd-media" src="/f/pictures/dot.png" alt="A dot"></p>\n',
  );
  assert.equal(
    page("![[shots/lone-light.webp]]\n"),
    '<p><img class="rd-media" src="/f/shots/lone-light.webp" alt=""></p>\n',
  );
  // a note embedded in the page: its picture is the pair too
  assert.match(
    page("![[guide/inside.md]]\n"),
    /<img class="pair-light" src="\/f\/shots\/run-light.webp" alt="Run"><img class="pair-dark" src="\/f\/shots\/run-dark.webp" alt="Run">/,
  );
});

test("Malachite reader: the pair shows the theme's one, the system's then the user's, live", {
  skip,
  timeout: 60_000,
}, async () => {
  const tmp = tempDir("malachite-pictures-"),
    home = path.join(tmp, "home");
  const hub = makeHub(path.join(tmp, "hub"), { id: "h_pictures", name: "Shots hub" });
  fs.mkdirSync(path.join(hub, "shots"));
  for (const f of ["run-light.webp", "run-dark.webp", "lone-light.webp"])
    fs.writeFileSync(path.join(hub, "shots", f), PNG);
  fs.writeFileSync(
    path.join(hub, "index.md"),
    "# Shots\n\n![[shots/run-light.webp|The run]]\n\n![[shots/lone-light.webp|Alone]]\n",
  );
  const { browser, url, close } = await startApp(hub, { tmp, home });
  try {
    const page = await (await browser.newContext({ colorScheme: "light" })).newPage();
    await page.goto(`${url}reader/`);
    const doc = page.locator(".reader-doc");
    await doc.getByRole("heading", { name: "Shots", level: 1 }).waitFor({ timeout: 10_000 });
    const shown = () =>
      doc
        .locator("img")
        .evaluateAll((imgs) =>
          imgs
            .filter((i) => getComputedStyle(i).display !== "none")
            .map((i) => new URL((i as HTMLImageElement).src).search),
        );
    const run = (side: string) => `?path=shots%2Frun-${side}.webp`;
    const lone = "?path=shots%2Flone-light.webp";
    const until = async (want: string[]) => {
      const end = Date.now() + 8000;
      while (JSON.stringify(await shown()) !== JSON.stringify(want) && Date.now() < end)
        await new Promise((r) => setTimeout(r, 100));
      assert.deepEqual(await shown(), want);
    };
    // the theme is the system's (settings say none): light, then dark
    assert.equal(await doc.locator("img").count(), 3, "the pair's two pictures and the lone one");
    await until([run("light"), lone]);
    await page.emulateMedia({ colorScheme: "dark" });
    await until([run("dark"), lone]);
    // the user's theme, set in any app (settings.json), over the system's, as soon as it is saved
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, "settings.json"), JSON.stringify({ version: 1, theme: "light" }));
    await until([run("light"), lone]);
    fs.writeFileSync(path.join(home, "settings.json"), JSON.stringify({ version: 1, theme: "dark" }));
    await page.emulateMedia({ colorScheme: "light" });
    await until([run("dark"), lone]);
  } finally {
    await close();
  }
});
