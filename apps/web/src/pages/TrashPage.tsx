import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api, errorText } from "../api.ts";
import { PageHeading } from "../components/PageHeading.tsx";
import { SaveNotice, useNotice } from "../components/SaveNotice.tsx";
import { formatDate } from "../format.ts";
import { t } from "../i18n.ts";

interface Trashed {
  id: string;
  name: string;
  date?: string;
  removedOn: string;
}

export function TrashPage() {
  const removed = (useLocation().state as { removed?: string } | null)?.removed;
  const { message, announce } = useNotice();
  const [list, setList] = useState<Trashed[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => api<Trashed[]>("GET", "/trash").then(setList, (err) => setError(errorText(err, t.errors)));
  useEffect(() => {
    void load();
    if (removed) announce(t.trash.moved(removed));
  }, [removed, announce]);

  async function run(method: string, path: string, text: string) {
    setError(null);
    try {
      await api(method, path);
      announce(text);
      await load();
      document.querySelector<HTMLElement>("h1")?.focus();
    } catch (err) {
      setError(errorText(err, t.errors));
    }
  }

  return (
    <>
      <PageHeading>{t.trash.title}</PageHeading>
      <p>{t.trash.intro}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
      {list === null ? (
        !error && <p>{t.loading}</p>
      ) : list.length === 0 ? (
        <p>{t.trash.empty}</p>
      ) : (
        <ul className="card-list">
          {list.map((x) => (
            <li key={x.id}>
              <strong>{x.name}</strong>
              {x.date && <span>{formatDate(x.date)}</span>}
              <span>{t.trash.until(formatDate(x.removedOn.slice(0, 10)))}</span>
              <button type="button" className="button-secondary" aria-label={t.trash.restoreOf(x.name)} onClick={() => void run("POST", `/trash/${x.id}/restore`, t.trash.restored(x.name))}>
                {t.trash.restore}
              </button>
              <button
                type="button"
                className="button-delete"
                aria-label={t.trash.purgeOf(x.name)}
                onClick={() => window.confirm(t.trash.purgeConfirm(x.name)) && void run("DELETE", `/trash/${x.id}`, t.trash.purged(x.name))}
              >
                {t.trash.purge}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p>
        <Link to="/">{t.trash.back}</Link>
      </p>
    </>
  );
}
