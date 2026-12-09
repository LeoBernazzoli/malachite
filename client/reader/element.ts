// <malachite-reader>: Malachite reader on a website's page, the reader of section 1 with the hub's bar, filling the
// element edge to edge (the approved mockup's section 7 A):
//
//   <script type="module" src="/simplicial/guide/reader.js"></script>
//   <malachite-reader src="/simplicial/guide/" page="stations/wiring" style="height:100vh"></malachite-reader>
//
// `src` is the export's folder, `page` a page without `.html` (the start note when absent), `title` and `icon` override
// reader.toml's for this site, `chapter` limits the contents to one chapter's folder; `version`, `unreleased`, `site`
// and `search` override the export's own (a docs build's version, the site's versions and merged search). It draws in a shadow root, so the
// page's styles neither reach in nor leak out: reader.css (beside reader.js) is fetched and made a shadow root's
// (siteModel's shadowCss), its fonts declared on the page's document, as a shadow root can't. The page sets its size.
// Light or dark follows the system. Links to the export's pages move within it; any other opens a new tab.
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { loadContents, SiteReader } from "./SiteReader.tsx";
import { shadowCss } from "./siteModel.ts";

const CSS_URL = new URL("reader.css", import.meta.url).href;

/** The element's own rules: a box the page sizes (640 px tall unless it says), holding everything drawn in it, Search
 *  included (`contain: paint` makes it the box of what is fixed inside). Inside it, nothing the page's text would pass
 *  down (its colour, face, alignment) reaches the reader: `all: initial` on the reader's root, the theme's tokens
 *  (custom properties, which `all` leaves) still coming from the host. */
const HOST = `:host { display: block; position: relative; height: 640px; overflow: hidden; contain: layout paint; }
:host([hidden]) { display: none; }
.mr-root { all: initial; display: block; height: 100%; background: var(--surface-ground); color: var(--text);
  font: var(--size-sm)/1.45 var(--font-sans); }`;

let sheet: Promise<CSSStyleSheet> | null = null;
/** reader.css as a shadow root's stylesheet, read once for every element; its fonts put on the page's document. */
function styles(): Promise<CSSStyleSheet> {
  sheet ??= (async () => {
    const r = await fetch(CSS_URL);
    if (!r.ok) throw new Error(`${CSS_URL}: ${r.status}`);
    const { shadow, fonts } = shadowCss(await r.text(), CSS_URL);
    if (fonts && !document.head.querySelector("style[data-malachite-reader-fonts]")) {
      const s = document.createElement("style");
      s.dataset.malachiteReaderFonts = "";
      s.textContent = fonts;
      document.head.append(s);
    }
    const css = new CSSStyleSheet();
    css.replaceSync(`${shadow}\n${HOST}`);
    return css;
  })().catch((e) => {
    sheet = null;
    throw e;
  });
  return sheet;
}

const DARK = "(prefers-color-scheme: dark)";

export class MalachiteReaderElement extends HTMLElement {
  static observedAttributes = ["src", "page", "title", "icon", "chapter", "version", "unreleased", "site", "search"];
  #shadow: ShadowRoot;
  #mount: HTMLDivElement;
  #root: Root | null = null;
  /** `title` is the page's tooltip attribute too: the element keeps its value and takes it off, so the whole reader
   *  doesn't show it on hover. */
  #title: string | undefined;
  #drawn = "";
  #theme = () => this.setAttribute("data-theme", matchMedia(DARK).matches ? "dark" : "light");

  constructor() {
    super();
    this.#shadow = this.attachShadow({ mode: "open" });
    this.#mount = document.createElement("div");
    this.#mount.className = "mr-root";
    this.#shadow.append(this.#mount);
  }

  connectedCallback() {
    this.setAttribute("data-app", "malachite");
    this.#theme();
    matchMedia(DARK).addEventListener("change", this.#theme);
    this.#takeTitle();
    void this.#draw();
  }

  disconnectedCallback() {
    matchMedia(DARK).removeEventListener("change", this.#theme);
    this.#root?.unmount();
    this.#root = null;
    this.#drawn = "";
  }

  attributeChangedCallback(name: string) {
    if (name === "title" && !this.#takeTitle()) return;
    if (this.isConnected) void this.#draw();
  }

  /** Keeps a `title` set on the element and takes the attribute off; false when there was none (its removal). */
  #takeTitle(): boolean {
    const t = this.getAttribute("title");
    if (t === null) return false;
    this.#title = t.trim() || undefined;
    this.removeAttribute("title");
    return true;
  }

  async #draw() {
    const src = this.getAttribute("src");
    if (!src) return;
    const root = new URL(src.endsWith("/") ? src : `${src}/`, document.baseURI).href;
    const page = this.getAttribute("page")?.replace(/\.html$/i, "") || null;
    // addresses relative to the website's page
    const whole = (name: string) => {
      const v = this.getAttribute(name)?.trim();
      return v ? new URL(v, document.baseURI).href : undefined;
    };
    const version = this.getAttribute("version")?.trim(),
      site = whole("site"),
      search = whole("search");
    const opts = {
      embed: true,
      bare: false,
      title: this.#title,
      icon: whole("icon"),
      chapter: this.getAttribute("chapter") || undefined,
      ...(version ? { version } : {}),
      ...(this.hasAttribute("unreleased") ? { unreleased: true } : {}),
      ...(site ? { site } : {}),
      ...(search ? { search } : {}),
    };
    const key = JSON.stringify([root, page, opts]);
    if (key === this.#drawn) return;
    this.#drawn = key;
    try {
      const [css, file] = await Promise.all([styles(), loadContents(root)]);
      if (this.#drawn !== key) return; // changed meanwhile
      this.#shadow.adoptedStyleSheets = [css];
      this.#root ??= createRoot(this.#mount);
      this.#root.render(
        createElement(SiteReader, {
          key: `${root} ${opts.chapter ?? ""}`,
          root,
          file,
          start: { page, hash: "" },
          opts,
          mode: "element",
          host: this,
        }),
      );
    } catch (e) {
      if (this.#drawn !== key) return;
      this.#drawn = "";
      this.#root?.unmount();
      this.#root = null;
      this.#mount.textContent = `Malachite reader couldn't open ${root}: ${(e as Error).message}`;
    }
  }
}

/** Defines <malachite-reader>, once. */
export function defineReaderElement() {
  if (!customElements.get("malachite-reader")) customElements.define("malachite-reader", MalachiteReaderElement);
}
