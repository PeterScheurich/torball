// The public page: tournaments people can see without signing in, as far as the lead released them.
// What may leave is decided in ONE place, publicView() in packages/shared.
import type { FastifyInstance } from "fastify";
import { isTournamentId, publicView, tournamentDbName, type PublicView } from "@tt/shared";
import type { Config } from "./config.ts";
import type { Couch } from "./couch.ts";
import { HttpError } from "./errors.ts";
import type { Store, TournamentIndexDoc } from "./store.ts";

// A hall full of phones asks for the same page again and again; it is calculated once per interval.
const VIEW_MS = 5_000;
const LIST_MS = 30_000;

function remember<T>(ms: number, load: (key: string) => Promise<T>) {
  const known = new Map<string, { until: number; value: Promise<T> }>();
  return (key: string): Promise<T> => {
    const hit = known.get(key);
    if (hit && hit.until > Date.now()) return hit.value;
    if (known.size > 500) known.clear();
    const value = load(key);
    known.set(key, { until: Date.now() + ms, value });
    value.catch(() => known.delete(key));
    return value;
  };
}

export function registerPublicPages(app: FastifyInstance, { cfg, couch, store }: { cfg: Config; couch: Couch; store: Store }) {
  const view = remember(VIEW_MS, async (id): Promise<PublicView | null> => {
    if (!(await store.tournamentIndex(id))) return null;
    const db = `/${tournamentDbName(cfg.dbPrefix, id)}`;
    // Most tournaments are not public: ask for the one document that decides before reading them all.
    if ((await couch.get<{ docType?: string }>(`${db}/setting:public`))?.docType !== "setting") return null;
    const all = await couch.get<{ rows: { doc: { _id: string } }[] }>(`${db}/_all_docs?include_docs=true`);
    return publicView((all?.rows ?? []).map((r) => r.doc));
  });

  const list = remember(LIST_MS, async () => {
    const index = (await store.findAll<TournamentIndexDoc>({ docType: "tindex" })).filter((d) => !d.deletedAt);
    const out: { id: string; name: string; date?: string; venue?: string; closed: boolean; started: boolean }[] = [];
    // One after the other: this must not become the heaviest thing the database does.
    for (const { tournamentId } of index) {
      const v = await view(tournamentId).catch(() => null);
      if (v?.info) out.push({ id: v.id, name: v.name, date: v.date, venue: v.info.venue, closed: v.closed, started: !!v.results?.length });
    }
    return out;
  });

  app.get("/api/public/tournaments", async () => list(""));

  app.get("/api/public/tournaments/:id", async (req) => {
    const { id } = req.params as { id: string };
    const v = isTournamentId(id) ? await view(id) : null;
    if (!v) throw new HttpError(404, "Tournament not found");
    return v;
  });
}
