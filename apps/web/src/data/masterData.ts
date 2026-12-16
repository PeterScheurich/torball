import { useEffect, useState } from "react";
import type { MasterData } from "@tt/shared";
import { api } from "../api.ts";

const KEY = "tt-master";
const EMPTY: MasterData = { club: [], clubTeam: [], masterReferee: [] };
const sorted = (m: MasterData): MasterData => ({
  club: [...m.club].sort((a, b) => a.name.localeCompare(b.name)),
  clubTeam: [...m.clubTeam].sort((a, b) => a.name.localeCompare(b.name)),
  masterReferee: [...m.masterReferee].sort((a, b) => a.lastName.localeCompare(b.lastName)),
});

/** Clubs, their teams and referees; the last known state is kept for work without a connection. */
export function useMasterData(active = true) {
  const [master, setMaster] = useState<MasterData>(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? "") as MasterData;
    } catch {
      return EMPTY;
    }
  });
  const load = async () => {
    const m = sorted(await api<MasterData>("GET", "/master"));
    setMaster(m);
    // Names only: contact data does not belong in the storage of every browser.
    const names = {
      club: m.club.map(({ id, name, state, country }) => ({ id, name, state, country })),
      clubTeam: m.clubTeam,
      masterReferee: m.masterReferee.map(({ phone: _p, email: _e, ...r }) => r),
    };
    localStorage.setItem(KEY, JSON.stringify(names));
  };
  useEffect(() => {
    if (active) void load().catch(() => {});
  }, [active]);
  return { master, reload: load };
}

/** The club with this name, however it was typed. */
export const clubByName = (m: MasterData, name: string) =>
  m.club.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase());
