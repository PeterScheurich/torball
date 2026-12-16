// Master data shared by all tournaments: clubs, their teams, referees. A tournament COPIES from here
// and keeps a reference for recognising the same club again - renaming a club never changes an old
// tournament. The list of fields is the whitelist the server accepts.
export const MASTER_FIELDS = {
  club: ["name", "state", "country", "contactName", "contactPhone", "contactEmail"],
  clubTeam: ["name", "clubId"],
  masterReferee: ["lastName", "firstName", "phone", "email", "licence", "clubId"],
} as const;
export type MasterKind = keyof typeof MASTER_FIELDS;
export const MASTER_KINDS = Object.keys(MASTER_FIELDS) as MasterKind[];

export interface Club {
  id: string;
  name: string;
  state?: string;
  country?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
}
export interface ClubTeam {
  id: string;
  name: string;
  clubId: string;
}
export interface MasterReferee {
  id: string;
  lastName: string;
  firstName?: string;
  phone?: string;
  email?: string;
  licence?: boolean;
  clubId?: string;
}
export interface MasterData {
  club: Club[];
  clubTeam: ClubTeam[];
  masterReferee: MasterReferee[];
}
