import { filterGames, gameGroup, type GameDoc, type GameFilter, type GameResult, type TeamDoc } from "@tt/shared";
import { useRef, useState, type ReactNode } from "react";
import { t } from "../../i18n.ts";

type Game = Pick<GameDoc, "_id" | "teamA" | "teamB" | "field" | "final">;

/** What somebody chose per tournament, as long as the app is open: it survives a look at a match record. */
const remembered = new Map<string, URLSearchParams>();
export function useRememberedParams(key: string) {
  const [params, setParams] = useState(() => remembered.get(key) ?? new URLSearchParams());
  return [params, (next: URLSearchParams) => {
    remembered.set(key, next);
    setParams(next);
  }] as const;
}

/**
 * Choosing games by team, group, field and "still open": the fields, a line that says what is shown,
 * and the games. With `keep` a game that no longer fits stays until the choice changes - entering a
 * result must not pull the row away from under the next one.
 */
export function useGameFilter<T extends Game>({ games, teams, groups: groupCount, results, params, setParams, keep }: {
  games: readonly T[];
  teams: readonly Pick<TeamDoc, "_id" | "name" | "group">[];
  groups: number;
  /** Missing: results are not shown, so nobody can ask for open games. */
  results?: ReadonlyMap<string, GameResult>;
  params: URLSearchParams;
  setParams: (next: URLSearchParams) => void;
  keep?: boolean;
}): { shown: T[]; active: boolean; fields: ReactNode; status: ReactNode; notes: ReactNode } {
  const x = t.publicPage.filter;
  const seen = useRef({ choice: "", ids: new Set<string>() });

  const groups = groupCount > 1 ? [...new Set(games.flatMap((g) => gameGroup(g, teams) ?? []))].sort() : [];
  const groupOptions = [...groups.map((g) => [g as string, t.finals.group(g)]), ...(games.some((g) => g.final) ? [["finals", t.finals.after]] : [])] as [string, string][];
  const fields = [...new Set(games.map((g) => g.field ?? 1))].sort((a, b) => a - b);
  const selects: [key: "team" | "group" | "field", param: string, label: string, all: string, options: [string, string][]][] = [
    ["team", "mannschaft", x.team, x.allTeams, teams.map((y) => [y._id, y.name])],
    ["group", "gruppe", x.group, x.allGroups, groupOptions.length > 1 ? groupOptions : []],
    ["field", "feld", t.schedule.field, x.allFields, fields.length > 1 ? fields.map((f) => [String(f), t.finals.onField(f)]) : []],
  ];

  // A value that does not exist (an old link) counts as "all".
  const chosen = selects.map(([, param, , , options]) => options.find(([value]) => value === params.get(param)));
  const open = !!results && params.get("offen") === "1";
  const filter: GameFilter = { team: chosen[0]?.[0], group: chosen[1]?.[0], field: chosen[2] && Number(chosen[2][0]), open };
  const words = [...chosen.flatMap((c) => (c ? [c[1]] : [])), ...(open ? [x.openShort] : [])];

  const fitting = filterGames(games, filter, teams, results ?? new Map());
  const choice = params.toString();
  if (seen.current.choice !== choice) seen.current = { choice, ids: new Set() };
  for (const g of fitting) seen.current.ids.add(g._id);
  const shown = keep ? games.filter((g) => seen.current.ids.has(g._id)) : fitting;

  const set = (param: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(param, value);
    else next.delete(param);
    setParams(next);
  };

  return {
    shown,
    active: words.length > 0,
    fields: (
      <div className="no-print" role="group" aria-label={x.title}>
        <div className="inline-form">
          {selects.map(([key, param, label, all, options], i) => options.length > 0 && (
            <div key={key} className="field">
              <label htmlFor={`filter-${key}`}>{label}</label>
              <select id={`filter-${key}`} value={chosen[i]?.[0] ?? ""} onChange={(e) => set(param, e.currentTarget.value)}>
                <option value="">{all}</option>
                {options.map(([value, text]) => (
                  <option key={value} value={value}>{text}</option>
                ))}
              </select>
            </div>
          ))}
          <button type="button" className="button-secondary" onClick={() => setParams(new URLSearchParams())}>
            {x.reset}
          </button>
        </div>
        {results && (
          <div className="check">
            <input type="checkbox" id="filter-open" checked={open} onChange={(e) => set("offen", e.currentTarget.checked ? "1" : "")} />
            <label htmlFor="filter-open">{x.open}</label>
          </div>
        )}
      </div>
    ),
    status: <p role="status">{words.length ? x.some(shown.length, games.length, words.join(", ")) : x.every(games.length)}</p>,
    // Below the table, so that their coming and going moves nothing.
    notes: (
      <>
        {shown.length > fitting.length && <p>{x.kept}</p>}
        {filter.team && filter.group !== "finals" && games.some((g) => g.final && (!g.teamA || !g.teamB)) && <p>{x.finalsLater}</p>}
      </>
    ),
  };
}
