import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api, errorText } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { copyField } from "../copy.ts";
import { PageHeading } from "../components/PageHeading.tsx";
import { SaveNotice, useNotice } from "../components/SaveNotice.tsx";
import { t } from "../i18n.ts";

interface Listed {
  id: string;
  name: string;
  email: string;
  globalRole: "admin" | "manager" | "user";
  active: boolean;
  locked: boolean;
  totp: boolean;
}

/** Accounts for admins and managers: invite, invite again, reset (admin), role and lock (admin). */
export function UsersPage() {
  const { me } = useAuth();
  const isAdmin = me?.globalRole === "admin";
  const [users, setUsers] = useState<Listed[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [shared, setShared] = useState<{ name: string; link: string } | null>(null);
  const { message, announce } = useNotice();
  // Rights for others need the own password (server rule). Kept for this page only.
  const [password, setPassword] = useState("");
  const passwordField = useRef<HTMLInputElement>(null);

  const load = () =>
    api<Listed[]>("GET", "/users")
      .then(setUsers)
      .catch((e) => setError(errorText(e, t.errors)));
  useEffect(() => void load(), []);

  /** Runs an action; a link in the answer means no mail went out, so it is shown for passing on. */
  async function run(action: () => Promise<{ link?: string; mailed?: boolean } | unknown>, name: string, done: string) {
    setError(null);
    try {
      const r = (await action()) as { link?: string } | undefined;
      if (r?.link) {
        setShared({ name, link: r.link });
        announce(`${done} ${t.users.linkBelow}`);
      } else {
        setShared(null);
        announce(done);
      }
      await load();
    } catch (err) {
      setError(errorText(err, t.errors));
      const unconfirmed = err instanceof ApiError && ["Please confirm with your password", "The current password is wrong"].includes(err.message);
      if (unconfirmed) passwordField.current?.focus();
    }
  }

  async function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form)) as { name: string; email: string; globalRole: string };
    await run(
      async () => {
        const r = await api<{ link?: string; mailed: boolean }>("POST", "/users", f.globalRole === "user" ? f : { ...f, password });
        form.reset();
        return r;
      },
      f.name,
      t.users.invited(f.name),
    );
  }

  return (
    <section>
      <PageHeading>{t.users.title}</PageHeading>
      <p>{t.users.intro}</p>
      <p>
        <label htmlFor="confirm-password">{t.users.confirmLabel}</label>{" "}
        <input
          id="confirm-password"
          ref={passwordField}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.currentTarget.value)}
          aria-describedby="confirm-password-hint"
        />
      </p>
      <p id="confirm-password-hint">{t.users.confirmHint}</p>

      <h2>{t.users.invite}</h2>
      <form onSubmit={invite} className="wide-form">
        <table className="form-table">
          <tbody>
            <tr>
              <th scope="row">
                <label htmlFor="inv-name">{t.users.name}</label>
              </th>
              <td>
                <input id="inv-name" name="name" required maxLength={80} />
              </td>
            </tr>
            <tr>
              <th scope="row">
                <label htmlFor="inv-email">{t.users.email}</label>
              </th>
              <td>
                <input id="inv-email" name="email" type="email" required maxLength={120} />
              </td>
            </tr>
            <tr>
              <th scope="row">
                <label htmlFor="inv-role">{t.users.role}</label>
              </th>
              <td>
                <select id="inv-role" name="globalRole" defaultValue="user">
                  <option value="user">{t.users.roles.user}</option>
                  <option value="manager">{t.users.roles.manager}</option>
                  {isAdmin && <option value="admin">{t.users.roles.admin}</option>}
                </select>
              </td>
            </tr>
          </tbody>
        </table>
        <button type="submit">{t.users.invite}</button>
      </form>

      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
      {shared && (
        <div className="lock-notice">
          <p>{t.users.linkFor(shared.name)}</p>
          <p>
            <label htmlFor="shared-link" className="visually-hidden">
              {t.users.copy}
            </label>
            <input id="shared-link" readOnly value={shared.link} className="link-field" onFocus={(e) => e.currentTarget.select()} />{" "}
            <button
              type="button"
              className="button-secondary"
              onClick={() =>
                void copyField(document.getElementById("shared-link") as HTMLInputElement).then((ok) => ok && announce(t.users.copied))
              }
            >
              {t.users.copy}
            </button>
          </p>
        </div>
      )}

      <div className="table-wrapper">
        <table className="data-table even">
          <thead>
            <tr>
              <th scope="col">{t.users.name}</th>
              <th scope="col">{t.users.email}</th>
              <th scope="col">{t.users.role}</th>
              <th scope="col">{t.users.state}</th>
              <th scope="col">{t.users.actions}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const self = u.id === me?.id;
              return (
                <tr key={u.id}>
                  <th scope="row">{u.name}</th>
                  <td>{u.email}</td>
                  <td>
                    {isAdmin && !self ? (
                      <select
                        aria-label={t.users.roleOf(u.name)}
                        value={u.globalRole}
                        onChange={(e) => {
                          const role = e.currentTarget.value;
                          void run(() => api("PUT", `/users/${encodeURIComponent(u.id)}`, { globalRole: role, password }), u.name, t.users.roleSaved(u.name, t.users.roles[role] ?? role));
                        }}
                      >
                        <option value="user">{t.users.roles.user}</option>
                        <option value="manager">{t.users.roles.manager}</option>
                        <option value="admin">{t.users.roles.admin}</option>
                      </select>
                    ) : (
                      t.users.roles[u.globalRole]
                    )}
                  </td>
                  <td>{u.locked ? t.users.locked : u.active ? t.users.active : t.users.pending}{u.totp && `, ${t.users.withTotp}`}</td>
                  <td className="actions">
                    {!u.active && !u.locked && (
                      <button
                        type="button"
                        className="button-secondary small"
                        onClick={() => void run(() => api("POST", `/users/${encodeURIComponent(u.id)}/invite-again`), u.name, t.users.invited(u.name))}
                      >
                        {t.users.inviteAgain(u.name)}
                      </button>
                    )}
                    {isAdmin && u.active && !self && (
                      <button
                        type="button"
                        className="button-secondary small"
                        onClick={() => {
                          if (window.confirm(t.users.resetConfirm(u.name)))
                            void run(() => api("POST", `/users/${encodeURIComponent(u.id)}/reset`, { password }), u.name, t.users.resetMailed(u.name));
                        }}
                      >
                        {t.users.reset(u.name)}
                      </button>
                    )}
                    {isAdmin && u.totp && !self && (
                      <button
                        type="button"
                        className="button-delete small"
                        onClick={() => {
                          if (window.confirm(t.users.totpConfirm(u.name)))
                            void run(() => api("DELETE", `/users/${encodeURIComponent(u.id)}/totp`, { password }), u.name, t.users.totpGone(u.name));
                        }}
                      >
                        {t.users.totpOff(u.name)}
                      </button>
                    )}
                    {isAdmin && !self && (
                      <button
                        type="button"
                        className={u.locked ? "button-secondary small" : "button-delete small"}
                        onClick={() => {
                          if (!u.locked && !window.confirm(t.users.lockConfirm(u.name))) return;
                          void run(
                            () => api("PUT", `/users/${encodeURIComponent(u.id)}`, { locked: !u.locked, password }),
                            u.name,
                            u.locked ? t.users.unlockedNow(u.name) : t.users.lockedNow(u.name),
                          );
                        }}
                      >
                        {u.locked ? t.users.unlock(u.name) : t.users.lock(u.name)}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
