import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, errorText } from "../api.ts";
import { PageHeading } from "../components/PageHeading.tsx";
import { t } from "../i18n.ts";

export function ForgotPage() {
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ mailAvailable: boolean }>("POST", "/password/forgot", Object.fromEntries(new FormData(e.currentTarget)));
      setDone(r.mailAvailable ? t.forgot.sent : t.forgot.noMail);
    } catch (err) {
      setError(errorText(err, t.errors));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="narrow">
      <PageHeading>{t.forgot.title}</PageHeading>
      <p>{t.forgot.intro}</p>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="forgot-email">{t.login.email}</label>
          <input id="forgot-email" name="email" type="email" required autoComplete="username" />
        </div>
        {error && <p role="alert" className="error">{error}</p>}
        <button type="submit" disabled={busy}>
          {t.forgot.submit}
        </button>
      </form>
      <p role="status">{done}</p>
      <p>
        <Link to="/">{t.forgot.back}</Link>
      </p>
    </section>
  );
}
