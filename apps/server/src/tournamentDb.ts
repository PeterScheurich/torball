// One CouchDB database per tournament. The database enforces the rights itself
// (validate_doc_update generated from the shared permissions table), because devices replicate
// straight into it.
import { ROLES, couchRole, ids, tournamentDbName, validateFunctionSource, type Rules, type TournamentDoc } from "@tt/shared";
import type { Couch } from "./couch.ts";

export interface LockState {
  locked: boolean;
  checkedOutBy?: string;
}

export async function setSecurity(couch: Couch, prefix: string, tournamentId: string, lock: LockState = { locked: false }) {
  const db = tournamentDbName(prefix, tournamentId);
  await couch.request("PUT", `/${db}/_security`, {
    admins: { names: [], roles: ["_admin"] },
    members: {
      names: lock.checkedOutBy ? [lock.checkedOutBy] : [],
      roles: ROLES.map((r) => couchRole(tournamentId, r)),
    },
    // Custom field; CouchDB keeps it and hands it to validate_doc_update as secObj.torball.
    torball: { tournamentId, locked: lock.locked, checkedOutBy: lock.checkedOutBy ?? null },
  });
}

/** Writes (or refreshes) the validation function. Called on creation and at every server start. */
export async function installValidation(couch: Couch, prefix: string, tournamentId: string) {
  const db = tournamentDbName(prefix, tournamentId);
  const old = await couch.get<{ _rev: string; validate_doc_update: string }>(`/${db}/_design/torball`);
  const source = validateFunctionSource();
  if (old?.validate_doc_update === source) return;
  await couch.request("PUT", `/${db}/_design/torball`, {
    _id: "_design/torball",
    ...(old ? { _rev: old._rev } : {}),
    validate_doc_update: source,
  });
}

export async function createTournamentDb(
  couch: Couch,
  prefix: string,
  doc: Omit<TournamentDoc, "_id" | "docType">,
  opts: { withDocument?: boolean; rules?: Rules } = {},
) {
  const db = tournamentDbName(prefix, doc.tournamentId);
  await couch.request("PUT", `/${db}`, undefined, [201, 412]);
  await setSecurity(couch, prefix, doc.tournamentId);
  await installValidation(couch, prefix, doc.tournamentId);
  // A hall server gets the tournament document by replication instead.
  if (opts.withDocument !== false) await couch.request("PUT", `/${db}/tournament`, { _id: "tournament", docType: "tournament", ...doc });
  if (opts.rules) await couch.request("PUT", `/${db}/${ids.rules}`, { _id: ids.rules, docType: "setting", tournamentId: doc.tournamentId, value: opts.rules });
}
