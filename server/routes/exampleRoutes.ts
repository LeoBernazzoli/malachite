// The examples: list, open, the package one needs (its dry run and install), and copying one out as a hub.
import path from "node:path";
import { HubError, detach, exampleAbove } from "../hub.ts";
import { exampleId, examples, folderArg, packageName, paperboat } from "../paperboatCli.ts";
import { say } from "../../shared/messages.ts";
import { type Ctx, type Routes, Reply, refusal } from "./context.ts";

export const exampleRoutes: Routes<Ctx> = {
  // Ctrl+K's Open example: <name> (paperboat#72, #75): none without the CLI. It opens where it is (the
  // examples checkout or GitHub's cache) in a new window, whose banner offers to copy it to `to`: the page's
  // (an example's window passes its own on, null: none), else the open hub's parent folder, where the
  // user keeps hubs (into the hub itself would nest one hub in another)
  // The examples of packages you don't have come too (--index, paperboat#296; a paperboat without it: the rest).
  // Opening one answers 409 with the install the CLI says; /plan says what that install would add (its dry run)
  // and /install installs it for you (as the Launcher would), then lists the examples again.
  "GET /api/examples": async () => await examples(),
  "POST /api/examples/open": async ({ body, current }) => {
    const cur = current();
    const to = "to" in body ? body.to : cur && !cur.hub.example && path.dirname(cur.hub.root); // never into the examples' folder
    try {
      return await paperboat(["example", "open", exampleId(body.id), ...(to == null ? [] : ["--to", folderArg(to)])]);
    } catch (e) {
      const install = (e as { extra?: { install?: unknown } }).extra?.install;
      if (install && typeof install === "object")
        return new Reply(409, {
          ...refusal(say("malachite.msg.example-needs-package", { error: (e as Error).message })),
          install,
        });
      throw e;
    }
  },
  "POST /api/examples/plan": async ({ body }) =>
    await paperboat(["package", "install", packageName(body.package), "--dry-run"], undefined, 120_000),
  "POST /api/examples/install": async ({ body }) => {
    const name = packageName(body.package),
      version = String(body.version ?? "");
    if (version && !/^[0-9A-Za-z.+-]{1,64}$/.test(version))
      throw new HubError(say("malachite.msg.not-a-version", { version }), 400);
    await paperboat(["package", "install", version ? `${name}@${version}` : name], undefined, 30 * 60_000);
    return await examples();
  },
  // the banner's Copy: into <to>/<its folder>, made a hub of its own, then opened in a new window
  "POST /api/examples/copy": async ({ body }) => {
    const to = folderArg(body.to),
      within = exampleAbove(to);
    if (within) throw new HubError(say("malachite.msg.not-into-example", { example: within.id }));
    const copy = await paperboat(["example", "copy", exampleId(body.id), "--to", to]);
    detach(copy.path);
    return { ...copy, session: await paperboat(["app", "open", "malachite", copy.path]) };
  },
};
