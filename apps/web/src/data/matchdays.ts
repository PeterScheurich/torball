// Competitions: make the next matchday from a closed tournament, and fetch earlier results again.
// Runs in the browser with the rights of the person; the databases check them as always.
import { ids, matchdayOf, nextMatchday, type Competition, type TournamentDoc } from "@tt/shared";
import { api, ApiError, NetworkError, type TournamentInfo, type TournamentSummary } from "../api.ts";

type AnyDoc = { _id: string; _rev?: string; docType?: string };

async function database<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/db/${path}`, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }).catch(() => {
    throw new NetworkError();
  });
  if (!r.ok) throw new ApiError(r.status, `HTTP ${r.status}`);
  return (await r.json()) as T;
}

/** Everything in a tournament, straight from the server. */
async function allDocs(id: string): Promise<AnyDoc[]> {
  const { db } = await api<TournamentInfo>("GET", `/tournaments/${id}`);
  const { rows } = await database<{ rows: { doc: AnyDoc }[] }>("GET", `${db}/_all_docs?include_docs=true`);
  return rows.map((r) => r.doc).filter((d) => !d._id.startsWith("_"));
}

export async function createNextMatchday(from: string, { venue, ...fields }: { name: string; date: string; venue?: string }, mirror: boolean): Promise<string> {
  const source = await allDocs(from);
  const created = await api<TournamentSummary>("POST", "/tournaments", { ...fields, nextMatchday: true });
  try {
    const { db } = await api<TournamentInfo>("GET", `/tournaments/${created.id}`);
    const tournament = (await allDocs(created.id)).find((d) => d._id === ids.tournament) as TournamentDoc;
    const answers = await database<{ error?: string }[]>("POST", `${db}/_bulk_docs`, { docs: nextMatchday(source, { tournament, mirror, venue }) });
    if (answers.some((a) => a.error)) throw new Error("not everything was copied");
    return created.id;
  } catch (err) {
    // Half a copy helps nobody; it goes to the trash.
    await api("DELETE", `/tournaments/${created.id}`).catch(() => {});
    throw err;
  }
}

/** The earlier matchdays as they are now, after something was corrected there. */
export async function fetchEarlier(c: Competition): Promise<Competition> {
  const earlier = [];
  for (const day of c.earlier) earlier.push(matchdayOf(await allDocs(day.tournamentId)));
  return { earlier };
}
