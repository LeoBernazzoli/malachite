// Make a package in Malachite (malachite#204, #226; make-package-p7-3a9f.html): the kit's MakePackage, the flow every
// app shares, from Settings › Hub › Packages (the hub's files something takes, none chosen: the kit's `pick`) or from
// the file menu (the note, or a folder's files; with Add files…). What takes each file and what it becomes come from the
// dry run (server/make.ts), a name you have a package of already is warned of, Where is this hub first (packages/<name>,
// added to its hub.toml) or a folder you pick, Install it for me now is on, and one toast says how it went, with Show in
// Packages and Save as .pbpkg…. Malachite gives its words (makeWords.ts) and its server's calls.
import type { useToasts } from "@paperboatlab/ui";
import { MakePackage as KitMakePackage, type MakeCalls, type MakeDry } from "@paperboatlab/ui/packages";
import { useEffect, useState } from "react";
import { api } from "./api.ts";
import { MAKE_FOLDER, makeLead } from "./makeWords.ts";

type Show = ReturnType<typeof useToasts>["show"];

/** The kit's MakeCalls over Malachite's server (/api/make…); `addFiles`: with Add files… (the hub's files something takes). */
export function malachiteMake(addFiles: boolean): MakeCalls {
  return {
    make: async ({ name, files, dry, to, license }) => {
      if (dry) return api.makeDry(name, files);
      const made = await api.makePackage({
        name,
        files,
        licence: license ?? "",
        where: to ? "folder" : "hub",
        folder: to,
      });
      return { name: made.name, folder: made.folder, version: made.version || undefined } as MakeDry; // what it became: the dry run's add-ons
    },
    install: async (folder) => (await api.installMade(folder)).installed,
    pack: async (folder, to) => (await api.packPackage(folder, to)).file ?? `in ${to}`,
    openPackages: async () => void (await api.showPackages()),
    ...(addFiles ? { others: async () => (await api.makeFiles()).map((f) => f.path) } : {}),
  };
}

export function MakePackage({
  hub,
  root,
  paths,
  apps,
  show,
  pickFolder,
  onMade,
  onClose,
  onFail,
}: {
  /** The hub's name: Where offers it first. */
  hub: string;
  /** The hub's folder on this computer: the dry run's paths are under it. */
  root: string;
  /** The note or folder chosen in Files; none: Settings', the hub's files something takes, to pick. */
  paths?: string[];
  /** An app's label by its manifest name, for It becomes ("Malachite templates · Malachite"). */
  apps: Readonly<Record<string, string>>;
  show: Show;
  pickFolder: (title: string) => Promise<string | null>;
  /** Made (and installed, when `installed`): New note › From a template asks for its templates again (QA 0.4.0 N1). */
  onMade?: (made: { installed: boolean }) => void;
  onClose: () => void;
  onFail: (e: unknown) => void;
}) {
  const fromFiles = !!paths;
  const [files, setFiles] = useState<string[] | null>(null);
  const [calls] = useState(() => malachiteMake(fromFiles));
  // a folder stands for its files something takes; a note, itself (greyed when nothing takes it)
  useEffect(() => {
    api.makeFiles(paths).then(
      (r) => setFiles(r.map((f) => f.path)),
      (e) => {
        onFail(e);
        onClose();
      },
    );
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!files) return null;
  return (
    <KitMakePackage
      paths={files}
      root={root}
      hub={hub}
      pick={!fromFiles}
      apps={apps}
      lead={makeLead(fromFiles)}
      calls={calls}
      show={show}
      pickFolder={pickFolder}
      folderKey={MAKE_FOLDER}
      onMade={onMade}
      onClose={onClose}
    />
  );
}
