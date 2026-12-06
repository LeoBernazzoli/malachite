// The question a hub that isn't yours asks as it opens (paperboat#259, malachite#204), once per new version of its
// own packages: a row each with what it adds and "unverified", a toolkit unticked with the native-code line, Trust
// this hub, and the keys. The hub opens either way. Words: hubAsk.ts; the server's side: hubPackages.ts.
import { Dialog, Key } from "@paperboatlab/ui";
import { useState } from "react";
import { askLines, type Ask } from "./hubAsk.ts";

export function HubQuestion({ hub, author, ask, onAnswer }: {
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
    <Dialog title={w.title} className="hub-question" wait onClose={() => onAnswer([], false)}
      actions={<>
        <span className="hub-question-foot">{w.foot}</span>
        <Key onClick={() => onAnswer([], trust)}>{w.skip}</Key>
        <Key kind="primary" onClick={() => onAnswer(picked, trust)}>{w.go}</Key>
      </>}>
      <>
        <p className="hub-question-text">{w.text}</p>
        <ul className="hub-question-list">
          {w.rows.map((r, i) => (
            <li key={r.name}>
              <label>
                <input type="checkbox" checked={picked.includes(r.name)} onChange={() => flip(r.name)} />
                <span><b>{r.head}</b><small>{r.sub}</small></span>
              </label>
              {ask[i].native && <p className="hub-question-native">{w.native}</p>}
            </li>
          ))}
        </ul>
        <label className="hub-question-trust"><input type="checkbox" checked={trust} onChange={() => setTrust(!trust)} /> {w.trust}</label>
      </>
    </Dialog>
  );
}
