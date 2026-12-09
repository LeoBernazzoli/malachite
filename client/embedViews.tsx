// How an embed in a note is drawn: a picture, a video or a sound; another kind of file (a flow, a note or its section,
// a CSV, a Modelica class); a cell's run card; a diagram, or the drawing surface for a new one; a card that creates a
// file not written yet. What it needs from the page comes in `EmbedEnv`.
import type { ReactNode } from "react";
import { folderOf } from "@paperboatlab/ui/hub";
import type { Toast } from "@paperboatlab/ui";
import { api, type Cell, type Item, type NoteData, type Run } from "./api.ts";
import { createPath, decoded, startable } from "./create.ts";
import { DiagramEmbed, DiagramSurface } from "./Diagram.tsx";
import { CsvEmbed, ModelicaEmbed, NoteEmbed } from "./EmbedCards.tsx";
import { extOf, mediaOf, type RegistryApp } from "./files.tsx";
import { FlowCard } from "./FlowCard.tsx";
import { toast } from "./help.ts";
import { MediaEmbed } from "./Media.tsx";
import { RunCard, type CardActs, type CodeLook } from "./Note.tsx";
import { isDiagram, toSvg } from "../shared/diagram.ts";
import { twinOf } from "../shared/reader/pairs.ts";

/** a/b/../c → a/c */
const normalise = (p: string) =>
  p
    .split("/")
    .reduce<string[]>((o, s) => (s === ".." ? o.slice(0, -1) : s && s !== "." ? [...o, s] : o), [])
    .join("/");

export type EmbedEnv = {
  note: NoteData | null;
  current: string | null;
  items: Item[];
  /** An example: nothing in it changes. */
  ro: boolean;
  /** The note can't change (sealed, or an example). */
  fixed: boolean;
  locked: string | undefined;
  runs: Record<string, Run>;
  look: CodeLook;
  card: Pick<CardActs, "open" | "clear">;
  stopCell: (c: Cell) => void;
  resolve: (name: string) => string | null;
  appFor: (p: string) => RegistryApp | undefined;
  openApp: (app: string, p: string, copy: boolean) => unknown;
  open: (p: string) => void;
  onLink: (target: string, missing: boolean, embed?: boolean) => unknown;
  keepBackup: (p: string) => (text: string) => Promise<void>;
  reload: () => void;
  show: (t: Omit<Toast, "id"> & { id?: number }) => number;
  fail: (e: unknown) => void;
};

