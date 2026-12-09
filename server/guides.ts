// The site export's guides (`paperboat hub site … --guides <file> [--unreleased]`): where each guide of the docs site
// is for this build, so a `pb:` link goes there (shared/reader/guides.ts). The website writes the file, a JSON object
// of each guide to its base URL: `{ "paperboat": "https://paperboatlab.org/docs/paperboat/0.4/" }`.
import fs from "node:fs";
import { say } from "../shared/messages.ts";
import type { Guides } from "../shared/reader/guides.ts";
import { HubError } from "./hub.ts";

/** The guides file at `file` read, with `unreleased` (a next build: a guide it doesn't name is its `next/`). */
export function readGuides(file: string | undefined, unreleased = false): Guides {
  if (!file) return { unreleased };
  const bad = (why: string) => new HubError(say("malachite.msg.site-guides-bad", { file, why }));
  let j: unknown;
  try {
    j = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw bad((e as NodeJS.ErrnoException).code === "ENOENT" ? "no such file" : (e as Error).message);
  }
  if (!j || typeof j !== "object" || Array.isArray(j)) throw bad("it isn't a JSON object of guides");
  const urls: Record<string, string> = {};
  for (const [guide, url] of Object.entries(j)) {
    if (!/^[a-z][a-z\d-]*$/.test(guide)) throw bad(`${guide}: a guide's name is lower case letters, digits and -`);
    if (typeof url !== "string" || !/^https:\/\/[^/\s]+/i.test(url))
      throw bad(`${guide}: its base URL must be an https address`);
    urls[guide] = url;
  }
  return { urls, unreleased };
}
