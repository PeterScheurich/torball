import type { Rules } from "@tt/shared";
import { t } from "../../i18n.ts";

/** The rules to read (public page, printouts). */
export function RulesList({ rules: r, protocol }: { rules: Rules; protocol: boolean }) {
  const x = t.rules;
  const rows: [string, string | number][] = [
    [x.mode, r.mode === "double" ? x.modeDouble : x.modeSingle],
    [x.halfMinutes, r.halfMinutes],
    [x.halves, r.halves],
    [x.halftimeMinutes, r.halftimeMinutes],
    [x.pointsWin, r.pointsWin],
    [x.pointsDraw, r.pointsDraw],
    [x.pointsLoss, r.pointsLoss],
    [x.forfeitScore, r.forfeitScore],
    [x.noShowPenalty, r.noShowPenalty],
    [x.ranking, r.tieBreakers.map((k) => x.tieBreakers[k]).join(", ")],
    [x.maxPlayers, r.maxPlayers],
    [x.maxSighted, r.maxSighted],
  ];
  if (protocol) {
    rows.push(
      [x.sideChange, t.yesNo(r.sideChange)],
      [x.timeoutsPerHalf, r.timeoutsPerHalf],
      [x.timeoutSeconds, r.timeoutSeconds],
      [x.substitutionsPerHalf, r.substitutionsPerHalf],
      [x.overtime, t.yesNo(r.overtime)],
    );
    if (r.overtime) rows.push([x.silverGoal, t.yesNo(r.silverGoal)]);
  }
  return <Facts rows={rows} />;
}

/** Pairs of name and value; empty values are left out. */
export function Facts({ rows }: { rows: [string, string | number | undefined][] }) {
  return (
    <dl className="facts">
      {rows
        .filter(([, value]) => value !== undefined && value !== "")
        .map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}
