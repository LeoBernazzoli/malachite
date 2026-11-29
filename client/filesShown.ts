// Files › Important or All (malachite#95): `[files] show` in malachite.toml (the kit's ConfigStore, beside the
// editor keys), so every Malachite window shows the same. Important is the default; the server says what is minor.
import { useCallback, useEffect, useState } from "react";
import { parseToml, patchToml, readStored, writeStored, type TomlTable } from "@paperboatlab/ui";
import type { ConfigStore } from "@paperboatlab/ui/editor";

export type Shown = "important" | "all";
const KEY = "malachite.files";   // this browser's copy: the first paint has it before the file answers (no flash for All)
const isShown = (v: unknown): v is Shown => v === "important" || v === "all";

/** What `[files] show` says: "all", else Important files (no file, no key, an unreadable file). */
export function shownIn(text: string | null): Shown {
  try { return (parseToml(text ?? "").files as TomlTable | undefined)?.show === "all" ? "all" : "important"; } catch { return "important"; }
}

/** The choice, read on mount and when the window regains focus (a hand edit, another window); a change rewrites only its key. */
export function useFilesShown(store: ConfigStore): [Shown, (s: Shown) => void] {
  const [shown, setShownState] = useState<Shown>(() => readStored(KEY, isShown) ?? "important");
  const setShown = useCallback((s: Shown) => { setShownState(s); writeStored(KEY, s); }, []);
  useEffect(() => {
    let live = true;
    const load = () => store.read().then(({ text }) => { if (live) setShown(shownIn(text)); }, () => {});
    void load();
    window.addEventListener("focus", load);
    return () => { live = false; window.removeEventListener("focus", load); };
  }, [store, setShown]);
  const change = useCallback((s: Shown) => {
    setShown(s);
    store.read().then(({ text }) => store.write(patchToml(text ?? "", "files", { show: s }))).catch(() => {});   // no server: this window only
  }, [store, setShown]);
  return [shown, change];
}
