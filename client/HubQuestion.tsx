// The question a hub that isn't yours asks as it opens (paperboat#259, malachite#204), once per new version of its
// own packages: a row each with what it adds and "unverified", a toolkit unticked with the native-code line, Trust
// this hub, and the keys. The hub opens either way. Words: hubAsk.ts; the server's side: hubPackages.ts.
import { ChoiceList, Dialog, Key } from "@paperboatlab/ui";
import { useState } from "react";
import { askLines, type Ask } from "./hubAsk.ts";

export function HubQuestion({
  hub,
  author,
  ask,
  onAnswer,
}: {
  hub: string;
  author: string;
  ask: Ask[];
  /** The names ticked (none: Open without them), and Trust this hub. */
  onAnswer: (install: string[], trust: boolean) => void;
}) {
  const [picked, setPicked] = useState(() => ask.filter((a) => a.ticked).map((a) => a.name));
  const [trust, setTrust] = useState(false);
  const w = askLines(hub, author, ask, picked);
  const flip = (name: string) => setPicked((p) => (p.includes(name) ? p.filter((x) => x !== name) : [...p, name]));
  return (
    <Dialog
      title={w.title}
      className="hub-question"
      wait
      onClose={() => onAnswer([], false)}
      foot={w.foot}
      actions={
        <>
          <Key onClick={() => onAnswer([], trust)}>{w.skip}</Key>
          <Key kind="primary" onClick={() => onAnswer(picked, trust)}>
            {w.go}
          </Key>
        </>
      }
    >
      <>
        <p className="hub-question-text">{w.text}</p>
        <ChoiceList
          label={w.title}
          multiple
          className="hub-question-list"
          chosen={picked}
          onChoose={flip}
          rows={w.rows.map((r, i) => ({
            key: r.name,
            head: r.head,
            sub: r.sub,
            note: ask[i].native ? w.native : undefined,
          }))}
        />
        <label className="hub-question-trust">
          <input type="checkbox" checked={trust} onChange={() => setTrust(!trust)} /> {w.trust}
        </label>
      </>
    </Dialog>
  );
}
