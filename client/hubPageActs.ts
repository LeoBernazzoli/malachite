// The hub page's actions (Settings › Hub): copy an example, connect, make a package, the hub's settings, rename, move, remove, install a need.
import type { useToasts } from "@paperboatlab/ui";
import type { Dispatch, SetStateAction } from "react";
import { api, type HubConf, type KnownHub } from "./api.ts";
import { HELP, toast } from "./help.ts";
import type { HubNeedRow } from "./hubNotice.ts";
import type { HubPageActs } from "./SettingsDialog.tsx";
import { useDialogs } from "./state/context.tsx";

export type HubPageActsOf = {
  copyTo: () => void;
  fail: (e: unknown, title?: string) => number;
  hub: HubConf | null;
  installNeeds: (rows: HubNeedRow[]) => Promise<boolean>;
  loadWs: () => Promise<number | void>;
  setHub: Dispatch<SetStateAction<HubConf | null>>;
  setHubs: Dispatch<SetStateAction<KnownHub[]>>;
  show: ReturnType<typeof useToasts>["show"];
};

export function useHubPageActs(o: HubPageActsOf) {
  const { copyTo, fail, hub, installNeeds, loadWs, setHub, setHubs, show } = o;
  const { setDlg, setAsk, setMaking, setRemoving } = useDialogs();
  const hubPageActs: HubPageActs = {
    copy: () => copyTo(),
    connect: () => setDlg("connect"),
    make: () => setMaking({}),
    hubSet: (k, v) => api.hubSet(k, v).then(setHub, fail),
    rename: () =>
      hub &&
      setAsk({
        help: HELP["rename-hub"],
        title: "Rename the hub",
        label: "Name",
        value: hub.name,
        ok: "Rename",
        note: "The folder keeps its name; apps show this one.",
        run: (n) =>
          n.trim() &&
          api.hubSet("name", n.trim()).then((h) => {
            setHub(h);
            document.title = `${h.name} · Malachite`;
            api.hubs().then(setHubs);
            loadWs();
          }, fail),
      }),
    move: () => hub && show(toast("malachite.msg.hub-moved-how", { hub: hub.name })),
    remove: () =>
      hub && api.hubBrought(hub.id).then((b) => setRemoving({ id: hub.id, name: hub.name, brought: b }), fail),
    install: (r) => installNeeds([r]),
    fail,
  };
  return { hubPageActs };
}
