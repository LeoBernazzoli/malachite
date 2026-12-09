// What the page knows about file types: their icon (the kit's, brand.html §11), the app that owns them,
// and which ones show as text (which are media is the kit's mediaOf).
import { Icon } from "@paperboatlab/ui";
import { fileIconFor } from "@paperboatlab/ui/files";
import { baseName, ownerOf as kitOwnerOf, type AppEntry } from "@paperboatlab/ui/workspace";

/** The registry's apps and the types each opens (apps.toml `opens`, from /api/apps), for "Open in" and embeds: set
 *  by the page when they come; none known till then. */
export type RegistryApp = AppEntry & { installed: boolean };
let registry: readonly RegistryApp[] = [];
export const knowApps = (apps: readonly RegistryApp[]) => {
  registry = apps;
};
/** The other app that opens a file (its manifest says), installed or not. */
export const ownerOf = (p: string) => kitOwnerOf(p, registry, "malachite");
/** Pictures the image editor writes back in their own type (an SVG or a GIF isn't edited: it would flatten). */
export const EDITABLE: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};
export const TEXT = new Set([
  "md",
  "txt",
  "toml",
  "json",
  "jsonl",
  "csv",
  "tsv",
  "jl",
  "py",
  "mo",
  "yaml",
  "yml",
  "log",
  "html", // a web page: its source, with the offer of the browser above it (the kit's WebPageBar)
  "htm",
]);
/** A path's type and whether it is media: the kit's, from the same lists as its icons. */
export { extOf, mediaOf } from "@paperboatlab/ui/files";

/** A file's or folder's icon in its type's colour. */
export function FileGlyph({
  path,
  dir,
  open,
  size = 16,
}: {
  path: string;
  dir?: boolean;
  open?: boolean;
  size?: number;
}) {
  const { icon, tone } = fileIconFor(baseName(path), dir ? "folder" : "file", open);
  return (
    <span className="fi" style={{ color: `var(--file-${tone})` }}>
      <Icon name={icon} size={size} />
    </span>
  );
}
