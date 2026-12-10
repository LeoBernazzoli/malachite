// The Versions list's rows. Older hubs kept a version every few seconds, so a burst of edits became a run of versions
// seconds apart; such a run is one row that opens to show each of them. Everything else (the two-minute idle version,
// the one a note switch or an explicit save makes) is a row of its own. Pure: the list in, the rows out.
import type { Version } from "./api.ts";

/** How far apart two versions can be and still be one burst: the old timer made one every few seconds. */
export const BURST_GAP_MS = 30_000;

export type VersionRow =
  | { kind: "one"; version: Version }
  /** `versions` newest first; `id` is the newest one's id (what the row's key and its open state are kept by). */
  | { kind: "burst"; id: string; versions: Version[] };

/** A version that is never part of a burst: a restore (what it brought back is its own row, whatever came before it). */
const standsAlone = (v: Version) => /^Restored /.test(v.what);

/**
 * The rows for versions newest first (as the server gives them). Adjacent versions are one burst when they are at most
 * `gapMs` apart, by the same author, and neither is a restore or the oldest version in the list (the first version
 * there is, which stays a row: it is what the others are changes to). A run of two or more is a burst row; anything
 * else is a row of its own.
 */
export function groupBursts(versions: readonly Version[], gapMs: number = BURST_GAP_MS): VersionRow[] {
  const rows: VersionRow[] = [];
  let run: Version[] = [];
  const end = () => {
    if (run.length > 1) rows.push({ kind: "burst", id: run[0].id, versions: run });
    else if (run.length === 1) rows.push({ kind: "one", version: run[0] });
    run = [];
  };
  versions.forEach((v, i) => {
    const newer = versions[i - 1];
    const oldest = i === versions.length - 1;
    const at = Date.parse(v.time);
    const rapid =
      !!newer &&
      !oldest &&
      !standsAlone(newer) &&
      !standsAlone(v) &&
      newer.author === v.author &&
      [at, Date.parse(newer.time)].every(Number.isFinite) &&
      Date.parse(newer.time) - at >= 0 &&
      Date.parse(newer.time) - at <= gapMs;
    if (rapid) run.push(v);
    else {
      end();
      run = [v];
    }
  });
  end();
  return rows;
}
