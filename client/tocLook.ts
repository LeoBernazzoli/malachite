// What a toctree block's Contents card (editor/toctreeBlock.ts) asks the page: a line's note and title, as every link
// resolves (by path or file name), the line Add here writes for a note, and the hub's contents' checks in the open
// note, from `GET /api/reader/contents` (shared/reader/contents.ts, as the reader and the export build them). Those are
// fetched (useHubContents) while Files is in contents order or the open note has a toctree block, again as the hub's
// files change.
import { baseName } from "@paperboatlab/ui/workspace";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import type { Contents } from "../shared/reader/contents.ts";
import { api, type Item, type NoteData } from "./api.ts";
import type { BlockApi } from "./editor/BlockEditor.tsx";
import type { TocLook } from "./editor/toctreeBlock.ts";
import { fixedTarget, type tocFixes } from "./tocFixes.ts";
import type { Ghost } from "./treeOrder.ts";

const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");

const HAS_TOC = /^(`{3,}|~{3,})\s*toctree\s*$/im;
/** Whether a note's text has a toctree block. */
export const hasTocBlock = (text?: string | null) => !!text && HAS_TOC.test(text);

/** The hub's contents (`GET /api/reader/contents`) while `wanted`, fetched again as the hub's files change; else null. */
export function useHubContents(items: Item[], wanted: boolean): Contents | null {
  const [contents, setContents] = useState<Contents | null>(null);
  useEffect(() => {
    if (!wanted) {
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
  }, [wanted, items]);
  return contents;
}

export function useTocLook(o: {
  items: Item[];
  note: NoteData | null;
  resolve: (l: string) => string | null;
  blocksApi: RefObject<BlockApi | null>;
  contents: Contents | null;
  fixes: ReturnType<typeof tocFixes>;
}): TocLook {
  const { items, note, resolve, blocksApi, contents, fixes } = o;
  // the fixes change with every render; the card asks them as they are now
  const fix = useRef(fixes);
  fix.current = fixes;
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
      // a line to no note as the contents know it (as last saved): renamed, a folder, or no such note
      miss: (t) => {
        const g = contents?.problems.find(
          (x): x is Ghost =>
            (x.kind === "no-such-note" || x.kind === "names-a-folder") && x.note === here && x.target === t,
        );
        if (!g) return null;
        const to = fixedTarget(g, resolve) ?? undefined;
        if (g.kind === "names-a-folder") return { say: "a folder, not a note", folder: true, ...(to ? { to } : {}) };
        return g.renamed
          ? { say: `renamed to ${baseName(g.renamed)}`, ...(to ? { to } : {}) }
          : { say: "no such note" };
      },
      free: () => (here ? fix.current.free(dirOf(here)) : []),
      create: (t) => here && fix.current.create(here, t),
      lineRenamed: (p, t) => here && fix.current.lineRenamed(here, p, t),
    };
  }, [items, resolve, contents, here]);
}
