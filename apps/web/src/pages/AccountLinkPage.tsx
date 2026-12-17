import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, errorText, type Me } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { PageHeading } from "../components/PageHeading.tsx";
import { t } from "../i18n.ts";

const TOKEN_KEY = "tt-link-token"; // geheimnis-pruefung: erlaubt (Name des Speicherplatzes, kein Wert)

/**
 * Opened from an invitation or reset link. The token is in the URL fragment (#t=...), which the
 * browser never sends to a server - it is read here, removed from the address bar and posted.
 */
export function AccountLinkPage() {
  const { setMe } = useAuth();
  const navigate = useNavigate();
  // Kept for this tab only, so a reload after the fragment was removed still works.
  const [token] = useState(() => {
    const fromLink = new URLSearchParams(window.location.hash.slice(1)).get("t");
    if (fromLink) sessionStorage.setItem(TOKEN_KEY, fromLink);
    return fromLink ?? sessionStorage.getItem(TOKEN_KEY) ?? "";
  });
  const [info, setInfo] = useState<{ kind: "invite" | "reset" | "email"; name: string; email: string } | null>(null);
  const [done, setDone] = useState(false);
  // The button goes away once it is done: the focus moves to the message instead of getting lost.
  const doneRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);
  const { reload } = useAuth();
  const [state, setState] = useState<"checking" | "ready" | "invalid">("checking");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (window.location.hash) history.replaceState(null, "", window.location.pathname);
    if (!token) return setState("invalid");
    api<{ kind: "invite" | "reset" | "email"; name: string; email: string }>("POST", "/token/check", { token })
      .then((i) => {
        setInfo(i);
        setState("ready");
      })
      .catch(() => setState("invalid"));
  }, [token]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as { password: string; repeat: string };
    if (f.password !== f.repeat) return setError(t.link.mismatch);
    setBusy(true);
    setError(null);
    try {
      const answer = await api<Me | { needsLogin: true }>("POST", "/token/use", { token, password: f.password });
      sessionStorage.removeItem(TOKEN_KEY);
      if (!("needsLogin" in answer)) setMe(answer);
      navigate("needsLogin" in answer ? "/anmelden" : "/", { replace: true });
    } catch (err) {
      setError(errorText(err, t.errors));
    } finally {
      setBusy(false);
    }
  }

  /** A link sent to a new address: one button, no password. */
  async function confirmEmail() {
    setBusy(true);
    setError(null);
    try {
      await api("POST", "/token/email", { token });
      sessionStorage.removeItem(TOKEN_KEY);
      setDone(true);
      await reload().catch(() => {});
    } catch (err) {
      setError(errorText(err, t.errors));
    } finally {
      setBusy(false);
    }
  }

  const title = info?.kind === "email" ? t.link.titleEmail : info?.kind === "reset" ? t.link.titleReset : t.link.titleInvite;
  return (
    <section className="narrow">
      <PageHeading>{title}</PageHeading>
      {state === "checking" && <p role="status">{t.link.checking}</p>}
      {state === "invalid" && (
        <p role="alert" className="error">
          {t.link.invalid}
        </p>
      )}
      {state === "ready" && info?.kind === "email" && (
        <>
          <p>{t.link.emailHello(info.name, info.email)}</p>
          <p role="status" ref={doneRef} tabIndex={-1}>
            {done ? t.link.emailDone(info.email) : ""}
          </p>
          {error && <p role="alert" className="error">{error}</p>}
          {!done && (
            <button type="button" onClick={() => void confirmEmail()} disabled={busy}>
              {t.link.emailConfirm}
            </button>
          )}
        </>
      )}
      {state === "ready" && info && info.kind !== "email" && (
        <>
          <p>{t.link.hello(info.name, info.email)}</p>
          <p>{t.link.hint}</p>
          <form onSubmit={submit}>
            {/* Lets password managers file the new password under the right account. */}
            <input type="email" name="username" value={info.email} autoComplete="username" readOnly hidden />
            <div className="field">
              <label htmlFor="link-password">{t.link.password}</label>
              <input id="link-password" name="password" type="password" required minLength={12} autoComplete="new-password" />
            </div>
            <div className="field">
              <label htmlFor="link-repeat">{t.link.repeat}</label>
              <input id="link-repeat" name="repeat" type="password" required minLength={12} autoComplete="new-password" />
            </div>
            {error && <p role="alert" className="error">{error}</p>}
            <button type="submit" disabled={busy}>
              {t.link.submit}
            </button>
          </form>
        </>
      )}
    </section>
  );
}
