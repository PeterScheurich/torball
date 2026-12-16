import { api } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { formatDateTime } from "../format.ts";
import { t } from "../i18n.ts";

/** Changes to the own account made by others or without signing in stay on top until confirmed. */
export function AccountNotices() {
  const { me, reload } = useAuth();
  const open = (me?.notices ?? []).filter((n) => !n.own && !n.seen);
  if (open.length === 0) return null;
  return (
    <section className="lock-notice" aria-labelledby="notices-heading">
      <h2 id="notices-heading">{t.notices.title}</h2>
      <ul className="list">
        {open.map((n) => (
          <li key={n.id}>
            {formatDateTime(n.at)}: {t.notices.kinds[n.kind]}
          </li>
        ))}
      </ul>
      <p>{t.notices.unexpected}</p>
      <button
        type="button"
        onClick={() => {
          document.getElementById("main")?.focus();
          void api("POST", "/me/notices/seen", {}).then(reload, () => {});
        }}
      >
        {t.notices.ok}
      </button>
    </section>
  );
}

/** Everything that happened to the account lately. */
export function NoticeList() {
  const { me } = useAuth();
  const all = me?.notices ?? [];
  return all.length === 0 ? (
    <p>{t.notices.none}</p>
  ) : (
    <ul className="list">
      {all.map((n) => (
        <li key={n.id}>
          {formatDateTime(n.at)}: {t.notices.kinds[n.kind]}
        </li>
      ))}
    </ul>
  );
}
