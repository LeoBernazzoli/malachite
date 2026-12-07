// New note from a template… (malachite#204; new-note-template-p7-3a9f.html, section 2, approved 2026-12-07): the kit
// Dialog lists every installed template by its package, each row its first heading and file, with a look at how the
// chosen one starts; Next… hands it on, and the name is asked as New note asks it (the kit's AskDialog, in App).
// Words: templateWords.ts.
import { Dialog, Icon, Key } from "@paperboatlab/ui";
import { useState } from "react";
import { templateFoot, templateRows, type TemplateRow, type TemplateShelf } from "./templateWords.ts";

export function TemplatePicker({ shelf, onNext, onClose }: {
  shelf: TemplateShelf[];
  onNext: (row: TemplateRow) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const rows = templateRows(shelf, filter);
  const on = rows.find((r) => r.key === chosen) ?? rows[0];   // the first, until one is chosen (or the filter hides it)
  const next = () => { if (on) { onClose(); onNext(on); } };
  return (
    <Dialog title="New note from a template" className="template-picker" onClose={onClose} actions={<>
      <span className="template-foot">{templateFoot(shelf)}</span>
      <Key shortcut="Esc" onClick={onClose}>Cancel</Key>
      <Key kind="primary" disabled={!on} onClick={next}>Next…</Key>
    </>}>
      <label className="well ask">
        <Icon name="search" />
        <input value={filter} placeholder="Find a template" aria-label="Find a template" spellCheck={false} autoFocus
          onChange={(e) => setFilter(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); next(); } }} />
      </label>
      <div className="template-list" role="radiogroup" aria-label="Templates">
        {rows.map((r, i) => (
          <div key={r.key}>
            {r.group !== rows[i - 1]?.group && <div className="template-group"><Icon name="package" />{r.group}</div>}
            <label className={`template-row${r === on ? " on" : ""}`} onDoubleClick={next}>
              <input type="radio" name="template" checked={r === on} onChange={() => setChosen(r.key)} />
              <Icon name="file" /><b>{r.title}</b><small>{r.file}</small>
            </label>
          </div>
        ))}
      </div>
      {on && <pre className="template-look" aria-label={`How ${on.title} starts`}>{on.look}</pre>}
    </Dialog>
  );
}
