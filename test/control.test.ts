// The control client: where the socket lives, and a missing paperboatd that must not end the server.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Control, runtimeDir } from "../server/control.ts";

test("an empty PAPERBOAT_RUNTIME_DIR counts as unset", () => {
  assert.equal(runtimeDir({ PAPERBOAT_RUNTIME_DIR: "", XDG_RUNTIME_DIR: "/run/user/7" }), "/run/user/7/paperboat");
  assert.equal(runtimeDir({ PAPERBOAT_RUNTIME_DIR: "/x", XDG_RUNTIME_DIR: "/run/user/7" }), "/x");
});

test("a $PAPERBOATD that isn't there fails at once and says so, and the process lives on", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "malachite-control-"));
  const was = process.env.PAPERBOATD,
    missing = path.join(dir, "missing-paperboatd");
  process.env.PAPERBOATD = missing;
  try {
    const t0 = Date.now();
    await assert.rejects(new Control(path.join(dir, "control.sock")).call("status"), (e: Error) => {
      assert.match(
        e.message,
        /^paperboatd couldn't start \(.*missing-paperboatd: spawn .*ENOENT\): install Paperboat \(the paperboat-cli package\), or set PAPERBOATD/,
      );
      return true;
    });
    assert.ok(Date.now() - t0 < 2000, "not the 20 s wait");
  } finally {
    if (was === undefined) delete process.env.PAPERBOATD;
    else process.env.PAPERBOATD = was;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
