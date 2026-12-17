// Calls to the app server. Tournament DATA does not go through here but through the local database
// and replication (data/tournamentDb.ts).

import type { Look } from "@tt/shared";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** The server could not be reached at all (as opposed to a refusal). */
export class NetworkError extends Error {}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new NetworkError();
  }
  if ([502, 503, 504].includes(r.status)) throw new NetworkError();
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, (json as { error?: string }).error ?? `HTTP ${r.status}`);
  return json as T;
}

/** Fetches a file and hands it to the browser as a download. Rejects if it did not arrive completely. */
export async function download(path: string, body: unknown) {
  let r: Response;
  let file: Blob;
  try {
    r = await fetch(`/api${path}`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    file = await r.blob();
  } catch {
    throw new NetworkError();
  }
  if (!r.ok) throw new ApiError(r.status, (JSON.parse((await file.text()) || "{}") as { error?: string }).error ?? `HTTP ${r.status}`);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = r.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "download";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export interface Me {
  id: string;
  email: string;
  name: string;
  globalRole: "admin" | "manager" | "user";
  /** Two-factor sign-in is on. */
  totp?: boolean;
  /** A new sign-in address waiting for the link sent there. */
  emailPending?: string;
  notices?: { id: string; at: string; kind: "password" | "totpOn" | "totpOff" | "role" | "reset" | "email"; own: boolean; seen?: boolean }[];
  /** Missing until the person changes something. */
  look?: Look;
  /** Set for a helper who came with a code and has no account: only this tournament is open. */
  helper?: { tournamentId: string; role: string };
}

export interface TournamentSummary {
  id: string;
  name: string;
  date?: string;
  role: string;
  venue?: string;
  closed?: boolean;
  started?: boolean;
  /** Central server: a hall server holds the tournament; here it is read-only. */
  checkedOutTo?: { name: string; since: string };
  /** Hall server: "active" while held here, "released" after giving it back (read-only). */
  hall?: { state: "active" | "released"; server: string };
}

/** Why nobody may write to this tournament on THIS server right now. */
export const isReadOnlyHere = (t: TournamentSummary) => !!t.checkedOutTo || t.hall?.state === "released";

export interface TournamentInfo extends TournamentSummary {
  db: string;
  /** Where other devices reach this server; missing when only this computer does. */
  publicAddress?: string;
}

/** A text for people: German for known server messages, a general one otherwise. */
export function errorText(err: unknown, texts: { network: string; generic: string; server: Record<string, string> }) {
  if (err instanceof NetworkError) return texts.network;
  if (err instanceof ApiError) return texts.server[err.message] ?? texts.generic;
  return texts.generic;
}
