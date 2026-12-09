// Screenshot and annotate's Save (client/screenshot.ts) through the real upload route: the files land in the hub's
// screenshots/, a second Save of the same name replaces them (the old ones to the trash) instead of writing
// "<name> (2)", the scene file as the kit wrote it, and nothing is written outside the hub.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { screenshotSave } from "../client/screenshot.ts";

test("Save writes into screenshots/, replaces on a second Save, and stays inside the hub", async () => {
  const { serve } = await import("../server/main.ts");
  const { Control } = await import("../server/control.ts");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "malachite-shot-"));
  const served = serve(dir, 0, new Control(path.join(dir, "none.sock"), false)),
    { server } = served,
    hub = served.hub!;
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as import("node:net").AddressInfo).port}`;
  const upload = async (p: string, body: Blob, replace = false) => {
    const r = await fetch(`${base}/api/upload?path=${encodeURIComponent(p)}${replace ? "&replace=1" : ""}`, {
      method: "POST",
      body,
      headers: { origin: base },
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    return j as { path: string };
  };
  const scene = 'version = 1\napp = "malachite"\nname = "notes"\n\n[open]\nlaunch = "malachite"\nfolder = ".."\n';
  const files = (img: string) => [
    { path: "screenshots/notes-light.webp", data: new Blob([img]) },
    { path: "screenshots/notes.scene.toml", data: new Blob([scene]) },
  ];
  const save = screenshotSave(upload);
  await save(files("first"));
  await save(files("second"));
  assert.deepEqual(fs.readdirSync(hub.resolve("screenshots")).sort(), ["notes-light.webp", "notes.scene.toml"]);
  assert.equal(fs.readFileSync(hub.resolve("screenshots/notes-light.webp"), "utf8"), "second");
  assert.deepEqual(
    hub
      .trashed()
      .map((t) => t.path)
      .sort(),
    ["screenshots/notes-light.webp", "screenshots/notes.scene.toml"],
  );
  assert.equal(fs.readFileSync(hub.resolve("screenshots/notes.scene.toml"), "utf8"), scene);
  // outside the hub: up and out, an absolute path, through a link that leads out
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "malachite-out-"));
  fs.symlinkSync(outside, path.join(dir, "screenshots", "away"));
  for (const p of ["../escaped.webp", "screenshots/../../escaped.webp", "screenshots/away/x.webp"])
    await assert.rejects(save([{ path: p, data: new Blob(["x"]) }]), /outside|isn't/i, p);
  await save([{ path: `${outside}/abs.webp`, data: new Blob(["x"]) }]).catch(() => {}); // an absolute path is the hub's
  assert.deepEqual(fs.readdirSync(outside), []);
  assert.ok(!fs.existsSync(path.join(path.dirname(dir), "escaped.webp")));
  server.close();
});
