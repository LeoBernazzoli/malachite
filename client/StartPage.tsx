// The Start page, while no hub is open: the kit's Start, with the recent hubs, Open and New hub.
import { type RecentEntry, Start } from "@paperboatlab/ui/workspace";
import type { Workspace } from "./api.ts";
import { HELP } from "./help.ts";
import { useDialogs } from "./state/context.tsx";

import type { useOpening } from "@paperboatlab/ui/workspace";
export type StartPageProps = {
  home: string | undefined;
  newHub: () => void;
  onRecent: (e: RecentEntry) => void;
  openFile: () => void;
  openFolder: () => void;
  opener: ReturnType<typeof useOpening>;
  recent: RecentEntry[];
  ws: Workspace | null | undefined;
};

export function StartPage(o: StartPageProps) {
  const { home, newHub, onRecent, openFile, openFolder, opener, recent, ws } = o;
  const { setDlg } = useDialogs();
  return (
    <main className="pages">
      <div className="bay">
        <section className="panel start" aria-label="Start" data-help={HELP.start}>
          {ws === null && (
            <Start
              app="Malachite"
              noun="note"
              nouns="notes"
              hubs
              hubOnly
              recent={recent}
              home={home}
              opening={opener.opening}
              onOpenFolder={openFolder}
              onOpenFile={openFile}
              onNew={() => setDlg("connect")}
              onConnect={() => setDlg("connect")}
              onNewHub={newHub}
              onRecent={onRecent}
            />
          )}
        </section>
      </div>
    </main>
  );
}
