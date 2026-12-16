import type { TournamentInfo } from "../api.ts";

/** The public page of a tournament. While it runs in a hall, people outside find it on the central server. */
export function publicUrl(info: TournamentInfo): string | undefined {
  const base = info.hall ? info.hall.server : info.publicAddress;
  return base && `${base}/oeffentlich/${info.id}`;
}

/** On a hall server also within the hall's own network, e.g. without internet. */
export const hallUrl = (info: TournamentInfo) => (info.hall && info.publicAddress ? `${info.publicAddress}/oeffentlich/${info.id}` : undefined);
