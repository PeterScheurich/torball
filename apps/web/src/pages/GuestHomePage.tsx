import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { AppIntro } from "../components/AppIntro.tsx";
import { PageHeading } from "../components/PageHeading.tsx";
import { TournamentList } from "../components/TournamentList.tsx";
import { t } from "../i18n.ts";
import { LoginPage } from "./LoginPage.tsx";

interface Entry {
  id: string;
  name: string;
  date?: string;
  venue?: string;
  closed: boolean;
  started?: boolean;
}

/** Start page without signing in: the public tournaments - or straight the sign-in if there are none. */
export function GuestHomePage() {
  const [list, setList] = useState<Entry[] | null>(null);
  useEffect(() => {
    api<Entry[]>("GET", "/public/tournaments").then(setList, () => setList([]));
  }, []);
  if (!list) return <p>{t.loading}</p>;
  if (list.length === 0)
    return (
      <>
        <LoginPage />
        <AppIntro />
      </>
    );

  return (
    <>
      <PageHeading>{t.nav.tournaments}</PageHeading>
      <AppIntro />
      <TournamentList entries={list.map((x) => ({ ...x, to: `/oeffentlich/${x.id}`, notes: [] }))} />
    </>
  );
}
