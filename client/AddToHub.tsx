// Add to this hub… (malachite#204; hub-packages-p7-3a9f.html, section 2): the packages you have that the hub doesn't ask
// for, one chosen; it goes in hub.toml [packages] at ^ the version you have. Words: hubNotice.ts's addWords, addChoices.
import { ChoiceList, Dialog, Key } from "@paperboatlab/ui";
import { useEffect, useState } from "react";
import { api } from "./api.ts";
import { addChoices, addWords } from "./hubNotice.ts";

export function AddToHub({
  hub,
  inHub,
  onAdd,
  onClose,
  onFail,
}: {
  hub: string;
  /** What the hub asks for already: not offered. */
  inHub: string[];
  onAdd: (name: string) => Promise<void>;
  onClose: () => void;
  onFail: (e: unknown) => void;
}) {
  const [have, setHave] = useState<{ name: string; version: string }[] | null>(null);
  const [filter, setFilter] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.installedPackages().then(setHave, (e) => {
      onFail(e);
      onClose();
    });
  }, []);
  const w = addWords(hub),
    choices = have ? addChoices(have, inHub, filter, chosen) : [];
  const offered = have ? addChoices(have, inHub, "", null).length : 0;
  return (
    <Dialog
      title={w.title}
      className="hub-question"
      onClose={onClose}
      actions={
        <>
          <Key onClick={onClose}>Cancel</Key>
          <Key
            kind="primary"
            disabled={!chosen || busy || !choices.some((c) => c.name === chosen)}
            onClick={() => {
              setBusy(true);
              onAdd(chosen!).then(onClose, (e) => {
                setBusy(false);
                onFail(e);
              });
            }}
          >
            Add to this hub
          </Key>
        </>
      }
    >
      <>
        <p className="hub-question-text">{w.text}</p>
        {have &&
          (offered ? (
            <ChoiceList
              label="Packages you have"
              className="hub-question-list"
              chosen={chosen}
              onChoose={setChosen}
              find={{ value: filter, onChange: setFilter, label: "Find a package" }}
              rows={choices.map((c) => ({ key: c.name, head: c.name, sub: c.line }))}
            />
          ) : (
            <p className="hub-question-text">{w.none(have.length)}</p>
          ))}
      </>
    </Dialog>
  );
}
