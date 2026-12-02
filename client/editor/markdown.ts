// The one-mode editor's document (malachite#142): a note's Markdown as a ProseMirror document, and back. The
// file stays plain Markdown, byte for byte: each top-level block keeps the exact text it was read from, and saving
// writes an untouched block's text as it was; only a block that was edited is written again by the serializer.
// The blank lines between blocks are kept on the block before them (`gap`), the front matter and what precedes the
// first block on the document. Anything the schema doesn't understand is a `raw` block: kept as written. Inside a
// block, what the serializer would escape or change ([[links]], ![[embeds]], $math$, footnotes [^1], task boxes,
// reference links, a backslash escape) is a `lit` node holding its text, written back as it was even in an edited block.
import MarkdownIt from "markdown-it";
import { Schema, type Node, type NodeSpec } from "prosemirror-model";
import { MarkdownParser, MarkdownSerializer, MarkdownSerializerState, defaultMarkdownSerializer, schema as base } from "prosemirror-markdown";
import { split } from "../../server/frontmatter.ts";

// ── the schema: prosemirror-markdown's, a display math block, a raw block, strike, and a `gap` on every block ──
let nodes = base.spec.nodes
  .addBefore("image", "math_block", { content: "text*", group: "block", code: true, marks: "", defining: true, toDOM: () => ["div", { class: "math-block" }, 0] })
  .addBefore("image", "raw", { group: "block", atom: true, attrs: { src: { default: "" } }, toDOM: (n) => ["pre", { class: "raw" }, n.attrs.src as string] })
  .addBefore("image", "lit", { group: "inline", inline: true, atom: true, attrs: { src: { default: "" }, kind: { default: "text" } }, toDOM: (n) => ["span", { class: `lit ${n.attrs.kind}` }, n.attrs.src as string] });
nodes = nodes.update("doc", { ...nodes.get("doc")!, attrs: { front: { default: "" }, lead: { default: "" }, eol: { default: "\n" } } });
// a list keeps its marker: - * + or . ), as the author wrote it
nodes = nodes.update("bullet_list", { ...nodes.get("bullet_list")!, attrs: { ...nodes.get("bullet_list")!.attrs, bullet: { default: "-" } } });
nodes = nodes.update("ordered_list", { ...nodes.get("ordered_list")!, attrs: { ...nodes.get("ordered_list")!.attrs, delim: { default: "." } } });
nodes = nodes.update("list_item", { ...nodes.get("list_item")!, attrs: { number: { default: null } } });   // an ordered item's own number, as written
nodes.forEach((name, spec: NodeSpec) => {
  if (!(spec.group ?? "").split(" ").includes("block")) return;
  nodes = nodes.update(name, { ...spec, attrs: { ...spec.attrs, gap: { default: null } } });
});
export const schema = new Schema({
  nodes,
  marks: base.spec.marks.addToEnd("strike", { parseDOM: [{ tag: "s" }, { tag: "del" }], toDOM: () => ["s", 0] }),
});

// ── reading ──
/** `$$` on a line of its own up to the next `$$` line (or `$$…$$` on one line): one block, not paragraphs. */
const md = MarkdownIt("default", { html: true, linkify: false, typographer: false });
const mathBlock: Parameters<typeof md.block.ruler.before>[2] = (state, start, end, silent) => {
  const at = state.bMarks[start] + state.tShift[start], first = state.src.slice(at, state.eMarks[start]);
  if (!first.startsWith("$$") || state.sCount[start] - state.blkIndent >= 4) return false;
  let next = start, content: string;
  if (/^\$\$.*\S.*\$\$\s*$/.test(first) && first.trim().length > 4) content = first.trim().slice(2, -2);
  else {
    if (first.trim() !== "$$") return false;
    for (next = start + 1; next < end; next++) if (state.src.slice(state.bMarks[next] + state.tShift[next], state.eMarks[next]).trim() === "$$") break;
    if (next >= end) return false;
    content = state.getLines(start + 1, next, state.tShift[start], true).replace(/\n$/, "");
  }
  if (silent) return true;
  const tok = state.push("math_block", "", 0);
  tok.block = true; tok.content = content; tok.map = [start, next + 1]; tok.markup = "$$";
  state.line = next + 1;
  return true;
};
md.block.ruler.before("fence", "math_block", mathBlock, { alt: ["paragraph", "reference", "blockquote", "list"] });

