import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { NavLink, useLocation } from "react-router-dom";
import type { Look } from "@tt/shared";
import { errorText } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { language, LANGUAGES, t } from "../i18n.ts";
import { TOPICS } from "../texts/help.ts";
import { useNotice } from "./SaveNotice.tsx";

const ICONS = {
  help: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 17.5v.01" />
    </>
  ),
  look: (
    <>
      <path d="M12 2a10 10 0 0 0 0 20c1.500 0 2-1 2-2 0-1.500-1-1.500-1-3 0-1.200 1-2 2.200-2H18a4 4 0 0 0 4-4c0-5-4.500-9-10-9Z" />
      <path d="M7.500 12v.01M9.500 7.500v.01M14.500 7v.01M18 10.500v.01" />
    </>
  ),
  account: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.500-6.500 8-6.500s8 2.500 8 6.500" />
    </>
  ),
};

const Icon = ({ name }: { name: keyof typeof ICONS }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {ICONS[name]}
  </svg>
);

interface MenuProps {
  name: string;
  /** Shown instead of the name; the name then appears on hover and keyboard focus. */
  icon?: keyof typeof ICONS;
  /** One of the pages in this menu is open. */
  active?: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
  children: ReactNode;
}

/**
 * A button that opens a panel over the page. Plain buttons and links instead of role="menu": Tab
 * works as everywhere else. Escape, a click elsewhere and leaving it with Tab close it.
 */
function Menu({ name, icon, active, open, setOpen, children }: MenuProps) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const elsewhere = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", elsewhere);
    return () => document.removeEventListener("pointerdown", elsewhere);
  }, [open, setOpen]);
  return (
    <div
      className="menu"
      ref={box}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
      onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
    >
      <button
        ref={button}
        type="button"
        className={`menu-button${icon ? " icon" : ""}${active ? " active" : ""}`}
        aria-label={icon && name}
        data-tip={icon && name}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {icon ? <Icon name={icon} /> : <>{name} <span aria-hidden="true">▾</span></>}
      </button>
      <div
        id={id}
        className={icon ? "menu-panel end" : "menu-panel"}
        hidden={!open}
        onClick={(e) => {
          if (!(e.target as Element).closest("a")) return;
          setOpen(false);
          // The new page takes the focus; on the page that is already open it stays here.
          button.current?.focus();
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** The things that are needed now and then. Everybody sees only what they may open. */
export function ManageMenu() {
  const { me } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  return (
    <Menu name={t.nav.manage} active={/^\/(stammdaten|halle|benutzer|einstellungen)/.test(pathname)} open={open} setOpen={setOpen}>
      <NavLink to="/stammdaten">{t.nav.master}</NavLink>
      {me?.globalRole !== "user" && <NavLink to="/benutzer">{t.nav.users}</NavLink>}
      <NavLink to="/halle">{t.nav.hall}</NavLink>
      {me?.globalRole === "admin" && <NavLink to="/einstellungen">{t.settings.title}</NavLink>}
    </Menu>
  );
}

export function AccountMenu() {
  const { logout } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  return (
    <Menu name={t.nav.accountMenu} icon="account" active={pathname === "/mein-konto"} open={open} setOpen={setOpen}>
      <NavLink to="/mein-konto">{t.nav.account}</NavLink>
      <button type="button" className="button-secondary" onClick={() => void logout()}>
        {t.nav.logout}
      </button>
    </Menu>
  );
}

/** The help topic that belongs to an address. */
function topicFor(path: string): string {
  const [first, , area, sub] = path.split("/").slice(1);
  const found = {
    neu: "start",
    t: { game: "protokoll", uebersicht: "start", einrichten: sub === "angaben" ? "start" : sub }[area ?? ""] ?? area,
    darstellung: "darstellung",
    stammdaten: "stammdaten",
    halle: "halle",
    einstellungen: "einstellungen",
    papierkorb: "abschluss",
    "mein-konto": "konto",
    benutzer: "benutzer",
    anmelden: "konto",
    "passwort-vergessen": "konto",
    helfer: "zugriff",
    oeffentlich: "zuschauer",
  }[first ?? ""];
  return (TOPICS as readonly string[]).includes(found ?? "") ? `#${found}` : "";
}

export function HelpLink() {
  const { pathname } = useLocation();
  return (
    <NavLink to={`/hilfe${topicFor(pathname)}`} className={({ isActive }) => (isActive ? "icon active" : "icon")} aria-label={t.nav.help} data-tip={t.nav.help}>
      <Icon name="help" />
    </NavLink>
  );
}

const FOCUS = "tt-focus-language";

/** Colours, type, spacing, width and language, for everybody and on every page. */
export function LookMenu() {
  const { pathname } = useLocation();
  const { look, changeLook } = useAuth();
  const { message, announce } = useNotice();
  // Another language loads the page again; the menu and the focus come back to where they were.
  const [open, setOpen] = useState(() => !!sessionStorage.getItem(FOCUS));
  const [error, setError] = useState<string | null>(null);
  const languageField = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (!sessionStorage.getItem(FOCUS)) return;
    const timer = window.setTimeout(() => {
      sessionStorage.removeItem(FOCUS);
      setOpen(true);
      languageField.current?.focus();
    }, 100);
    return () => window.clearTimeout(timer);
  }, []);

  function change(part: Partial<Look>) {
    setError(null);
    changeLook(part).then(
      () => announce(t.look.applied),
      (err) => setError(errorText(err, t.errors)),
    );
  }

  const choice = (id: string, label: string, value: string, onChange: (value: string) => void, options: Record<string, string>, more?: ReactNode, field?: RefObject<HTMLSelectElement | null>) => (
    <div className="look-choice">
      <label htmlFor={`look-${id}`}>{label}</label>
      <select id={`look-${id}`} ref={field} value={value} onChange={(e) => onChange(e.currentTarget.value)}>
        {Object.entries(options).map(([key, name]) => (
          <option key={key} value={key} lang={field && key}>{name}</option>
        ))}
        {more}
      </select>
    </div>
  );

  return (
    <>
      <Menu name={t.look.title} icon="look" active={pathname === "/darstellung"} open={open} setOpen={setOpen}>
        {choice("theme", t.look.theme, look.theme, (theme) => change({ theme }), t.look.themes, look.themes.length > 0 && (
          <optgroup label={t.look.ownTitle}>
            {look.themes.map((x) => (
              <option key={x.id} value={x.id}>{x.name}</option>
            ))}
          </optgroup>
        ))}
        {choice("fontSize", t.look.fontSize, look.fontSize, (fontSize) => change({ fontSize } as Partial<Look>), t.look.fontSizes)}
        {choice("spacing", t.look.spacing, look.spacing, (spacing) => change({ spacing } as Partial<Look>), t.look.spacings)}
        {choice("width", t.look.width, look.width, (width) => change({ width } as Partial<Look>), t.look.widths)}
        {choice("language", t.language.label, language, (value) => {
          sessionStorage.setItem(FOCUS, "1");
          change({ language: value });
        }, LANGUAGES, undefined, languageField)}
        <NavLink to="/darstellung">{t.look.ownTitle}</NavLink>
        {error && <p role="alert" className="error">{error}</p>}
      </Menu>
      <p role="status" className="visually-hidden">{message}</p>
    </>
  );
}
