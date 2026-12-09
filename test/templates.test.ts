// Templates (paperboat#259, P7; malachite#204): a package's notes made templates, the add-on kind `template` Malachite
// declares (addons.toml, `make = [".md"]`). `malachite template install <name> --path <dir>` keeps its .md files in
// $PAPERBOAT_HOME/templates/<name>/, for every hub; `uninstall` takes them back; `list --json` says what is there.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pbtpl-")));
const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "malachite");
const tpl = (...a: string[]) => {
  const r = spawnSync(bin, ["template", ...a], {
    env: { ...process.env, PAPERBOAT_HOME: home, HOME: home },
    encoding: "utf8",
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

test("template install keeps a package's notes, list says them with their first heading, uninstall takes them back", () => {
  const src = path.join(home, "src", "pumpnotes");
  fs.mkdirSync(path.join(src, "more"), { recursive: true });
  fs.writeFileSync(path.join(src, "sizing.md"), "---\ntags: [pump]\n---\n# Sizing a pump\n\nFlow, head, margin.\n");
  fs.writeFileSync(path.join(src, "more", "log.md"), "Run log\n");
  fs.writeFileSync(path.join(src, "data.csv"), "a,b\n"); // not a note: left
  fs.symlinkSync("/etc/hostname", path.join(src, "linked.md")); // a link: never followed
  const r = tpl("install", "pumpnotes", "--path", src);
  assert.equal(r.code, 0, r.err);
  const kept = path.join(home, "templates", "pumpnotes");
  assert.deepEqual(fs.readdirSync(kept, { recursive: true }).map(String).sort(), ["more", "more/log.md", "sizing.md"]);
  const list = JSON.parse(tpl("list", "--json").out);
  assert.deepEqual(list, [
    {
      name: "pumpnotes",
      installed: true,
      notes: [
        { file: "more/log.md", title: "Run log" },
        { file: "sizing.md", title: "Sizing a pump" },
      ],
    },
  ]);
  // installed again (an update): what it has now, nothing left from before
  fs.rmSync(path.join(src, "more"), { recursive: true });
  assert.equal(tpl("install", "pumpnotes", "--path", src).code, 0);
  assert.deepEqual(fs.readdirSync(kept), ["sizing.md"]);
  assert.equal(tpl("install", "../x", "--path", src).code, 2, "not a name");
  assert.equal(tpl("uninstall", "pumpnotes").code, 0);
  assert.equal(fs.existsSync(kept), false);
  assert.deepEqual(JSON.parse(tpl("list", "--json").out), []);
});

test("addons.toml declares the kind with its commands, and the release ships it", () => {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const t = fs.readFileSync(path.join(root, "addons.toml"), "utf8");
  for (const line of [
    'kind    = "template"',
    'install = ["template", "install", "{name}", "--path", "{dir}"]',
    'remove  = ["template", "uninstall", "{name}"]',
    'list    = ["template", "list", "--json"]',
    'make    = [".md"]',
    'scope   = "user"',
  ])
    assert.ok(t.includes(line), line);
  assert.match(fs.readFileSync(path.join(root, "scripts", "pack.sh"), "utf8"), /commands\.toml addons\.toml/); // the release packs with it
});

// New note › From a template (its picker: templateUi.test.ts): the server makes the note from a template's text, as
// New note does (its own id, time and author), keeping the template's other properties and its body, its first heading
// the note's title. The route takes a template by its name and file, never a path out of the templates.
test("a note from a template: its properties and body, the note's own id and title; only an installed template", async () => {
  process.env.PAPERBOAT_HOME = home;
  const { Hub } = await import("../server/hub.ts");
  const { Control } = await import("../server/control.ts");
  const { serve } = await import("../server/main.ts");
  const { split } = await import("../shared/frontmatter.ts");
  const src = path.join(home, "src", "labnotes");
  fs.mkdirSync(src, { recursive: true });
  fs.writeFileSync(
    path.join(src, "run.md"),
    "---\nid: n_template\nauthor: Mara Lind\ntags: [run, pump]\nkind: experiment\n---\n# Run log\n\nSetpoint:\n\nResult:\n",
  );
  assert.equal(tpl("install", "labnotes", "--path", src).code, 0);

  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pbtpl-hub-")));
  const hub = new Hub(dir);
  const { server } = serve(dir, 0, new Control(path.join(dir, "none.sock"), false));
  await new Promise((r) => server.once("listening", r));
  const port = (server.address() as import("node:net").AddressInfo).port;
  const call = (method: string, url: string, body?: object) =>
    fetch(`http://127.0.0.1:${port}${url}`, {
      method,
      headers: { "content-type": "application/json", origin: `http://127.0.0.1:${port}` },
      body: body && JSON.stringify(body),
    }).then(async (r) => ({ status: r.status, json: await r.json() }));
  try {
    const l = await call("GET", "/api/templates");
    assert.deepEqual(l.json, [
      {
        name: "labnotes",
        package: null,
        version: null,
        hub: null, // its package: templatePicker.test.ts
        notes: [
          {
            file: "run.md",
            title: "Run log",
            look: "tags: run, pump · kind: experiment\n# Run log\n\nSetpoint:\n\nResult:",
          },
        ],
      },
    ]);
    const made = await call("POST", "/api/note", {
      dir: "runs",
      title: "Pump 3 at 40 %",
      template: { name: "labnotes", file: "run.md" },
    });
    assert.equal(made.status, 200, JSON.stringify(made.json));
    assert.equal(made.json.path, "runs/pump-3-at-40.md");
    const { props, body } = split(fs.readFileSync(path.join(dir, made.json.path), "utf8"));
    assert.notEqual(props.id, "n_template", "its own id");
    assert.equal(props.author, hub.author);
    assert.deepEqual(props.tags, ["run", "pump"]);
    assert.equal(props.kind, "experiment");
    assert.equal(body, "\n# Pump 3 at 40 %\n\nSetpoint:\n\nResult:\n");
    // what makes a note this one and no other is never the template's: its title, and a seal (Seal writes those)
    fs.writeFileSync(
      path.join(src, "sealed.md"),
      '---\ntitle: Run log\nstatus: sealed\nsealed: "2026-01-01T00:00:00Z"\nsealed_by: Mara Lind\nhash: "sha256:00"\ncreated: "2026-01-01T00:00:00Z"\ntags: [run]\n---\n```sh\n# not a heading: a comment in code\n```\n\n# Run log\n\nSetpoint:\n',
    );
    assert.equal(tpl("install", "labnotes", "--path", src).code, 0);
    const own = await call("POST", "/api/note", {
      dir: "runs",
      title: "Pump 4",
      template: { name: "labnotes", file: "sealed.md" },
    });
    assert.equal(own.status, 200, JSON.stringify(own.json));
    const o = split(fs.readFileSync(path.join(dir, own.json.path), "utf8"));
    for (const k of ["title", "sealed", "sealed_by", "hash"])
      assert.equal(k in o.props, false, `not the template's ${k}`);
    assert.equal(o.props.status, "open");
    assert.notEqual(o.props.created, "2026-01-01T00:00:00Z", "its own time");
    assert.deepEqual(o.props.tags, ["run"]);
    assert.equal(
      o.body,
      "\n```sh\n# not a heading: a comment in code\n```\n\n# Pump 4\n\nSetpoint:\n",
      "the first heading outside code is the title",
    );
    const { parse } = await import("../server/note.ts");
    assert.equal(parse(fs.readFileSync(path.join(dir, own.json.path), "utf8")).title, "Pump 4");
    for (const t of [
      { name: "labnotes", file: "../../trusted-hubs.json" },
      { name: "..", file: "x.md" },
      { name: "none", file: "run.md" },
    ])
      assert.equal(
        (await call("POST", "/api/note", { dir: "", title: "x", template: t })).status >= 400,
        true,
        JSON.stringify(t),
      );
  } finally {
    server.close();
  }
});
