// The page and the server meet only in shared/: the page imports nothing from server/, and shared/ imports from
// neither side.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");
const sources = (dir: string): string[] =>
  fs
    .readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => path.join(dir, f));
const importsOf = (file: string) =>
  [...fs.readFileSync(path.join(root, file), "utf8").matchAll(/(?:from|import\()\s*"([^"]+)"/g)].map((m) =>
    path.join(path.dirname(file), m[1]),
  );

test("the page imports nothing from server/", () => {
  const bad = sources("client").flatMap((f) =>
    importsOf(f)
      .filter((i) => i.startsWith("server/"))
      .map((i) => `${f}: ${i}`),
  );
  assert.deepEqual(bad, []);
});

test("shared/ imports from neither the page nor the server", () => {
  const bad = sources("shared").flatMap((f) =>
    importsOf(f)
      .filter((i) => i.startsWith("server/") || i.startsWith("client/"))
      .map((i) => `${f}: ${i}`),
  );
  assert.deepEqual(bad, []);
});
