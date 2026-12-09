// Media in a note (an embed, `![[photo.png]]`) and in the file view: a picture with its keys (Edit opens the
// kit's image editor, Full screen), a video or a sound in the kit's player. Saving an edited picture writes
// it over the file and sends the original to the trash, so it can come back.
import { Dialog, Key } from "@paperboatlab/ui";
import { ImageEditor, MediaPlayer } from "@paperboatlab/ui/media";
import { baseName } from "@paperboatlab/ui/workspace";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "./api.ts";
import { EDITABLE, FileGlyph, mediaOf, extOf } from "./files.tsx";

/** `readOnly`: no Edit (an example where it is). */
export function MediaEmbed({
  path,
  alt,
  version,
  onSaved,
  fail,
  readOnly,
}: {
  path: string | null;
  alt: string;
  version?: number;
  onSaved?: (p: string) => void;
  fail: (e: unknown) => void;
  readOnly?: boolean;
}) {
  const [editing, setEditing] = useState(false),
    [stamp, setStamp] = useState(0);
  const fig = useRef<HTMLElement>(null);
  if (!path)
    return (
      <span className="embed-card miss">
        <b>{alt || "a missing file"}</b>
        <small>not in the hub (yet)</small>
      </span>
    );
  const kind = mediaOf(path),
    src = api.raw(path, (version ?? 0) + stamp),
    name = baseName(path);
  if (kind === "video" || kind === "audio")
    return (
      <div className="media">
        <MediaPlayer src={src} kind={kind} title={alt || name} />
      </div>
    );
  if (kind !== "image")
    return (
      <span className="embed-card" data-wl={path}>
        <b>{name}</b>
        <small>a file in the hub</small>
      </span>
    );
  const type = readOnly ? undefined : EDITABLE[extOf(path)];
  return (
    <figure ref={fig} className="media img">
      <img src={src} alt={alt || name} loading="lazy" />
      <span className="mkeys" data-keep>
        {type && (
          <Key size="sm" kind="quiet" round icon="edit" label="Edit (crop, rotate)" onClick={() => setEditing(true)} />
        )}
        <Key
          size="sm"
          kind="quiet"
          round
          icon="media-fullscreen"
          label="Full screen"
          onClick={() => fig.current?.requestFullscreen().catch(() => {})}
        />
      </span>
      {alt && <figcaption>{alt}</figcaption>}
      {editing &&
        type &&
        createPortal(
          <Dialog
            full
            title={`Edit ${name}`}
            icon={<FileGlyph path={path} />}
            aside="Save writes over the file; the original goes to the trash."
            onClose={() => setEditing(false)}
          >
            <ImageEditor
              src={src}
              type={type}
              name={name}
              onCancel={() => setEditing(false)}
              onSave={(blob) =>
                api.upload(path, blob, true).then(() => {
                  setStamp(Date.now());
                  setEditing(false);
                  onSaved?.(path);
                }, fail)
              }
            />
          </Dialog>,
          document.body,
        )}
    </figure>
  );
}
