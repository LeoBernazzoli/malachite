// The notes page's right panel: the open note's links, its versions (Restore) and its place in the graph.
import { Panel, type usePanelFit } from "@paperboatlab/ui";
import { baseName } from "@paperboatlab/ui/workspace";
import type { Dispatch, SetStateAction } from "react";
import { api, type Item, type Links, type NoteData } from "./api.ts";
import { createPath } from "./create.ts";
import { HubGraph, type Link } from "./Graph.tsx";
import { HELP } from "./help.ts";
import { LinksCard } from "./Side.tsx";
import { useDialogs } from "./state/context.tsx";
import { LINKS_W } from "./widths.ts";

export type LinksPanelProps = {
  allLinks: Link[];
  current: string | null;
  dropDraft: (path?: string) => void;
  fail: (e: unknown, title?: string) => number;
  fit: ReturnType<typeof usePanelFit>;
  glance: (p: string) => void;
  items: Item[];
  links: Links | null;
  onLink: (target: string, missing: boolean, embed?: boolean) => number | void;
  reload: () => void;
  setFront: (f: { path: string; text: string } | null) => void;
  setLinks: Dispatch<SetStateAction<Links | null>>;
  setNote: Dispatch<SetStateAction<NoteData | null>>;
  setRestored: Dispatch<SetStateAction<number>>;
  t: string;
};

export function LinksPanel(o: LinksPanelProps) {
  const {
    allLinks,
    current,
    dropDraft,
    fail,
    fit,
    glance,
    items,
    links,
    onLink,
    reload,
    setFront,
    setLinks,
    setNote,
    setRestored,
    t,
  } = o;
  const { setAsk } = useDialogs();
  return (
    <Panel help={HELP.links} name="Links" side="right" {...fit.panel("r")} icon="references" width={LINKS_W}>
      <LinksCard
        links={links}
        self={current ?? ""}
        onOpen={glance}
        onCreate={(n) => onLink(createPath(n, true, current ?? ""), true)}
        onRestore={(v) =>
          current &&
          setAsk({
            help: HELP["restore-version"],
            title: `Restore ${baseName(current)} as it was ${v.time.slice(0, 16).replace("T", " ")}?`,
            note: "The current version stays in its versions; you can come back to it.",
            ok: "Restore",
            run: () =>
              api
                .restoreVersion(v.id, current)
                .then(() => api.note(current))
                .then((n) => {
                  setNote(n);
                  setFront(null);
                  dropDraft();
                  setRestored((k) => k + 1);
                  reload();
                  api.links(current).then(setLinks, () => {});
                }, fail),
          })
        }
        graph={
          current && t === "md" ? (
            <HubGraph focus={current} links={allLinks} items={items} local onOpen={glance} />
          ) : undefined
        }
      />
    </Panel>
  );
}
