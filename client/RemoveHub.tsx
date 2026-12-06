// Removing a hub from your list (malachite#204; hub-packages-p7-3a9f.html, section 2): its folder stays; what only it
// brought is offered too, ticked, and what stays says why. Words: hubAsk.ts's removeLines; the server's broughtBy.
import { Dialog, Key } from "@paperboatlab/ui";
import { useState } from "react";
import { removeLines, type Brought } from "./hubAsk.ts";

export function RemoveHub({ hub, brought, onRemove, onClose }: {
  hub: string;
  brought: Brought;
  /** The packages ticked to remove with it. */
  onRemove: (packages: string[]) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState(() => brought.remove.map((p) => p.name));
  const w = removeLines(hub, brought);
  const flip = (name: string) => setPicked((p) => (p.includes(name) ? p.filter((x) => x !== name) : [...p, name]));
  return (
    <Dialog title={w.title} className="hub-question" onClose={onClose}
      actions={<><Key onClick={onClose}>Cancel</Key><Key kind="danger" onClick={() => onRemove(picked)}>{w.go}</Key></>}>
      <>
        <p className="hub-question-text">{w.text}</p>
        {w.rows.length > 0 && <ul className="hub-question-list">
          {w.rows.map((r) => (
            <li key={r.name}>
              <label>
                <input type="checkbox" checked={picked.includes(r.name)} onChange={() => flip(r.name)} />
                <span><b>{r.head}</b><small>{r.sub}</small></span>
              </label>
            </li>
          ))}
        </ul>}
        {w.stays.map((s) => <p key={s} className="hub-remove-stays">{s}</p>)}
      </>
    </Dialog>
  );
}
