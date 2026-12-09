// What the server's events mean for the page, pure: whether a change on disk shows the open file again, what a
// package change offers, and what a session's start says. The page's listener (App) acts on it and words the toasts.
import type { Lang } from "../shared/langs.ts";
import type { MessageId, Values } from "../shared/messages.ts";
import type { Item, NoteData } from "./api.ts";

/** What a `files` event means for the open file `current`: "again", it changed on disk (another editor, git) and
 *  shows again, unless something is typed in it (`typing`, the path a draft is in) or the change is this page's own
 *  save (`saved`, "<path>:<mtime>"); "cards", a file a run card of the open note shows changed, or a file came or
 *  went in a note that embeds a .jl or .py (an embed's card may appear or go); else null. */
export function openFileAfter(
  e: { changed: string[]; items?: Item[]; tree?: boolean },
  s: { current: string | null; typing: string | undefined; saved: string; note: NoteData | null },
): "again" | "cards" | null {
  const c = s.current;
  if (!c) return null;
  const it = e.items?.find((i) => i.path === c);
  if (e.changed.includes(c) && s.typing !== c && !(it && s.saved === `${c}:${it.mtime}`)) return "again";
  const note = s.note;
  if (
    s.typing !== c &&
    note?.path === c &&
    (e.changed.some((p) => note.cells.some((x) => x.file === p)) ||
      (e.tree && /!\[\[[^\]]+\.(jl|py)\b/i.test(note.body)))
  )
    return "cards";
  return null;
}

/** A package installed, updated or removed anywhere: a new one works at once; an update takes effect after a session
 *  restart, offered for the sessions it names (`restart`, and the key's `label`). `templates`: a template came or
 *  went, so New note › From a template lists it now, not once the window comes back. */
export function packagesNews(e: { restart?: unknown; ready?: unknown; updated?: unknown; removed?: unknown }): {
  restart: Lang[];
  label: string;
  templates: boolean;
} {
  const restart = (Array.isArray(e.restart) ? e.restart : []) as Lang[];
  return {
    restart,
    label: restart.length > 1 ? "Restart sessions" : `Restart ${restart[0] === "python" ? "Python" : "Julia"}`,
    templates: [e.ready, e.updated, e.removed].some(
      (l) => Array.isArray(l) && l.some((a: { kind?: string }) => a.kind === "template"),
    ),
  };
}

/** A session's start as one toast (`id`, the one its start opened): working while it starts (saying what it does
 *  past the first word: the hub's Julia packages installed, the runtime downloaded), then started or failed on the
 *  same toast. null when there is nothing to say. */
export function sessionNews(
  e: { lang: unknown; state: unknown; detail?: unknown; error?: unknown },
  id: number | undefined,
): { id?: number; msg: MessageId; values: Values; working?: true } | null {
  const lang = e.lang === "julia" ? "Julia" : "Python";
  if (e.state === "starting")
    return {
      ...(id && { id }),
      msg: "malachite.msg.session-starting",
      values: { lang, step: (e.detail as string | undefined) ?? "the cell runs once it is up" },
      working: true,
    };
  if (id && e.state === "running") return { id, msg: "malachite.msg.session-started", values: { lang } };
  if (id && e.state === "failed")
    return { id, msg: "malachite.msg.session-not-started", values: { lang, error: String(e.error) } };
  return null;
}
