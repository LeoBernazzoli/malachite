// Links between guides: `[the bar](pb:paperboat/reference/interface#the-bar)` links a page of another guide of the
// docs site, as Sphinx's `:pb:` did. A `pb:` link always becomes a web link (ARCHITECTURE.md rule 10): to the guide's
// base URL for this build when the export is given one (`--guides <file>`, which the website writes), else to the
// guide's newest release on paperboatlab.org, or to its `next/` for an unreleased build (`--unreleased`). The page is
// the guide's page id (its note's hub path without `.md`), made `.html` as the export writes it; `#heading` is the
// heading's id there. Kit-free, so the server, the page and the export share it.
import { decoded, normal } from "./paths.ts";

/** The guides the docs site has, by name. A `pb:` link to any other fails the export's check (unless `--guides`
 *  names it). */
export const GUIDES = ["paperboat", "malachite", "julix", "articula", "simplicial", "develop"] as const;

/** The platform's guide: it documents what every app shares and the kit's messages (`kit.msg.*`), so a `reference`
 *  block's shared entries and a kit message's help page this hub doesn't document go there, as a `pb:` link would. */
export const PLATFORM = "paperboat";

/** Where the site keeps each guide: `<SITE><guide>/` its newest release, `<SITE><guide>/next/` its `main`. */
export const SITE = "https://paperboatlab.org/docs/";

/** A `pb:` link read: the guide, the page id ("" for the guide's start page) and the heading id ("" for none). */
export type GuideLink = { guide: string; page: string; heading: string };

/** How a build resolves guides: each guide's base URL for this build (`--guides`), and whether it is unreleased. */
export type Guides = { urls?: Readonly<Record<string, string>>; unreleased?: boolean };

/** Is this href a link into another guide (`pb:…`), well made or not? */
export const isGuideHref = (href: string) => /^pb:/i.test(href);

/** `pb:<guide>/<page>#<heading>` read, or null when it isn't one: no guide name, or a page that climbs (`..`). */
export function guideLink(href: string): GuideLink | null {
  const m = /^pb:([a-z][a-z\d-]*)(?:\/([^#?]*))?(?:#(.*))?$/i.exec(href.trim());
  if (!m) return null;
  const raw = decoded(m[2] ?? "");
  if (raw.split("/").some((s) => s === "..")) return null;
  return { guide: m[1].toLowerCase(), page: normal(raw), heading: decoded(m[3] ?? "").trim() };
}

/** A guide's base URL for this build, ending in `/`: the given one, else its newest release, or `next/`. */
export function guideBase(guide: string, g: Guides = {}): string {
  const given = g.urls && Object.hasOwn(g.urls, guide) ? g.urls[guide] : undefined;
  const base = given ?? `${SITE}${encodeURIComponent(guide)}/${g.unreleased ? "next/" : ""}`;
  return base.endsWith("/") ? base : `${base}/`;
}

/** The web address of a guide link: its guide's base URL, the page's `.html` and the heading. */
export function guideUrl(link: GuideLink, g: Guides = {}): string {
  const page = link.page ? `${link.page.split("/").map(encodeURIComponent).join("/")}.html` : "";
  return `${guideBase(link.guide, g)}${page}${link.heading ? `#${encodeURIComponent(link.heading)}` : ""}`;
}

/** A `pb:` href's web address, or null when it isn't a guide link. */
export const guideHref = (href: string, g: Guides = {}) => {
  const l = guideLink(href);
  return l ? guideUrl(l, g) : null;
};

/** Is `guide` one the build knows: the site's, or one `--guides` names? */
export const knownGuide = (guide: string, g: Guides = {}) =>
  (GUIDES as readonly string[]).includes(guide) || (!!g.urls && Object.hasOwn(g.urls, guide));
