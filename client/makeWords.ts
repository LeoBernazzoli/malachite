// Make a package's words in Malachite (malachite#204; make-package-p7-3a9f.html, sections 2 and 3). Pure: the dialog is
// the kit's MakePackageDialog (client/MakePackage.tsx), the work `paperboat package make` (server/make.ts).

/** What the server answers for a make (server/make.ts's Made). */
export type Made = { name: string; version: string; folder: string; shown: string; installed: number | null; why: string | null };

/** The toast when it is made: where, and whether it was installed for you (with how many add-ons) or why not. */
export function madeNote(m: Made): { title: string; detail: string; failed: boolean } {
  const at = `in ${m.shown}`;
  if (m.why) return { title: `${m.name} ${m.version} made, not installed`, detail: `${at} · ${m.why}`, failed: true };
  if (m.installed === null) return { title: `${m.name} ${m.version} made`, detail: at, failed: false };
  return { title: `${m.name} ${m.version} made`, detail: `${at} · installed for you · ${m.installed} add-on${m.installed === 1 ? "" : "s"}`, failed: false };
}

/** The lead over the fields: from Settings › Hub (the hub's files to pick), or from the files you chose in Files. */
export const makeLead = (fromFiles: boolean) => fromFiles
  ? "From Malachite: the files you chose. Notes become templates (New note › From a template); add files of other kinds if you like."
  : "Pick the hub's files to make it from. Each goes to what takes it: the apps and runtimes you have say which files they take.";

/** The file menu's item: on a note, that note; on a folder, its files. Greyed with why when nothing in it is taken. */
export const MAKE_ITEM = "Make a package from these…";
