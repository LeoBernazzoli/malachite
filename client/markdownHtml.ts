// Markdown to HTML for the Read view: `marked`, plus wikilinks (`[[note]]`, `[[note|text]]`), embeds
// (`![[file]]`) and math (`$…$`, `$$…$$`, the kit's KaTeX, as Live draws it). A note is someone's text, maybe from a cloned hub: raw HTML is shown as text and a
// link may only go to http(s), mailto or inside the hub.
import { ICONS, INLINE_MATH, mathHtml, type IconName } from "@paperboatlab/ui";
import { calloutKind } from "./calloutKinds.ts";
import { baseName } from "@paperboatlab/ui/workspace";
import { Marked, type Tokens } from "marked";
import { mediaOf, ownerOf, extOf } from "./files.tsx";
import { createPath, decoded, startable } from "./create.ts";

export type Resolve = (link: string) => string | null;
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const raw = (p: string) => `/api/raw?path=${encodeURIComponent(p)}`;
/** Where a picture, a video or a sound goes: ReadView draws the kit's player or the picture into it. */
const slot = (p: string, alt: string) =>
  `<span class="media-slot" data-path="${esc(p)}" data-alt="${esc(alt)}"></span>`;
/** A registered icon as markup (the kit's <Icon>, for HTML made outside React). */
/** A kit icon as HTML (Read's callouts, and Blocks' callout marker). */
export const icon = (name: IconName, cls = "") => {
  const [box, body, line] = ICONS[name] as readonly [string, string, true?];
  return `<svg class="pb-icon${line ? " line" : ""}${cls ? ` ${cls}` : ""}" viewBox="${box}" aria-hidden="true">${body}</svg>`;
};
/** a/b/../c → a/c */
const normal = (p: string) =>
  p
    .split("/")
    .reduce<string[]>((o, s) => (s === ".." ? o.slice(0, -1) : s && s !== "." ? [...o, s] : o), [])
    .join("/");

/** The files an embed draws as a card of their own (FlowCard, Embeds), from `![[x]]` or `![](x)` alike. */
const CARD = /\.(ps[fst]|md|csv|mo)$/i;
type Wiki = Tokens.Generic & { embed: boolean; target: string; part: string; label: string };
type Math = Tokens.Generic & { tex: string };
const INLINE = new RegExp(`^${INLINE_MATH.source}`);

/** `create`: a link to a file not written yet offers to create it (malachite#98); never in an example. `flat`: a note
 *  shown inside another (an embed's section, malachite#104): a picture still shows, any other embed is a link. */
