// The hub's trash (in the Files panel, behind its Trash key): the kit's list (paperboat-ui#205), the same in every
// app, read from this server. Restore puts it back (beside a newcomer that took its name); Delete forever and Empty
// trash ask first. Every action is a line in the activity log.
import { Trash } from "@paperboatlab/ui/files";
import { useEffect, useState } from "react";
import { api, type HubConf, type Trashed } from "./api.ts";

/** The hub's `keep`, as the Files panel's head says it beside "Trash" (it is the list's title here, so the kit's own
 *  head isn't shown). */
export const KEPT: Record<HubConf["keep"], string> = { "90d": "kept 90 days", "1y": "kept a year", always: "kept until emptied" };

export function HubTrash({ version, onRestored, fail }: { version: number; onRestored: (path: string, was: string) => void; fail: (e: unknown) => void }) {
  const [list, setList] = useState<Trashed[] | null>(null);
  const load = () => { api.trashed().then(setList, fail); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [version]);
  return (
    <Trash list={list}
      onRestore={(t) => api.restore(t.id).then((r) => { load(); onRestored(r.path, t.path); }, fail)}
      onDelete={(t) => api.purge(t.id).then(load, fail)}
      onEmpty={() => api.emptyTrash().then(load, fail)} />
  );
}
