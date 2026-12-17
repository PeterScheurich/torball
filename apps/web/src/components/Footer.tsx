import { Link } from "react-router-dom";
import { t } from "../i18n.ts";
import { INTRO_URL } from "../links.ts";

/** What the law asks for and a way to pass the app on, at the end of every page. Everything else is in the header. */
export function Footer() {
  return (
    <footer className="app-footer no-print">
      <a href={INTRO_URL}>{t.about.footer}</a>
      <Link to="/impressum">{t.legal.imprint}</Link>
      <Link to="/datenschutz">{t.legal.privacy}</Link>
    </footer>
  );
}
