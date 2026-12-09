// The pages besides the notes, as the rail picks them: the hub's graph, its log and its views.
import { Panel, type useToasts } from "@paperboatlab/ui";
import type { Dispatch, SetStateAction } from "react";
import type { Item, LogEvent } from "./api.ts";
import type { Page } from "./commands.ts";
import { HubGraph, type Link } from "./Graph.tsx";
import { HELP } from "./help.ts";
import { Ev } from "./Side.tsx";
import { useDialogs } from "./state/context.tsx";
import { ViewsPage } from "./ViewsPage.tsx";

export type OtherPagesProps = {
  allLinks: Link[];
  current: string | null;
  fail: (e: unknown, title?: string) => number;
  glance: (p: string) => void;
  items: Item[];
  log: LogEvent[];
  mdCount: number;
  page: Page;
  ro: boolean;
  setPage: Dispatch<SetStateAction<Page>>;
  show: ReturnType<typeof useToasts>["show"];
  wsId: string | null;
};

export function OtherPages(o: OtherPagesProps) {
  const { allLinks, current, fail, glance, items, log, mdCount, page, ro, setPage, show, wsId } = o;
  const { setAsk } = useDialogs();
  return (
    <div className="bay">
      {page === "graph" && (
        <Panel help={HELP.graph} name="Graph" showName={false} count={`${mdCount} notes · ${allLinks.length} links`}>
          <HubGraph
            focus={current}
            links={allLinks}
            items={items}
            hub={wsId ?? undefined}
            onOpen={(p) => {
              glance(p);
              setPage("notes");
            }}
          />
        </Panel>
      )}
      {page === "log" && (
        <Panel help={HELP.log} name="Activity log" showName={false} count={`${log.length} events · .malachite/log`}>
          <div className="lev big">
            {log.map((e, i) => (
              <Ev key={i} e={e} path />
            ))}
          </div>
        </Panel>
      )}
      {page === "views" && (
        <ViewsPage
          help={HELP.views}
          items={items}
          onOpen={(p) => glance(p)}
          fail={fail}
          show={show}
          readOnly={ro}
          ask={(title, value, ok, run) =>
            setAsk({
              help: HELP["view-name"],
              title,
              label: "Name",
              value,
              ok,
              run: (n) => n.trim() && run(n.trim()),
            })
          }
        />
      )}
    </div>
  );
}
