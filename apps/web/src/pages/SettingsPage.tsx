import { useEffect, useState, type FormEvent, type HTMLInputTypeAttribute } from "react";
import { api, download, errorText } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { PageHeading } from "../components/PageHeading.tsx";
import { SaveNotice, useNotice } from "../components/SaveNotice.tsx";
import { t } from "../i18n.ts";

const s = t.settings;

/** What the server stores (apps/server/src/settings.ts). The mail password never comes back. */
interface Settings {
  operatorName?: string;
  operatorAddress?: string;
  operatorEmail?: string;
  operatorPhone?: string;
  operatorAuthority?: string;
  logDays?: number;
  textsChecked?: boolean;
  publicUrl?: string;
  mailOn?: boolean;
  mailHost?: string;
  mailPort?: number;
  mailSecurity?: "starttls" | "tls" | "none";
  mailUser?: string;
  mailPasswordSet: boolean;
  mailFrom?: string;
}
type Key = Exclude<keyof Settings, "mailPasswordSet">;
/** Where a message belongs: next to the field it is about. */
type Place = Key | "mailPassword" | "test" | "backup";

type Part = "operator" | "address" | "mail" | "backup";
const partOf = (at: Place): Part => (at === "backup" ? "backup" : at === "publicUrl" ? "address" : at.startsWith("mail") || at === "test" ? "mail" : "operator");

