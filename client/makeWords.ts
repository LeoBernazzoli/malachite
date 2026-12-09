// Make a package's words in Malachite (malachite#204, #226; make-package-p7-3a9f.html): what Malachite gives the kit's
// MakePackage (client/MakePackage.tsx), whose flow and shared words (the toasts among them) are the same in every app.
// Pure, and no kit value here: node runs its test as it is.

/** Where this browser remembers the last folder made into. */
export const MAKE_FOLDER = "malachite.make.folder";

/** The lead over the fields: from Settings › Hub (the hub's files to pick), or from the files you chose in Files. */
export const makeLead = (fromFiles: boolean) =>
  fromFiles
    ? "From Malachite: the files you chose. Notes become templates (New note › From a template); add files of other kinds if you like."
    : "Pick the hub's files to make it from. Each goes to what takes it: the apps and runtimes you have say which files they take.";

/** The file menu's item: on a note, that note; on a folder, its files. Greyed with why when nothing in it is taken. */
export const MAKE_ITEM = "Make a package from these…";