/** Inline text the serializer must not touch, kept whole: a wikilink or an embed, inline math, a backslash escape,
 *  and any [bracketed] text that isn't an inline link (a footnote [^1], a task box [ ], a reference link [a][b]). */
const LITERAL: [string, RegExp][] = [
  ["wiki", /^!?\[\[[^\]\n]*\]\]/],
  // no backtick inside: `$5 and \`x$\`` is a code span after a dollar, not math
  ["math", /^\$(?![\s$])(?:\\.|[^$\\\n`])+?(?<!\s)\$(?![\d$])/],
  ["break", /^\\\n[ \t]*/],
  ["escape", /^\\[!-/:-@[-`{-~]/],
];
/** The end of the balanced [ … ] at `at` (nested brackets and escapes inside), or -1. */
function bracketEnd(src: string, at: number) {
  let depth = 0;
  for (let i = at; i < src.length; i++) {
    const c = src[i];
    if (c === "\\") { i++; continue; }
    if (c === "[") depth++;
    else if (c === "]" && --depth === 0) return i + 1;
  }
  return -1;
}
md.inline.ruler.before("newline", "literal", (state, silent) => {
  const src = state.src, at = state.pos, c = src[at];
  const push = (kind: string, text: string) => { if (!silent) { const t = state.push("lit", "", 0); t.content = text; t.info = kind; } state.pos += text.length - (kind === "break" && text.startsWith(" ") ? 0 : 0); return true; };
  if (c === "\n") {   // a line break, exactly as written: the spaces before it (two make it hard), the indent after it
    const sp = /( *)$/.exec(state.pending)![1];
    if (sp) state.pending = state.pending.slice(0, -sp.length);
    let end = at + 1; while (src[end] === " " || src[end] === "\t") end++;
    if (!silent) { const t = state.push("lit", "", 0); t.content = sp + src.slice(at, end); t.info = "break"; }
    state.pos = end;
    return true;
  }
  if (c !== "[" && c !== "!" && c !== "$" && c !== "\\") return false;
  if (c === "$" && at > 0 && /[\\$]/.test(src[at - 1])) return false;
  const rest = src.slice(at);
  for (const [kind, re] of LITERAL) { const m = re.exec(rest); if (m) return push(kind, m[0]); }
  if (c === "[") {   // bracketed text that isn't an inline link: a footnote [^1], a task box [ ], a reference link [a][b]
    let end = bracketEnd(src, at);
    if (end < 0 || src[end] === "(" || src[end] === ":") return false;
    if (src[end] === "[") { const e2 = bracketEnd(src, end); if (e2 > 0) end = e2; }
    return push("bracket", src.slice(at, end));
  }
  return false;
});

const parser = new MarkdownParser(schema, md, {
  blockquote: { block: "blockquote" },
  paragraph: { block: "paragraph" },
  list_item: { block: "list_item", getAttrs: (tok) => ({ number: tok.info || null }) },
  bullet_list: { block: "bullet_list", getAttrs: (tok, toks, i) => ({ tight: listIsTight(toks, i), bullet: tok.markup || "-" }) },
  ordered_list: { block: "ordered_list", getAttrs: (tok, toks, i) => ({ order: +(tok.attrGet("start") ?? 1), tight: listIsTight(toks, i), delim: tok.markup || "." }) },
  lit: { node: "lit", getAttrs: (tok) => ({ src: tok.content, kind: tok.info }) },
  heading: { block: "heading", getAttrs: (tok) => ({ level: +tok.tag.slice(1) }) },
  code_block: { block: "code_block", noCloseToken: true },
  fence: { block: "code_block", getAttrs: (tok) => ({ params: tok.info || "" }), noCloseToken: true },
  math_block: { block: "math_block", noCloseToken: true },
  hr: { node: "horizontal_rule" },
  image: { node: "image", getAttrs: (tok) => ({ src: tok.attrGet("src"), title: tok.attrGet("title") || null, alt: tok.children?.[0]?.content || null }) },
  hardbreak: { node: "hard_break" },
  em: { mark: "em" },
  strong: { mark: "strong" },
  s: { mark: "strike" },
  link: { mark: "link", getAttrs: (tok) => ({ href: tok.attrGet("href"), title: tok.attrGet("title") || null }) },
  code_inline: { mark: "code", noCloseToken: true },
});
function listIsTight(toks: { type: string; hidden: boolean }[], i: number) {
  while (++i < toks.length) if (toks[i].type !== "list_item_open") return toks[i].hidden;
  return false;
}

/** Each untouched block's text, by the node it was read into: a node an edit replaced isn't here any more. */
const source = new WeakMap<Node, string>();
/** The text a block was read from, while it is untouched (null once edited, or for a block made in the editor). */
export const sourceOf = (n: Node) => source.get(n) ?? null;

/** One block's text as a node of the schema, or a raw block when the schema can't hold it (a table, HTML, …). */
function block(src: string, gap: string, kind: string): Node {
  let n: Node | null = null;
  if (kind !== "html_block" && kind !== "table" && kind !== "raw") {
    try {
      const d = parser.parse(src);
      if (d.childCount === 1) { n = d.firstChild!; n.check(); }
    } catch { n = null; }
  }
  const made = n ? n.type.create({ ...n.attrs, gap }, n.content, n.marks) : schema.nodes.raw.create({ src, gap });
  source.set(made, src);
  return made;
}

/** A note's text as a document: its front matter, then its top-level blocks, each with the blank lines after it. */
export function parse(text: string): Node {
  const body = split(text).body, front = text.slice(0, text.length - body.length);
  // lines as markdown-it counts them: \r\n, a lone \r and \n all end one
  const lines: string[] = [], starts: number[] = [];
  for (const m of body.matchAll(/([^\r\n]*)(\r\n|\r|\n|$)/g)) { starts.push(m.index); lines.push(m[1]); if (!m[2]) break; }
  const eol = /\r\n/.test(text) ? "\r\n" : "\n";
  const endOf = (line: number) => starts[line] + lines[line].length;   // the end of a line, before its newline
  const blank = (line: number) => !lines[line].trim();
  // the top-level blocks, as markdown-it finds them, cut back to their last non-blank line
  const ranges: { a: number; b: number; kind: string }[] = [];
  for (const t of md.parse(body, {})) {
    if (t.level !== 0 || !t.map || t.nesting === -1) continue;
    let [a, b] = t.map;
    while (b > a && blank(b - 1)) b--;
    if (b > a) ranges.push({ a, b, kind: t.type.replace(/_open$/, "") });
  }
  ranges.sort((x, y) => x.a - y.a);
  // lines no block claims (a link reference definition, say) are raw blocks of their own: never lost in a gap
  const all: typeof ranges = [];
  let line = 0;
  const fill = (to: number) => {
    for (let i = line; i < to; i++) {
      if (blank(i)) continue;
      let j = i; while (j < to && !blank(j)) j++;
      all.push({ a: i, b: j, kind: "raw" }); i = j;
    }
  };
  for (const r of ranges) { if (r.a < line) continue; fill(r.a); all.push(r); line = r.b; }
  fill(lines.length);
  if (!all.length) {   // nothing but blank lines: one empty paragraph holds the place, its text all in `lead`
    const p = schema.nodes.paragraph.create({ gap: "" });
    source.set(p, "");
    return schema.nodes.doc.create({ front, lead: body, eol }, p);
  }
  const children = all.map((r, k) => {
    const from = starts[r.a], to = endOf(r.b - 1), next = k + 1 < all.length ? starts[all[k + 1].a] : body.length;
    return block(body.slice(from, to), body.slice(to, next), r.kind);
  });
  return schema.nodes.doc.create({ front, lead: body.slice(0, starts[all[0].a]), eol }, children);
}

// ── writing ──
const serializer = new MarkdownSerializer({
  ...defaultMarkdownSerializer.nodes,
  math_block(state, node) { state.write("$$\n"); state.text(node.textContent, false); state.ensureNewLine(); state.write("$$"); state.closeBlock(node); },
  raw(state, node) { state.text(node.attrs.src as string, false); state.closeBlock(node); },
  lit(state, node) {
    // a line break: up to its newline, then the indent, so a quote's or a list's prefix goes in between
    const src = node.attrs.src as string, nl = src.lastIndexOf("\n");
    if (nl < 0) { state.write(src); return; }
    state.write(src.slice(0, nl + 1)); state.write(src.slice(nl + 1));
  },
  bullet_list(state, node) { state.renderList(node, "  ", () => `${node.attrs.bullet as string} `); },
  ordered_list(state, node) {
    // each item keeps its number (1. 1. 1. stays, 8. 9. 10. isn't padded); a new item counts on from the one before,
    // or repeats it when the list repeats its numbers
    const nums: number[] = [];
    node.forEach((it, _, i) => {
      const own = it.attrs.number as string | null;
      nums.push(own !== null ? +own : i === 0 ? ((node.attrs.order as number) ?? 1) : i > 1 && nums[i - 1] === nums[i - 2] ? nums[i - 1] : nums[i - 1] + 1);
    });
    const label = (i: number) => `${nums[i]}${node.attrs.delim as string} `;
    state.renderList(node, " ".repeat(label(0).length), label);
  },
}, {
  ...defaultMarkdownSerializer.marks,
  strike: { open: "~~", close: "~~", mixable: true, expelEnclosingWhitespace: true },
});

/** Text is written as it was read: a character that stands unescaped in a text node didn't make syntax where it was
 *  written (an escaped one is a `lit`), so escaping it would change bytes the user didn't touch. Only what would turn
 *  a line into a block (# - + * > 1. at its start) is escaped: that text can only have been typed in the editor. */
class Writer extends MarkdownSerializerState {
  esc(str: string, startOfLine = false) {
    if (!startOfLine) return str;
    return str.replace(/^(\s*)([-+*])(?=[ \t]|$)/, "$1\\$2").replace(/^(\s*)>/, "$1\\>").replace(/^(\s*)(#{1,6})(?=[ \t]|$)/, "$1\\$2").replace(/^(\s*\d+)([.)])(?=[ \t]|$)/, "$1\\$2");
  }
}
// the state's constructor and `out` are prosemirror-markdown's internals (MarkdownSerializer.serialize uses them)
const State = Writer as unknown as new (nodes: unknown, marks: unknown, options: unknown) => { renderContent(n: Node): void; out: string };
const write = (n: Node) => { const w = new State(serializer.nodes, serializer.marks, serializer.options); w.renderContent(schema.nodes.doc.create(null, n)); return w.out; };

/** One block's Markdown: its own text while untouched, else the serializer's, in the file's line ending. */
export function blockText(n: Node, eol = "\n"): string {
  const kept = source.get(n);
  if (kept !== undefined) return kept;
  return write(n.type.create({ ...n.attrs, gap: null }, n.content, n.marks)).replace(/\n+$/, "").replace(/\n/g, eol);
}

/** The document as the note's text: untouched blocks byte for byte, edited ones written again, the gaps kept. */
export function serialize(doc: Node): string {
  let out = (doc.attrs.front as string) + (doc.attrs.lead as string);
  const eol = doc.attrs.eol as string;
  doc.forEach((n, _, i) => { out += blockText(n, eol) + ((n.attrs.gap as string | null) ?? (i === doc.childCount - 1 ? eol : eol + eol)); });
  return out;
}
