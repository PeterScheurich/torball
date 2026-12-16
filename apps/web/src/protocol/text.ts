import { annulledIds, type EventDoc, type Hint, type Period, type PlayerDoc, type Side } from "@tt/shared";
import { t } from "../i18n.ts";

/** Names of the two teams and their players, for everything the protocol says. */
export interface Names {
  team: (side: Side) => string;
  player: (id: string | undefined) => string;
}

/**
 * A team without a squad can be recorded as well: the player is then only a number, stored as
 * "<team id>#<number>".
 */
export const numberOnly = (teamId: string, number: string) => `${teamId}#${number}`;

export function playerName(players: readonly PlayerDoc[], id: string | undefined): string {
  if (!id) return "?";
  const p = players.find((x) => x._id === id);
  if (p) return [p.number === undefined ? "" : t.protocol.shirt(p.number), p.firstName, p.lastName].filter(Boolean).join(" ");
  const n = id.split("#")[1];
  return n ? t.protocol.shirt(n) : "?";
}

export function describe(e: EventDoc, n: Names): string {
  const text = e.type === "G" && e.ownGoal ? t.protocol.actions.ownGoal : t.protocol.eventText[e.type];
  const team = e.side ? n.team(e.side) : "";
  switch (e.type) {
    case "LINEUP":
      return `${text} ${team}: ${(e.players ?? []).map(n.player).join(", ")}`;
    case "E":
      return `${text} ${team}: ${t.protocol.substitutionText(n.player(e.player), n.player(e.playerOut))}`;
    case "START":
    case "HANDOVER":
    case "FIN":
      return `${text}: ${e.name ?? "?"}`;
    case "PROTEST":
      return `${text} ${team}: ${e.text ?? ""}`;
    default:
      return [`${text}${team ? " " + team : ""}`, e.player ? n.player(e.player) : ""].filter(Boolean).join(", ");
  }
}

export const hintText = (h: Hint, n: Names): string => {
  const text = t.protocol.hints[h.id](h.n ?? 0);
  return h.side ? `${n.team(h.side)}: ${text}` : text;
};

/** "4:07", and "-0:12" once the time is over. */
export function clockText(seconds: number): string {
  // Rounded up like a referee's clock: 0:00 appears only when the time is really over.
  const s = Math.abs(seconds > 0 ? Math.ceil(seconds) : Math.floor(seconds));
  return `${seconds < 0 && s ? "-" : ""}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const periodName = (p: Period) => t.protocol.periods[p];

/** Which period each event was recorded in. */
export function periodsOf(events: readonly EventDoc[]): Map<string, Period> {
  const annulled = annulledIds(events);
  const out = new Map<string, Period>();
  let now: Period = "1";
  for (const e of events) {
    out.set(e._id, (e.corrects && out.get(e.corrects)) || now);
    if (annulled.has(e._id) || e.corrects) continue;
    if (e.type === "B" && Number(now) < 4) now = String(Number(now) + 1) as Period;
    else if (e.type === "OT") now = now === "V1" ? "V2" : "V1";
    else if (e.type === "FW") {
      now = "FW";
      out.set(e._id, now);
    }
  }
  return out;
}
