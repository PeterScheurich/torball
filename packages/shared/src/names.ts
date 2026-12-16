// Database naming. Tournament ids are random UUIDs without dashes: a tournament created on a local
// installation can never collide with one on the server.
export const DEFAULT_PREFIX = "tt_";
export const tournamentDbName = (prefix: string, tournamentId: string) => `${prefix}t_${tournamentId}`;
export const isTournamentId = (id: string) => /^[0-9a-f]{32}$/.test(id);

/** Teams in the order in which they were added; those from before there was a place come first, by name. */
export const inTeamOrder = <T extends { name: string; pos?: number }>(teams: readonly T[]): T[] =>
  [...teams].sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0) || a.name.localeCompare(b.name));
