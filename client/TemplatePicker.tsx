// New note from a template… (malachite#204; new-note-template-p7-3a9f.html, section 2, approved 2026-12-07): the kit
// Dialog lists every installed template by its package, each row its first heading and file, with a look at how the
// chosen one starts; Next… hands it on, and the name is asked as New note asks it (the kit's AskDialog, in App).
// Words: templateWords.ts.
import { ChoiceList, Dialog, Key } from "@paperboatlab/ui";
import { useState } from "react";
import { templateFoot, templateRows, type TemplateRow, type TemplateShelf } from "./templateWords.ts";

export function TemplatePicker({
  shelf,
  onNext,
  onClose,
}: {
  shelf: TemplateShelf[];
  onNext: (row: TemplateRow) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const rows = templateRows(shelf, filter);
  const on = rows.find((r) => r.key === chosen) ?? rows[0]; // the first, until one is chosen (or the filter hides it)
  const pick = (r: TemplateRow | undefined) => {
    if (r) {
      onClose();
      onNext(r);
    }
  };
  const next = () => pick(on);
  return (
    <Dialog
      title="New note from a template"
      className="template-picker"
      onClose={onClose}
      foot={templateFoot(shelf)}
      actions={
        <>
          <Key shortcut="Esc" onClick={onClose}>
            Cancel
          </Key>
          <Key kind="primary" disabled={!on} onClick={next}>
            Next…
          </Key>
        </>
      }
    >
      <ChoiceList
        label="Templates"
        look="pick"
        groupIcon="package"
        className="template-list"
        chosen={on?.key ?? null}
        onChoose={setChosen}
        find={{ value: filter, onChange: setFilter, label: "Find a template", autoFocus: true, onEnter: next }}
        onPick={(k) => pick(rows.find((r) => r.key === k))}
        onEnter={(k) => pick(rows.find((r) => r.key === k))}
        rows={rows.map((r) => ({ key: r.key, head: r.title, sub: r.file, icon: "file", group: r.group }))}
      />
      {on && (
        <pre className="template-look" aria-label={`How ${on.title} starts`}>
          {on.look}
        </pre>
      )}
    </Dialog>
  );
}
