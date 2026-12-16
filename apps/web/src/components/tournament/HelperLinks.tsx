import { useEffect, useRef, useState } from "react";
import { api, errorText } from "../../api.ts";
import { copyField } from "../../copy.ts";
import { t } from "../../i18n.ts";
import { FoldedQrCode } from "../QrCode.tsx";
import { SaveNotice, useNotice } from "../SaveNotice.tsx";

const HELPER_ROLES = ["recorder", "protocol"] as const;
type HelperRole = (typeof HELPER_ROLES)[number];
interface HelperLink {
  role: HelperRole;
  code: string;
}
interface Helpers {
  links: HelperLink[];
  /** Where other devices reach this server; empty when only this computer does. */
  addresses: string[];
}

/** Access for people at the scorer's table who need no account: link, QR code or a code to type. */
export function HelperLinks({ tournamentId }: { tournamentId: string }) {
  const [data, setData] = useState<Helpers | null>(null);
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { message, announce } = useNotice();
  const heading = useRef<Partial<Record<HelperRole, HTMLHeadingElement | null>>>({});
  const path = `/tournaments/${tournamentId}/helpers`;

  const load = () =>
    api<Helpers>("GET", path).then((h) => {
      setData(h);
      setAddress((a) => (h.addresses.includes(a) ? a : (h.addresses[0] ?? "")));
    });
  useEffect(() => {
    load().catch((err) => setError(errorText(err, t.errors)));
  }, [tournamentId]);

  async function change(method: "POST" | "DELETE", role: HelperRole, done: string) {
    setError(null);
    try {
      await api(method, `${path}/${role}`);
      await load();
      // The button just pressed may be gone.
      heading.current[role]?.focus();
      announce(done);
    } catch (err) {
      setError(errorText(err, t.errors));
    }
  }

  return (
    <section aria-labelledby="helpers-heading">
      <h3 id="helpers-heading">{t.helpers.title}</h3>
      <p>{t.helpers.intro}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
      {data && data.addresses.length === 0 && <div className="hint-box">{t.helpers.notReachable}</div>}
      {data && data.addresses.length > 1 && (
        <div className="field">
          <label htmlFor="helper-address">{t.helpers.address}</label>
          <select id="helper-address" value={address} onChange={(e) => setAddress(e.target.value)} aria-describedby="helper-address-hint">
            {data.addresses.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          <p id="helper-address-hint">{t.helpers.addressHint}</p>
        </div>
      )}
      <div className="helper-links">
        {data &&
          HELPER_ROLES.map((role) => {
            const link = data.links.find((l) => l.role === role);
            const name = t.roles[role]!;
            const base = address || window.location.origin;
            const url = link ? `${base}/helfer#c=${link.code}` : "";
            return (
              <div key={role} className="panel">
                <h4 tabIndex={-1} ref={(el) => void (heading.current[role] = el)}>
                  {name}
                </h4>
                <p>{t.helpers.may[role]}</p>
                {!link ? (
                  <button type="button" aria-label={t.helpers.createFor(name)} onClick={() => void change("POST", role, t.helpers.created(name))}>
                    {t.helpers.create}
                  </button>
                ) : (
                  <>
                    <FoldedQrCode title={t.helpers.qrFor(name)} text={url} label={t.helpers.qrLabel(name)} fileName={`qr-code-${name.toLowerCase()}`} />
                    <div className="field">
                      <label htmlFor={`helper-url-${role}`}>{t.helpers.link}</label>
                      <input id={`helper-url-${role}`} className="link-field" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
                    </div>
                    <p>{t.helpers.typeCode(`${base}/helfer`)}</p>
                    <p className="helper-code">{link.code}</p>
                    <div className="dialog-actions">
                      <button
                        type="button"
                        aria-label={t.helpers.copyFor(name)}
                        onClick={() => {
                          setError(null);
                          void copyField(document.getElementById(`helper-url-${role}`) as HTMLInputElement).then((ok) =>
                            ok ? announce(t.helpers.copied(name)) : setError(t.helpers.copyFailed),
                          );
                        }}
                      >
                        {t.helpers.copy}
                      </button>
                      <button
                        type="button"
                        className="button-secondary"
                        aria-label={t.helpers.renewFor(name)}
                        onClick={() => window.confirm(t.helpers.renewConfirm(name)) && void change("POST", role, t.helpers.renewed(name))}
                      >
                        {t.helpers.renew}
                      </button>
                      <button
                        type="button"
                        className="button-delete"
                        aria-label={t.helpers.removeFor(name)}
                        onClick={() => window.confirm(t.helpers.removeConfirm(name)) && void change("DELETE", role, t.helpers.removed(name))}
                      >
                        {t.helpers.remove}
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
      </div>
    </section>
  );
}
