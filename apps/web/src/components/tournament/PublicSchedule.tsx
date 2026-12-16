import { useState } from "react";
import type { GameResult, PublicView } from "@tt/shared";
import { useSearchParams } from "react-router-dom";
import { sideName } from "../../finalText.ts";
import { formatTime, today } from "../../format.ts";
import { t } from "../../i18n.ts";
import { useGameFilter } from "./GameFilter.tsx";
import { GamesList } from "./GamesList.tsx";
import { GamesTable } from "./GamesTable.tsx";

/**
 * The public schedule with its filters. The choice is part of the address: it survives a reload, and
 * somebody can pass on "the games of our team".
 */
export function PublicSchedule({ view, games, results, asList }: { asList: boolean; view: PublicView; games: NonNullable<PublicView["games"]>; results?: Map<string, GameResult> }) {
  const [params, setParams] = useSearchParams();
  const groups = view.groups ?? 1;
  const { shown, active, fields, status, notes } = useGameFilter({ games, teams: view.teams, groups, results, params, setParams: (next) => setParams(next, { replace: true }) });
  const [open] = useState(active);
  const Games = asList ? GamesList : GamesTable;
  const team = (id: string) => view.teams.find((y) => y._id === id)?.name ?? "?";
  return (
    <>
      {results && !view.closed && <Now games={games} results={results} isToday={view.date === today()} team={team} />}
      <details className="no-print" open={open}>
        <summary>{t.publicPage.filter.title}</summary>
        {fields}
      </details>
      {status}
      {shown.length > 0 && <Games games={shown} all={games} team={team} grouped={groups > 1 ? view.teams : undefined} results={results} />}
      {notes}
    </>
  );
}

/** What people in the hall ask first, in plain sentences: nobody has to look for it in the table. */
function Now({ games, results, isToday, team }: { games: NonNullable<PublicView["games"]>; results: Map<string, GameResult>; isToday: boolean; team: (id: string) => string }) {
  const x = t.publicPage.now;
  const fields = new Set(games.map((g) => g.field ?? 1)).size > 1;
  const teams = (g: (typeof games)[number]) => [sideName(g, "A", games, team), sideName(g, "B", games, team)] as const;
  const place = (g: (typeof games)[number]) => (fields ? `, ${t.finals.onField(g.field ?? 1)}` : "");
  const live = games.filter((g) => results.get(g._id)?.live);
  const open = isToday ? games.filter((g) => !results.has(g._id)) : [];
  const slot = Math.min(...open.map((g) => g.slot ?? Infinity));
  const next = open.filter((g) => g.slot === slot);
  if (live.length + next.length === 0) return null;
  return (
    <ul className="now" role="list">
      {live.map((g) => {
        const r = results.get(g._id)!;
        return <li key={g._id}><strong>{x.live}</strong> {x.score(...teams(g), r.a, r.b)}{place(g)}</li>;
      })}
      {next.map((g) => (
        <li key={g._id}>
          <strong>{live.length === 0 && g.start && new Date(g.start) <= new Date() ? x.due : x.next}</strong> {x.game(...teams(g))}{g.start && `, ${x.at(formatTime(g.start))}`}{place(g)}
        </li>
      ))}
    </ul>
  );
}
