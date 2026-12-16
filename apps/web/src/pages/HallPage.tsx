import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, errorText as describe } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { PageHeading } from "../components/PageHeading.tsx";
import { SaveNotice, useNotice } from "../components/SaveNotice.tsx";
import { t } from "../i18n.ts";

const errorText = (err: unknown) => describe(err, t.errors);
const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

/**
 * Both sides of the hall link on one page:
 *  - on the central server, anyone creates a pairing code for their own tournaments;
 *  - on the hall server, the administrator links it and takes tournaments into the hall.
 * The same program runs on both, so both sections exist everywhere.
 */
export function HallPage() {
  const { me } = useAuth();
  return (
    <>
      <PageHeading>{t.hall.title}</PageHeading>
      <p>{t.hall.intro}</p>
      <Pairing />
      {me?.globalRole === "admin" && <HallLink />}
    </>
  );
}

interface Instance {
  id: string;
  name: string;
  createdAt: string;
}

function Pairing() {
  const [code, setCode] = useState<string | null>(null);
  const [instances, setInstances] = useState<Instance[]>([]);
  const [error, setError] = useState<string | null>(null);
  const { message, announce } = useNotice();
  const load = () => api<Instance[]>("GET", "/instances").then(setInstances).catch(() => {});
  useEffect(() => {
    void load();
  }, []);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setError(null);
    try {
      const r = await api<{ code: string; expiresAt: string }>("POST", "/instances/pairing", Object.fromEntries(new FormData(form)));
      form.reset();
      setCode(t.hall.code(r.code, time(r.expiresAt)));
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function remove(i: Instance) {
    if (!window.confirm(`${t.hall.removeInstance(i.name)}?`)) return;
    setError(null);
    try {
      await api("DELETE", `/instances/${i.id}`);
      announce(t.hall.instanceRemoved(i.name));
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section aria-labelledby="pair-heading">
      <h2 id="pair-heading">{t.hall.pairTitle}</h2>
      <p>{t.hall.pairIntro}</p>
      <form onSubmit={create} className="inline-form">
        <div className="field">
          <label htmlFor="pair-password">{t.hall.password}</label>
          <input id="pair-password" name="password" type="password" required autoComplete="current-password" />
        </div>
        <button type="submit">{t.hall.createCode}</button>
      </form>
      {/* Its own live region (rendered before the code appears) so the code stays on screen. */}
      <p role="status" className="code-display">
        {code}
      </p>
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
      <h3>{t.hall.myInstances}</h3>
      {instances.length === 0 ? (
        <p>{t.hall.noInstances}</p>
      ) : (
        <ul className="list">
          {instances.map((i) => (
            <li key={i.id}>
              {i.name}{" "}
              <button type="button" className="button-delete" aria-label={t.hall.removeInstance(i.name)} onClick={() => void remove(i)}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface LinkInfo {
  serverUrl: string;
  instanceName: string;
  ownerName: string;
}
interface Offered {
  id: string;
  name: string;
  date?: string;
  checkedOutTo: string | null;
}

function HallLink() {
  const [link, setLink] = useState<LinkInfo | null | undefined>(undefined);
  const [offered, setOffered] = useState<Offered[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { message, announce } = useNotice();

  const load = async () => {
    try {
      const l = await api<LinkInfo | null>("GET", "/link");
      setLink(l);
      if (l) setOffered(await api<Offered[]>("GET", "/link/tournaments"));
    } catch (err) {
      setError(errorText(err));
    }
  };
  useEffect(() => {
    void load();
  }, []);

  async function connect(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    try {
      const l = await api<LinkInfo>("POST", "/link", Object.fromEntries(new FormData(e.currentTarget)));
      announce(t.hall.linked(l.serverUrl, l.ownerName));
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function take(o: Offered) {
    setError(null);
    try {
      await api("POST", `/link/checkout/${o.id}`);
      announce(t.hall.taken(o.name));
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function unlink() {
    if (!window.confirm(`${t.hall.unlink}?`)) return;
    setError(null);
    try {
      await api("DELETE", "/link");
      announce(t.hall.unlinked);
      setOffered(null);
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section aria-labelledby="link-heading">
      <h2 id="link-heading">{t.hall.linkTitle}</h2>
      {link === undefined ? null : link === null ? (
        <>
          <p>{t.hall.linkIntro}</p>
          <form onSubmit={connect} className="inline-form">
            <div className="field">
              <label htmlFor="link-url">{t.hall.serverUrl}</label>
              <input id="link-url" name="serverUrl" type="url" required placeholder="https://" />
            </div>
            <div className="field">
              <label htmlFor="link-code">{t.hall.linkCode}</label>
              <input id="link-code" name="code" required autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="link-name">{t.hall.linkName}</label>
              <input id="link-name" name="name" maxLength={80} />
            </div>
            <button type="submit">{t.hall.link}</button>
          </form>
        </>
      ) : (
        <>
          <p>{t.hall.linked(link.serverUrl, link.ownerName)}</p>
          <h3>{t.hall.available}</h3>
          {offered && offered.length === 0 && <p>{t.hall.noneAvailable}</p>}
          {offered && offered.length > 0 && (
            <ul className="list">
              {offered.map((o) => (
                <li key={o.id}>
                  {o.checkedOutTo === "this" ? (
                    <>
                      <Link to={`/t/${o.id}`}>{o.name}</Link> · {t.hall.heldHere}
                    </>
                  ) : o.checkedOutTo ? (
                    <>
                      {o.name} · {t.hall.heldElsewhere(o.checkedOutTo)}
                    </>
                  ) : (
                    <button type="button" onClick={() => void take(o)}>
                      {t.hall.take(o.name)}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="button-secondary" onClick={() => void unlink()}>
            {t.hall.unlink}
          </button>
        </>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
    </section>
  );
}
