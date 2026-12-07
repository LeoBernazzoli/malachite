// Make a package in Malachite (malachite#204; make-package-p7-3a9f.html): the kit's MakePackageDialog, from Settings ›
// Hub › Packages (the hub's files to pick) or from the file menu (the note or folder chosen, with Add files…). Where is
// this hub first (packages/<name>, added to its hub.toml) or a folder you pick, the last one remembered; Install it for
// me now is on. The work is the CLI's (server/make.ts); the words are makeWords.ts's.
import { readStored, writeStored } from "@paperboatlab/ui";
import { MakePackageDialog, defaultLicence, packageNameWhy, type MakeBecomes, type MakeFile } from "@paperboatlab/ui/packages";
import { useEffect, useRef, useState } from "react";
import { api } from "./api.ts";
import { makeLead, type Made } from "./makeWords.ts";

const FOLDER = "malachite.makeFolder";
type Listed = { path: string; takes: string | null; kind: string | null };

export function MakePackage({ hub, paths, pickFolder, onMade, onClose, onFail }: {
  /** The hub's name: Where offers it first. */
  hub: string;
  /** The files chosen in Files (chosen to start), or none: the hub's files something takes, to pick. */
  paths?: string[];
  pickFolder: () => Promise<string | null>;
  onMade: (m: Made) => void;
  onClose: () => void;
  onFail: (e: unknown) => void;
}) {
  const [listed, setListed] = useState<Listed[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [name, setName] = useState("");
  const [plan, setPlan] = useState<{ becomes: MakeBecomes[]; taken: string | null }>({ becomes: [], taken: null });
  const [licence, setLicence] = useState<string | null>(null);   // null: the default for what it becomes
  const [where, setWhere] = useState<"hub" | "folder">("hub");
  const [folder, setFolder] = useState(() => readStored(FOLDER, (v): v is string => typeof v === "string"));
  const [installNow, setInstallNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const fromFiles = !!paths;

  const add = (rows: Listed[], choose: boolean) => {
    setListed((was) => [...was, ...rows.filter((r) => !was.some((w) => w.path === r.path))]);
    if (choose) setChosen((c) => new Set([...c, ...rows.filter((r) => r.takes).map((r) => r.path)]));
  };
  useEffect(() => { api.makeFiles(paths).then((r) => add(r, fromFiles), (e) => { onFail(e); onClose(); }); }, []);

  // what the chosen files become, asked again as the name or the files change (a moment after the last key)
  const picked = listed.filter((f) => f.takes && chosen.has(f.path)).map((f) => f.path);
  const asked = useRef(0);
  useEffect(() => {
    if (packageNameWhy(name) !== null || !picked.length) return setPlan({ becomes: [], taken: null });
    const n = ++asked.current;
    const t = setTimeout(() => api.makePlan(name, picked).then((p) => n === asked.current && setPlan(p), () => {}), 250);
    return () => clearTimeout(t);
  }, [name, picked.join("\n")]);

  const kinds = [...new Set(listed.filter((f) => f.kind && chosen.has(f.path)).map((f) => f.kind!))];
  const files: MakeFile[] = listed.map((f) => ({ path: f.path, takes: f.takes, chosen: chosen.has(f.path) }));
  const run = () => {
    setBusy(true);
    api.makePackage({ name, files: picked, licence: licence ?? defaultLicence(kinds), where, folder: where === "folder" ? folder : undefined, install: installNow })
      .then((m) => { onMade(m); onClose(); }, (e) => { setBusy(false); onFail(e); });
  };
  return (
    <MakePackageDialog files={files} launcher={!fromFiles} lead={makeLead(fromFiles)}
      onToggle={(p) => setChosen((c) => { const n = new Set(c); if (n.has(p)) n.delete(p); else n.add(p); return n; })}
      onAddFiles={fromFiles ? () => api.makeFiles().then((r) => add(r, false), onFail) : undefined}
      name={name} onName={setName} taken={plan.taken ?? undefined} becomes={plan.becomes}
      licence={licence ?? defaultLicence(kinds)} onLicence={setLicence}
      hub={hub} where={where} onWhere={setWhere} folder={folder}
      onPickFolder={() => pickFolder().then((f) => { if (f) { setFolder(f); writeStored(FOLDER, f); setWhere("folder"); } }, onFail)}
      installNow={installNow} onInstallNow={setInstallNow} busy={busy} onMake={run} onClose={onClose} />
  );
}
