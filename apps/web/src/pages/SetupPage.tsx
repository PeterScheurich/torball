import { useEffect, useState, type FormEvent } from "react";
import { api, NetworkError, type Me } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { PageHeading } from "../components/PageHeading.tsx";
import { t } from "../i18n.ts";

export function SetupPage() {
  const { setMe } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [codeRequired, setCodeRequired] = useState(false);
  const [busy, setBusy] = useState(false);
  // The setup code may come in the link (#code=...): the fragment never reaches the server or a log.
  const codeFromLink = new URLSearchParams(location.hash.slice(1)).get("code") ?? "";

  useEffect(() => {
    api<{ codeRequired: boolean }>("GET", "/setup")
      .then((s) => setCodeRequired(s.codeRequired))
      .catch(() => {});
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      setMe(await api<Me>("POST", "/setup", Object.fromEntries(f)));
    } catch (err) {
      setError(err instanceof NetworkError ? t.errors.network : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="narrow">
      <PageHeading>{t.setup.title}</PageHeading>
      <p>{t.setup.intro}</p>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="setup-name">{t.setup.name}</label>
          <input id="setup-name" name="name" required autoComplete="name" />
        </div>
        <div className="field">
          <label htmlFor="setup-email">{t.setup.email}</label>
          <input id="setup-email" name="email" type="email" required autoComplete="email" />
        </div>
        <div className="field">
          <label htmlFor="setup-password">{t.setup.password}</label>
          <input id="setup-password" name="password" type="password" required minLength={12} autoComplete="new-password" />
        </div>
        {codeRequired && (
          <div className="field">
            <label htmlFor="setup-code">{t.setup.code}</label>
            <input id="setup-code" name="code" required defaultValue={codeFromLink} autoComplete="off" />
          </div>
        )}
        {error && <p role="alert" className="error">{error}</p>}
        <button type="submit" disabled={busy}>
          {t.setup.submit}
        </button>
      </form>
    </section>
  );
}
