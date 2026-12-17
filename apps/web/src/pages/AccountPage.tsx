import { useState, type FormEvent } from "react";
import { api, errorText } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { PageHeading } from "../components/PageHeading.tsx";
import { SaveNotice, useNotice } from "../components/SaveNotice.tsx";
import { NoticeList } from "../components/AccountNotices.tsx";
import { TwoFactor } from "../components/TwoFactor.tsx";
import { t } from "../i18n.ts";

export function AccountPage() {
  const { me, reload } = useAuth();
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form)) as { current: string; next: string; repeat: string };
    if (f.next !== f.repeat) return setError(t.link.mismatch);
    setBusy(true);
    setError(null);
    try {
      await api("POST", "/me/password", { current: f.current, next: f.next });
      form.reset();
      await reload();
      announce(t.account.changed);
    } catch (err) {
      setError(errorText(err, t.errors));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="narrow">
      <PageHeading>{t.account.title}</PageHeading>
      <SaveNotice message={message} />
      <Person announce={announce} />
      <h2>{t.account.changePassword}</h2>
      <p>{t.link.hint}</p>
      <form onSubmit={submit}>
        <input type="email" name="username" value={me?.email ?? ""} autoComplete="username" readOnly hidden />
        <div className="field">
          <label htmlFor="acc-current">{t.account.current}</label>
          <input id="acc-current" name="current" type="password" required autoComplete="current-password" />
        </div>
        <div className="field">
          <label htmlFor="acc-next">{t.account.next}</label>
          <input id="acc-next" name="next" type="password" required minLength={12} autoComplete="new-password" />
        </div>
        <div className="field">
          <label htmlFor="acc-repeat">{t.link.repeat}</label>
          <input id="acc-repeat" name="repeat" type="password" required minLength={12} autoComplete="new-password" />
        </div>
        {error && <p role="alert" className="error">{error}</p>}
        <button type="submit" disabled={busy}>
          {t.account.submit}
        </button>
      </form>
      <h2>{t.twoFactor.title}</h2>
      <TwoFactor announce={announce} />
      <h2>{t.notices.list}</h2>
      <NoticeList />
    </section>
  );
}

/** The own name, saved when the field is left, and the address, changed with the password. */
function Person({ announce }: { announce: (text: string) => void }) {
  const { me, reload } = useAuth();
  const [error, setError] = useState<{ of: "name" | "email"; text: string } | null>(null);

  async function save(of: "name" | "email", body: object, done: string) {
    setError(null);
    try {
      const answer = await api<{ emailPending?: string }>("PUT", "/me", body);
      await reload();
      announce(of === "email" && answer.emailPending ? t.account.emailSent(answer.emailPending) : done);
      return true;
    } catch (err) {
      setError({ of, text: errorText(err, t.errors) });
      return false;
    }
  }

  async function changeEmail(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (await save("email", Object.fromEntries(new FormData(form)), t.account.emailChanged)) form.reset();
  }

  return (
    <>
      <div className="field">
        <label htmlFor="acc-name">{t.account.name}</label>
        <input id="acc-name" required maxLength={120} autoComplete="name" defaultValue={me?.name} key={me?.name} onBlur={(e) => {
          const name = e.currentTarget.value.trim();
          if (!name) e.currentTarget.value = me?.name ?? "";
          else if (name !== me?.name) void save("name", { name }, t.account.nameSaved);
        }} />
        {error?.of === "name" && <p role="alert" className="error">{error.text}</p>}
      </div>
      <p>{t.account.emailNow(me?.email ?? "")}</p>
      {me?.emailPending && <p>{t.account.emailWaiting(me.emailPending)}</p>}
      <details>
        <summary>{t.account.changeEmail}</summary>
        <form onSubmit={changeEmail}>
          <div className="field">
            <label htmlFor="acc-email">{t.account.newEmail}</label>
            <input id="acc-email" name="email" type="email" required autoComplete="off" />
          </div>
          <div className="field">
            <label htmlFor="acc-email-password">{t.account.current}</label>
            <input id="acc-email-password" name="password" type="password" required autoComplete="current-password" />
          </div>
          {error?.of === "email" && <p role="alert" className="error">{error.text}</p>}
          <button type="submit">{t.account.changeEmail}</button>
        </form>
      </details>
    </>
  );
}
