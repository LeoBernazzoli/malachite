// A window and the server it was opened from (QA of paperboat 0.5.0, U2): each connection to /events starts with who
// the server is ({type: "server", id}, the kit's ServerHello), a new id each time a server starts. A window whose stream
// reconnects to another id (its session stopped, then another, even another Paperboat's, took the port) says so (the
// kit's ServerGone) instead of carrying on with another hub.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import path from "node:path";
import os from "node:os";
import { Control } from "../server/control.ts";
import { serve } from "../server/main.ts";

async function hello(base: string): Promise<unknown> {
  const stop = new AbortController(), late = setTimeout(() => stop.abort(), 5000);  // a server that says nothing
  try {
    const r = await fetch(`${base}/events`, { signal: stop.signal });
    const reader = r.body!.getReader(), dec = new TextDecoder();
    let text = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return undefined;
      text += dec.decode(value);
      const m = text.match(/^data: (.*)$/m);
      if (m) return JSON.parse(m[1]);
    }
  } catch {
    return undefined;
  } finally {
    clearTimeout(late);
    stop.abort();
  }
}

test("/events says first which server it is: the same on a reconnect, another for another server", { skip: process.platform === "win32" }, async () => {
  const none = () => new Control(path.join(os.tmpdir(), `malachite-none-${process.pid}.sock`), false);
  const one = serve(null, 0, none()).server, two = serve(null, 0, none()).server;
  try {
    await Promise.all([one, two].map((s) => new Promise((r) => s.once("listening", r))));
    const at = (s: typeof one) => `http://127.0.0.1:${(s.address() as { port: number }).port}`;
    const a = await hello(at(one)) as { type: string; id: string };
    assert.equal(a.type, "server");
    assert.equal(typeof a.id, "string");
    assert.deepEqual(await hello(at(one)), a);
    assert.notEqual((await hello(at(two)) as { id: string }).id, a.id);
  } finally {
    one.close();
    two.close();
  }
});

test("the page says when its server is another (the kit's ServerGone)", () => {
  assert.match(fs.readFileSync(new URL("../client/App.tsx", import.meta.url), "utf8"), /<ServerGone app="Malachite" \/>/);
});

test("a folder is shown in the file manager by the kit's reveal, without the session's tag (paperboat's S1)", () => {
  const main = fs.readFileSync(new URL("../server/main.ts", import.meta.url), "utf8");
  assert.match(main, /reveal\(dir\)/);
  assert.doesNotMatch(main, /xdg-open/);
});
