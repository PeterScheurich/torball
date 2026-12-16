import { Link } from "react-router-dom";
import { t } from "../i18n.ts";

/** Only what the law asks for, at the end of every page. Everything else is in the header. */
export function Footer() {
  return (
    <footer className="app-footer no-print">
      <Link to="/impressum">{t.legal.imprint}</Link>
      <Link to="/datenschutz">{t.legal.privacy}</Link>
    </footer>
  );
}
