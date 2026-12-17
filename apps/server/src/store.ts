// The system database: accounts, sessions, tournament memberships and the tournament index.
// Tournament CONTENT lives in one database per tournament (see tournamentDb.ts).
import { createHash } from "node:crypto";
import type { Look, Role } from "@tt/shared";
import { CouchError, type Couch } from "./couch.ts";

export type GlobalRole = "admin" | "manager" | "user";

export interface UserDoc {
  _id: string; // user:<uuid> (the very first account: user:first, see auth.ts)
  _rev?: string;
  docType: "user";
  email: string; // stored lower-case
  name: string;
  globalRole: GlobalRole;
  /** Missing until an invited person sets a password. */
  passwordHash?: string;
  locked?: boolean;
  createdAt: string;
  invitedBy?: string;
  /** Failed sign-ins in a row; a cooldown starts at five (no permanent lockout: that would be a DoS). */
  failedLogins?: number;
  cooldownUntil?: string;
  /** A new sign-in address waiting for its owner to confirm it with the mailed link. */
  pendingEmail?: string;
  /**
   * Devices that signed in successfully before (hash of their tt_device cookie). The cooldown that
   * strangers cause does not apply to them; their own wrong tries count here, and after five the
   * device is forgotten. Without this, one wrong try every 30 minutes kept an account locked for good.
   */
  devices?: { hash: string; seen: string; failed?: number }[];
  /** Wrong passwords when a signed-in person confirms an action; at five every session ends. */
  wrongConfirms?: number;
  /** Two-factor sign-in. `lastStep`: time step of the last accepted code, a code works only once. */
  totp?: { secret: string; lastStep: number };
  /** Set up but not yet confirmed with a first code. */
  totpPending?: string;
  /** What happened to this account, newest first. */
  notices?: AccountNotice[];
  /** Colours, type size, language ... chosen by the person. */
  look?: Look;
}

export const NOTICE_KINDS = ["password", "totpOn", "totpOff", "role", "reset", "email"] as const;
export interface AccountNotice {
  id: string;
  at: string;
  kind: (typeof NOTICE_KINDS)[number];
  /** The person's own doing while signed in: no banner, just in the list. */
  own: boolean;
  seen?: boolean;
}

/** One-time link for an invitation or a password reset. Id: token:<sha256 of the token>. */
export interface TokenDoc {
  _id: string;
  _rev?: string;
  docType: "token";
  kind: "invite" | "reset" | "email";
  userId: string;
  expiresAt: string;
}

export interface SessionDoc {
  _id: string; // session:<sha256 of the token>
  _rev?: string;
  docType: "session";
  /** Exactly one of the two: a person with an account, or a helper who came with a code. */
  userId?: string;
  helper?: { tournamentId: string; role: HelperRole; codeHash: string };
  lastSeen: string;
}

/** What helpers without an account may do (see helpers.ts). */
export const HELPER_ROLES = ["recorder", "protocol"] as const satisfies readonly Role[];
export type HelperRole = (typeof HELPER_ROLES)[number];

/** The open link of one tournament and role. */
export interface HelperLinkDoc {
  _id: string; // helper:<tournamentId>:<role>
  _rev?: string;
  docType: "helper";
  tournamentId: string;
  role: HelperRole;
  code: string;
  createdAt: string;
}
export const helperLinkId = (tournamentId: string, role: HelperRole) => `helper:${tournamentId}:${role}`;

export interface MemberDoc {
  _id: string; // member:<tournamentId>:<userId>
  _rev?: string;
  docType: "member";
  tournamentId: string;
  userId: string;
  role: Role;
}

export interface TournamentIndexDoc {
  _id: string; // tindex:<tournamentId>
  _rev?: string;
  docType: "tindex";
  tournamentId: string;
  name: string;
  date?: string;
  venue?: string;
  /** Closed by the lead (copy, like the name). */
  closed?: boolean;
  /** There is a result or a match record. */
  started?: boolean;
  createdBy: string;
  createdAt: string;
  /** In the trash since; removed for good after TRASH_DAYS (see trash.ts). */
  deletedAt?: string;
  /** CENTRAL server: set while a hall server holds the tournament (the database is locked then). */
  checkout?: { instanceId: string; instanceName: string; since: string; by: string };
  /** HALL server: this copy came from a central server. */
  hall?: { state: "active" | "released"; serverUrl: string; remoteDb: string; since: string };
}

/** CENTRAL: a linked hall server. Id: instance:<sha256 of its token>. */
export interface InstanceDoc {
  _id: string;
  _rev?: string;
  docType: "instance";
  name: string;
  ownerId: string;
  /** The name CouchDB sees (proxy authentication). */
  couchName: string;
  createdAt: string;
  lastSeen?: string;
}

