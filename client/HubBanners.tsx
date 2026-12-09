// The banners above the pages: an example's (Copy it to change it) and the open hub's needs, each package with its install.
import { type Example, ExampleBanner, examplePackage, type useToasts } from "@paperboatlab/ui";
import { type Needs, type NeedsEntry, NeedsNotice } from "@paperboatlab/ui/packages";
import { tilde } from "@paperboatlab/ui/workspace";
import { api } from "./api.ts";
import { HELP, toast } from "./help.ts";
import { opened } from "./hubFlow.ts";
import { NEEDS } from "./hubNeeds.ts";
import { type HubNeedRow, hubNeedRows, noticeWords } from "./hubNotice.ts";
import { useDialogs } from "./state/context.tsx";

export type HubBannersProps = {
  copyTo: () => void;
  example: { id: string; name?: string } | undefined;
  exampleName: string | undefined;
  examples: Example[];
  fail: (e: unknown, title?: string) => number;
  home: string | undefined;
  hubNeeds: NeedsEntry<HubNeedRow, string> | undefined;
  installNeeds: (rows: HubNeedRow[]) => Promise<boolean>;
  needs: Needs<HubNeedRow, string>;
  ro: boolean;
  show: ReturnType<typeof useToasts>["show"];
};

export function HubBanners(o: HubBannersProps) {
  const { copyTo, example, exampleName, examples, fail, home, hubNeeds, installNeeds, needs, ro, show } = o;
  const { setHubAsk } = useDialogs();
  return (
    <>
      {example && (
        <div data-help={HELP["example-banner"]} style={{ display: "contents" }}>
          <ExampleBanner
            name={exampleName!}
            pkg={examplePackage(
              examples.find((x) => x.id === opened?.id && x.source !== "index") ?? {
                package: null,
                version: null,
              },
            )}
            folder={opened?.to && tilde(opened.to, home)}
            onCopy={copyTo}
          />
        </div>
      )}
      {hubNeeds && !hubNeeds.hidden && !ro && (
        <div data-help={HELP["hub-needs"]} style={{ display: "contents" }}>
          <NeedsNotice
            {...noticeWords(hubNeeds.ctx, hubNeeds.rows.length)}
            needs={hubNeedRows(hubNeeds.rows)}
            allFrom={1}
            onInstall={(r) => void installNeeds([r])}
            onInstallAll={async (all) => {
              // the index's install here; the hub's own, in a hub you don't trust, ask the question again (a toolkit unticked)
              const own = all.filter((r) => r.path ?? r.install?.path),
                index = all.filter((r) => !own.includes(r));
              const again = own.length
                ? await api.hubPackagesAsk(own.map((r) => r.name)).catch((e) => {
                    fail(e);
                    return null;
                  })
                : null;
              await installNeeds(again?.trusted ? all : index);
              if (again && !again.trusted && again.ask.length) setHubAsk(again);
            }}
            onDetails={(r) =>
              show(
                toast("malachite.msg.hub-package-not-installed", {
                  name: r.install?.package ?? r.name,
                  error: r.work?.why ?? "",
                }),
              )
            }
            onHide={() => needs.hide(NEEDS)}
          />
        </div>
      )}
    </>
  );
}
