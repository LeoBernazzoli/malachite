// New note from a template (malachite#204; new-note-template-p7-3a9f.html, approved 2026-12-07): the picker's words. A
// group's head is its package and version, and the hub it came from; the foot counts them, in every hub (templates are
// yours, not a hub's); the filter finds a title, a file or a package. Without any, the item stays greyed and says why.

/** A template add-on as GET /api/templates gives it (server/templates.ts `shelf`). */
export type TemplateShelf = {
  name: string;
  package: string | null;
  version: string | null;
  hub: string | null;
  notes: { file: string; title: string; look: string }[];
};
/** One row of the picker: its group's head, the note's title and file, and how it starts. `key` is `<add-on>/<file>`. */
export type TemplateRow = {
  key: string;
  name: string;
  file: string;
  title: string;
  look: string;
  group: string;
  from: string;
};

export const NO_TEMPLATES = "no templates: Make a package from these… makes some";

/** "labnotes 0.2.0", "mytools 0.3.0 · from hub Pump study"; the add-on's own name when its package isn't known. */
export function templateGroup(t: TemplateShelf): string {
  return `${t.package ?? t.name}${t.version ? ` ${t.version}` : ""}${t.hub ? ` · from hub ${t.hub}` : ""}`;
}

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "5 templates": on New note's caret, beside From a template…. */
export const templateCount = (ts: TemplateShelf[]) =>
  many(
    ts.reduce((s, t) => s + t.notes.length, 0),
    "template",
  );

/** "5 templates from 3 packages · in every hub". */
export function templateFoot(ts: TemplateShelf[]): string {
  const n = ts.reduce((s, t) => s + t.notes.length, 0),
    p = new Set(ts.map((t) => t.package ?? t.name)).size;
  return `${many(n, "template")} from ${many(p, "package")} · in every hub`;
}

/** The rows, group by group, those the filter finds (a title, a file or the group's head, any case). */
export function templateRows(ts: TemplateShelf[], filter: string): TemplateRow[] {
  const f = filter.trim().toLowerCase();
  return ts
    .flatMap((t) => {
      const group = templateGroup(t);
      return t.notes.map((n) => ({
        key: `${t.name}/${n.file}`,
        name: t.name,
        file: n.file,
        title: n.title,
        look: n.look,
        group,
        from: t.package ?? t.name,
      }));
    })
    .filter((r) => !f || [r.title, r.file, r.group].some((s) => s.toLowerCase().includes(f)));
}

/** The file a note of this name becomes, as the server names it (Hub.create; one taken gets -2, -3). */
export const noteFileOf = (name: string) =>
  `${
    name
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "") || "untitled"
  }.md`;

/** The name prompt's note, said again as the name is typed (the kit AskDialog's live note): where it goes, the file it
 *  becomes, what it brings. "In runs/ as pump-3-at-40.md. Its properties and body come from labnotes' Run log; it
 *  gets its own id." */
export function templateAskNote(
  dir: string,
  t: Pick<TemplateShelf, "name" | "package">,
  title: string,
  name: string,
): string {
  const from = t.package ?? t.name;
  return `${dir ? `In ${dir}/` : "At the top of the hub"} as ${noteFileOf(name)}. Its properties and body come from ${from}${from.endsWith("s") ? "'" : "'s"} ${title}; it gets its own id.`;
}