/** For admins only: who runs this installation, how it sends mail, and a backup of everything. */
export function SettingsPage() {
  const { me } = useAuth();
  const { message, announce } = useNotice();
  const [value, setValue] = useState<Settings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<{ at: Place; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Settings>("GET", "/settings").then(setValue, (err) => setLoadError(errorText(err, t.errors)));
  }, []);

  /** The message belongs to one part of the page and stays in view there: the parts are long. */
  const [noticeIn, setNoticeIn] = useState<Part>("operator");
  const tell = (text: string, part: Part) => {
    setNoticeIn(part);
    announce(text);
  };
  const notice = (part: Part) => <div className="notice-bottom"><SaveNotice message={noticeIn === part ? message : ""} /></div>;

  async function save(at: Place, change: unknown, done: string) {
    setError(null);
    try {
      setValue(await api<Settings>("PUT", "/settings", { [at]: change }));
      tell(done, partOf(at));
      return true;
    } catch (err) {
      setError({ at, text: errorText(err, t.errors) });
      return false;
    }
  }

  const problem = (at: Place) => error?.at === at && <p role="alert" id={`set-${at}-error`} className="error">{error.text}</p>;
  const described = (at: Place, hint?: string) => [hint && `set-${at}-hint`, error?.at === at && `set-${at}-error`].filter(Boolean).join(" ") || undefined;

  /** One value, saved when the field is left. A refused entry stays in the field, next to the reason. */
  const field = (key: Key, { type = "text", hint, lines }: { type?: HTMLInputTypeAttribute; hint?: string; lines?: boolean } = {}) => {
    const stored = value?.[key] === undefined ? "" : String(value[key]);
    const props = {
      id: `set-${key}`,
      defaultValue: stored,
      key: stored,
      autoComplete: "off",
      "aria-describedby": described(key, hint),
      "aria-invalid": error?.at === key || undefined,
      onBlur: (e: { currentTarget: { value: string } }) => {
        const typed = e.currentTarget.value.trim();
        if (typed === stored) return void (error?.at === key && setError(null));
        void save(key, typed === "" ? null : type === "number" ? Number(typed) : typed, s.saved(s.fields[key]));
      },
    };
    const { key: reactKey, ...rest } = props;
    return (
      <div className="field">
        <label htmlFor={rest.id}>{s.fields[key]}</label>
        {lines ? <textarea key={reactKey} rows={3} {...rest} /> : <input key={reactKey} type={type} {...rest} />}
        {hint && <p id={`set-${key}-hint`}>{hint}</p>}
        {problem(key)}
      </div>
    );
  };

  const check = (key: "mailOn" | "textsChecked", hint: string) => (
    <>
      <div className="check">
        <input type="checkbox" id={`set-${key}`} checked={!!value?.[key]} aria-describedby={described(key, hint)} onChange={(e) => void save(key, e.currentTarget.checked, e.currentTarget.checked ? s.switchedOn(s.fields[key]) : s.switchedOff(s.fields[key]))} />
        <label htmlFor={`set-${key}`}>{s.fields[key]}</label>
      </div>
      <p id={`set-${key}-hint`}>{hint}</p>
      {problem(key)}
    </>
  );

  async function test() {
    setBusy(true);
    setError(null);
    try {
      tell(s.testDone((await api<{ to: string }>("POST", "/settings/mail-test", {})).to), "mail");
    } catch (err) {
      setError({ at: "test", text: errorText(err, t.errors) });
    } finally {
      setBusy(false);
    }
  }

  async function backup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError(null);
    try {
      await download("/settings/backup", Object.fromEntries(new FormData(form)));
      form.reset();
      tell(s.backupDone, "backup");
    } catch (err) {
      setError({ at: "backup", text: errorText(err, t.errors) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="narrow">
      <PageHeading>{s.title}</PageHeading>
      <p>{s.intro}</p>
      {loadError && <p role="alert" className="error">{loadError}</p>}
      {!value ? (
        !loadError && <p>{t.loading}</p>
      ) : (
        <>
          <div>
            <h2>{s.operatorTitle}</h2>
            <p>{s.operatorIntro}</p>
            {field("operatorName")}
            {field("operatorAddress", { lines: true })}
            {field("operatorEmail", { type: "email" })}
            {field("operatorPhone", { type: "tel" })}
            {field("operatorAuthority", { hint: s.authorityHint })}
            {field("logDays", { type: "number", hint: s.logDaysHint })}
            {check("textsChecked", s.textsCheckedHint)}
            {notice("operator")}
          </div>
          <div>
            <h2>{s.addressTitle}</h2>
            {field("publicUrl", { type: "url", hint: s.addressHint(window.location.origin) })}
            {notice("address")}
          </div>
          <div>
            <h2>{s.mailTitle}</h2>
            <p>{s.mailIntro}</p>
            {field("mailFrom", { type: "email" })}
            {field("mailHost")}
            <div className="field">
              <label htmlFor="set-mailSecurity">{s.fields.mailSecurity}</label>
              <select id="set-mailSecurity" value={value.mailSecurity ?? "starttls"} onChange={(e) => void save("mailSecurity", e.currentTarget.value, s.saved(s.fields.mailSecurity))}>
                {Object.entries(s.securities).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
              </select>
              {problem("mailSecurity")}
            </div>
            {field("mailPort", { type: "number", hint: s.portHint })}
            {field("mailUser")}
            <div className="field">
              <label htmlFor="set-mailPassword">{s.mailPassword}</label>
              <input
                id="set-mailPassword"
                type="password"
                autoComplete="new-password"
                aria-describedby={described("mailPassword", "x")}
                onBlur={(e) => {
                  const input = e.currentTarget;
                  if (input.value) void save("mailPassword", input.value, s.saved(s.mailPassword)).then((ok) => ok && (input.value = ""));
                }}
              />
              <p id="set-mailPassword-hint">{value.mailPasswordSet ? s.passwordSet : s.passwordMissing}</p>
              {problem("mailPassword")}
            </div>
            <button type="button" className="button-secondary" disabled={busy} onClick={() => void test()}>
              {s.test}
            </button>
            <p>{s.testHint(me?.email ?? "")}</p>
            {problem("test")}
            {check("mailOn", s.mailOnHint)}
            {notice("mail")}
          </div>
          <div>
            <h2>{s.backupTitle}</h2>
            <p>{s.backupIntro}</p>
            <form onSubmit={backup}>
              <input type="email" name="username" value={me?.email ?? ""} autoComplete="username" readOnly hidden />
              <div className="field">
                <label htmlFor="set-backup-password">{t.account.current}</label>
                <input id="set-backup-password" name="password" type="password" required autoComplete="current-password" />
              </div>
              {problem("backup")}
              <button type="submit" disabled={busy}>{s.backup}</button>
            </form>
            {notice("backup")}
          </div>
        </>
      )}
    </section>
  );
}
