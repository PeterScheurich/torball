import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, errorText, type Me } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { PageHeading } from "../components/PageHeading.tsx";
import { CodeField } from "../components/TwoFactor.tsx";
import { t } from "../i18n.ts";

export function LoginPage() {
  const { setMe } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The password was right, the second factor is still missing.
  const [needsCode, setNeedsCode] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    // The choice belongs to this device, not to the account.
    localStorage.setItem("tt-keep", f.has("keep") ? "1" : "0");
    setBusy(true);
    setError(null);
    try {
      const answer = await api<Me | { needsCode: true }>("POST", "/login", Object.fromEntries(f));
      if ("needsCode" in answer) setNeedsCode(true);
      else setMe(answer);
    } catch (err) {
      setError(errorText(err, t.errors));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="narrow">
      <PageHeading>{t.login.title}</PageHeading>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="login-email">{t.login.email}</label>
          <input id="login-email" name="email" type="email" required autoComplete="username" />
        </div>
        <div className="field">
          <label htmlFor="login-password">{t.login.password}</label>
          <input id="login-password" name="password" type="password" required autoComplete="current-password" />
        </div>
        <label className="check">
          <input type="checkbox" name="keep" defaultChecked={localStorage.getItem("tt-keep") === "1"} aria-describedby="keep-hint" /> {t.login.keep}
        </label>
        <p id="keep-hint" className="note">{t.login.keepHint}</p>
        {needsCode && (
          <>
            <p role="status">{t.twoFactor.ask}</p>
            <CodeField id="login-code" focus />
            <p>{t.twoFactor.lost}</p>
          </>
        )}
        {error && <p role="alert" className="error">{error}</p>}
        <button type="submit" disabled={busy}>
          {t.login.submit}
        </button>
      </form>
      <p>
        <Link to="/passwort-vergessen">{t.login.forgot}</Link>
      </p>
      <p>
        <Link to="/helfer">{t.login.helper}</Link>
      </p>
    </section>
  );
}
