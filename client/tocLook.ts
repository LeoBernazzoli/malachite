// What a toctree block's Contents card (editor/toctreeBlock.ts) asks the page: a line's note and title, as every link
// resolves (by path or file name), the line Add here writes for a note, and the hub's contents' checks in the open
// note, from `GET /api/reader/contents` (shared/reader/contents.ts, as the reader and the export build them). Those are
// fetched only while the open note has a toctree block, again as the hub's files change.
import { baseName } from "@paperboatlab/ui/workspace";
import { type RefObject, useEffect, useMemo, useState } from "react";
import type { Contents } from "../shared/reader/contents.ts";
import { api, type Item, type NoteData } from "./api.ts";
import type { BlockApi } from "./editor/BlockEditor.tsx";
import type { TocLook } from "./editor/toctreeBlock.ts";

const HAS_TOC = /^(`{3,}|~{3,})\s*toctree\s*$/im;

export function useTocLook(o: {
  items: Item[];
  note: NoteData | null;
  resolve: (l: string) => string | null;
  blocksApi: RefObject<BlockApi | null>;
}): TocLook {
  const { items, note, resolve, blocksApi } = o;
  const [contents, setContents] = useState<Contents | null>(null);
  const has = !!note && HAS_TOC.test(note.text);
  useEffect(() => {
    if (!has) {
      setContents(null);
      return;
    }
    let gone = false;
    api.readerContents().then(
      (c) => !gone && setContents(c),
      () => !gone && setContents(null),
    );
    return () => {
      gone = true;
    };
  }, [has, items]);
  useEffect(() => {
    blocksApi.current?.refresh();
  }, [contents, blocksApi]);
  const here = note?.path;
  return useMemo(() => {
    const titles = new Map(items.filter((i) => i.type === "md").map((i) => [i.path, i.title]));
    const name = (p: string) => baseName(p).replace(/\.md$/i, "");
    return {
      note: (t) => {
        const p = resolve(t),
          title = p ? titles.get(p) : undefined;
        return p && title !== undefined ? { path: p, title: title || name(p) } : null;
      },
      // the file name where it finds the note, else its path from the hub's root
      link: (p) => `[[${resolve(name(p)) === p ? name(p) : p.replace(/\.md$/i, "")}]]`,
      problems: () => contents?.problems.filter((x) => x.note === here) ?? [],
    };
  }, [items, resolve, contents, here]);
}
