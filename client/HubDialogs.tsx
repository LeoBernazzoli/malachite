// A hub's dialogs: Make a package from hub files, Remove a hub from the list (and what only it brought), and the
// question a hub that isn't yours asks before its packages install.
import { HelpScope, type useToasts } from "@paperboatlab/ui";
import type { Dispatch, SetStateAction } from "react";
import { api, type HubConf, type HubPackages, type KnownHub } from "./api.ts";
import type { RegistryApp } from "./files.tsx";
import { HELP, toast } from "./help.ts";
import { HubQuestion } from "./HubQuestion.tsx";
import { MakePackage } from "./MakePackage.tsx";
import { RemoveHub } from "./RemoveHub.tsx";
import { useDialogs } from "./state/context.tsx";

export type HubDialogsProps = {
  answerHub: (o: HubPackages, install: string[], trust: boolean) => void;
  apps: RegistryApp[];
  fail: (e: unknown, title?: string) => number;
  hub: HubConf | null;
  loadShelf: () => Promise<void>;
  pickFolder: (title: string) => Promise<string | null>;
  setHubs: Dispatch<SetStateAction<KnownHub[]>>;
  show: ReturnType<typeof useToasts>["show"];
};

export function HubDialogs(o: HubDialogsProps) {
  const { answerHub, apps, fail, hub, loadShelf, pickFolder, setHubs, show } = o;
  const { hubAsk, making, removing, setMaking, setRemoving } = useDialogs();
  return (
    <>
      {making && hub && (
        <HelpScope id={HELP["make-package"]}>
          <MakePackage
            hub={hub.name}
            root={hub.root}
            paths={making.paths}
            show={show}
            apps={{ malachite: "Malachite", ...Object.fromEntries(apps.map((a) => [a.name, a.label])) }}
            onClose={() => setMaking(null)}
            onFail={fail}
            pickFolder={pickFolder}
            onMade={(m) => {
              if (m.installed) void loadShelf();
            }}
          />
        </HelpScope>
      )}
      {removing && (
        <HelpScope id={HELP["remove-hub"]}>
          <RemoveHub
            hub={removing.name}
            brought={removing.brought}
            onClose={() => setRemoving(null)}
            onRemove={(packages) => {
              const r = removing;
              setRemoving(null);
              api.hubForget(r.id, packages).then((d) => {
                d.removed.forEach((n) => show(toast("malachite.msg.package-removed", { name: n, hub: r.name })));
                d.failed.forEach((f) =>
                  show(toast("malachite.msg.package-not-removed", { name: f.name, error: f.why })),
                );
                api.hubs().then(setHubs);
              }, fail);
            }}
          />
        </HelpScope>
      )}
      {hubAsk && (
        <HelpScope id={HELP["hub-question"]}>
          <HubQuestion
            hub={hubAsk.hub}
            author={hubAsk.author}
            ask={hubAsk.ask}
            onAnswer={(install, trust) => answerHub(hubAsk, install, trust)}
          />
        </HelpScope>
      )}
    </>
  );
}
