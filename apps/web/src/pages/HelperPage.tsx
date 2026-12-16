import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, errorText, type Me } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { PageHeading } from "../components/PageHeading.tsx";
import { t } from "../i18n.ts";

/**
 * Where a helper link or QR code leads (/helfer#c=CODE). The code is in the fragment, which the
 * browser never sends, so it ends up in no server log. Without one, the code can be typed.
 */
export function HelperPage() {
  const { me, setMe } = useAuth();
  const navigate = useNavigate();
  const [code] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("c") ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  // Somebody signed in with an account is asked first: entering as a helper signs them out.
  const account = me && !me.helper ? me : null;

  async function enter(value: string) {
    setBusy(true);
    setError(null);
    try {
      const helper = await api<Me>("POST", "/helper/enter", { code: value });
      setMe(helper);
      navigate(`/t/${helper.helper!.tournamentId}/spielplan`, { replace: true });
    } catch (err) {
      setError(errorText(err, t.errors));
      setBusy(false);
    }
  }

  useEffect(() => {
    if (window.location.hash) history.replaceState(null, "", window.location.pathname);
    if (!code || account || started.current) return;
    started.current = true;
    void enter(code);
  }, []);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void enter(String(new FormData(e.currentTarget).get("code")));
  }

  return (
    <section className="narrow">
      <PageHeading>{t.helpers.pageTitle}</PageHeading>
      {account && <p>{t.helpers.signedInAs(account.name)}</p>}
      <p>{t.helpers.pageIntro}</p>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="helper-code">{t.helpers.code}</label>
          <input id="helper-code" name="code" required defaultValue={code} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
        </div>
        {error && <p role="alert" className="error">{error}</p>}
        <button type="submit" disabled={busy}>
          {t.helpers.enter}
        </button>
      </form>
    </section>
  );
}
