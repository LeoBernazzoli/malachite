// The one-mode editor's document (malachite#142): a note's Markdown as a ProseMirror document, and back. The
// file stays plain Markdown, byte for byte: each top-level block keeps the exact text it was read from, and saving
// writes an untouched block's text as it was; only a block that was edited is written again by the serializer.
// The blank lines between blocks are kept on the block before them (`gap`), the front matter and what precedes the
// first block on the document. Anything the schema doesn't understand is a `raw` block: kept as written.
import MarkdownIt from "markdown-it";
import { Schema, type Node, type NodeSpec } from "prosemirror-model";
import { MarkdownParser, MarkdownSerializer, defaultMarkdownSerializer, schema as base } from "prosemirror-markdown";
import { split } from "../../server/frontmatter.ts";

// ── the schema: prosemirror-markdown's, a display math block, a raw block, strike, and a `gap` on every block ──
let nodes = base.spec.nodes
  .addBefore("image", "math_block", { content: "text*", group: "block", code: true, marks: "", defining: true, toDOM: () => ["div", { class: "math-block" }, 0] })
  .addBefore("image", "raw", { group: "block", atom: true, attrs: { src: { default: "" } }, toDOM: (n) => ["pre", { class: "raw" }, n.attrs.src as string] });
base.spec.nodes.forEach((name) => {
  const spec = nodes.get(name)!;
  if (name === "doc") nodes = nodes.update(name, { ...spec, attrs: { front: { default: "" }, lead: { default: "" } } });
});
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

const parser = new MarkdownParser(schema, md, {
  blockquote: { block: "blockquote" },
  paragraph: { block: "paragraph" },
  list_item: { block: "list_item" },
  bullet_list: { block: "bullet_list", getAttrs: (_, toks, i) => ({ tight: listIsTight(toks, i) }) },
  ordered_list: { block: "ordered_list", getAttrs: (tok, toks, i) => ({ order: +(tok.attrGet("start") ?? 1), tight: listIsTight(toks, i) }) },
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
  const lines = body.split("\n"), starts: number[] = [];
  for (let i = 0, at = 0; i < lines.length; at += lines[i].length + 1, i++) starts.push(at);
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
    return schema.nodes.doc.create({ front, lead: body }, p);
  }
  const children = all.map((r, k) => {
    const from = starts[r.a], to = endOf(r.b - 1), next = k + 1 < all.length ? starts[all[k + 1].a] : body.length;
    return block(body.slice(from, to), body.slice(to, next), r.kind);
  });
  return schema.nodes.doc.create({ front, lead: body.slice(0, starts[all[0].a]) }, children);
}

// ── writing ──
const serializer = new MarkdownSerializer({
  ...defaultMarkdownSerializer.nodes,
  math_block(state, node) { state.write("$$\n"); state.text(node.textContent, false); state.ensureNewLine(); state.write("$$"); state.closeBlock(node); },
  raw(state, node) { state.text(node.attrs.src as string, false); state.closeBlock(node); },
}, {
  ...defaultMarkdownSerializer.marks,
  strike: { open: "~~", close: "~~", mixable: true, expelEnclosingWhitespace: true },
});

/** One block's Markdown: its own text while untouched, else the serializer's. */
export function blockText(n: Node): string {
  const kept = source.get(n);
  if (kept !== undefined) return kept;
  return serializer.serialize(schema.nodes.doc.create(null, n.type.create({ ...n.attrs, gap: null }, n.content, n.marks))).replace(/\n+$/, "");
}

/** The document as the note's text: untouched blocks byte for byte, edited ones written again, the gaps kept. */
export function serialize(doc: Node): string {
  let out = (doc.attrs.front as string) + (doc.attrs.lead as string);
  doc.forEach((n, _, i) => { out += blockText(n) + ((n.attrs.gap as string | null) ?? (i === doc.childCount - 1 ? "\n" : "\n\n")); });
  return out;
}
