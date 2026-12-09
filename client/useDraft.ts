// Autosave: what is typed and not yet saved, and in which file. Kept out of React state, so a key redraws the editor
// only (not the whole page); the page hears that there is some (`dirty`), and saves 700 ms after the last key, on
// Ctrl S, or before anything that needs the file as typed (`flush`). The file is the record.
import type { Toast } from "@paperboatlab/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { baseName } from "@paperboatlab/ui/workspace";
import { api } from "./api.ts";
import { toast } from "./help.ts";

export type Draft = { path: string; text: string };

export function useDraft(o: {
  /** Why nothing here may be saved (an example), read as a save starts. */
  locked: () => string | undefined;
  /** A file saved by this page. */
  onSaved: (path: string) => void;
  /** A key in a file: its text, and whether it is the first key in that file since the last save or discard. */
  onTyped: (path: string, text: string, first: boolean) => void;
  show: (t: Omit<Toast, "id"> & { id?: number }) => number;
  /** Save or Don't save is being asked: the timer waits for the answer. */
  asking: boolean;
}) {
  const draft = useRef<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const on = useRef(o);
  on.current = o;
  // leaving the page (a reload, a morph, the window closing) asks while something typed isn't saved
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [dirty]);

  const saved = useRef(""); // "<path>:<mtime>" of this page's last save: its watcher event is not news
  const saveNote = useRef<number | undefined>(undefined); // a failed save's toast; the next save that works ends it
  const timer = useRef<number | undefined>(undefined);
  /** Nothing typed any more (saved, discarded, or the file shown again); with `path`, only when it was typed there. */
  const dropDraft = useCallback((path?: string) => {
    if (path !== undefined && draft.current && draft.current.path !== path) return;
    clearTimeout(timer.current);
    draft.current = null;
    setDirty(false);
  }, []);
  const { show } = o;
  const save = useCallback(
    async (p: string, text: string) => {
      const locked = on.current.locked();
      if (locked) {
        dropDraft();
        show(toast("malachite.msg.not-saved-example", { why: locked }));
        return;
      }
      try {
        const r = await api.save(p, text);
        saved.current = `${p}:${r.mtime}`;
        if (draft.current?.path === p && draft.current.text === text) dropDraft(); // typed on while it saved: that stays to save next
        on.current.onSaved(p);
        if (saveNote.current) show({ id: saveNote.current, ...toast("malachite.msg.saved-again", { path: p }) });
        saveNote.current = undefined;
      } catch (e) {
        saveNote.current = show({
          id: saveNote.current,
          ...toast("malachite.msg.save-failed", { name: baseName(p), error: (e as Error).message ?? String(e) }),
        });
      }
    },
    [show, dropDraft],
  );
  const asking = useRef(o.asking);
  asking.current = o.asking;
  const flush = useRef(async () => {});
  const saving = useRef<{ d: Draft; done: Promise<void> } | null>(null);
  flush.current = async () => {
    clearTimeout(timer.current);
    const d = draft.current;
    if (!d) return;
    if (saving.current?.d === d) return saving.current.done; // Ctrl S heard twice (the editor's key and the window's): one save
    const done = save(d.path, d.text);
    saving.current = { d, done };
    try {
      await done;
    } finally {
      if (saving.current?.d === d) saving.current = null;
    }
  };
  const arm = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!asking.current) flush.current();
    }, 700);
  }, []);
  useEffect(() => {
    if (!o.asking && draft.current) arm();
  }, [o.asking, arm]);
  /** A key in an editor: the text is held, the save armed; the page redraws only when it becomes dirty. */
  const typed = useCallback(
    (path: string, text: string) => {
      const was = draft.current;
      draft.current = { path, text };
      if (!was) setDirty(true); // no state set on the other keys: not even one that ends up the same redraws
      on.current.onTyped(path, text, was?.path !== path);
      arm();
    },
    [arm],
  );
  return { draft, dirty, saved, flush, typed, dropDraft };
}