/** CENTRAL: a one-time pairing code, valid 15 minutes. Id: pairing:<sha256 of the code>. */
export interface PairingDoc {
  _id: string;
  _rev?: string;
  docType: "pairing";
  ownerId: string;
  expiresAt: string;
}

/** HALL: the link to the central server (one per hall server). Id: link:central. */
export interface LinkDoc {
  _id: "link:central";
  _rev?: string;
  docType: "link";
  serverUrl: string;
  /** Plain token: the hall server needs it for every request. The system database is admin-only. */
  token: string;
  instanceName: string;
  ownerName: string;
  linkedAt: string;
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const enc = encodeURIComponent;

export function createStore(couch: Couch, prefix: string) {
  const db = `/${prefix}system`;

  async function init() {
    // A fresh CouchDB started without its setup wizard (Docker, unattended installers) lacks these.
    for (const sys of ["_users", "_replicator"]) await couch.request("PUT", `/${sys}`, undefined, [201, 412]);
    await couch.request("PUT", db, undefined, [201, 412]);
    // Only the server (admin) may read or write the system database.
    await couch.request("PUT", `${db}/_security`, {
      admins: { names: [], roles: ["_admin"] },
      members: { names: [], roles: ["_admin"] },
    });
    await couch.request("POST", `${db}/_index`, { index: { fields: ["docType", "email"] }, name: "by-email" });
    await couch.request("POST", `${db}/_index`, { index: { fields: ["docType", "userId"] }, name: "by-user" });
  }

  const get = <T>(id: string) => couch.get<T>(`${db}/${enc(id)}`);
  const put = async <T extends { _id: string; _rev?: string }>(doc: T) => {
    const r = await couch.request<{ rev: string }>("PUT", `${db}/${enc(doc._id)}`, doc);
    return { ...doc, _rev: r.rev };
  };
  const remove = async (id: string, rev: string) => couch.request("DELETE", `${db}/${enc(id)}?rev=${rev}`);

  /** All documents matching a selector, paged with bookmarks (Mango returns 25 by default). */
  async function findAll<T>(selector: Record<string, unknown>): Promise<T[]> {
    const out: T[] = [];
    let bookmark: string | undefined;
    for (;;) {
      const r = await couch.request<{ docs: T[]; bookmark: string }>("POST", `${db}/_find`, {
        selector,
        limit: 200,
        ...(bookmark ? { bookmark } : {}),
      });
      out.push(...r.docs);
      if (r.docs.length < 200) return out;
      bookmark = r.bookmark;
    }
  }

  return {
    init,
    findAll,
    get,
    put,
    remove,
    async anyUser() {
      const r = await couch.request<{ docs: unknown[] }>("POST", `${db}/_find`, { selector: { docType: "user" }, limit: 1 });
      return r.docs.length > 0;
    },
    async userByEmail(email: string) {
      const [u] = await findAll<UserDoc>({ docType: "user", email: email.trim().toLowerCase() });
      return u ?? null;
    },
    /** Read, change, write - and again on a conflict, so concurrent requests never lose a change. */
    async updateUser(id: string, change: (u: UserDoc) => UserDoc | null): Promise<UserDoc | null> {
      for (let i = 0; i < 5; i++) {
        const u = await get<UserDoc>(id);
        if (!u) return null;
        const next = change(u);
        if (!next) return u;
        try {
          return await put(next);
        } catch (e) {
          if (!(e instanceof CouchError && e.status === 409)) throw e;
        }
      }
      throw new Error("user document keeps changing");
    },
    async endSessionsOf(userId: string, except?: string) {
      for (const s of await findAll<SessionDoc>({ docType: "session", userId })) {
        if (s._id !== except && s._rev) await remove(s._id, s._rev).catch(() => {});
      }
    },
    async createUserOnce(doc: UserDoc) {
      try {
        return await put(doc);
      } catch (e) {
        if (e instanceof CouchError && e.status === 409) return null;
        throw e;
      }
    },
    membershipsOf: (userId: string) => findAll<MemberDoc>({ docType: "member", userId }),
    membersOf: (tournamentId: string) => findAll<MemberDoc>({ docType: "member", tournamentId }),
    member: (tournamentId: string, userId: string) => get<MemberDoc>(`member:${tournamentId}:${userId}`),
    /** Null for a tournament in the trash: to every route but the trash itself it does not exist. */
    async tournamentIndex(tournamentId: string) {
      const doc = await get<TournamentIndexDoc>(`tindex:${tournamentId}`);
      return doc && !doc.deletedAt ? doc : null;
    },
    indexWithTrash: (tournamentId: string) => get<TournamentIndexDoc>(`tindex:${tournamentId}`),
  };
}

export type Store = ReturnType<typeof createStore>;
