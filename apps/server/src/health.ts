// Health data stays with the lead (security review 2026-12-17).
// The classification of a player (B1, B2, B3, AB) is health data (GDPR art. 9). Every device copies the
// whole tournament, but only the lead records and checks the classification; helper devices and
// readers need names and numbers. The database proxy therefore takes the field out of every answer
// for anybody but the lead, before it leaves the server. A copy on a device keeps the same revision
// without the field: those roles never write players, so nothing gets lost.

/** Takes the classification out of every player document anywhere in a CouchDB answer. */
export function withoutHealthData(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutHealthData);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  const isPlayer = (value as { docType?: unknown }).docType === "player";
  for (const [k, v] of Object.entries(value)) if (!(isPlayer && k === "classification")) out[k] = withoutHealthData(v);
  return out;
}

/**
 * Requests that could still tell the classification without showing a document: a selector or view
 * filter on _changes ("which players have B2?"), and the streaming feeds whose answer cannot be read as
 * one piece. Only the list of ids stays, which devices do not use but which tells nothing.
 */
export function asksAroundHealthData(query: string) {
  const q = new URLSearchParams(query);
  const filter = q.get("filter");
  const feed = q.get("feed");
  return (filter !== null && filter !== "_doc_ids") || feed === "continuous" || feed === "eventsource";
}
