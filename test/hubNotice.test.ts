// A hub's NeedsNotice (paperboat#259, malachite#204): its rows from `paperboat package check <hub>`, worded as the
// approved mockup says them (needs-notice-p7-3a9f.html, section 3 and 4): where each comes from, the hub's own
// installed for you, the version that fits, and why nothing is offered.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addChoices, addWords, hubNeedRows, noticeWords, packageRows, TAKE_OFF } from "../client/hubNotice.ts";

const index = {
  kind: "package",
  name: "optimization",
  range: "^0.2",
  state: "missing" as const,
  have: null,
  from: null,
  install: { package: "optimization", version: "0.2.0", update: false, index: "paperboat-index" },
};
const own = {
  kind: "package",
  name: "mytools",
  range: "0.2.0",
  state: "ok" as const,
  have: "0.2.0",
  from: "/h/packages/mytools",
  install: null,
  path: "/h/packages/mytools",
  folder: "packages/mytools",
};

test("the rows: where each comes from, and the words the mockup has", () => {
  const [o, m] = hubNeedRows([index, own]);
  assert.equal(o.sub, "from paperboat-index");
  assert.equal(o.detail, "isn't installed: 0.2.0 fits");
  assert.equal(m.sub, "from this hub · packages/mytools");
  assert.equal(m.detail, "installed for you, from this hub");
  // an index package you have says its index from its record; an older one says the version that fits
  const [had] = hubNeedRows([
    {
      ...index,
      state: "old",
      have: "0.1.0",
      from: "index:lab optimization@0.1.0",
      install: { ...index.install, update: true, index: undefined },
    },
  ]);
  assert.equal(had.sub, "from lab");
  assert.equal(had.detail, "you have 0.1.0, older: 0.2.0 fits");
  // the hub's own not installed yet (declined, or asked before): its version from the hub
  const [mine] = hubNeedRows([
    {
      ...own,
      state: "missing",
      have: null,
      from: null,
      install: { package: "mytools", version: "0.2.0", update: false, path: "/h/packages/mytools" },
    },
  ]);
  assert.equal(mine.detail, "isn't installed: 0.2.0 fits");
  // nothing offered, and the CLI says why (paperboat#344)
  const [why] = hubNeedRows([{ ...index, install: null, why: "optimization 0.2.0 is installed already" }]);
  assert.equal(why.detail, "isn't installed · optimization 0.2.0 is installed already");
  // a library another package has: the kit's own words
  const [lib] = hubNeedRows([
    { ...index, name: "Buildings", install: { package: "buildings", version: "10.0.0", update: false } },
  ]);
  assert.equal(lib.detail, undefined);
});

test("the head: how many packages the hub needs", () => {
  assert.deepEqual(noticeWords("Pump study", 2), {
    title: "Pump study needs 2 packages.",
    text: "From its settings (hub.toml [packages]). Notes open; a cell that uses one runs once it is installed.",
  });
  assert.equal(noticeWords("Pump study", 1).title, "Pump study needs 1 package.");
  // an install's work (installing, done, refused) is the kit's useNeeds and refusedWork, tested there (paperboat-ui#221)
});

// Settings › Hub › Packages (hub-packages-p7-3a9f.html, section 2): the same rows as a table, what the hub wants, where
// from, what you have; one not installed has its Install.
test("the Packages table: wants, from, you have", () => {
  const rows = packageRows([
    index,
    own,
    {
      ...own,
      name: "pumpkit",
      range: "0.1.0",
      state: "missing",
      have: null,
      from: null,
      install: { package: "pumpkit", version: "0.1.0", update: false, path: "/h/packages/pumpkit" },
      path: "/h/packages/pumpkit",
      folder: "packages/pumpkit",
    },
  ]);
  assert.deepEqual(
    rows.map((r) => [r.name, r.wants, r.from, r.have, r.ok, !!r.offer]),
    [
      ["optimization", "^0.2", "paperboat-index", "not installed", false, true],
      ["mytools", "0.2.0", "this hub · packages/mytools", "0.2.0", true, false],
      ["pumpkit", "0.1.0", "this hub · packages/pumpkit", "not installed", false, true],
    ],
  );
  const [old] = packageRows([
    { ...index, state: "old", have: "0.1.0", from: "index:lab optimization@0.1.0", install: null, why: "x" },
  ]);
  assert.deepEqual([old.from, old.have, old.ok, !!old.offer], ["lab", "0.1.0", false, false]);
});

test("Add to this hub…: the packages you have that the hub doesn't ask for, the chosen one saying what it adds (hub-packages-p7-3a9f.html, section 2)", () => {
  const have = [
    { name: "control", version: "0.3.1" },
    { name: "controlviz", version: "0.1.0" },
    { name: "mytools", version: "0.3.0" },
  ];
  assert.deepEqual(addChoices(have, ["mytools"], "", "control"), [
    { name: "control", version: "0.3.1", line: "0.3.1 installed · would add control = ^0.3.1" },
    { name: "controlviz", version: "0.1.0", line: "0.1.0 installed" },
  ]);
  assert.deepEqual(
    addChoices(have, ["mytools"], "VIZ", null).map((c) => c.name),
    ["controlviz"],
    "the filter, any case",
  );
  const w = addWords("Pump study");
  assert.equal(w.title, "Add a package to Pump study");
  assert.equal(
    w.text,
    "Everyone who opens the hub is offered it. It goes in hub.toml [packages] at ^ the version you have.",
  );
  assert.equal(w.none(have.length), "Every package you have is in the hub already.");
  assert.equal(w.none(0), "You have no packages yet: the Launcher's Packages page installs them.");
  assert.equal(TAKE_OFF, "Taking one off the hub never uninstalls it: that is the Launcher's Packages page.");
});
