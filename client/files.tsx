// What the page knows about file types: their icon (the kit's, brand.html §11), the app that owns them,
// and which ones show as images or text.
import { Icon } from "@paperboatlab/ui";
import { fileIconFor } from "@paperboatlab/ui/files";
import { ownerOf as kitOwnerOf, type AppEntry } from "@paperboatlab/ui/workspace";

/** The registry's apps and the types each opens (apps.toml `opens`, from /api/apps), for "Open in" and embeds: set
 *  by the page when they come; none known till then. */
export type RegistryApp = AppEntry & { installed: boolean };
let registry: readonly RegistryApp[] = [];
export const knowApps = (apps: readonly RegistryApp[]) => { registry = apps; };
/** The other app that opens a file (its manifest says), installed or not. */
export const ownerOf = (p: string) => kitOwnerOf(p, registry, "malachite");
export const IMAGE = new Set(["png", "jpg", "jpeg", "gif", "svg", "webp", "avif", "bmp"]);
export const VIDEO = new Set(["mp4", "m4v", "webm", "mov", "ogv"]);
export const AUDIO = new Set(["mp3", "m4a", "wav", "ogg", "oga", "flac"]);
/** Pictures the image editor writes back in their own type (an SVG or a GIF isn't edited: it would flatten). */
export const EDITABLE: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
export const mediaOf = (p: string): "image" | "video" | "audio" | null => { const t = typeOf(p); return IMAGE.has(t) ? "image" : VIDEO.has(t) ? "video" : AUDIO.has(t) ? "audio" : null; };
export const TEXT = new Set(["md", "txt", "toml", "json", "jsonl", "csv", "tsv", "jl", "py", "mo", "yaml", "yml", "log"]);

export const typeOf = (p: string) => { const n = p.slice(p.lastIndexOf("/") + 1); return n.includes(".") ? n.slice(n.lastIndexOf(".") + 1).toLowerCase() : ""; };

/** A file's or folder's icon in its type's colour. */
export function FileGlyph({ path, dir, open, size = 16 }: { path: string; dir?: boolean; open?: boolean; size?: number }) {
  const { icon, tone } = fileIconFor(path.slice(path.lastIndexOf("/") + 1), dir ? "folder" : "file", open);
  return <span className="fi" style={{ color: `var(--file-${tone})` }}><Icon name={icon} size={size} /></span>;
}
