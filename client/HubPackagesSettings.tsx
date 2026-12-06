// Settings › Hub › Packages (malachite#204; hub-packages-p7-3a9f.html, section 2): what the hub's `hub.toml [packages]`
// wants, where from, and what you have, with an install for one that isn't; and Trust this hub, kept in your settings,
// never in the hub. The rows are `paperboat package check <hub>`'s (server/hubPackages.ts's needsOf); words: hubNotice.ts.
import { Icon, Key, SettingRow, SettingsSection, Switch } from "@paperboatlab/ui";
import { useEffect, useState } from "react";
import { api } from "./api.ts";
import { packageRows, type HubNeedRow } from "./hubNotice.ts";

export function HubPackagesSettings({ onInstall, onFail }: {
  /** The NeedsNotice's install (App.tsx): the row's work shows there too. */
  onInstall: (r: HubNeedRow) => Promise<boolean>;
  onFail: (e: unknown) => void;
}) {
  const [state, setState] = useState<{ rows: HubNeedRow[]; trusted: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = () => api.hubPackagesCheck().then((c) => setState({ rows: c.notice, trusted: c.trusted }), onFail);
  useEffect(() => { load(); }, []);
  if (!state) return null;
  const rows = packageRows(state.rows);
  return (
    <SettingsSection title="Packages">
      {rows.length ? (
        <table className="hub-packages">
          <thead><tr><th>Package</th><th>Wants</th><th>From</th><th>You have</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} data-package={r.name}>
                <td className="hp-name">{r.name}</td>
                <td>{r.wants}</td>
                <td>{r.from}</td>
                <td className={r.ok ? "hp-ok" : "hp-not"}>
                  {r.have}{r.ok && <Icon name="check" />}
                  {r.offer && <Key size="sm" disabled={busy === r.name}
                    onClick={() => { setBusy(r.name); onInstall(r.offer!).then(() => { setBusy(null); load(); }); }}>Install</Key>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="hub-packages-none">The hub asks for no packages: hub.toml has no [packages].</p>}
      <SettingRow label="Trust this hub" hint="Install and update its packages without asking. Hubs you made here are trusted already.">
        <Switch label="Trust this hub" checked={state.trusted}
          onChange={(on) => api.hubTrust(on).then((t) => setState((s) => s && { ...s, trusted: t.trusted }), onFail)} />
      </SettingRow>
    </SettingsSection>
  );
}
