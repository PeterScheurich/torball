// ONE source of truth for per-tournament rights: "role may perform action on document type".
// From this table come (1) the database's validate_doc_update function and (2) `can()` for the
// UI and the app server. A new role or right is one line here; the server's integration test
// checks every combination against a real CouchDB.
//
// Decided with the product owner on 2026-12-15 (see docs/decisions.md).

export const DOC_TYPES = [
  "tournament",
  "setting",
  "team",
  "player",
  "game",
  "result",
  "event",
  "referee",
  "confirmation",
] as const;
export type DocType = (typeof DOC_TYPES)[number];

export const ACTIONS = ["create", "update", "delete"] as const;
export type Action = (typeof ACTIONS)[number];

export const ROLES = ["lead", "protocol", "recorder", "reader"] as const;
export type Role = (typeof ROLES)[number];

const ALL: readonly Action[] = ACTIONS;

export const PERMISSIONS: Record<Role, Partial<Record<DocType, readonly Action[]>>> = {
  // Turnierleitung: everything, but events are immutable (a correction is a new event), and only
  // the lead confirms a protocol (four-eyes principle).
  lead: {
    tournament: ALL,
    setting: ALL,
    team: ALL,
    player: ALL,
    game: ALL,
    result: ALL,
    referee: ALL,
    event: ["create"],
    confirmation: ["create"],
  },
  // Protokollant: records events and may write the game result.
  protocol: { event: ["create"], result: ["create", "update"] },
  // Erfasser (result link): enters and corrects results.
  recorder: { result: ["create", "update"] },
  // Lesen: reads everything in the tournament, writes nothing.
  reader: {},
};

/** Same answer as the database. */
export function can(roles: readonly string[], docType: string, action: Action): boolean {
  if (docType === "event" && action !== "create") return false;
  return roles.some((r) => (PERMISSIONS[r as Role]?.[docType as DocType] ?? []).includes(action));
}

/** Contradictory rows fail at load time, not in the hall. */
export function checkTable(): void {
  for (const [role, perType] of Object.entries(PERMISSIONS)) {
    for (const [type, actions] of Object.entries(perType)) {
      if (!DOC_TYPES.includes(type as DocType)) throw new Error(`permissions: unknown type ${type} for ${role}`);
      for (const a of actions ?? []) if (!ACTIONS.includes(a)) throw new Error(`permissions: unknown action ${a}`);
      if (type === "event" && (actions ?? []).some((a) => a !== "create")) throw new Error("events are immutable");
    }
  }
}
checkTable();

/** Name of the CouchDB role that grants `role` in tournament `tournamentId`. */
export const couchRole = (tournamentId: string, role: Role) => `t_${tournamentId}_${role}`;

/**
 * The validate_doc_update function as source text (ES5 - it runs inside CouchDB), with the table
 * embedded. Order matters:
 *  1. Structure and ownership apply to EVERY writer, including a linked local installation (an
 *     early prototype skipped these for the installation and let it inject foreign documents).
 *     The id must match the type ("tournament", otherwise "<type>:..."): the server and the public
 *     page find settings by id, and a recorder's "result" must not take the place of a setting.
 *     No attachments: one would be served under the app's own address.
 *  2. Checkout lock: only the installation holding the tournament writes; it checks its own users'
 *     roles itself, with this same function.
 *  3. Roles from the table.
 */
export function validateFunctionSource(): string {
  return `function (newDoc, oldDoc, userCtx, secObj) {
  var PERMISSIONS = ${JSON.stringify(PERMISSIONS)};
  var TYPES = ${JSON.stringify(DOC_TYPES)};
  var roles = userCtx.roles || [];
  if (roles.indexOf("_admin") !== -1) return;
  var t = secObj && secObj.torball;
  if (!t) throw { forbidden: "database has no tournament configuration" };
  var type = newDoc._deleted ? oldDoc && oldDoc.docType : newDoc.docType;
  if (TYPES.indexOf(type) === -1) throw { forbidden: "document type does not belong in a tournament database" };
  var id = String(newDoc._id);
  if (type === "tournament" ? id !== "tournament" : id.indexOf(type + ":") !== 0) throw { forbidden: "document id does not match its type" };
  if (newDoc._attachments) throw { forbidden: "attachments are not allowed" };
  if (!newDoc._deleted && newDoc.tournamentId !== t.tournamentId) throw { forbidden: "document belongs to another tournament" };
  if (oldDoc && !newDoc._deleted && oldDoc.docType !== newDoc.docType) throw { forbidden: "document type must not change" };
  if (type === "event" && oldDoc) throw { forbidden: "events are immutable" };
  var wasFinal = type === "result" && oldDoc && oldDoc.final;
  var becomesFinal = type === "result" && !wasFinal && newDoc.final;
  if (t.locked) {
    if (userCtx.name !== t.checkedOutBy) throw { forbidden: "tournament is checked out and locked here" };
    return;
  }
  var action = newDoc._deleted ? "delete" : oldDoc ? "update" : "create";
  var prefix = "t_" + t.tournamentId + "_";
  for (var i = 0; i < roles.length; i++) {
    if (roles[i].indexOf(prefix) !== 0) continue;
    var role = roles[i].substring(prefix.length);
    if (wasFinal && role !== "lead") continue;
    if (becomesFinal && role !== "lead" && role !== "protocol") continue;
    var perType = PERMISSIONS[role];
    var allowed = perType && perType[type];
    if (allowed && allowed.indexOf(action) !== -1) return;
  }
  throw { forbidden: "not allowed: " + action + " " + type };
}`;
}
