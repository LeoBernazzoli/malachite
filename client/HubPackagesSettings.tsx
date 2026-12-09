// Settings › Hub › Packages (malachite#204; hub-packages-p7-3a9f.html, section 2): what the hub's `hub.toml [packages]`
// wants, where from, and what you have, with an install for one that isn't; Add to this hub… (AddToHub.tsx) and × (an
// entry off hub.toml, never an uninstall); and Trust this hub, kept in your settings, never in the hub. The rows are
// `paperboat package check <hub>`'s (server/hubPackages.ts's needsOf); words: hubNotice.ts.
import { Icon, Key, RemoveKey, SettingRow, SettingsSection, Switch } from "@paperboatlab/ui";
import { useEffect, useState } from "react";
import { AddToHub } from "./AddToHub.tsx";
import { api } from "./api.ts";
import { packageRows, TAKE_OFF, type HubNeedRow } from "./hubNotice.ts";

export function HubPackagesSettings({
  hub,
  onMake,
  onInstall,
  onFail,
}: {
  /** The hub's name, for Add to this hub…'s title. */
  hub: string;
  /** Make a package…: the kit's Make dialog, this hub as where it goes (MakePackage.tsx). */
  onMake: () => void;
  /** The NeedsNotice's install (App.tsx): the row's work shows there too. */
  onInstall: (r: HubNeedRow) => Promise<boolean>;
  onFail: (e: unknown) => void;
}) {
  const [state, setState] = useState<{ rows: HubNeedRow[]; trusted: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const load = () => api.hubPackagesCheck().then((c) => setState({ rows: c.notice, trusted: c.trusted }), onFail);
  useEffect(() => {
    load();
  }, []);
  if (!state) return null;
  const rows = packageRows(state.rows);
  const fresh = (c: { notice: HubNeedRow[] }) => setState((s) => s && { ...s, rows: c.notice });
  const takeOff = (name: string) => {
    setBusy(name);
    api
      .hubPackageTakeOff(name)
      .then(fresh, onFail)
      .finally(() => setBusy(null));
  };
  return (
    <SettingsSection title="Packages">
      <div className="hub-packages-keys">
        <Key size="sm" onClick={() => setAdding(true)}>
          <Icon name="add" />
          Add to this hub…
        </Key>
        <Key size="sm" onClick={onMake}>
          Make a package…
        </Key>
      </div>
      {rows.length ? (
        <>
          <table className="table hub-packages">
            <thead>
              <tr>
                <th>Package</th>
                <th>Wants</th>
                <th>From</th>
                <th>You have</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name} data-package={r.name}>
                  <td className="hp-name">{r.name}</td>
                  <td>{r.wants}</td>
                  <td>{r.from}</td>
                  <td className={r.ok ? "hp-ok" : "hp-not"}>
                    {r.have}
                    {r.ok && <Icon name="check" />}
                    {r.offer && (
                      <Key
                        size="sm"
                        disabled={busy === r.name}
                        onClick={() => {
                          setBusy(r.name);
                          onInstall(r.offer!).then(() => {
                            setBusy(null);
                            load();
                          });
                        }}
                      >
                        Install
                      </Key>
                    )}
                  </td>
                  <td className="hp-off">
                    <RemoveKey
                      label={`Take ${r.name} off this hub`}
                      disabled={busy === r.name}
                      onClick={() => takeOff(r.name)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hub-packages-note">{TAKE_OFF}</p>
        </>
      ) : (
        <p className="hub-packages-none">The hub asks for no packages: hub.toml has no [packages].</p>
      )}
      {adding && (
        <AddToHub
          hub={hub}
          inHub={rows.map((r) => r.name)}
          onClose={() => setAdding(false)}
          onFail={onFail}
          onAdd={(name) => api.hubPackageAdd(name).then(fresh)}
        />
      )}
      <SettingRow
        label="Trust this hub"
        hint="Install and update its packages without asking. Hubs you made here are trusted already."
      >
        <Switch
          label="Trust this hub"
          checked={state.trusted}
          onChange={(on) => api.hubTrust(on).then((t) => setState((s) => s && { ...s, trusted: t.trusted }), onFail)}
        />
      </SettingRow>
    </SettingsSection>
  );
}
