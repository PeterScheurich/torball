import { useState, type FormEvent } from "react";
import { api, errorText } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { copyField } from "../copy.ts";
import { t } from "../i18n.ts";
import { PageHeading } from "./PageHeading.tsx";
import { QrCode } from "./QrCode.tsx";

/** The field for the six digits. `one-time-code` lets phones offer the code by themselves. */
export function CodeField({ id, focus }: { id: string; focus?: boolean }) {
  return (
    <div className="field">
      <label htmlFor={id}>{t.twoFactor.code}</label>
      <input id={id} name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={7} pattern="[0-9 ]{6,7}" autoFocus={focus} />
    </div>
  );
}

/** Two-factor sign-in of the own account: switch on (password, key, first code) or off (password, code). */
export function TwoFactor({ announce }: { announce: (text: string) => void }) {
  const { me, reload } = useAuth();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = (action: (fields: Record<string, string>) => Promise<void>) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    setError(null);
    try {
      await action(fields);
    } catch (err) {
      setError(errorText(err, t.errors));
    } finally {
      setBusy(false);
    }
  };

  const start = submit(async (f) => setSetup(await api("POST", "/me/totp", f)));
  const confirm = submit(async (f) => {
    await api("POST", "/me/totp/confirm", f);
    setSetup(null);
    await reload();
    announce(t.twoFactor.nowOn);
  });
  const off = submit(async (f) => {
    await api("POST", "/me/totp/off", f);
    await reload();
    announce(t.twoFactor.nowOff);
  });

  const problem = error && <p role="alert" className="error">{error}</p>;
  const password = (
    <div className="field">
      <label htmlFor="totp-password">{t.account.current}</label>
      <input id="totp-password" name="password" type="password" required autoComplete="current-password" />
    </div>
  );

  if (setup)
    return (
      <>
        <PageHeading level={3}>{t.twoFactor.scanTitle}</PageHeading>
        <p>{t.twoFactor.scan}</p>
        <QrCode text={setup.uri} label={t.twoFactor.qrLabel} />
        <div className="field">
          <label htmlFor="totp-key">{t.twoFactor.key}</label>
          <input id="totp-key" className="link-field" readOnly value={setup.secret} aria-describedby="totp-key-hint" onFocus={(e) => e.currentTarget.select()} />
          <p id="totp-key-hint">{t.twoFactor.keep}</p>
          <button type="button" className="button-secondary" onClick={() => void copyField(document.getElementById("totp-key") as HTMLInputElement).then((ok) => ok && announce(t.twoFactor.copied))}>
            {t.twoFactor.copy}
          </button>
        </div>
        <form onSubmit={confirm}>
          <CodeField id="totp-code" />
          {problem}
          <div className="dialog-actions">
            <button type="submit" disabled={busy}>{t.twoFactor.confirm}</button>
            <button type="button" className="button-secondary" onClick={() => setSetup(null)}>{t.wizard.cancel}</button>
          </div>
        </form>
      </>
    );

  return me?.totp ? (
    <>
      <p>{t.twoFactor.isOn}</p>
      <details>
        <summary>{t.twoFactor.off}</summary>
        <form onSubmit={off}>
          {password}
          <CodeField id="totp-code" />
          {problem}
          <button type="submit" className="button-delete" disabled={busy}>{t.twoFactor.off}</button>
        </form>
      </details>
    </>
  ) : (
    <>
      <p>{t.twoFactor.intro}</p>
      <form onSubmit={start}>
        {password}
        {problem}
        <button type="submit" disabled={busy}>{t.twoFactor.on}</button>
      </form>
    </>
  );
}