export function renderer(resolve: Resolve, here: string, create = false, flat = false) {
  const dir = here.includes("/") ? here.slice(0, here.lastIndexOf("/") + 1) : "";
  // a file a link names that isn't written yet: Create makes it at `to` when it is one Malachite starts
  const can = (to: string) => create && !!startable(to);
  const missCard = (to: string, label: string) =>
    can(to)
      ? `<span class="embed-card miss" data-wl="${esc(to)}" title="Create ${esc(to)}"><b>${esc(label)}</b><small>not written yet · click to create ${esc(to)}</small></span>`
      : `<span class="embed-card miss"><b>${esc(label)}</b><small>not written yet</small></span>`;
  const m = new Marked({ gfm: true });
  m.use({
    extensions: [
      {
        name: "mathBlock",
        level: "block",
        start: (src: string) => src.match(/^\$\$/m)?.index,
        tokenizer(src: string) {
          const x = /^\$\$([\s\S]+?)\$\$[ \t]*(?:\n|$)/.exec(src);
          if (x) return { type: "mathBlock", raw: x[0], tex: x[1].trim() } as Math;
        },
        renderer: (t) => `<div class="math-block">${mathHtml((t as Math).tex, true)}</div>`,
      },
      {
        name: "math",
        level: "inline",
        start: (src: string) => src.match(/(?<![\\$])\$(?![\s$])/)?.index,
        tokenizer(src: string) {
          const x = INLINE.exec(src);
          if (x) return { type: "math", raw: x[0], tex: x[1] } as Math;
        },
        renderer: (t) => mathHtml((t as Math).tex),
      },
      {
        name: "wiki",
        level: "inline",
        start: (src: string) => src.match(/!?\[\[/)?.index,
        tokenizer(src: string) {
          const x = /^(!?)\[\[([^\]|#]+)(#[^\]|]*)?(?:\|([^\]]*))?\]\]/.exec(src);
          // `#part`: a heading, a flow's group; a link names it in its text (`x.psf › Spin`), an embed draws only it
          if (!x) return;
          const part = (x[3] ?? "").slice(1).trim();
          return {
            type: "wiki",
            raw: x[0],
            embed: x[1] === "!",
            target: x[2].trim(),
            part,
            label: (x[4] ?? (part ? `${x[2].trim()} › ${part}` : x[2])).trim(),
          } as Wiki;
        },
        renderer(t) {
          const { embed, target, part, label } = t as Wiki;
          const p = resolve(target);
          if (!p) {
            const to = createPath(target, true, here);
            if (embed) return missCard(to, target);
            return `<a class="wl miss" data-wl="${esc(can(to) ? to : target)}" title="${can(to) ? `Not written yet: click to create ${esc(to)}` : "Not written yet"}">${esc(label)}</a>`;
          }
          const type = extOf(p);
          if (embed && flat)
            return mediaOf(p) === "image"
              ? `<img src="${raw(p)}" alt="${esc(label === target ? "" : label)}">`
              : `<a class="wl" data-wl="${esc(p)}">${esc(label)}</a>`;
          if (embed && mediaOf(p)) return slot(p, label === target ? "" : label); // a picture, a video, a sound: drawn by the page
          if (embed && /\.(jl|py)$/i.test(p)) return `<span class="run-slot" data-path="${esc(p)}"></span>`; // a run card (Note.tsx RunCard)
          // a flow (FlowCard.tsx), a note or its section, a CSV's plot, a Modelica class (EmbedCards.tsx)
          if (embed && CARD.test(p))
            return `<span class="file-slot" data-path="${esc(p)}" data-part="${esc(part)}"></span>`;
          if (embed && type !== "md") {
            const owner = ownerOf(p)?.label;
            return `<span class="embed-card" data-wl="${esc(p)}"><b>${esc(baseName(p))}</b><small>${owner ? `drawn by ${owner} once it is installed; until then its name and type` : "a file in the hub"}</small></span>`;
          }
          return `<a class="wl${embed ? " embed-link" : ""}" data-wl="${esc(p)}">${esc(label)}</a>`;
        },
      },
    ],
    renderer: {
      // a table's widths (pipeTable.ts) are Live's; any other HTML shows as text
      html: (t: Tokens.HTML | Tokens.Tag) => (/^<!-- table widths: [\w ]+ -->\s*$/.test(t.text) ? "" : esc(t.text)),
      // an Obsidian callout (`> [!tip]+ Title`): its kind's icon and colour (calloutKinds.ts); `+` or `-` makes it
      // fold (a <details>, open or closed), its title the key
      blockquote(t: Tokens.Blockquote) {
        const c = /^\[!([\w-]+)\]([+-]?)[ \t]*(.*)(?:\n|$)/.exec(t.text);
        if (!c) return false;
        const type = c[1].toLowerCase(),
          k = calloutKind(type),
          fold = c[2];
        const title = m.parseInline(c[3].trim() || type[0].toUpperCase() + type.slice(1), { async: false });
        const body = t.text.slice(c[0].length).trim()
          ? `<div class="callout-body">${m.parse(t.text.slice(c[0].length), { async: false })}</div>`
          : "";
        const head = `${icon(k.icon, "callout-icon")}<span>${title}</span>`;
        const attrs = `class="callout ${k.role}" data-callout="${esc(k.kind)}"`;
        return fold
          ? `<details ${attrs}${fold === "+" ? " open" : ""}><summary class="callout-title">${head}${icon("chevron-right", "callout-fold")}</summary>${body}</details>`
          : `<div ${attrs}><div class="callout-title">${head}</div>${body}</div>`;
      },
      link(t: Tokens.Link) {
        const text = this.parser.parseInline(t.tokens);
        if (/^(https?:|mailto:)/i.test(t.href))
          return `<a href="${esc(t.href)}" target="_blank" rel="noreferrer">${text}</a>`;
        if (/^[a-z][\w+.-]*:/i.test(t.href)) return text; // javascript:, file:, …: not a link here
        const to = normal(decoded(dir + t.href));
        if (startable(to) && !resolve(to))
          return `<a class="wl miss" data-wl="${esc(to)}" title="${can(to) ? `Not written yet: click to create ${esc(to)}` : "Not written yet"}">${text}</a>`;
        return `<a class="wl" data-wl="${esc(decoded(dir + t.href))}">${text}</a>`;
      },
      image(t: Tokens.Image) {
        if (/^https?:/i.test(t.href)) return `<img src="${esc(t.href)}" alt="${esc(t.text)}">`;
        if (/^[a-z][\w+.-]*:/i.test(t.href)) return esc(t.text);
        const p = normal(decoded(dir + t.href));
        if (startable(p) && !resolve(p)) return missCard(p, t.text || p); // a diagram not drawn yet
        if (!flat && CARD.test(p)) return `<span class="file-slot" data-path="${esc(p)}" data-part=""></span>`; // as Live draws ![](x.csv)
        return mediaOf(p) && !flat ? slot(p, t.text) : `<img src="${raw(p)}" alt="${esc(t.text)}">`;
      },
    },
  });
  return Object.assign((md: string) => m.parse(md, { async: false }) as string, {
    /** A line's Markdown (a table's cell in Live). */
    inline: (md: string) => m.parseInline(md, { async: false }) as string,
  });
}