/** The page's embed drawing, given what it needs. */
export function embedViews(env: EmbedEnv) {
  const {
    note,
    current,
    items,
    ro,
    fixed,
    locked,
    runs,
    look,
    card,
    stopCell,
    resolve,
    appFor,
    openApp,
    open,
    onLink,
    keepBackup,
    reload,
    show,
    fail,
  } = env;
  /** A picture, a video or a sound, wherever a note embeds one and in the file view; `pair`: a picture with its
   *  light or dark twin is drawn as the pair (a note's embed; the file view shows the file). */
  const mediaFor = (path: string | null, alt: string, pair = false) => {
    const twin = pair && path ? twinOf(path) : null,
      t = twin ? items.find((i) => i.path === twin) : undefined;
    return (
      <MediaEmbed
        path={path}
        alt={alt}
        version={path ? items.find((i) => i.path === path)?.mtime : undefined}
        twin={t && { path: t.path, version: t.mtime }}
        fail={fail}
        readOnly={ro}
        onSaved={(p) => {
          reload();
          show(toast("malachite.msg.media-saved", { path: p }));
        }}
      />
    );
  };
  /** A file of another kind a note embeds, drawn read-only: a flow (FlowCard), a note or its section, a CSV, a
   *  Modelica class (Embeds); its app's Open when it is installed (Copy in an example), else it opens here. */
  const embedFor = (p: string, part?: string) => {
    const app = appFor(p),
      item = items.find((i) => i.path === p);
    const acts = {
      app,
      onApp: (copy: boolean) => {
        if (app) void openApp(app.name, p, copy);
      },
      open: (x: string) => open(x),
    };
    const t = extOf(p),
      common = { path: p, version: item?.mtime, size: item?.size, example: ro, acts };
    return t === "psf" || t === "pst" || t === "pss" ? (
      <FlowCard path={p} part={part} version={item?.mtime} size={item?.size} example={ro} acts={acts} />
    ) : t === "md" ? (
      <NoteEmbed {...common} part={part} resolve={resolve} />
    ) : t === "csv" ? (
      <CsvEmbed {...common} />
    ) : (
      <ModelicaEmbed {...common} />
    );
  };
  /** An embed as the note names it: a wikilink's target resolved, a Markdown path from the note's folder. */
  const embedPath = (target: string, wiki: boolean) =>
    wiki
      ? resolve(target)
      : /^[a-z][\w+.-]*:/i.test(target)
        ? null
        : resolve(normalise(current ? `${folderOf(current)}/${decoded(target)}` : decoded(target)));
  /** An embed in a note, as Blocks draws it: a cell's run card, a flow card, a note's section, a diagram
   *  (Edit opens its surface), media; a file not written yet, a card that creates it; a draft (Blocks' new diagram),
   *  the drawing surface until Done writes it. */
  const renderEmbed = (
    e: {
      target: string;
      part?: string;
      alt: string;
      wiki: boolean;
      draft?: boolean;
      accept?: string | null;
      inline?: boolean;
      set?: (a: { draft?: boolean; alt?: string }) => void;
      remove?: () => void;
    },
    run: (c: Cell) => void,
  ): ReactNode => {
    if (!note) return null;
    if (e.draft && !e.target)
      return (
        <div className="embed-card pick">
          <b>
            {e.accept
              ? `Add ${e.accept === "image" ? "an image" : e.accept === "audio" ? "a sound" : "a video"}`
              : "Embed a note or a file"}
          </b>
          <small>pick one below{e.accept ? ", or drop a file here" : ""} · a click on an embed picks another</small>
        </div>
      );
    if (e.draft && current) {
      const dir = folderOf(current),
        p = normalise(dir ? `${dir}/${decoded(e.target)}` : decoded(e.target));
      return (
        <DiagramSurface
          diagram={{ shapes: [], arrows: [] }}
          path={p}
          done="Done"
          onCancel={() => {
            e.remove?.();
            show(toast("malachite.msg.nothing-drawn"));
          }}
          onDone={(d) => {
            if (!d.shapes.length) {
              e.remove?.();
              show(toast("malachite.msg.nothing-drawn"));
              return;
            }
            void api.save(p, toSvg(d)).then(() => {
              reload();
              e.set?.({ draft: false });
              show(toast("malachite.msg.diagram-saved", { path: p, shapes: d.shapes.length, arrows: d.arrows.length }));
            }, fail);
          }}
        />
      );
    }
    const p = embedPath(e.target, e.wiki),
      c = p ? note.cells.find((x) => x.file === p) : undefined,
      to = p ? "" : createPath(e.target, e.wiki, note.path);
    if (to && startable(to) && !ro)
      return (
        <button type="button" className="embed-card miss" title={`Create ${to}`} onClick={() => onLink(to, true, true)}>
          <b>{e.target}</b>
          <small>not written yet · click to create {to}</small>
        </button>
      );
    return c ? (
      <RunCard
        cell={c}
        runs={runs}
        saved={note.outputs}
        sealed={note.sealed}
        look={look}
        acts={{ ...card, run, stop: stopCell }}
      />
    ) : p && /\.(ps[fst]|md|csv|mo)$/i.test(p) ? (
      embedFor(p, e.part)
    ) : p && isDiagram(p) ? (
      <DiagramEmbed
        path={p}
        alt={e.alt}
        src={api.raw(p, items.find((i) => i.path === p)?.mtime)}
        readOnly={fixed}
        why={locked}
        load={() => api.text(p)}
        backup={keepBackup(p)}
        save={(d) =>
          api.save(p, toSvg(d)).then(
            () => {
              reload();
              show(toast("malachite.msg.drawing-saved", { path: p }));
            },
            (err) => {
              fail(err);
              throw err;
            },
          )
        }
      />
    ) : // in Blocks, a picture, a video or a sound has its caption (the alt text) as a field right under it
    e.set && !e.wiki && !e.inline && p && mediaOf(p) && !fixed ? (
      <div className="pm-media">
        {mediaFor(p, "", true)}
        <input
          className="pm-caption"
          placeholder="Write a caption…"
          aria-label="Caption"
          value={e.alt}
          onChange={(ev) => e.set!({ alt: ev.target.value })}
        />
      </div>
    ) : (
      mediaFor(p, e.alt || (p ? "" : e.target), true)
    );
  };
  return { mediaFor, embedFor, embedPath, renderEmbed };
}
